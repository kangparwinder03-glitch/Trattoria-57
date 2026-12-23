// ---- pre-booking: bookings list + new booking for any date ----
const dayLabel=k=>{const t=todayKey();if(k===t)return "Today";const tm=new Date(t+"T12:00:00");tm.setDate(tm.getDate()+1);
  if(k===tm.toISOString().slice(0,10))return "Tomorrow";return new Date(k+"T12:00:00").toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"})};
const addDays=(k,n)=>{const d=new Date(k+"T12:00:00");d.setDate(d.getDate()+n);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
async function loadDay(k){
  if(k===dateKey)return state;
  if(db){try{const sn=await db.doc("plan23/"+k).get();return sn.exists?sanitize(clone(sn.data())):defaultState()}catch(e){return loadLocal(k)||defaultState()}}
  return loadLocal(k)||defaultState();
}
async function saveDay(k,st){
  if(k===dateKey){state=st;render();save();return}
  try{localStorage.setItem(LK+"p23-"+k,JSON.stringify(st))}catch(e){}
  if(db){let base=defaultState();try{const sn=await db.doc("plan23/"+k).get();if(sn.exists)base=sanitize(clone(sn.data()))}catch(e){}
    const patch=planPatch(base,st);if(Object.keys(patch).length){patch.updatedAt=Date.now();await db.doc("plan23/"+k).update(patch)}}
}
// Every saved day from the cloud. The first time it downloads them all; after that only the days that changed
// (the list of days grows every day, so downloading it all each time used a lot of data).
const planHist={db:null,days:{},cursor:""};
async function cloudDays(){
  const c=db.collection("plan23");
  if(typeof c.changedSince!=="function"){const out={},sn=await c.get();sn.docs.forEach(d=>{out[d.id]=d.data()});return out}
  if(planHist.db!==db){planHist.db=db;planHist.days={};planHist.cursor=""}
  // look back a minute in case two saves landed at nearly the same moment
  const since=planHist.cursor?new Date(Date.parse(planHist.cursor)-60000).toISOString():"";
  const rows=await c.changedSince(since);
  rows.forEach(r=>{planHist.days[r.id]=r.data;if(!planHist.cursor||Date.parse(r.updated_at)>Date.parse(planHist.cursor))planHist.cursor=r.updated_at});
  return planHist.days;
}
async function allDays(){
  const out={},t=todayKey();
  if(db){try{const days=await cloudDays();Object.entries(days).forEach(([k,v])=>{if(k>=t)out[k]=sanitize(clone(v))})}catch(e){}}
  try{for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key&&key.startsWith(LK+"p23-")){const k=key.slice((LK+"p23-").length);if(k>=t&&!out[k]){const v=loadLocal(k);if(v)out[k]=v}}}}catch(e){}
  if(dateKey>=t)out[dateKey]=state;
  return out;
}
async function openBookings(){
  $("bkOv").classList.add("show");$("bkBody").innerHTML=`<div class="empty">Loading…</div>`;
  const days=await allDays();await guestIndex();const keys=Object.keys(days).sort();let html="",total=0;
  for(const k of keys){const st=days[k];
    const rows=allBk(st);const turns={},nth={};rows.forEach(x=>{const t=leadOf(x.g);turns[t]=(turns[t]||0)+1;nth[x.ref]=turns[t]});const nthTxt=n=>n+(n%10===1&&n!==11?"st":n%10===2&&n!==12?"nd":n%10===3&&n!==13?"rd":"th");
    if(!rows.length)continue;total+=rows.length;
    const guests=rows.reduce((a,x)=>a+partyOf(x.b),0);
    html+=`<div class="bkday"><h4><span>${esc(dayLabel(k).toUpperCase())}</span><span>${rows.length} · ${guests} guests</span></h4>`+rows.map(x=>{const n=x.b.guests[0]||{};
      return `<div class="bkrow" data-d="${k}" data-l="${x.L}" data-r="${x.later?x.ref:""}"><div class="tm">${esc(x.b.time||"—")}</div><div class="nm"><b>${regStar(n.phone,x.b.email)}${esc(n.name||"Guest")} · ${partyOf(x.b)}${webBkBadge(x.b," sm")}</b><small>${esc(n.phone||"")}${x.b.notes?" · "+esc(x.b.notes):""}${x.b.dep?` · <span class="depchip">💷 ${money(x.b.dep.a)} deposit</span>`:""}</small></div>
        <div class="tb">${esc(gname(x.g))}${turns[leadOf(x.g)]>1?`<em class="turn">${nthTxt(nth[x.ref])} of ${turns[leadOf(x.g)]} here</em>`:""}<i class="${x.b.status==="confirmed"?"":"p"}">${x.b.walkin?"seated":x.b.status==="confirmed"?"confirmed":"pending"}</i></div></div>`}).join("")+`</div>`;}
  $("bkSub").textContent=total?`${total} booking${total===1?"":"s"} from today onwards`:"Today and upcoming";
  const eh=enqBkHtml();
  $("bkBody").innerHTML=`<div id="bkEnq">${eh}</div>`+(html||`<div class="empty"${eh?" hidden":""}>No upcoming bookings yet.<br>Tap <b>+ New booking</b> to book any day.</div>`);
}
$("bkBtn").onclick=openBookings;
["pickBtn","bkBtn"].forEach(id=>$(id).addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();$(id).click()}}));
$("bkClose").onclick=()=>$("bkOv").classList.remove("show");
$("bkBody").addEventListener("click",e=>{
  {const b=e.target.closest("[data-bkenqok],[data-bkenqno],[data-bkenqtbl]");if(b){const d=b.dataset;
    if(d.bkenqok)enqConfirm(d.bkenqok);else if(d.bkenqno)enqDecline(d.bkenqno);else{$("bkOv").classList.remove("show");enqToBooking(d.bkenqtbl)}return}
   if(e.target.closest("a,.enqrow"))return}
  const r2=e.target.closest(".bkrow");if(!r2)return;const k=r2.dataset.d,L=+r2.dataset.l;
  $("bkOv").classList.remove("show");
  const r=r2.dataset.r;const go=()=>{if(r){const b=bkRef(state,r);if(b)openSheet(tablesOf(state,b)[0],r);else if(state.bookings[L])openSheet(L)}else if(state.bookings[L])openSheet(L)};
  if(k!==dateKey){setDate(k);toast("Showing "+dayLabel(k));setTimeout(go,700)}else go()});
