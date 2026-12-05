// ---- printer lights: each printer tablet reports in every ~15s; green = printing, amber = last print failed, red = app off / no signal ----
let printers={};
function updPrinters(){let el=$("prnLights");const st=Object.keys(printers);
  if(!st.length){if(el)el.remove();return}
  if(!el){el=document.createElement("button");el.id="prnLights";el.className="prnl";$("status").after(el);el.onclick=()=>{
    toast(["kitchen","bar","till"].filter(k=>printers[k]).map(k=>{const p=printers[k],[c,t]=prnState(p);return `${prName(k)}: ${t}${+p.copies>1?` · ${p.copies} copies of each order`:""}`}).join(" · "),5000)}}
  el.innerHTML="🖨 "+["kitchen","bar","till"].filter(k=>printers[k]).map(k=>{const [c,t]=prnState(printers[k]);return `<span class="pd ${c}" title="${prName(k)}: ${esc(t)}"><i></i>${prName(k)}</span>`}).join("")}
// why a printer can't print right now ("" = fine, or we've never heard from it)
function prnDown(k){const p=printers&&printers[k];if(!p)return "";const [c,t]=prnState(p);return c==="red"?t.charAt(0).toUpperCase()+t.slice(1):""}
const PRN_STALE=180000;   // printer tablets/PCs report in once a minute (and straight away when something changes)
function prnState(p){const age=Date.now()-(+p.at||0);
  if(p.off)return ["red","printing switched off"];if(p.down&&age<=PRN_STALE)return ["red",p.msg||"printer off or out of range"];if(age>PRN_STALE)return ["red","not heard from for "+Math.round(age/60000)+" min — check the printer tablet"];
  if(p.ok===false)return ["amber",p.msg||"last print failed — check paper / power"];return ["green","printing OK"]}
function subscribePrinters(){const base=db&&db.base?db.base:db;if(!base)return;
  base.collection("printers").onSnapshot(sn=>{printers={};sn.docs.forEach(d=>{printers[d.id]=d.data()||{}});updPrinters()},()=>{})}
setInterval(updPrinters,15000);

// ---- offline safety: if the Wi-Fi drops, orders and changes wait on this tablet and send themselves when it's back ----
let outbox=[];try{outbox=JSON.parse(localStorage.getItem(LK+"outbox")||"[]")||[]}catch(e){outbox=[]}
const saveOutbox=()=>{try{localStorage.setItem(LK+"outbox",JSON.stringify(outbox))}catch(e){}updOutbox()};
const hardErr=e=>e&&e.code==="invalid_argument";
function queueWrite(op,id,data){
  if(op==="update"){const q=outbox.find(x=>x.id===id&&(x.op==="update"||x.op==="set"));
    if(q){if(q.op==="set")Object.assign(q.data,data);else Object.assign(q.data,data);saveOutbox();return}}
  outbox.push({op,coll:"tickets",id,data:JSON.parse(JSON.stringify(data)),at:Date.now()});saveOutbox()}
let flushing=false;
async function flushOutbox(){
  if(flushing||!db||!outbox.length)return;flushing=true;
  try{while(outbox.length){const q=outbox[0];
      try{const ref=db.collection(q.coll).doc(q.id);await Promise.race([q.op==="set"?ref.set(q.data):ref.update(q.data),new Promise((_,no)=>setTimeout(()=>no({code:"unavailable"}),10000))])}
      catch(e){if(hardErr(e)){outbox.shift();saveOutbox();continue}
        // one change that keeps failing must never hold up the orders behind it
        q.tries=(q.tries||0)+1;
        if(q.tries>=20){outbox.shift();saveOutbox();toast("⚠ One change to an order couldn't be saved — please check the bill",5000);continue}
        if(q.tries%3===0&&outbox.length>1){outbox.push(outbox.shift());saveOutbox();continue}
        break}
      outbox.shift();saveOutbox()}
    if(!outbox.length){toast("✅ Back online — everything sent");ticketsChanged()}}
  finally{flushing=false}}
