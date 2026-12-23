// sheetSlot: null = the booking on the table now · "q:<id>" = one of its later bookings · "add" = a new later booking · "first" = seat a walk-in ahead of the booking due
let sheetSlot=null;
// the tables picked for a later booking (or a walk-in going on in front); null = the whole table or join
let sheetPick=null,sheetMore=false;
const sheetTb=()=>sheetPick&&sheetPick.length?sheetPick:sheetGroup;
function sheetTables(){const el=$("shTbl");if(!el||!sheetGroup)return;if(!sheetPick){el.innerHTML="";return}
  const g=sheetGroup,own=sheetSlot==="first"?g:g.concat(sheetPick.filter(i=>!g.includes(i))),ps=piecesOf(own),ref=String(sheetSlot).startsWith("q:")?sheetSlot:"",tm=$("fTime").value;
  const more=sheetSlot==="first"?[]:unitsOf(state.groups).flatMap(u=>piecesOf(u.filter(i=>!isSpare(i)))).filter(p=>!p.some(i=>own.includes(i))&&canJoin(sheetPick,p)&&!clashesAt(state,p,tm,ref).length);
  if(ps.length<2&&!more.length){el.innerHTML="";return}
  const hp=homePos(leadOf(g));more.sort((a,b)=>{const d=p=>{const q=homePos(leadOf(p));return Math.hypot(q.x-hp.x,q.y-hp.y)};return d(a)-d(b)});
  const bt=p=>{const on=p.every(i=>sheetPick.includes(i)),c=!on&&tm&&sheetSlot!=="first"?clashesAt(state,p,tm,ref):[];
    return `<button type="button" data-tp="${p.join(",")}" class="${on?"on":""}${c.length?" busy":""}">${esc(gname(p))}<small>${c.length?"⚠ booked "+esc(c.map(x=>x.b.time).join(", ")):seatsOf(p)+" seats"}</small></button>`};
  el.innerHTML=`<div class="gl-title"><span>${sheetSlot==="first"?"Tables for the walk-in":"Tables for this booking"}</span><em>${esc(gname(sheetPick))} · ${seatsOf(sheetPick)} seats</em></div><div class="tpick">${ps.map(bt).join("")}${sheetMore?more.map(bt).join(""):more.length?`<button type="button" data-tpmore="1">🔗<small>join another</small></button>`:""}</div>`}
$("shTbl").addEventListener("click",e=>{if(!sheetGroup||!sheetPick)return;if(e.target.closest("[data-tpmore]")){sheetMore=true;sheetTables();return}
  const bt=e.target.closest("[data-tp]");if(!bt)return;const p=bt.dataset.tp.split(",").map(Number),on=p.every(i=>sheetPick.includes(i));
  const nx=on?sheetPick.filter(i=>!p.includes(i)):sheetPick.concat(p);if(!nx.length){toast("Pick at least one table");return}
  if(!on&&!mixOk(nx)){toast("Round and square tables can't be joined");return}
  sheetPick=nx;setXc(0);needChairs();sheetTables();sheetHead();updateCount();sizeNote()});
