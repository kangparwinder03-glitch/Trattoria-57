// ---------- sheet ----------
const TIMES=[];for(let h=12;h<=22;h++)for(const m of ["00","30"])TIMES.push(String(h).padStart(2,"0")+":"+m);
$("fTime").innerHTML=`<option value="">—</option>`+TIMES.map(t=>`<option>${t}</option>`).join("");
function groupFor(id){return groupsOf(state.tables).find(g=>g.includes(id))}
// ---- table turns: one table can hold several bookings in a day (e.g. 17:00 then 19:00) ----
// state.bookings[lead] is the party on (or due at) the table now; the rest wait in state.later and move up when the table frees.
const tMin=t=>{const m=/^(\d\d):(\d\d)$/.exec(t||"");return m?+m[1]*60+ +m[2]:null};
const turnMins=()=>settings.turn||120;
const turnTxt=m=>Math.floor(m/60)+"h"+(m%60?String(m%60).padStart(2,"0"):"");
function laterFor(st,g){return Object.values(st.later||{}).filter(b=>g.includes(b.table)).sort((a,c)=>(a.time||"").localeCompare(c.time||""))}
const newLaterId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const bareBk=b=>{const x=Object.assign({},b);delete x.table;delete x.id;return cleanBooking(x)};
function tableDay(st,g){const L=leadOf(g),b=st.bookings[L],out=[];if(b)out.push({ref:"b:"+L,b,now:true});laterFor(st,g).forEach(x=>out.push({ref:"q:"+x.id,b:x}));return out}
function bkRef(st,ref){ref=String(ref||"");const id=ref.slice(2);return ref.startsWith("b:")?st.bookings[id]||null:ref.startsWith("q:")?(st.later||{})[id]||null:null}
function allBk(st){const units=unitsOf(st.groups),out=[];
  for(const L in st.bookings){const g=units.find(u=>u.includes(+L))||[+L];out.push({ref:"b:"+L,L:+L,b:st.bookings[L],g})}
  for(const id in st.later||{}){const b=st.later[id],g=units.find(u=>u.includes(b.table))||[b.table];out.push({ref:"q:"+id,L:leadOf(g),b,g,later:true})}
  return out.sort((a,c)=>(a.b.time||"").localeCompare(c.b.time||"")||(a.later?1:0)-(c.later?1:0))}
// other bookings on the same table less than one sitting (Settings: 2 hours unless changed) away from `time`
function clashesAt(st,g,time,skipRef){const t=tMin(time);if(t==null)return [];
  return tableDay(st,g).filter(x=>x.ref!==skipRef&&x.b.status!=="noshow"&&x.b.status!=="cancelled").filter(x=>{const u=tMin(x.b.time);return u!=null&&Math.abs(u-t)<turnMins()})}
const clashTxt=list=>list.map(x=>`${x.b.time} ${(x.b.guests[0]&&x.b.guests[0].name)||"booking"} (${partyOf(x.b)})`).join(", ");
const seatedNow=(st,g)=>{const b=st.bookings[leadOf(g)];return !!(b&&b.walkin)||(st===state&&activeFor(g).length>0)};
// put a booking on a table: straight on if it's empty; ahead of the party there if they haven't sat down and the new one is earlier; otherwise next in line
function placeBooking(st,L,b){st.later=st.later||{};const g=unitsOf(st.groups).find(u=>u.includes(L))||[L],lead=leadOf(g),cur=st.bookings[lead];
  if(!cur){st.bookings[lead]=b;return "b:"+lead}
  const id=newLaterId();
  if(!seatedNow(st,g)&&tMin(b.time)!=null&&tMin(cur.time)!=null&&tMin(b.time)<tMin(cur.time)){st.later[id]=Object.assign({},cur,{table:lead,id});st.bookings[lead]=b;return "b:"+lead}
  st.later[id]=Object.assign({},b,{table:lead,id});return "q:"+id}
