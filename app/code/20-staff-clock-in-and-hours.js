// ---------- staff clocking ----------
// generic collection store: shared db when available, else this browser
const stores={};
function useColl(name,onChange,query){
  const st=stores[name]={docs:{},onChange,query,unsub:null,loaded:false};
  const lkey=LK+"c-"+name;
  st.loadLocal=()=>{try{st.docs=JSON.parse(localStorage.getItem(lkey)||"{}")||{}}catch(e){st.docs={}}};
  st.saveLocal=()=>{try{localStorage.setItem(lkey,JSON.stringify(st.docs))}catch(e){}};
  st.start=()=>{
    if(st.unsub){st.unsub();st.unsub=null}
    if(!db){st.loadLocal();st.loaded=true;onChange();return}
    let q=db.collection(name);if(query)q=query(q);
    st.unsub=q.onSnapshot(sn=>{const m={};sn.docs.forEach(d=>m[d.id]=d.data());st.docs=m;st.loaded=true;onChange()},()=>{});
  };
  addEventListener("storage",e=>{if(!db&&e.key===lkey){st.loadLocal();onChange()}});
  st.put=async(id,data)=>{st.docs[id]=data;if(!db){st.saveLocal();onChange();return}
    try{await db.collection(name).doc(id).set(data)}catch(e){toast(e&&e.code==="invalid_argument"?"View only — can't save":"Couldn't save — try again");throw e}};
  st.del=async id=>{delete st.docs[id];if(!db){st.saveLocal();onChange();return}try{await db.collection(name).doc(id).delete()}catch(e){toast("Couldn't delete")}};
  return st;
}
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
// PINs are kept as SHA-256. Tablets working from the till computer (http://<till>:5757) aren't a "secure" page, so the
// browser hides crypto.subtle there: sha256() below gives exactly the same answer without it, so a PIN set on any device
// works on every device.
function sha256(str){
  const K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const b=new TextEncoder().encode(str),l=b.length,n=((l+9+63)>>6)<<6,m=new Uint8Array(n);m.set(b);m[l]=0x80;
  const dv=new DataView(m.buffer);dv.setUint32(n-8,Math.floor(l/0x20000000));dv.setUint32(n-4,(l<<3)>>>0);
  const H=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19],W=new Array(64),r=(x,k)=>(x>>>k)|(x<<(32-k));
  for(let o=0;o<n;o+=64){
    for(let i=0;i<16;i++)W[i]=dv.getUint32(o+i*4);
    for(let i=16;i<64;i++){const a=W[i-15],c=W[i-2];W[i]=(W[i-16]+(r(a,7)^r(a,18)^(a>>>3))+W[i-7]+(r(c,17)^r(c,19)^(c>>>10)))|0}
    let [a,bb,c,d,e,f,g,h]=H;
    for(let i=0;i<64;i++){const t1=(h+(r(e,6)^r(e,11)^r(e,25))+((e&f)^(~e&g))+K[i]+W[i])|0,t2=((r(a,2)^r(a,13)^r(a,22))+((a&bb)^(a&c)^(bb&c)))|0;
      h=g;g=f;f=e;e=(d+t1)|0;d=c;c=bb;bb=a;a=(t1+t2)|0}
    H[0]=(H[0]+a)|0;H[1]=(H[1]+bb)|0;H[2]=(H[2]+c)|0;H[3]=(H[3]+d)|0;H[4]=(H[4]+e)|0;H[5]=(H[5]+f)|0;H[6]=(H[6]+g)|0;H[7]=(H[7]+h)|0}
  return H.map(x=>(x>>>0).toString(16).padStart(8,"0")).join("")}
async function hashPin(pin,salt){
  const txt="t57|"+salt+"|"+pin;
  try{if(window.crypto&&crypto.subtle){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(txt));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}}catch(e){}
  return sha256(txt)
}
// does this PIN match the saved one? (also the older "x…" kind a tablet without crypto.subtle used to save)
async function pinOk(v,salt,saved){
  if(!saved)return false;if(await hashPin(v,salt)===saved)return true;
  if(String(saved)[0]==="x"){const txt="t57|"+salt+"|"+v;let h=5381;for(const c of txt)h=((h<<5)+h+c.charCodeAt(0))|0;return "x"+(h>>>0).toString(16)===saved}
  return false}
