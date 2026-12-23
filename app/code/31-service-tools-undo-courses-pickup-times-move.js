// ---- undo a just-sent order for 10 seconds (wrong table, wrong item) ----
let undoT=null;
function showUndo(ids,cartCopy,note,lead){
  let bar=$("undoBar");if(bar)bar.remove();clearInterval(undoT);
  bar=document.createElement("div");bar.id="undoBar";bar.className="undobar";let left=10;
  bar.innerHTML=`<span>Sent ✓</span><i>${left}s</i><button>↶ Undo</button>`;document.body.appendChild(bar);
  undoT=setInterval(()=>{left--;const i=bar.querySelector("i");if(i)i.textContent=left+"s";if(left<=0){clearInterval(undoT);bar.remove()}},1000);
  bar.querySelector("button").onclick=async()=>{clearInterval(undoT);bar.remove();
    const list=tickets.filter(t=>ids.includes(t.id));
    if(list.some(t=>t.status!=="new"&&!t.wait)){toast("Too late — the kitchen/bar has already started it");return}
    for(const t of list){
      const q=outbox.findIndex(x=>x.id===t.id&&x.op==="set");
      if(q>=0){outbox.splice(q,1);saveOutbox()}                                   // never left this tablet
      else if(!db){}
      else if(t.printed){await delCore([t],"Undone by waiter",true)}               // already printed: CANCELLED slip
      else{try{await db.collection("tickets").doc(t.id).delete()}catch(e){await delCore([t],"Undone by waiter",true)}}
      tickets=tickets.filter(x=>x.id!==t.id)}
    if(!db)storeLocal();
    carts[lead]=cartCopy;if(ord&&ord.lead===lead){ord.note=note;ord.tab="menu";ord.review=true}
    ticketsChanged();if(ord&&$("ordOv").classList.contains("show"))renderOrder();toast("↶ Order taken back — fix it and send again")}}

// ---- course pacing: starters first, mains held until the waiter (or kitchen) fires them ----
const STARTER_CATS=new Set(["Starters","Garlic Pizzas"]);
// course of a dish, printed as STARTERS / MAINS / DESSERTS sections on kitchen tickets
// dishes in the manager's own sections carry their own course (starter / main / dessert)
function courseOf(n){const it=ITEMS[n];if(!it||it.station==="bar")return "";if(it.c)return it.c;return STARTER_CATS.has(it.cat)?"s":it.cat==="Desserts"?"d":"m"}
function courseSplit(c){const food=c.filter(x=>ITEMS[x.n].station!=="bar");const st=food.filter(x=>courseOf(x.n)==="s"),mn=food.filter(x=>courseOf(x.n)!=="s");
  return st.length&&mn.length?{st,mn}:null}