// bookings and walk-ins this tablet just put on a table, checked against every cloud copy for 15 seconds: if another tablet wrote
// the same table in the same second and ours was overwritten, it goes back on (walk-in in front of a booking not yet seated, else next in line)
const bkPend=[];
const pendBk=(L,b)=>bkPend.push({L:+L,b:JSON.parse(JSON.stringify(b)),at:Date.now(),k:dateKey});
const dropPend=L=>{for(let i=bkPend.length-1;i>=0;i--)if(bkPend[i].L===+L)bkPend.splice(i,1)};
const sameBk=(x,y)=>!!(x&&y)&&x.time===y.time&&!!x.walkin===!!y.walkin&&(+x.size||0)===(+y.size||0)&&((x.guests[0]||{}).name||"")===((y.guests[0]||{}).name||"");
function checkBkPend(){const now=Date.now();let fixed=0;
  for(let i=bkPend.length-1;i>=0;i--){const p=bkPend[i];if(p.k!==dateKey||now-p.at>15000){bkPend.splice(i,1);continue}
    const g=groupFor(p.L);if(!g)continue;const L=leadOf(g);
    if(allBk(state).some(x=>sameBk(x.b,p.b))||(state.done||[]).some(d=>sameBk(d,p.b)&&(+d.paidAt||0)>=p.at&&d.label===gname(g)))continue;   // still there (or moved / finished since, on this table)
    const cur=state.bookings[L],b=JSON.parse(JSON.stringify(p.b));
    if(p.b.walkin&&cur&&!seatedNow(state,g)){const id=newLaterId();state.later=state.later||{};state.later[id]=Object.assign({},cur,{table:L,id});state.bookings[L]=b}
    else placeBooking(state,L,b);
    fixed++;toast(`⚠ ${gname(g)} was changed on another device at the same moment — both are kept, check the table`,6000)}
  return fixed}
// when a table frees (paid, no-show, cancelled, moved) its next booking moves up; an earlier booking goes ahead of one not yet seated.
// Same answer on every tablet (it reuses the later booking's id), so two tablets doing it at once don't make copies.
function turnTables(st){if(!st.later)st.later={};let ch=false;
  for(const g of unitsOf(st.groups)){const L=leadOf(g),q=laterFor(st,g);if(!q.length)continue;const cur=st.bookings[L],n=q[0];
    if(!cur){if(st===state&&activeFor(g).length)continue;delete st.later[n.id];st.bookings[L]=bareBk(n);ch=true;continue}
    if(!seatedNow(st,g)&&tMin(n.time)!=null&&tMin(cur.time)!=null&&tMin(n.time)<tMin(cur.time)){st.later[n.id]=Object.assign(clone(cur),{table:L,id:n.id});st.bookings[L]=bareBk(n);ch=true}}
  return ch}