const staffStore=useColl("staff",renderStaff);
const SHIFT_WINDOW=60*864e5; // keep ~2 months of shifts live
const shiftStore=useColl("shifts",()=>{dedupeShifts();renderStaff()},q=>q.where("in",">=",Date.now()-SHIFT_WINDOW));
// someone clocked in on two devices at the same moment: keep one open shift (every device picks the same one: earliest, then lowest id)
function dedupeShifts(){if(!db||readOnly||!shiftStore.loaded)return;const by={};
  Object.entries(shiftStore.docs).forEach(([id,d])=>{if(d&&+d.in&&!+d.out)(by[d.staff]=by[d.staff]||[]).push({id,in:+d.in})});
  for(const k in by){const l=by[k].sort((a,b)=>a.in-b.in||(a.id<b.id?-1:1));if(l.length<2)continue;
    l.slice(1).filter(x=>x.in-l[0].in<=10*60000).forEach(x=>shiftStore.del(x.id))}}
const mgrStore=useColl("staffcfg",renderStaff);
const stockStore=useColl("stock",()=>{const d=stockStore.docs.main;const was=[...outSet].sort().join("|");outSet=new Set(d&&Array.isArray(d.out)?d.out.map(enName).filter(n=>ITEMS[n]):[]);
  if(typeof view==="undefined")return;if([...outSet].sort().join("|")===was&&xKind!=="stock")return;whenFree(renderKitchen);if(ord&&$("ordOv").classList.contains("show"))whenFree(renderOrder);if(view==="guest")renderGuest();if(xKind==="stock")renderStock()});
function staffList(){return Object.entries(staffStore.docs).map(([id,d])=>({id,name:str(d.name,40),role:str(d.role,30),pin:str(d.pin,80),active:d.active!==false}))
  .filter(x=>x.active&&x.name).sort((a,b)=>a.name.localeCompare(b.name))}
const EARLY_MAX=5; // staff may clock in at most 5 minutes earlier than now
function shifts(){return Object.entries(shiftStore.docs).map(([id,d])=>({id,staff:str(d.staff,40),in:+d.in||0,out:+d.out||0,
  breaks:Array.isArray(d.breaks)?d.breaks.slice(0,20).map(b=>({s:+(b&&b.s)||0,e:+(b&&b.e)||0})):[],
  early:Math.max(0,Math.min(EARLY_MAX,Math.round(+d.early||0)))})).filter(x=>x.in)}