setInterval(flushOutbox,5000);addEventListener("online",()=>setTimeout(flushOutbox,500));
function withOutbox(list){   // show waiting orders/changes on screen even though the server hasn't got them yet
  if(typeof tkPend!=="undefined"&&Object.keys(tkPend).length)list=list.map(t=>tkPend[t.id]?(cleanTicket(t.id,Object.assign({},t,tkPend[t.id]))||t):t);   // changes still on their way
  if(!outbox.length)return list;const by=new Map(list.map(t=>[t.id,t]));
  outbox.forEach(q=>{if(q.coll!=="tickets")return;const cur=by.get(q.id);
    if(q.op==="set"&&!cur&&q.data.date===dateKey){const t=cleanTicket(q.id,q.data);if(t)by.set(q.id,t)}
    else if(cur)by.set(q.id,cleanTicket(q.id,Object.assign({},cur,q.data))||cur)});
  return [...by.values()]}
function updOutbox(){const el=$("status");if(!el)return;let w=$("obx");
  if(!outbox.length){if(w)w.remove();return}
  if(!w){w=document.createElement("div");w.id="obx";w.className="obx";el.after(w)}
  const n=outbox.filter(q=>q.op==="set").length,m=outbox.length-n;
  w.textContent=`⏳ No connection — ${n?n+" order"+(n===1?"":"s"):""}${n&&m?" + ":""}${m?m+" change"+(m===1?"":"s"):""} waiting, will send automatically`}
setTimeout(updOutbox,0);
async function putTicket(t){
  if(trainNoPrint()&&!t.printed){t.printed=Date.now();t.printedBy="training: printing off"}   // printers skip it
  if(t.station!=="bar")t.items=withEn(t.station,t.items);
  if(!db){const i=tickets.findIndex(x=>x.id===t.id);if(i>=0)tickets[i]=t;else tickets.push(t);storeLocal();ticketsChanged();return}
  if(outbox.length){queueWrite("set",t.id,t);flushOutbox();return}   // keep the order of things
  try{await Promise.race([db.collection("tickets").doc(t.id).set(t),new Promise((_,no)=>setTimeout(()=>no({code:"unavailable",message:"timeout"}),10000))])}
  catch(e){if(hardErr(e))throw e;queueWrite("set",t.id,t);toast("⏳ Slow connection — order saved on this tablet, it'll send by itself")}
}
// the tablet's own copy changes at once; the cloud save happens in the background (in order, per ticket),
// so paying or changing an order never waits on a slow or hung connection
const tkChain={},tkBusy=new Set(),tkPend={};
// ---- two devices changing the same bill in the same second (service test, 30 Nov) ----
// payments and tips are lists: a save sends the whole list, so a payment taken on another tablet a moment earlier
// used to be overwritten. Now each save adds/removes only its own entries on top of the cloud's newest copy, then checks again.
const DEV_ID=Math.random().toString(36).slice(2,10);
const payKey=x=>[x.at,x.m,x.a,x.tab||""].join("|");
function merge3(server,base,mine){const k=payKey,b=new Set((base||[]).map(k)),m=new Set((mine||[]).map(k));
  const out=(server||[]).filter(x=>!(b.has(k(x))&&!m.has(k(x))));const have=new Set(out.map(k));
  (mine||[]).forEach(x=>{if(!b.has(k(x))&&!have.has(k(x))){out.push(x);have.add(k(x))}});return out.sort((a,c)=>(a.at||0)-(c.at||0))}
async function freshRaw(id){if(!db||outbox.length)return null;
  try{const sn=await Promise.race([db.collection("tickets").doc(id).get(),new Promise((_,no)=>setTimeout(()=>no(new Error("timeout")),4000))]);return sn&&sn.exists?sn.data():null}catch(e){return null}}