const sheetHead=()=>{$("shTitle").innerHTML=esc(gnameLong(sheetTb()))+`<span class="chip">${seatsOf(sheetTb())+xcN()} people</span>`};
function openSheet(id,slot,opt){
  const g=groupFor(id);sheetGroup=g;render();
  const L=leadOf(g),cur=state.bookings[L];
  sheetSlot=slot||null;if(String(sheetSlot).startsWith("q:")&&!bkRef(state,sheetSlot))sheetSlot=null;if(sheetSlot==="first"&&!cur)sheetSlot=null;
  const later=String(sheetSlot).startsWith("q:"),b=later?bkRef(state,sheetSlot):sheetSlot?null:cur;
  sheetMore=false;sheetPick=later?tablesOf(state,b).slice():sheetSlot==="first"?g.slice():sheetSlot==="add"?(opt&&opt.w||g).slice():null;
  setXc(b&&b.xc||0);
  const day0=tableDay(state,g);
  $("shSub").textContent=later?"Later booking on this table":sheetSlot==="add"?(day0.length?"Another booking, at a different time":"New booking"):sheetSlot==="first"?`Walk-in before the ${cur.time||"next"} booking`:b?(webBk(b)?"Booked online (website)":"Booked"):(g.length>1?`${g.length} tables joined`:"Free");
  const nowT=(()=>{const d=new Date();let h=d.getHours(),m=d.getMinutes()<30?"30":"00";if(m==="00")h++;return String(Math.min(22,Math.max(12,h))).padStart(2,"0")+":"+m})();
  const day=day0;
  // the next sitting is 2 hours after the last one on those tables; on a joined table the first of its tables that's free then is picked
  const nextT=w=>{const ts=allBk(state).filter(x=>x.g.some(i=>w.includes(i))).map(x=>tMin(x.b.time)).filter(x=>x!=null);if(!ts.length)return "19:30";return hm2(Math.min(Math.ceil((Math.max(...ts)+GAP2())/30)*30,22*60))};
  let afterT=opt&&opt.t||nextT(g);
  if(sheetSlot==="add"&&!(opt&&opt.w)&&joinedUp(g)){const c=piecesOf(g.filter(i=>!isSpare(i))).map(p=>({p,t:nextT(p)})).sort((a,b)=>a.t<b.t?-1:a.t>b.t?1:0)[0];sheetPick=c.p;afterT=c.t}
  sheetHead();const cap=seatsOf(sheetTb())+xcN();
  $("fTime").value=b?b.time:sheetSlot==="add"?afterT:(dateKey===todayKey()?nowT:"19:30");$("fNotes").value=b?b.notes:"";
  // every booking on this table today, so staff can see the turns and add the next one
  const myRef=later?sheetSlot:sheetSlot?"":"b:"+L;
  $("shDay").innerHTML=day.length?`<div class="tday"><div class="tdh"><b>This table today</b><small>kept ${turnTxt(turnMins())} per booking</small></div><div class="tdl">`+
    day.map(x=>{const n=(x.b.guests[0]&&x.b.guests[0].name)||"Guest";const tag=x.now?(seatedNow(state,g)?"seated now":"due first"):"later";
      return `<button type="button" class="tdc${x.ref===myRef?" on":""}" data-slot="${x.now?"":x.ref}"><b>${esc(x.b.time||"—")}</b><span>${esc(n)} · ${partyOf(x.b)}</span>${joinedUp(g)||x.b.tb&&!sameSet(x.b.tb,g)?`<span>${esc(gname(x.now?g:tablesOf(state,x.b)))}</span>`:""}<i>${tag}</i></button>`}).join("")+
    (sheetSlot==="add"?`<button type="button" class="tdc on add"><b>${esc($("fTime").value)}</b><span>New booking</span><i>adding</i></button>`:sheetSlot==="first"?"":`<button type="button" class="tdc add" data-slot="add"><b>＋</b><span>${joinedUp(g)?"Book one of these tables later":"Add a later booking"}</span></button>`)+`</div></div>`:"";
  $("fSize").innerHTML=sizeOpts(partyOf(b));
  $("fSize").value=String(b?Math.max(1,partyOf(b)):Math.min(seatsOf(sheetTb()),2));
  $("shWalk").style.display=!b&&sheetSlot!=="add"?"":"none";$("shOrder").style.display=b&&(!later||dateKey>=todayKey())?"":"none";$("shOrder").textContent=later||dateKey>todayKey()?(b&&b.pre?`📋 Pre-order (${preCount(b.pre)} dishes)`:"📋 Pre-order food"):"🍽 Order";$("shSave").style.display=sheetSlot==="first"?"none":"";
  $("fEmail").value=b?b.email:"";setSeg(b?b.status:"pending");$("shMail").style.display=b?"":"none";
  const guests=b?b.guests:[];const rows=Math.max(cap,guests.length);
  let h="";for(let i=0;i<rows;i++){const gu=guests[i]||{name:"",phone:""};
    h+=`<div class="guest${i===0?" lead":""}${i>=cap?" over":""}"><div class="i">${i+1}</div>
      <input class="gn" placeholder="${i===0?"Lead guest name":"Guest name"}" maxlength="60" value="${esc(gu.name)}">
      <input class="gp" type="tel" inputmode="tel" placeholder="Phone" maxlength="30" value="${esc(gu.phone)}"></div>`}
  $("guestList").innerHTML=h;
  sheetTables();sizeNote();
  $("shMove").style.display=b&&(later||!activeFor(g).length)?"":"none";$("shSplit").style.display=g.length>1&&!sheetSlot?"":"none";$("shJoin").style.display=T[g[0]].join&&!sheetSlot?"":"none";
  showReg("shReg",(guests[0]||{}).phone,b&&b.email);showRef(b);showDep(b);
  $("shClear").style.display=later||(b&&!b.walkin&&!activeFor(g).length)?"":"none";$("shNoShow").style.display=!later&&b&&!b.walkin&&!activeFor(g).length?"":"none";$("shWalkOut").style.display=!later&&b&&b.walkin&&!activeFor(g).length?"":"none";
  updateCount();
  $("sheetOv").classList.add("show");
}
// extra chairs: more guests than the table seats just pulls up more chairs (as many as needed); ＋/− to change by hand
const xcN=()=>+$("fXc").dataset.v||0;
// the booking's reference in the sheet, with a button to text it and the app link (needs texts set up on the order service)
const sheetSlotRef=()=>{if(!sheetGroup)return "";const L=leadOf(groupFor(sheetGroup[0]));return String(sheetSlot).startsWith("q:")?sheetSlot:sheetSlot?"":"b:"+L};
// Pre-ordering by booking reference is switched off for customers until the app is on the App Store with card payments (owner, 12 Dec 2026). true = back on.
const PRE_PUBLIC=false;
function showRef(b){const el=$("shRef");if(!el)return;
  if(b&&b.walkin){el.innerHTML="";return}
  // pre-ordering isn't offered to customers yet (until the app is on the App Store taking card payments): just the reference
  if(!PRE_PUBLIC){el.innerHTML=b&&okRef(b.ref)?`<div class="note bkref"><span>Booking reference <b style="font-size:1.25em;letter-spacing:2px">${esc(b.ref)}</b>${b.app?" · booked in the app":""}${b.pre&&b.pre.by==="App"?"<br><small>They pre-ordered in the app.</small>":""}</span></div>`:"";return}
  if(!b){el.innerHTML=`<div class="note bkref"><small>📲 Tap Save and the booking gets a reference to read out: with it they can pre-order food in the Trattoria 57 app.</small></div>`;return}
  const ph=(b.guests&&b.guests[0]&&b.guests[0].phone)||"";
  el.innerHTML=okRef(b.ref)?`<div class="note bkref"><span>📲 Booking reference <b style="font-size:1.25em;letter-spacing:2px">${esc(b.ref)}</b>${b.app?" · booked in the app":""}<br><small>${b.pre&&b.pre.by==="App"?"They pre-ordered in the app.":"Read it out: in the Trattoria 57 app they tap Book → Pre-order food and type it in."}</small></span>${ph&&!b.app?`<button type="button" class="btn sec" data-reftxt="${esc(b.ref)}">📲 Text the app link</button>`:""}</div>`:
    `<div class="note bkref"><small>📲 A booking reference for the app is made when you tap Save.</small></div>`}