// when the order was really taken: a held order's createdAt becomes the time the kitchen got it.
// Older held website orders paid by card before this was saved: the card payment is when it came in.
const placedOf=t=>t.placed||(t.web&&t.paidAt&&t.paidAt<t.createdAt?t.paidAt:0)||t.createdAt;
// ---- scheduled pickups: "ready for 19:30" — the kitchen gets it PICK_LEAD minutes before (drinks 5 min before) ----
const PICK_LEAD=20;
function patFireAt(pat,st){const [h,m]=pat.split(":").map(Number);const d=new Date();d.setHours(h,m,0,0);return d.getTime()-(st==="bar"?5:PICK_LEAD)*60000}
function patSlots(){const out=[],d=new Date(Date.now()+25*60000);d.setSeconds(0,0);d.setMinutes(Math.ceil(d.getMinutes()/15)*15);
  for(let i=0;i<40&&d.getHours()<23&&d.getDate()===new Date().getDate();i++){out.push(String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0"));d.setMinutes(d.getMinutes()+15)}return out}
// time wheel (like the iPhone clock): hours : minutes in 5-minute steps, plus quick buttons
const WH=44,pad2=n=>String(n).padStart(2,"0");
function wheelHtml(id,pat){const h0=Math.min(new Date().getHours(),pat?+pat.slice(0,2):24);const hs=[];for(let h=h0;h<=23;h++)hs.push(h);if(!hs.length)hs.push(23);
  return `<div class="patrow" id="${id}"><div class="patq"><button data-pq="0" class="${pat?"":"on"}">Now</button>${[20,30,45,60].map(m=>`<button data-pq="${m}">+${m<60?m+" min":"1 hr"}</button>`).join("")}</div>
    <div class="wheel"><div class="wcol" data-w="h"><i></i>${hs.map(h=>`<b data-v="${h}">${pad2(h)}</b>`).join("")}<i></i></div><span class="wc">:</span>
    <div class="wcol" data-w="m"><i></i>${Array.from({length:12},(_,k)=>`<b data-v="${k*5}">${pad2(k*5)}</b>`).join("")}<i></i></div>
    <div class="wsel"></div></div></div>`}
function wheelInit(root,pat,onPick,unset){
  const H=root.querySelector('[data-w="h"]'),M=root.querySelector('[data-w="m"]');let user=false,t=0;
  const label=v=>{if(unset){root.querySelector(".wsel").innerHTML=`<b>Pick a time</b><br>or tap Now`;root.querySelectorAll("[data-pq]").forEach(b=>b.classList.remove("on"));unset=false;return}
    root.classList.remove("need");root.querySelector(".wsel").innerHTML=v?`Ready at<br><b>${v}</b>`:`<b>ASAP</b><br>cooked now`;root.querySelectorAll("[data-pq]").forEach(b=>b.classList.toggle("on",!v&&b.dataset.pq==="0"))};
  const val=()=>{const hb=H.querySelectorAll("b"),mb=M.querySelectorAll("b");const hi=Math.max(0,Math.min(hb.length-1,Math.round(H.scrollTop/WH))),mi=Math.max(0,Math.min(11,Math.round(M.scrollTop/WH)));
    return pad2(+hb[hi].dataset.v)+":"+pad2(+mb[mi].dataset.v)};
  const go=(v,smooth)=>{user=false;const [h,m]=v.split(":").map(Number);const hb=[...H.querySelectorAll("b")];let hi=hb.findIndex(b=>+b.dataset.v===h);if(hi<0)hi=hb.length-1;
    H.scrollTo({top:hi*WH,behavior:smooth?"smooth":"auto"});M.scrollTo({top:Math.round(m/5)*WH,behavior:smooth?"smooth":"auto"})};
  const soon=n=>{const d=new Date(Date.now()+n*60000);let m=Math.ceil(d.getMinutes()/5)*5;if(m===60){d.setHours(d.getHours()+1);m=0}return pad2(Math.min(23,d.getHours()))+":"+pad2(m)};
  go(pat||soon(30),false);label(pat);
  const onScroll=()=>{clearTimeout(t);t=setTimeout(()=>{if(!user)return;const v=val();label(v);onPick(v)},140)};
  ["pointerdown","touchstart","wheel"].forEach(ev=>[H,M].forEach(c=>c.addEventListener(ev,()=>{user=true},{passive:true})));
  H.addEventListener("scroll",onScroll,{passive:true});M.addEventListener("scroll",onScroll,{passive:true});
  root.querySelector(".patq").addEventListener("click",e=>{const b=e.target.closest("[data-pq]");if(!b)return;e.stopPropagation();const n=+b.dataset.pq;
    if(!n){label("");onPick("");return}const v=soon(n);go(v,true);label(v);onPick(v)});
}
function patChips(){setTimeout(()=>{const el=$("patW");if(el&&!el._w){el._w=1;wheelInit(el,ord.pat,v=>{ord.pat=v;ord.patOk=true;{const sb=$("oFoot").querySelector('[data-f="send"]');if(sb)sb.classList.remove("needpat")}
  $("oSub").textContent=(ord.pname?ord.pname+(ord.pphone?" · "+ord.pphone:""):"Collection order")+(v?" · ⏰ ready for "+v:" · ASAP")+" · tell the customer their number"},!ord.patOk)}},0);
  return wheelHtml("patW",ord.pat)}
async function setPickupTime(pat){
  const list=ordTickets().filter(t=>!t.closed);
  for(const t of list)await patchTicket(t,{pat,wait:false,fireAt:0,createdAt:t.wait?Date.now():t.createdAt,placed:placedOf(t)})
  ord.pat=pat;renderOrder();toast(pat?`⏰ Ready for ${pat} — tell the kitchen, the ticket already printed`:"Changed to ASAP — tell the kitchen")}
$("oStrip").addEventListener("click",e=>{const b=e.target.closest("[data-pat]");if(!b||!ord)return;
  if(b.dataset.pat==="now"){fireMains(ordTickets().filter(t=>t.wait&&!t.closed).map(t=>t.id));return}
  let pick=ord.pat;
  openX("pat","⏰ Change takeaway time",`Takeaway #${ord.pno}${ord.pname?" · "+ord.pname:""}`,ev=>{if(ev.target.closest("[data-patok]")){closeX();setPickupTime(pick)}});
  $("xBody").innerHTML=wheelHtml("patX",ord.pat);wheelInit($("patX"),ord.pat,v=>{pick=v});
  $("xFoot").innerHTML=`<button class="btn sec" data-xdone>Cancel</button><button class="btn pri" data-patok>Save time</button>`});
// any open tablet moves scheduled orders into the kitchen when their time comes (safe if two do it at once)
setInterval(()=>{if(typeof view==="undefined"||view==="guest"||readOnly)return;const now=Date.now();
  tickets.filter(t=>t.wait&&t.fireAt&&t.fireAt<=now&&(!t.closed||t.web)&&!t.rejected)   // website orders paid by card are closed already but still need cooking
  .forEach(t=>patchTicket(t,{wait:false,createdAt:now,firedAt:now,firedBy:"⏰ Scheduled",placed:placedOf(t)}).catch(()=>{}))},15000);
async function fireMains(ids){if(readOnly){toast("View only");return}
  const list=tickets.filter(t=>ids.includes(t.id)&&t.wait);if(!list.length)return;
  for(const t of list)await patchTicket(t,{wait:false,createdAt:Date.now(),firedAt:Date.now(),firedBy:waiter?waiter.name:"",placed:placedOf(t)});
  alexaSay(list.map(t=>Object.assign({},t,{wait:false})));
  toast("🔥 Mains fired — "+list.map(t=>t.label).join(", "));ticketsChanged()}
document.addEventListener("click",e=>{const b=e.target.closest(".heldbar [data-fire]");if(b){e.stopPropagation();fireMains([b.dataset.fire])}},true);
// ---- table timers: how long a table has been sat, and how long the kitchen has had their oldest dish ----
function tableTimer(act){if(!act||!act.length)return null;const now=Date.now(),live=act.filter(t=>!t.hold&&!t.rejected);if(!live.length)return null;
  const sat=Math.round((now-Math.min(...live.map(t=>t.createdAt)))/60000);
  const cook=live.filter(t=>t.status!=="served"&&!t.wait),wait=cook.length?Math.round((now-Math.min(...cook.map(t=>t.createdAt)))/60000):0;
  const held=live.filter(t=>t.wait),hm=held.length?Math.round((now-Math.min(...held.map(t=>t.createdAt)))/60000):0;
  const fmt=m=>m>=60?Math.floor(m/60)+"h"+String(m%60).padStart(2,"0"):m+"m";
  return {sat,wait,held:held.length>0,hm,txt:`⏱ ${fmt(sat)}`+(wait?` · 🍳 ${fmt(wait)}`:"")+(held.length?` · ⏸ mains ${fmt(hm)}`:""),late:wait>=25||hm>=30}}
setInterval(()=>{if(view==="floor"&&!dragging)whenFree(render)},60000);
// at 5am a tablet that was showing "today" moves on to the new day by itself
{let shownToday=todayKey();setInterval(()=>{const t=todayKey();if(t===shownToday)return;
  if(dateKey===shownToday){if((ord&&$("ordOv").classList.contains("show"))||$("sheetOv").classList.contains("show"))return;setDate(t)}shownToday=t},60000)}

// ---- delete a whole order (or one ticket) — manager only; kept on the day report under Voids ----
const DEL_REASONS=["Wrong table","Customer left","Duplicate order","Test order","Mistake"];
// after the whole order is deleted: a walk-in's table goes free. A booking stays (its guests may still be sitting there), unless they left.
async function freeAfterDelete(o,why){if(o.pickup)return false;
  const g=grpOf(o),L=leadOf(g),bk=state.bookings[L],left=why==="Customer left";if(!bk||!bk.walkin&&!left)return false;
  const open=tksOf(o);if(open.some(t=>!t.hold))return false;   // another tablet has just sent something: keep the table
  for(const t of open)await patchTicket(t,{hold:false,closed:true,rejected:true});
  if(left){endBooking(L,"walkout");return true}
  delete state.bookings[L];delete carts[L];delete cartOwner[L];dropPend(L);save();unjoinAfter(g);render();return true}
function deleteOrders(ids){
  if(readOnly){toast("View only");return}
  const all=ordTickets().filter(t=>!t.hold&&!t.rejected),list=ids?all.filter(t=>ids.includes(t.id)):all;
  if(!list.length)return;
  const B=billOf(ordTickets());if(B.pays.some(p=>p.m!=="deposit")&&!ids){toast("Part of this bill is already paid — void items instead");return}
  const val=list.reduce((a,t)=>a+t.items.reduce((s,x)=>s+lv(x),0),0),n=list.length,o=ord,bk=o.pickup?null:state.bookings[leadOf(curGroup())];
  mgrCheck(()=>{
    openX("del",ids?`Delete order ${list[0].no||""}`:`Delete the whole order`,`${ids?list[0].label:gname(curGroup())} · ${n} order${n===1?"":"s"} · ${money(val)}`,async e=>{
      const b=e.target.closest("[data-dr]");if(!b)return;closeX();const why=b.dataset.dr,by=waiter?waiter.name:"Manager";
      const now=ids?list.map(t=>tickets.find(x=>x.id===t.id)||t):tksOf(o).filter(t=>!t.hold&&!t.rejected);   // as they are now (reason and PIN take a moment)
      await delCore(now,why,!ids);
      if(!ids){const freed=await freeAfterDelete(o,why);toast(`Order deleted · ${why}`+(freed?" · table free":""));if(ord===o)closeOrder()}else toast(`Order ${list[0].no||""} deleted · ${why}`);
      ticketsChanged()});
    $("xBody").innerHTML=`<div class="gl-title"><span>Why?</span></div><div class="dchips">${DEL_REASONS.map(r=>`<button data-dr="${r}">${r}</button>`).join("")}</div>
      <p class="trial">Everything comes off the bill${ids||!bk?"":bk.walkin?" and the table is freed":". The booking stays on the table, unless you pick “Customer left”: then the table is freed"}. If the ${n===1&&stOf(list[0])==="bar"?"bar":"kitchen"} hasn't finished it, they get a CANCELLED slip. It's listed under Voids on the day report.</p>`;
    $("xFoot").innerHTML=`<button class="btn sec" data-xdone>Cancel</button>`},"Deleting orders needs a manager");
}

// ---- repeat round ----
function repeatDrinks(){
  const last=ordTickets().filter(t=>stOf(t)==="bar"&&!t.hold&&!t.rejected).sort((a,b)=>a.createdAt-b.createdAt).pop();if(!last)return;
  const c=cart();let n=0;const skipped=[];
  last.items.forEach(x=>{if(x.v||!ITEMS[x.n])return;if(outSet.has(x.n)){skipped.push(x.n);return}
    const l=c.find(y=>y.n===x.n&&(y.note||"")===(x.note||""));if(l)l.q+=x.q;else c.push({n:x.n,q:x.q,note:x.note||""});n+=x.q});
  if(!n){toast("Nothing to repeat");return}
  ord.tab="menu";ord.review=true;renderOrder();$("oBody").scrollTop=0;
  toast(`🔁 ${n} drink${n===1?"":"s"} added — check and send`+(skipped.length?` (${skipped.join(", ")} out)`:""));
}

// ---- move table ----
function openMove(){
  const from=curGroup(),Lf=leadOf(from);
  const free=unitsOf(state.groups).filter(g=>!g.includes(Lf)&&!state.bookings[leadOf(g)]&&!activeFor(g).length);
  openX("move","Move "+gname(from)+" to…","Orders, bill and booking all move across",e=>{
    const b=e.target.closest("[data-mv]");if(!b)return;const to=free.find(g=>leadOf(g)===+b.dataset.mv);if(!to)return;
    closeX();ask(`Move ${gname(from)} → ${gname(to)}?`,"Everything on this table moves to the new one.",()=>doMove(from,to))});
  const sec=(z,t)=>{const l=free.filter(g=>T[g[0]].zone===z);return l.length?`<div class="gl-title"><span>${t}</span><em>${l.length} free</em></div><div class="tpick">${l.map(g=>`<button data-mv="${leadOf(g)}">${esc(gname(g))}<small>${seatsOf(g)} seats</small></button>`).join("")}</div>`:""};
  $("xBody").innerHTML=(sec("din","Restaurant")+sec("bar","Bar"))||`<div class="empty">No free tables right now.</div>`;
  $("xFoot").innerHTML=`<button class="btn sec" data-xdone>Cancel</button>`;
}
async function doMove(from,to){
  if(readOnly){toast("View only");return}
  const Lf=leadOf(from),Lt=leadOf(to),ids=to.slice().sort((a,b)=>a-b),lab=gname(to);
  const list=activeFor(from);for(const t of list)await patchTicket(t,{tables:ids,label:lab});
  if(state.bookings[Lf]){state.bookings[Lt]=state.bookings[Lf];delete state.bookings[Lf];save()}
  if(carts[Lf]){carts[Lt]=carts[Lf];delete carts[Lf]}if(cartOwner[Lf]){cartOwner[Lt]=cartOwner[Lf];delete cartOwner[Lf]}keepCarts();
  for(const id in flashes){const f=flashes[id];if(f.tables.some(i=>from.includes(i))){f.tables=ids;f.label=lab}}
  if(ord&&!ord.pickup){ord.lead=Lt;sheetGroup=to}
  toast(`Moved to ${lab}`);ticketsChanged();renderAlerts();
}