const LISTS=["pays","tips"];
async function patchTicket(t,fields){
  if(fields&&fields.items)fields=Object.assign({},fields,{items:withEn(t.station,fields.items)});
  const lists=fields?LISTS.filter(k=>k in fields):[];
  if(lists.length){const base={};lists.forEach(k=>base[k]=JSON.parse(JSON.stringify(t[k]||[])));fields=Object.assign({},fields);
    if(fields.closed)fields.closedDev=DEV_ID;
    if(tkChain[t.id])await tkChain[t.id].catch(()=>{});
    const srv=await freshRaw(t.id);
    if(srv){const cs=cleanTicket(t.id,srv);
      if(fields.closed&&srv.closed&&srv.closedDev&&srv.closedDev!==DEV_ID){   // already paid on another tablet: don't add a second payment or tip
        lists.forEach(k=>fields[k]=cs[k]);delete fields.closedDev;toast("⚠ "+t.label+" was already paid on another tablet — check the card machine / till wasn't used twice",7000)}
      else lists.forEach(k=>{fields[k]=merge3(cs[k],base[k],fields[k])})}
    const want={};lists.forEach(k=>want[k]={add:fields[k].filter(x=>!base[k].some(y=>payKey(y)===payKey(x))).map(payKey),del:base[k].filter(x=>!fields[k].some(y=>payKey(y)===payKey(x))).map(payKey)});
    setTimeout(()=>listRepair(t,base,want,fields.closedDev?1:0,0),1500+Math.random()*700)}
  Object.assign(t,fields,{updatedAt:Date.now()});
  if(!db){storeLocal();ticketsChanged();return}
  const f={...fields,updatedAt:t.updatedAt};
  if(outbox.length){queueWrite("update",t.id,f);flushOutbox();return}
  tkBusy.add(t.id);tkPend[t.id]=Object.assign(tkPend[t.id]||{},f);
  const run=async()=>{try{await Promise.race([db.collection("tickets").doc(t.id).update(f),new Promise((_,no)=>setTimeout(()=>no({code:"unavailable",message:"timeout"}),10000))])}
    catch(e){if(hardErr(e)){toast("View only — can't update");return}queueWrite("update",t.id,f);toast("⏳ No connection — saved here, will send when the Wi-Fi is back")}};
  const p=(tkChain[t.id]||Promise.resolve()).then(run);tkChain[t.id]=p;
  p.finally(()=>{if(tkChain[t.id]===p){delete tkChain[t.id];tkBusy.delete(t.id);delete tkPend[t.id]}});
}
// a moment after saving a payment, look again: if another tablet's save wiped ours out, put ours back (never twice for one bill close)
async function listRepair(t,base,want,closing,tries){
  const srv=await freshRaw(t.id);if(!srv)return;const cs=cleanTicket(t.id,srv);
  if(closing&&srv.closedDev&&srv.closedDev!==DEV_ID){toast("⚠ "+t.label+" was paid on another tablet at the same moment — check the card machine / till wasn't used twice",7000);return}
  const fix={};LISTS.forEach(k=>{if(!want[k])return;const have=new Set(cs[k].map(payKey));
    if(want[k].add.some(x=>!have.has(x))||want[k].del.some(x=>have.has(x))){const mine=(t[k]||[]).filter(x=>want[k].add.includes(payKey(x)));
      fix[k]=cs[k].filter(x=>!want[k].del.includes(payKey(x))).concat(mine.filter(x=>!have.has(payKey(x)))).sort((a,c)=>(a.at||0)-(c.at||0))}});
  if(!Object.keys(fix).length||tries>=3)return;
  Object.assign(t,fix,{updatedAt:Date.now()});const f={...fix,updatedAt:t.updatedAt};
  try{await db.collection("tickets").doc(t.id).update(f)}catch(e){queueWrite("update",t.id,f)}
  ticketsChanged();if(ord&&$("ordOv").classList.contains("show"))whenFree(renderOrder);if(typeof xKind!=="undefined"&&xKind==="split")renderSplit();
  setTimeout(()=>listRepair(t,base,want,closing,tries+1),1500+Math.random()*700)}