$("shRef").addEventListener("click",async e=>{const t=e.target.closest("[data-reftxt]");if(!t||t.disabled)return;t.disabled=true;t.textContent="Sending…";
  try{const r=await fetch(WEB_FN,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({a:"bksms",ref:t.dataset.reftxt})}),j=await r.json().catch(()=>null);
    if(j&&j.ok){t.textContent="✓ Texted "+(j.to||"");toast("📲 Text sent: booking reference and the app link")}else{t.textContent="📲 Text the app link";t.disabled=false;toast((j&&j.msg)||"The text didn't go — read the reference out instead",5000)}}
  catch(_){t.textContent="📲 Text the app link";t.disabled=false;toast("No connection — read the reference out instead")}});
// the booking being looked at in the sheet (saved bookings only)
function sheetBk(){if(!sheetGroup)return null;const r=sheetSlotRef();return r?bkRef(state,r):null}
const depTxt=d=>`${money(d.a)} by ${DEP_M[d.m]||d.m}${d.at?" · "+new Date(d.at).toLocaleDateString("en-GB",{day:"numeric",month:"short"}):""}${d.who?" · "+d.who:""}`;
function showDep(b){const el=$("shDepNote"),bt=$("shDep");if(!el)return;
  const ok=!!(b&&!b.walkin);bt.style.display=ok?"":"none";bt.textContent=b&&b.dep?"💷 Deposit "+money(b.dep.a):"💷 Deposit";
  el.innerHTML=ok&&b.dep?`<div class="note depnote"><span>💷 <b>Deposit paid ${esc(depTxt(b.dep))}</b><br><small>It comes off their bill on the night.</small></span></div>`:""}