// sheetSlot: null = the booking on the table now · "q:<id>" = one of its later bookings · "add" = a new later booking · "first" = seat a walk-in ahead of the booking due
let sheetSlot=null;
function openSheet(id,slot){
  const g=groupFor(id);sheetGroup=g;render();
  const L=leadOf(g),cur=state.bookings[L],cap=seatsOf(g);
  sheetSlot=slot||null;if(String(sheetSlot).startsWith("q:")&&!bkRef(state,sheetSlot))sheetSlot=null;if(sheetSlot==="first"&&!cur)sheetSlot=null;
  const later=String(sheetSlot).startsWith("q:"),b=later?bkRef(state,sheetSlot):sheetSlot?null:cur;
  const ids=g.slice().sort((a,b)=>a-b);
  $("shTitle").innerHTML=esc(gnameLong(g))+`<span class="chip">${cap} people</span>`;
  $("shSub").textContent=later?"Later booking on this table":sheetSlot==="add"?"Another booking on this table, later on":sheetSlot==="first"?`Walk-in before the ${cur.time||"next"} booking`:b?"Booked":(g.length>1?`${g.length} tables joined`:"Free");
  const nowT=(()=>{const d=new Date();let h=d.getHours(),m=d.getMinutes()<30?"30":"00";if(m==="00")h++;return String(Math.min(22,Math.max(12,h))).padStart(2,"0")+":"+m})();
  const day=tableDay(state,g);
  const afterT=(()=>{const ts=day.map(x=>tMin(x.b.time)).filter(x=>x!=null);if(!ts.length)return "19:30";let m=Math.ceil((Math.max(...ts)+turnMins())/30)*30;m=Math.min(m,22*60);return String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0")})();
  $("fTime").value=b?b.time:sheetSlot==="add"?afterT:(dateKey===todayKey()?nowT:"19:30");$("fNotes").value=b?b.notes:"";
  // every booking on this table today, so staff can see the turns and add the next one
  const myRef=later?sheetSlot:sheetSlot?"":"b:"+L;
  $("shDay").innerHTML=day.length?`<div class="tday"><div class="tdh"><b>This table today</b><small>kept ${turnTxt(turnMins())} per booking</small></div><div class="tdl">`+
    day.map(x=>{const n=(x.b.guests[0]&&x.b.guests[0].name)||"Guest";const tag=x.now?(seatedNow(state,g)?"seated now":"due first"):"later";
      return `<button type="button" class="tdc${x.ref===myRef?" on":""}" data-slot="${x.now?"":x.ref}"><b>${esc(x.b.time||"—")}</b><span>${esc(n)} · ${partyOf(x.b)}</span><i>${tag}</i></button>`}).join("")+
    (sheetSlot==="add"?`<button type="button" class="tdc on add"><b>${esc($("fTime").value)}</b><span>New booking</span><i>adding</i></button>`:sheetSlot==="first"?"":`<button type="button" class="tdc add" data-slot="add"><b>＋</b><span>Add a later booking</span></button>`)+`</div></div>`:"";
  $("fSize").innerHTML=sizeOpts(partyOf(b));
  $("fSize").value=String(b?Math.max(1,partyOf(b)):Math.min(cap,2));
  $("shWalk").style.display=!b&&sheetSlot!=="add"?"":"none";$("shOrder").style.display=b&&!later?"":"none";$("shOrder").textContent=dateKey>todayKey()?(b&&b.pre?`📋 Pre-order (${preCount(b.pre)} dishes)`:"📋 Pre-order food"):"🍽 Order";$("shSave").style.display=sheetSlot==="first"?"none":"";
  $("fEmail").value=b?b.email:"";setSeg(b?b.status:"pending");$("shMail").style.display=b?"":"none";
  const guests=b?b.guests:[];const rows=Math.max(cap,guests.length);
  let h="";for(let i=0;i<rows;i++){const gu=guests[i]||{name:"",phone:""};
    h+=`<div class="guest${i===0?" lead":""}${i>=cap?" over":""}"><div class="i">${i+1}</div>
      <input class="gn" placeholder="${i===0?"Lead guest name":"Guest name"}" maxlength="60" value="${esc(gu.name)}">
      <input class="gp" type="tel" inputmode="tel" placeholder="Phone" maxlength="30" value="${esc(gu.phone)}"></div>`}
  $("guestList").innerHTML=h;
  sizeNote();
  $("shSplit").style.display=g.length>1&&!sheetSlot?"":"none";$("shJoin").style.display=T[g[0]].join&&!sheetSlot?"":"none";
  showReg("shReg",(guests[0]||{}).phone,b&&b.email);
  $("shClear").style.display=later||(b&&!b.walkin&&!activeFor(g).length)?"":"none";$("shNoShow").style.display=!later&&b&&!b.walkin&&!activeFor(g).length?"":"none";$("shWalkOut").style.display=!later&&b&&b.walkin&&!activeFor(g).length?"":"none";
  updateCount();
  $("sheetOv").classList.add("show");
}
// warn when the party is bigger than the seats (big parties: join tables on the floor plan first)
function sizeNote(){
  if(!sheetGroup)return;const cap=seatsOf(sheetGroup),size=+$("fSize").value||0;
  const named=[...document.querySelectorAll("#guestList .gn")].filter(i=>i.value.trim()).length;
  $("shNote").innerHTML=size>cap?`<div class="note">Party of ${size} but ${esc(gname(sheetGroup))} seats ${cap}. Tap 🔗 Join a table below to add more tables, or pick a bigger table.</div>`:
    named>cap?`<div class="note">More guests than seats — join another table or remove some names.</div>`:"";
}
$("fSize").addEventListener("change",sizeNote);
function setSeg(v){$("fStatus").querySelectorAll("button").forEach(x=>x.classList.toggle("on",x.dataset.v===v));$("fStatus").dataset.v=v}
$("fStatus").addEventListener("click",e=>{const bt=e.target.closest("button");if(bt)setSeg(bt.dataset.v)});
function updateCount(){
  if(!sheetGroup)return;const n=[...document.querySelectorAll("#guestList .gn")].filter(i=>i.value.trim()).length;
  $("shCount").textContent=`${n} / ${seatsOf(sheetGroup)}`;
}
$("guestList").addEventListener("input",e=>{updateCount();sizeNote();if(e.target.matches(".guest.lead .gp"))showReg("shReg",e.target.value,$("fEmail").value)});
function closeSheet(){$("sheetOv").classList.remove("show");sheetGroup=null;sheetSlot=null;render();applySnapshotLater()}
$("fTime").addEventListener("change",()=>{const c=document.querySelector("#shDay .tdc.add.on b");if(c)c.textContent=$("fTime").value});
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
  const g=groupFor(sheetGroup[0]),L=leadOf(g),slot=sheetSlot,later=String(slot).startsWith("q:");
  const old=later?bkRef(state,slot):slot?null:state.bookings[L];
  const isNew=!old;
  const nb={time:$("fTime").value,notes:$("fNotes").value.trim(),guests:rows,email:em,status:$("fStatus").dataset.v||"pending",size:+$("fSize").value||0,walkin:old?old.walkin:false,
    sentOwner:old?old.sentOwner:0,sentCustomer:old&&old.email===em?old.sentCustomer:0,reminded:old?old.reminded||0:0};
  const go=()=>{
    if(later){if(!state.later[slot.slice(2)]){toast("That booking was changed on another tablet");closeSheet();return}state.later[slot.slice(2)]=Object.assign(nb,{table:old.table,id:slot.slice(2)})}
    else if(slot==="add")placeBooking(state,L,nb);
    else state.bookings[L]=nb;
    if(isNew)pendBk(L,nb);save();toast(slot==="add"?`Booked ${rows[0].name} · ${nb.time} · ${gname(g)}`:"Booking saved");closeSheet();
    const ref=refOf(state,nb),b2=ref&&bkRef(state,ref);
    if(settings.auto&&b2&&(isNew||!b2.sentOwner))openMail(ref)};
  const cl=clashesAt(state,g,nb.time,later?slot:slot?"":"b:"+L);
  if(cl.length)ask(`Too close to another booking`,`${gname(g)} also has ${clashTxt(cl)}. Each booking keeps the table ${turnTxt(turnMins())}. Save anyway?`,go);else go();
};
$("shWalk").onclick=()=>{
  if(readOnly){toast("View only");return}
  const g=groupFor(sheetGroup[0]),L=leadOf(g);
  const rows=[...document.querySelectorAll("#guestList .guest")].map(r=>({name:r.querySelector(".gn").value.trim(),phone:r.querySelector(".gp").value.trim()})).filter(x=>x.name||x.phone);
  if(!rows.length||!rows[0].name)rows.unshift({name:"Walk-in",phone:rows[0]?rows[0].phone:""});
  const d=new Date();
  if(sheetSlot==="first"&&state.bookings[L]){const cur=state.bookings[L],id=newLaterId();state.later[id]=Object.assign({},cur,{table:L,id})}
  state.bookings[L]={time:String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0"),notes:$("fNotes").value.trim(),guests:rows.slice(0,1).concat(rows.slice(1).filter(x=>x.name)),
    email:"",status:"confirmed",size:+$("fSize").value||2,walkin:true,sentOwner:0,sentCustomer:0};
  pendBk(L,state.bookings[L]);save();closeSheet();
  {const nx=laterFor(state,g)[0];toast(`${gname(g)} seated · ${+$("fSize").value||2} guests`+(nx?` · next booking ${nx.time} (${(nx.guests[0]&&nx.guests[0].name)||"guest"})`:""),nx?5000:2200)}
  openOrder(L);
};
// a party has gone: joined tables go back to how they normally stand (Table 1, 10 and 11 stay as their pairs)
function unjoinAfter(g){if(!g||g.length<2||activeFor(g).length)return;
  const keep=DEFAULT_GROUPS().filter(d=>d.every(i=>g.includes(i)));
  const ng=state.groups.filter(x=>!x.some(i=>g.includes(i))).concat(keep);
  if(JSON.stringify(ng)!==JSON.stringify(state.groups))commit(ng,new Set(g),true)}
function endBooking(L,kind){
  const bk=state.bookings[L];if(!bk)return;const g=groupFor(L);
  state.done=(state.done||[]).concat([Object.assign({},bk,{status:kind,label:gname(g),paidAt:Date.now()})]).slice(-300);
  delete state.bookings[L];delete carts[L];delete cartOwner[L];dropPend(L);save();unjoinAfter(g);render();
  toast(kind==="noshow"?`${gname(g)} marked no-show · table free`:kind==="walkout"?`🚶 ${gname(g)} walked out · table free`:`Booking cancelled · ${gname(g)} free`);
}
function askEnd(L,kind){
  if(readOnly){toast("View only");return}
  const bk=state.bookings[L];if(!bk)return;const who=(bk.guests[0]&&bk.guests[0].name)||"this booking";
  if(activeFor(groupFor(L)).length){toast("This table still has orders — take payment, or delete the orders (manager) first",4500);return}
  if(kind==="cancelled"&&bk.walkin)kind="walkout";
  ask(kind==="noshow"?`${who} didn't turn up?`:kind==="walkout"?`${gname(groupFor(L))} walked out?`:`Cancel ${who}'s booking?`,
      kind==="noshow"?"Marks it as a no-show and frees the table. It's kept in the day report.":kind==="walkout"?"They sat down but left without ordering. The table goes back to free and it's counted as a walk-out in the day report.":"Frees the table. The booking is kept in the records as cancelled.",
      ()=>{if($("ordOv").classList.contains("show"))closeOrder();if($("sheetOv").classList.contains("show"))closeSheet();endBooking(L,kind)});
}
$("oStrip").addEventListener("click",e=>{if(e.target.closest("[data-wf]")&&ord&&!ord.pickup){const L=leadOf(curGroup());closeOrder();openSheet(L,"first");return}const b=e.target.closest("[data-end]");if(!b||!ord)return;askEnd(leadOf(curGroup()),b.dataset.end)});
$("shNoShow").onclick=()=>{askEnd(leadOf(groupFor(sheetGroup[0])),"noshow")};
$("shWalkOut").onclick=()=>{askEnd(leadOf(groupFor(sheetGroup[0])),"walkout")};
$("shClear").onclick=()=>{const slot=sheetSlot;
  if(String(slot).startsWith("q:")){if(readOnly){toast("View only");return}const id=slot.slice(2),b=state.later[id];if(!b)return;const who=(b.guests[0]&&b.guests[0].name)||"this booking";
    ask(`Cancel ${who}'s ${b.time} booking?`,"Takes it off this table. It's kept in the records as cancelled.",()=>{const bk=state.later[id];if(!bk)return;
      state.done=(state.done||[]).concat([Object.assign(bareBk(bk),{status:"cancelled",label:gname(groupFor(bk.table)),paidAt:Date.now()})]).slice(-300);delete state.later[id];save();
      if($("sheetOv").classList.contains("show"))closeSheet();toast(`${who}'s ${bk.time} booking cancelled`)});return}
  askEnd(leadOf(groupFor(sheetGroup[0])),"cancelled")};
$("shJoin").onclick=()=>{
  if(readOnly){toast("View only");return}
  const g=groupFor(sheetGroup[0]),L=leadOf(g),z=T[L].zone,hp=homePos(L);
  const fits=o=>layoutFrom(state.groups.filter(x=>!x.some(i=>g.includes(i)||o.includes(i))).concat([g.concat(o)])).ok;   // only offer tables that can really go next to this one
  const free=unitsOf(state.groups).filter(o=>!o.some(i=>g.includes(i))&&T[o[0]].zone===z&&o.every(i=>T[i].join)&&!state.bookings[leadOf(o)]&&!activeFor(o).length&&fits(o))
    .map(o=>{const p=homePos(leadOf(o));return {o,d:Math.hypot(p.x-hp.x,p.y-hp.y)}}).sort((a,b)=>a.d-b.d).slice(0,8);
  if(!free.length){toast("No more tables fit next to "+gname(g)+" — try starting the group from another table");return}
  closeSheet();
  openX("join","🔗 Join "+gname(g)+" with…","Nearest free tables first",ev=>{const b=ev.target.closest("[data-jn]");if(!b)return;
    const o=b.dataset.jn.split(",").map(Number);closeX();
    const ng=state.groups.filter(x=>!x.some(i=>g.includes(i)||o.includes(i))).concat([g.concat(o)]);
    if(commit(ng,new Set(o)))toast(gname(g.concat(o))+" joined · "+seatsOf(g.concat(o))+" seats")});
  $("xBody").innerHTML=`<div class="hubg">${free.map(({o})=>`<button data-jn="${o.join(",")}"><span class="ic">${T[o[0]].ch==="round"?"⭕":"▭"}</span><b>${esc(gname(o))}</b><small>${seatsOf(o)} seats</small></button>`).join("")}</div>`;
  $("xFoot").innerHTML=`<button class="btn sec" data-xdone style="max-width:none">Cancel</button>`;
};
$("shSplit").onclick=()=>{
  if(readOnly){toast("View only");return}
  const g=groupFor(sheetGroup[0]);
  // a joined group that contains a whole pair (e.g. 1+2) splits back to "Table 1" + "Table 2"; a lone pair splits into its halves
  const keep=pairName(g)?[]:PAIRS.filter(p=>p.ids.every(i=>g.includes(i))).map(p=>p.ids.slice());
  const stay=new Set(keep.flat().concat([leadOf(g)]));const moved=new Set(g.filter(i=>!stay.has(i)||(keep.length&&!keep.some(k=>k.includes(i))&&i!==leadOf(g))));
  const ng=state.groups.filter(x=>!x.includes(g[0])).concat(keep);
  closeSheet();if(commit(ng,moved))toast("Tables split — back in their places");
};

$("shMail").onclick=()=>{const L=leadOf(groupFor(sheetGroup[0])),slot=sheetSlot;closeSheet();openMail(String(slot).startsWith("q:")?slot:"b:"+L)};