// shift doc for saving, keeping the "clocked in earlier" mark
const shDoc=(x,o)=>Object.assign({staff:x.staff,in:x.in,out:x.out,breaks:x.breaks},x.early?{early:x.early}:{},o||{});
const earlyTag=x=>x.early?` <span class="early" title="Clocked in ${x.early} min earlier than the tap">⏪ ${x.early} min earlier</span>`:"";
function openShift(sid){return shifts().filter(x=>x.staff===sid&&!x.out).sort((a,b)=>b.in-a.in)[0]}
function onBreak(sh){return sh&&sh.breaks.some(b=>!b.e)}
function worked(sh,now){const end=sh.out||now||Date.now();let ms=end-sh.in;sh.breaks.forEach(b=>ms-=Math.max(0,(b.e||end)-b.s));return Math.max(0,ms)}
const hm=ms=>{const m=Math.round(ms/60000);return Math.floor(m/60)+"h "+String(m%60).padStart(2,"0")+"m"};
const hhmm=ms=>{const d=new Date(ms);return String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0")};
const COLORS=["#A6452B","#5B6B2F","#5d7fa3","#9a6a12","#7a4f8a","#3e7a74"];
function renderStaff(){
  if(typeof view==="undefined"||!$("sGrid"))return;
  const list=staffList();
  const onNow=list.filter(p=>openShift(p.id)).length;
  $("vStaff").innerHTML="Staff"+(onNow?` <small style="opacity:.75">${onNow}</small>`:"");
  if(view!=="staff")return;
  $("sClock").textContent=hhmm(Date.now());
  if(!list.length){$("sGrid").innerHTML=`<div class="sempty"><b style="font-size:17px">No staff set up yet</b><br>Add your team and give each person a 4-digit PIN.<br><button class="btn pri" id="sSetup">Set up staff</button></div>`;return}
  $("sGrid").innerHTML=`<div class="sgrid">${list.map((p,i)=>{const sh=openShift(p.id),br=onBreak(sh);
    return `<button class="stile${sh?(br?" brk":" on"):""}" data-id="${p.id}"><div class="av" style="${sh?"":"background:"+COLORS[i%COLORS.length]}">${esc(p.name[0].toUpperCase())}</div>
      <b>${esc(p.name)}</b><small>${esc(p.role||"Staff")}</small><span class="ss">${sh?(br?"On break":"On shift"):"Off"}</span>
      ${sh?`<div class="since">In ${hhmm(sh.in)}${sh.early?" ⏪":""} · ${hm(worked(sh))}</div>`:""}</button>`}).join("")}</div>`;
}
setInterval(()=>{if(typeof view!=="undefined"&&view==="staff")renderStaff()},20000);

// ---- PIN pad ----
let padCb=null,padVal="";
function askPin(title,sub,cb,len){padCb=cb;padVal="";padRender(title,sub,len||4);$("padOv").classList.add("show")}
function padRender(title,sub,len){
  $("padTitle").textContent=title;$("padSub").textContent=sub||"";$("padBody").dataset.len=len;
  $("padBody").innerHTML=`<div class="dots" id="dots">${Array.from({length:len},(_,i)=>`<i class="${i<padVal.length?"f":""}"></i>`).join("")}</div>
   <div class="pad">${[1,2,3,4,5,6,7,8,9].map(n=>`<button data-d="${n}">${n}</button>`).join("")}<button data-d="c" style="font-size:15px">Clear</button><button data-d="0">0</button><button data-d="b">⌫</button></div>`;
}
function closePad(){$("padOv").classList.remove("show");padCb=null;padVal=""}
$("padClose").onclick=closePad;
$("padBody").addEventListener("click",async e=>{
  const b=e.target.closest("button[data-d]");if(!b||!padCb)return;const len=+$("padBody").dataset.len,d=b.dataset.d;
  if(d==="c")padVal="";else if(d==="b")padVal=padVal.slice(0,-1);else if(padVal.length<len)padVal+=d;
  document.querySelectorAll("#dots i").forEach((x,i)=>x.classList.toggle("f",i<padVal.length));
  if(padVal.length===len){const v=padVal,cb=padCb;const ok=await cb(v);
    if(ok===false){padVal="";const dt=$("dots");dt.classList.remove("err");void dt.offsetWidth;dt.classList.add("err");
      document.querySelectorAll("#dots i").forEach(x=>x.classList.remove("f"));toast("Wrong PIN")}}
});
// ---- clock actions ----
$("staff").addEventListener("click",e=>{
  if(e.target.id==="sSetup"){openManage();return}
  const t=e.target.closest(".stile");if(!t)return;
  const p=staffList().find(x=>x.id===t.dataset.id);if(!p)return;
  askPin(p.name,"Enter your PIN",async v=>{
    if(!await pinOk(v,p.id,p.pin))return false;
    showClockActions(p);return true});
});
function showClockActions(p){
  const sh=openShift(p.id),br=onBreak(sh);
  $("padTitle").textContent=p.name;
  $("padSub").textContent=sh?`On shift since ${hhmm(sh.in)} · ${hm(worked(sh))} worked`:"Not clocked in";
  let early=0;
  $("padBody").innerHTML=`<div class="acts2">${!sh?`<button class="btn ok" data-c="in" id="ciBtn">Clock in · ${hhmm(Date.now())}</button>
    <div class="earlyp"><small>Got here a few minutes ago? Clock in earlier:</small><div>${[1,2,3,4,5].map(n=>`<button data-e="${n}">−${n} min</button>`).join("")}</div></div>`
    :br?`<button class="btn ok" data-c="endbrk">End break</button><button class="btn out" data-c="out">Clock out</button>`
    :`<button class="btn warn" data-c="brk">Start break</button><button class="btn out" data-c="out">Clock out · ${hhmm(Date.now())}</button>`}
    <button class="btn sec" data-c="x">Cancel</button></div>`;
  padCb=null;
  $("padBody").onclick=async e=>{
    const eb=e.target.closest("button[data-e]");
    if(eb){const n=+eb.dataset.e;early=early===n?0:n;
      $("padBody").querySelectorAll("button[data-e]").forEach(x=>x.classList.toggle("sel",+x.dataset.e===early));
      $("ciBtn").textContent=`Clock in · ${hhmm(Date.now()-early*60000)}`+(early?` (${early} min earlier)`:"");return}
    const b=e.target.closest("button[data-c]");if(!b)return;const c=b.dataset.c;
    if(c==="x"){closePad();$("padBody").onclick=null;return}
    const now=Date.now();const cur=openShift(p.id);
    try{
      if(c==="in"){
        // never more than 5 minutes back, never in the future, and never back into the end of their last shift
        let mins=Math.max(0,Math.min(EARLY_MAX,Math.floor(early)||0));
        const lastOut=Math.max(0,...shifts().filter(x=>x.staff===p.id&&x.out).map(x=>x.out));
        while(mins>0&&now-mins*60000<lastOut)mins--;
        const at=now-mins*60000;
        await shiftStore.put(uid(),Object.assign({staff:p.id,in:at,out:0,breaks:[]},mins?{early:mins}:{}));
        toast(`${p.name} clocked in · ${hhmm(at)}`+(mins?` (${mins} min earlier)`:""))}
      else if(cur){const d=shDoc(cur,{breaks:cur.breaks.map(x=>({...x}))});
        if(c==="brk"){d.breaks.push({s:now,e:0});toast(`${p.name} on break`)}
        if(c==="endbrk"){d.breaks.forEach(x=>{if(!x.e)x.e=now});toast(`${p.name} back from break`)}
        if(c==="out"){d.breaks.forEach(x=>{if(!x.e)x.e=now});d.out=now;toast(`${p.name} clocked out · ${hm(worked({...d,out:now}))} today`)}
        await shiftStore.put(cur.id,d)}
    }catch(_){}
    closePad();$("padBody").onclick=null;renderStaff();
  };
}
// ---- manager gate ----
async function managerGate(then,why){
  const cfg=mgrStore.docs.main;
  if(cfg&&cfg.pin){try{localStorage.setItem("t57-hasMgrPin","1")}catch(_){}}
  // never offer "Create manager PIN" before the real one has loaded (it would replace it)
  if((!cfg||!cfg.pin)&&db&&!mgrStore.loaded){toast("Still loading the manager PIN — try again in a moment");return}
  if((!cfg||!cfg.pin)&&!db&&(()=>{try{return localStorage.getItem("t57-hasMgrPin")==="1"}catch(_){return false}})()){toast("Can't check the manager PIN offline — reconnect and try again");return}
  if(!cfg||!cfg.pin){
    askPin("Create manager PIN","Choose a 4-digit PIN for managers",async v=>{
      const v1=v;padVal="";padRender("Confirm manager PIN","Enter it again",4);
      padCb=async v2=>{if(v2!==v1){padCb=null;closePad();toast("PINs didn't match — try again");return true}
        try{await mgrStore.put("main",{pin:await hashPin(v1,"manager")})}catch(_){return true}
        closePad();toast("Manager PIN set");then();return true};
      return true});
    return;
  }
  askPin("Manager PIN",why||"Needed to manage staff and hours",async v=>{
    if(!await pinOk(v,"manager",cfg.pin))return false;closePad();then();return true});
}
$("sManage").onclick=()=>managerGate(openManage);
$("sHours").onclick=()=>managerGate(openHours);
// ---- manage staff ----
function openManage(){
  if(!mgrStore.docs.main||!mgrStore.docs.main.pin){managerGate(openManage);return}
  const list=staffList();
  $("mgBody").innerHTML=`${list.map(p=>`<div class="mrow"><b>${esc(p.name)} <small>${esc(p.role||"")}</small></b>
     <button data-m="pin" data-id="${p.id}">New PIN</button><button data-m="del" data-id="${p.id}">Remove</button></div>`).join("")||`<p class="trial">No staff yet.</p>`}
    <div style="margin-top:14px" class="row2"><div class="fld"><label for="nName">Name</label><input id="nName" maxlength="40" placeholder="e.g. Gopi"></div>
    <div class="fld"><label for="nRole">Role</label><input id="nRole" maxlength="30" placeholder="Waiter, Chef…"></div></div>
    <div class="row2"><div class="fld"><label for="nPin">4-digit PIN</label><input id="nPin" inputmode="numeric" maxlength="4" placeholder="••••"></div>
    <div class="fld" style="justify-content:flex-end"><button class="btn pri" id="nAdd" style="max-width:none">Add staff</button></div></div>
    <p class="trial">Each person uses their PIN to clock in on this screen. PINs are stored scrambled, not as plain numbers.</p>
    <button class="btn dng" id="mgPin">Change manager PIN</button>
    <div class="livebox ${TRAIN?"tr":""}"><h3>${TRAIN?"🎓 This device is in TRAINING mode":"✅ This device is LIVE"}</h3>
      <p>${TRAIN?"Orders, bookings and bills here are practice only: they're kept separate and never show on the real day report. Anything printed is marked TRAINING.":liveSince?"Live since "+esc(new Date(liveSince).toLocaleString("en-GB",{weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}))+".":"Not gone live yet — everything so far counts as testing."}</p>
      <button class="btn sec" id="mgTrain">${TRAIN?"✅ Switch this device back to LIVE":"🎓 Switch this device to TRAINING"}</button>
      ${TRAIN?"":`<button class="btn dng" id="mgLive">🚀 Go live — delete all test data</button>`}</div>`;
  $("mgOv").classList.add("show");
}
$("mgClose").onclick=()=>$("mgOv").classList.remove("show");
$("mgBody").addEventListener("click",async e=>{
  if(e.target.id==="nAdd"){
    const name=$("nName").value.trim(),role=$("nRole").value.trim(),pin=$("nPin").value.trim();
    if(!name){toast("Add a name");return}if(!/^\d{4}$/.test(pin)){toast("PIN must be 4 digits");return}
    const id=uid();try{await staffStore.put(id,{name,role,pin:await hashPin(pin,id),active:true});toast(name+" added")}catch(_){}
    openManage();return}
  if(e.target.id==="mgTrain"){$("mgOv").classList.remove("show");ask(TRAIN?"Back to live on this device?":"Switch this device to training?",TRAIN?"Real orders and bookings will show again.":"Practice freely: nothing you do will touch real orders, bookings or reports. Printouts are marked TRAINING. Other devices stay live.",()=>setTraining(!TRAIN));return}
  if(e.target.id==="mgLive"){$("mgOv").classList.remove("show");goLive();return}
  if(e.target.id==="mgPin"){$("mgOv").classList.remove("show");
    askPin("New manager PIN","Choose a new 4-digit PIN",async v=>{try{await mgrStore.put("main",{pin:await hashPin(v,"manager")})}catch(_){return true}closePad();toast("Manager PIN changed");return true});return}
  const b=e.target.closest("button[data-m]");if(!b)return;
  const p=staffList().find(x=>x.id===b.dataset.id);if(!p)return;
  if(b.dataset.m==="del"){ask(`Remove ${p.name}?`,"Their past hours are kept.",async()=>{await staffStore.put(p.id,{name:p.name,role:p.role,pin:p.pin,active:false});openManage()})}
  if(b.dataset.m==="pin"){$("mgOv").classList.remove("show");
    askPin("New PIN for "+p.name,"4 digits",async v=>{try{await staffStore.put(p.id,{name:p.name,role:p.role,pin:await hashPin(v,p.id),active:true})}catch(_){return true}closePad();toast("PIN updated");openManage();return true})}
});
// ---- hours ----
let wkStart=null;
function mondayOf(ms){const d=new Date(ms);d.setHours(0,0,0,0);d.setDate(d.getDate()-((d.getDay()+6)%7));return d.getTime()}
function allStaffMap(){const m={};Object.entries(staffStore.docs).forEach(([id,d])=>m[id]=str(d.name,40)||"Unknown");return m}
function weekData(){
  const s=wkStart,e=s+7*864e5,names=allStaffMap();
  const rows={};shifts().filter(x=>x.in>=s&&x.in<e).sort((a,b)=>a.in-b.in).forEach(x=>{(rows[x.staff]=rows[x.staff]||[]).push(x)});
  return {s,e,names,rows};
}
const dDay=ms=>new Date(ms).toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"});
const toTimeInput=ms=>hhmm(ms);
function openHours(){if(wkStart==null)wkStart=mondayOf(Date.now());renderHours();$("hrsOv").classList.add("show")}
function renderHours(){
  const {s,e,names,rows}=weekData();let grand=0;
  const ids=Object.keys(rows).sort((a,b)=>(names[a]||"").localeCompare(names[b]||""));
  $("hrsBody").innerHTML=`<div class="wknav"><button data-w="-1">‹</button><b>${dDay(s)} – ${dDay(e-864e5)}</b><button data-w="1">›</button></div>`+
   (ids.length?ids.map(id=>{const list=rows[id];const tot=list.reduce((a,x)=>a+worked(x),0);grand+=tot;
     return `<div class="hrow"><div class="hh">${esc(names[id]||"Unknown")}<span>${hm(tot)}</span></div>${list.map(x=>`<div class="shf" data-id="${x.id}">
       <span>${dDay(x.in)}${earlyTag(x)}${x.breaks.length?` · break ${hm(x.breaks.reduce((a,b)=>a+Math.max(0,(b.e||x.out||Date.now())-b.s),0))}`:""}</span>
       <input type="time" data-f="in" value="${toTimeInput(x.in)}">
       ${x.out?`<input type="time" data-f="out" value="${toTimeInput(x.out)}">`:`<button class="open" data-f="end" style="font-size:12px;font-weight:700;color:var(--wine)">End now</button>`}
       <button data-f="del" title="Delete shift">×</button></div>`).join("")}</div>`}).join("")+
     `<div class="bill"><span>Total this week</span><span>${hm(grand)}</span></div>`
   :`<div class="empty">No shifts this week.</div>`);
}
$("hrsClose").onclick=()=>$("hrsOv").classList.remove("show");
$("hrsBody").addEventListener("click",e=>{
  const w=e.target.closest("[data-w]");if(w){wkStart+=(+w.dataset.w)*7*864e5;renderHours();return}
  const en=e.target.closest('button[data-f="end"]');if(en){const x=shifts().find(z=>z.id===en.closest(".shf").dataset.id);if(!x)return;
    const now=Date.now();shiftStore.put(x.id,shDoc(x,{out:now,breaks:x.breaks.map(b=>({s:b.s,e:b.e||now}))})).then(()=>{toast("Shift ended");renderHours()}).catch(()=>{});return}
  const d=e.target.closest('button[data-f="del"]');if(d){const id=d.closest(".shf").dataset.id;ask("Delete this shift?","This can't be undone.",async()=>{await shiftStore.del(id);renderHours()})}
});
$("hrsBody").addEventListener("change",async e=>{
  const inp=e.target.closest("input[data-f]");if(!inp||!inp.value)return;
  const id=inp.closest(".shf").dataset.id,x=shifts().find(z=>z.id===id);if(!x)return;
  const [h,m]=inp.value.split(":").map(Number);const base=new Date(inp.dataset.f==="in"?x.in:x.out);base.setHours(h,m,0,0);
  const d=shDoc(x);d[inp.dataset.f]=base.getTime();if(inp.dataset.f==="in")delete d.early; // manager set the start time
  if(d.out&&d.out<d.in)d.out+=864e5; // past midnight
  try{await shiftStore.put(id,d);toast("Shift updated")}catch(_){}renderHours();
});
function hoursLines(){
  const {s,e,names,rows}=weekData();let grand=0;const ids=Object.keys(rows).sort((a,b)=>(names[a]||"").localeCompare(names[b]||""));
  const L=[PL.t("STAFF HOURS","c",1,2),PL.t(`${dDay(s)} - ${dDay(e-864e5)}`,"c"),PL.rule()];
  if(!ids.length)L.push(PL.t("No shifts this week.","c"));
  ids.forEach(id=>{const list=rows[id],tot=list.reduce((a,x)=>a+worked(x),0);grand+=tot;
    L.push(PL.lr(names[id]||"Unknown",hm(tot),1));
    list.forEach(x=>L.push(PL.lr(`  ${dDay(x.in)} ${hhmm(x.in)}${x.early?"*":""}-${x.out?hhmm(x.out):"in"}`,hm(worked(x)))));L.push(PL.rule())});
  L.push(PL.lr("TOTAL",`${hm(grand)} (${(grand/3600e3).toFixed(2)}h)`,1),PL.rule("="),...(Object.values(rows).some(l=>l.some(x=>x.early))?[PL.t("* clocked in up to 5 min earlier")]:[]),PL.gap(),PL.t("Checked by: ____________"),PL.gap(),PL.t("Date: ____________"));
  return L;
}
$("hrsThermal").onclick=()=>{if(!canThermal()){toast("Thermal printing works on the website version");return}
  $("hrsOv").classList.remove("show");pickPrinter(to=>printJob(to,"hours","Staff hours",hoursLines(),"full"))};
$("hrsPdf").onclick=()=>{const {s}=weekData();offerPdf(hoursPdf(),`Trattoria57_Staff_Hours_${new Date(s).toISOString().slice(0,10)}.pdf`)};
$("hrsCopy").onclick=()=>{
  const {s,e,names,rows}=weekData();
  let txt=`Trattoria 57 — hours ${dDay(s)} to ${dDay(e-864e5)}\n\n`;
  Object.keys(rows).sort((a,b)=>(names[a]||"").localeCompare(names[b]||"")).forEach(id=>{
    const list=rows[id],tot=list.reduce((a,x)=>a+worked(x),0);
    txt+=`${names[id]}: ${hm(tot)} (${(tot/3600e3).toFixed(2)} hrs)\n`+list.map(x=>`  ${dDay(x.in)} ${hhmm(x.in)}–${x.out?hhmm(x.out):"still in"} = ${hm(worked(x))}${x.early?` (clocked in ${x.early} min earlier)`:""}`).join("\n")+"\n\n"});
  (navigator.clipboard?navigator.clipboard.writeText(txt):Promise.reject()).then(()=>toast("Hours copied")).catch(()=>{
    const ta=document.createElement("textarea");ta.value=txt;document.body.appendChild(ta);ta.select();try{document.execCommand("copy");toast("Hours copied")}catch(_){toast("Couldn't copy")}ta.remove()});
};
function startStaffStores(){staffStore.start();shiftStore.start();mgrStore.start();stockStore.start();if(typeof callStore!=="undefined")callStore.start();if(typeof guestStore!=="undefined")guestStore.start();if(typeof enqStore!=="undefined")enqStore.start()}