let depSel={m:"card"};
function openDep(){
  if(readOnly){toast("View only");return}
  const b=sheetBk();if(!b){toast("Save the booking first, then add the deposit");return}
  const who=(b.guests[0]&&b.guests[0].name)||"this booking",size=partyOf(b),d=b.dep;depSel={m:d?d.m:"card"};
  ask(`💷 Deposit · ${who}`,`Party of ${size}${b.time?" at "+b.time:""}. Type what they paid: it comes off their bill on the night.`,()=>{
    const v=Math.round(parseFloat(String($("depAmt").value||"").replace(/[£,\s]/g,""))*100)/100;
    const b2=sheetBk();if(!b2){toast("That booking was changed on another tablet");return}
    if(!(v>0)){if(b2.dep){delete b2.dep;save();showDep(b2);toast("Deposit taken off the booking")}return}
    if(v>5000){toast("That deposit looks too big");return}
    b2.dep={a:v,m:depSel.m,at:Date.now(),who:waiter?waiter.name:""};save();showDep(b2);
    toast(`💷 Deposit ${money(v)} (${DEP_M[depSel.m]}) saved on ${who}'s booking`,3500)});
  $("confYes").textContent="Save deposit";
  const per=[5,10,20].map(x=>`<button type="button" data-depq="${x*size}">£${x} a head<small>${money(x*size)}</small></button>`).join("");
  $("confTip").innerHTML=`<div class="gl-title"><span>Amount paid</span></div>
    <div class="tipother" style="display:flex"><b>£</b><input id="depAmt" type="text" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${d?d.a.toFixed(2):""}"></div>
    <div class="tiprow" style="margin-top:8px">${per}</div>
    <div class="gl-title" style="margin-top:12px"><span>Paid by</span></div>
    <div class="tiprow">${Object.entries(DEP_M).map(([k,l])=>`<button type="button" data-depm="${k}" class="${depSel.m===k?"on":""}">${k==="card"?"💳 Card":k==="cash"?"💵 Cash":"🏦 Bank transfer"}</button>`).join("")}</div>
    ${d?`<div style="margin-top:12px"><button type="button" class="btn dng" data-depdel="1" style="width:100%">Remove the deposit</button></div>`:""}`;
  setTimeout(()=>{const f=$("depAmt");if(f&&!d)f.focus()},50)}
$("shDep").onclick=openDep;
$("confTip").addEventListener("click",e=>{
  const q=e.target.closest("[data-depq]");if(q){$("depAmt").value=(+q.dataset.depq).toFixed(2);return}
  const m=e.target.closest("[data-depm]");if(m){depSel.m=m.dataset.depm;$("confTip").querySelectorAll("[data-depm]").forEach(x=>x.classList.toggle("on",x===m));return}
  if(e.target.closest("[data-depdel]")){$("depAmt").value="";askAt=0;$("confYes").click()}});