// new booking form
let nb={w:null,join:false,day:null,enq:null};
async function nbRefresh(){
  const k=$("nbDate").value;if(!/^\d{4}-\d{2}-\d{2}$/.test(k))return;
  const size=+$("nbSize").value||2,tm=$("nbTime").value;const st=await loadDay(k);if(k!==$("nbDate").value||tm!==$("nbTime").value)return;nb.day=st;
  // the tables as they stand at that time: joined for a party at 17:00 can be booked one by one at 19:00
  let us=unitsAt(st,tMin(tm)).map(x=>x.g);
  // a join made for another time can be used again for a big party at this one
  unitsOf(st.groups).forEach(u=>{if(joinedUp(u)&&!us.some(g=>sameSet(g,u))&&!clashesAt(st,u,tm,"").length)us.push(u)});
  const all=us.map(g=>({g,cap:seatsOf(g),day:tableDay(st,g),cl:clashesAt(st,g,tm,"")}));
  if(nb.join){   // picking several tables to push together, just for this booking
    const fr=all.filter(x=>!x.cl.length&&(!joinedUp(x.g)||!all.some(y=>y!==x&&y.g.some(i=>x.g.includes(i))))).sort((a,c)=>gname(a.g).localeCompare(gname(c.g),undefined,{numeric:true}));
    nb.w=nb.w&&nb.w.every(i=>fr.some(x=>x.g.includes(i)))?nb.w:null;const w=nb.w||[];
    $("nbFreeN").textContent=w.length?`${gname(w)} · ${seatsOf(w)} seats for ${size}`:`tap the tables to join`;
    $("nbTables").innerHTML=fr.map(x=>`<button data-w="${x.g.join(",")}" class="${x.g.every(i=>w.includes(i))?"on":""}">${esc(gname(x.g))}<small>${x.cap} seats</small></button>`).join("")+`<button data-nbjoin="0">✕<small>one table</small></button>`;
    $("nbHint").textContent="They're joined for this booking only. Before and after it, each table can be booked on its own.";return}
  const zr=g=>T[g[0]].zone==="din"?0:1;const ok=all.filter(x=>x.cap>=size&&!x.cl.length).sort((a,c)=>(a.cap-c.cap)||(a.day.length-c.day.length)||(zr(a.g)-zr(c.g))||(leadOf(a.g)-leadOf(c.g)));
  const busy=all.filter(x=>x.cap>=size&&x.cl.length).sort((a,c)=>(a.cap-c.cap)||(leadOf(a.g)-leadOf(c.g)));
  const best=ok.length?ok[0].cap:null;
  const isOn=g=>!!nb.w&&sameSet(nb.w,g);if(nb.w&&!ok.concat(busy).some(x=>isOn(x.g)))nb.w=null;
  const around=x=>{const t=tMin(tm),bs=x.day.map(y=>y.b.time).filter(Boolean).sort();if(!bs.length)return "";const before=bs.filter(y=>tMin(y)<t),after=bs.filter(y=>tMin(y)>t);
    return after.length?` · free till ${after[0]}`:before.length?` · after ${before[before.length-1]}`:""};
  $("nbFreeN").textContent=`${ok.length} free at ${tm} for ${size}`;
  $("nbTables").innerHTML=ok.map(x=>`<button data-w="${x.g.join(",")}" class="${isOn(x.g)?"on":""}${x.cap===best?" best":""}">${esc(gname(x.g))}<small>${x.cap} seats${isBar(x.g[0])?" · bar":""}${around(x)}</small></button>`).join("")+
    busy.map(x=>`<button data-w="${x.g.join(",")}" class="busy${isOn(x.g)?" on":""}">${esc(gname(x.g))}<small>⚠ booked ${esc(x.cl.map(y=>y.b.time).join(", "))}</small></button>`).join("")+(ok.length||busy.length?"":`<div class="note" style="grid-column:1/-1">No single table fits ${size} at that time. Join some for this booking:</div>`)+`<button data-nbjoin="1">🔗<small>join tables</small></button>`;
  $("nbHint").textContent=ok.length||busy.length?`Green = best fit. Tables are free if their other bookings are ${turnTxt(turnMins())} or more away (change it in Settings). Need tables joined? Press 🔗.`:"";
}
function openNewBooking(){
  const t=todayKey();$("nbDate").value=dateKey>=t?dateKey:t;$("nbDate").min=t;
  $("nbTime").innerHTML=TIMES.map(x=>`<option>${x}</option>`).join("");$("nbTime").value="19:00";
  $("nbSize").innerHTML=sizeOpts();$("nbSize").value="2";
  ["nbName","nbPhone","nbEmail","nbNotes"].forEach(id=>$(id).value="");nb.w=null;nb.join=false;nb.enq=null;$("nbReg").innerHTML="";guestIndex();
  $("bkOv").classList.remove("show");$("nbOv").classList.add("show");nbRefresh();
}
$("bkNew").onclick=openNewBooking;
$("nbClose").onclick=()=>$("nbOv").classList.remove("show");
$("nbBack").onclick=()=>{$("nbOv").classList.remove("show");openBookings()};
["nbDate","nbSize","nbTime"].forEach(id=>$(id).addEventListener("change",nbRefresh));
$("nbTables").addEventListener("click",e=>{const j=e.target.closest("[data-nbjoin]");if(j){nb.join=j.dataset.nbjoin==="1";nb.w=null;nbRefresh();return}
  const b=e.target.closest("button[data-w]");if(!b)return;const w=b.dataset.w.split(",").map(Number);
  if(nb.join){const c=nb.w||[],on=w.every(i=>c.includes(i)),nx=on?c.filter(i=>!w.includes(i)):c.concat(w);if(!on&&!mixOk(nx)){toast("Round and square tables can't be joined");return}nb.w=nx.length?nx:null;nbRefresh();return}
  nb.w=w;
  $("nbTables").querySelectorAll("button").forEach(x=>x.classList.toggle("on",x===b))});