function setXc(n){n=Math.max(0,Math.min(60,n|0));$("fXc").dataset.v=n;$("fXc").textContent=n}
function needChairs(){if(!sheetGroup)return;const base=seatsOf(sheetTb()),size=+$("fSize").value||0,
  named=[...document.querySelectorAll("#guestList .gn")].filter(i=>i.value.trim()).length,need=Math.max(size,named)-base;if(need>xcN())setXc(need)}
function sizeNote(){
  if(!sheetGroup)return;const base=seatsOf(sheetTb()),xc=xcN(),cap=base+xc,size=+$("fSize").value||0;
  const named=[...document.querySelectorAll("#guestList .gn")].filter(i=>i.value.trim()).length;
  $("shTitle").querySelector(".chip")&&($("shTitle").querySelector(".chip").textContent=cap+" people");
  $("shNote").innerHTML=size>cap||named>cap?`<div class="note">${Math.max(size,named)} guests but ${esc(gname(sheetGroup))} seats ${cap}. Tap ＋ on Extra chairs, or 🔗 Join / extra table below.</div>`:
    xc?`<div class="note">🪑 ${esc(gname(sheetGroup))} seats ${base} + ${xc} extra chair${xc>1?"s":""} = ${cap}.</div>`:"";
  updateCount();
}
$("fSize").addEventListener("change",()=>{needChairs();sizeNote()});
$("xcPlus").onclick=()=>{setXc(xcN()+1);sizeNote()};
$("xcMinus").onclick=()=>{setXc(xcN()-1);sizeNote()};
function setSeg(v){$("fStatus").querySelectorAll("button").forEach(x=>x.classList.toggle("on",x.dataset.v===v));$("fStatus").dataset.v=v}
$("fStatus").addEventListener("click",e=>{const bt=e.target.closest("button");if(bt)setSeg(bt.dataset.v)});
function updateCount(){
  if(!sheetGroup)return;const n=[...document.querySelectorAll("#guestList .gn")].filter(i=>i.value.trim()).length;
  $("shCount").textContent=`${n} / ${seatsOf(sheetTb())+xcN()}`;
}
$("guestList").addEventListener("input",e=>{needChairs();updateCount();sizeNote();if(e.target.matches(".guest.lead .gp"))showReg("shReg",e.target.value,$("fEmail").value)});
function closeSheet(){$("sheetOv").classList.remove("show");sheetGroup=null;sheetSlot=null;sheetPick=null;render();applySnapshotLater()}
$("fTime").addEventListener("change",()=>{const c=document.querySelector("#shDay .tdc.add.on b");if(c)c.textContent=$("fTime").value;sheetTables()});
$("shDay").addEventListener("click",e=>{const c=e.target.closest(".tdc[data-slot]");if(!c||!sheetGroup)return;const id=sheetGroup[0];openSheet(id,c.dataset.slot||null)});
// find a booking again after a save (turnTables may have moved it on or off the table)
function refOf(st,b){const n=(b.guests[0]&&b.guests[0].name)||"";const x=allBk(st).find(y=>y.b.time===b.time&&((y.b.guests[0]&&y.b.guests[0].name)||"")===n&&y.b.size===b.size);return x?x.ref:null}
$("shClose").onclick=closeSheet;
$("sheetOv").addEventListener("pointerdown",e=>{if(e.target===$("sheetOv"))closeSheet()});
$("shSave").onclick=()=>{
  if(readOnly){toast("View only — you can't save bookings");return}
  const rows=[...document.querySelectorAll("#guestList .guest")].map(r=>({name:r.querySelector(".gn").value.trim(),phone:r.querySelector(".gp").value.trim()}));
  while(rows.length&&!rows[rows.length-1].name&&!rows[rows.length-1].phone)rows.pop();
  if(!rows.some(r=>r.name)){toast("Add the lead guest's name (or tap Walk-in)");$("guestList").querySelector(".gn").focus();return}
  const em=$("fEmail").value.trim();
  if(em&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){toast("That email doesn't look right");return}
  const g=groupFor(sheetGroup[0]),L=leadOf(g),slot=sheetSlot,later=String(slot).startsWith("q:"),w=slot?sheetTb().slice():g;
  const old=later?bkRef(state,slot):slot?null:state.bookings[L];
  const isNew=!old;
  const nb={time:$("fTime").value,notes:$("fNotes").value.trim(),guests:rows,email:em,status:$("fStatus").dataset.v||"pending",size:+$("fSize").value||0,xc:xcN(),walkin:old?old.walkin:false,
    sentOwner:old?old.sentOwner:0,sentCustomer:old&&old.email===em?old.sentCustomer:0,reminded:old?old.reminded||0:0};
  if(old){if(old.pre)nb.pre=old.pre;if(old.dep)nb.dep=old.dep;if(webBk(old))nb.web=true;   // online stays online (owner, 14 Dec): older website bookings were only known by "Website" in the notes, so editing the notes lost it
  if(old.app)nb.app=true;if(okRef(old.ref))nb.ref=old.ref}
  const go=()=>{
    if(later){if(!state.later[slot.slice(2)]){toast("That booking was changed on another tablet");closeSheet();return}state.later[slot.slice(2)]=Object.assign(nb,{table:leadOf(w),tb:w,id:slot.slice(2)})}
    else if(slot==="add")placeBooking(state,L,nb,w);
    else state.bookings[L]=nb;
    if(isNew)pendBk(L,nb,slot==="add"?w:null);save();toast(slot==="add"?`Booked ${rows[0].name} · ${nb.time} · ${gname(w)}`:"Booking saved");closeSheet();
    if(!okRef(nb.ref))giveRef(dateKey,nb).then(()=>{if(okRef(nb.ref)&&isNew)toast(`📲 Booking reference ${nb.ref} — read it out: they can pre-order food in the Trattoria 57 app`,7000)});
    const ref=refOf(state,nb),b2=ref&&bkRef(state,ref);
    /* booking emails are automatic now (Dec 2026): the old write-it-yourself panel no longer opens */};
  const cl=clashesAt(state,w,nb.time,later?slot:slot?"":"b:"+L);
  if(cl.length)ask(`Too close to another booking`,`${gname(w)} also has ${clashTxt(cl)}. Each booking keeps the table ${turnTxt(turnMins())}. Save anyway?`,go);else go();
};
$("shWalk").onclick=()=>{
  if(readOnly){toast("View only");return}
  let g=groupFor(sheetGroup[0]),L=leadOf(g);
  const rows=[...document.querySelectorAll("#guestList .guest")].map(r=>({name:r.querySelector(".gn").value.trim(),phone:r.querySelector(".gp").value.trim()})).filter(x=>x.name||x.phone);
  if(!rows.length||!rows[0].name)rows.unshift({name:"Walk-in",phone:rows[0]?rows[0].phone:""});
  const d=new Date();
  if(sheetSlot==="first"&&state.bookings[L]){const cur=state.bookings[L],id=newLaterId();state.later[id]=Object.assign({},cur,{table:L,tb:g.slice(),id});
    // the walk-in only needs some of the joined tables: the rest stay free until the party booked on them arrives
    const w=sheetTb().slice();if(w.length&&!sameSet(w,g)){delete state.bookings[L];const left=g.filter(i=>!w.includes(i));
      state.groups=state.groups.filter(x=>!sameSet(x,g)).concat(w.length>1?[w]:[],PAIRS.filter(p=>p.ids.every(i=>left.includes(i))).map(p=>p.ids.slice()));state.tables=layoutFrom(state.groups).tables;g=w;L=leadOf(w)}}
  state.bookings[L]={time:String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0"),notes:$("fNotes").value.trim(),guests:rows.slice(0,1).concat(rows.slice(1).filter(x=>x.name)),
    email:"",status:"confirmed",size:+$("fSize").value||2,xc:xcN(),walkin:true,sentOwner:0,sentCustomer:0};
  pendBk(L,state.bookings[L]);save();closeSheet();
  {const nx=laterFor(state,g)[0];toast(`${gname(g)} seated · ${+$("fSize").value||2} guests`+(nx?` · next booking ${nx.time} (${(nx.guests[0]&&nx.guests[0].name)||"guest"})`:""),nx?5000:2200)}
  openOrder(L);
};