$("nbSave").onclick=async()=>{
  if(readOnly){toast("View only");return}
  const k=$("nbDate").value,name=$("nbName").value.trim(),em=$("nbEmail").value.trim();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(k)){toast("Pick a date");return}
  if(k<todayKey()){toast("That date has passed");return}
  if(!name){toast("Add the guest's name");$("nbName").focus();return}
  if(em&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){toast("That email doesn't look right");return}
  if(!nb.w){toast("Pick a table");return}
  const st=k===dateKey?state:await loadDay(k);
  const g=nb.w.slice();const L=leadOf(g);
  const nbk={time:$("nbTime").value,notes:$("nbNotes").value.trim(),guests:[{name,phone:$("nbPhone").value.trim()}],email:em,status:nb.enq?"confirmed":"pending",size:+$("nbSize").value||2,walkin:false,sentOwner:0,sentCustomer:0};
  if(nb.enq&&enqStore.docs[nb.enq])nbk.web=true;   // 21 Dec 2026: a large party that came in online (website or app enquiry) is an online booking: ONLINE badge, and counted as online on the reports
  const cl=clashesAt(st,g,nbk.time,"");
  if(cl.length&&!nb.okClash){ask("Too close to another booking",`${gname(g)} also has ${clashTxt(cl)} that day. Each booking keeps the table ${turnTxt(turnMins())}. Book it anyway?`,()=>{nb.okClash=true;$("nbSave").onclick()});return}
  nb.okClash=false;
  placeBooking(st,L,nbk,g);if(k===dateKey)pendBk(L,nbk,g);
  try{await saveDay(k,st)}catch(e){toast("Couldn't save — try again");return}
  {const ph=$("nbPhone").value.trim(),nt=$("nbNotes").value.trim(),bd=parseBday($("nbBday").value);
   if(normPh(ph))upsertGuest(ph,Object.assign({name},em?{email:em}:{},bd?{bday:bd}:{},isAlg(nt)?{allergy:nt}:{}))}
  if(nb.enq){const id=nb.enq,q=enqStore.docs[id];nb.enq=null;if(q)try{await enqStore.put(id,{...q,table:gname(g),booked:k+" "+nbk.time})}catch(_){}renderEnqBadge()}
  $("nbOv").classList.remove("show");
  toast(`Booked ${name} · ${dayLabel(k)} ${$("nbTime").value} · ${gname(g)}`);
  if(k!==dateKey)setDate(k);
  
};

