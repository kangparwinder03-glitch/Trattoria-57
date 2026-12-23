// ---- regulars (recognised by phone or email across all saved days) ----
var gIdx=null,gIdxAt=0;const regLast={};
const normPh=p=>{const d=String(p||"").replace(/\D/g,"");return d.length>=7?d.slice(-10):""};
async function allDaysAny(){
  const out={};
  if(db){try{const days=await cloudDays();Object.entries(days).forEach(([k,v])=>{out[k]=sanitize(clone(v))})}catch(e){}}
  try{for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key&&key.startsWith(LK+"p23-")){const k=key.slice((LK+"p23-").length);if(!out[k]){const v=loadLocal(k);if(v)out[k]=v}}}}catch(e){}
  out[dateKey]=state;return out;
}
async function guestIndex(force){
  if(gIdx&&!force&&Date.now()-gIdxAt<60000)return gIdx;
  const days=await allDaysAny(),idx={};
  const add=(k,b,done)=>{const lead=(b.guests&&b.guests[0])||{};const keys=[normPh(lead.phone),(b.email||"").toLowerCase().trim()].filter(Boolean);if(!keys.length)return;
    const e={day:k,name:lead.name||"",status:b.status,notes:b.notes||"",email:b.email||"",phone:lead.phone||"",done};keys.forEach(x=>(idx[x]=idx[x]||[]).push(e))};
  for(const [k,st] of Object.entries(days)){Object.values(st.bookings||{}).concat(Object.values(st.later||{})).forEach(b=>add(k,b,false));(st.done||[]).forEach(b=>add(k,b,true))}
  gIdx=idx;gIdxAt=Date.now();return idx;
}
function regInfo(phone,email){
  if(!gIdx)return null;const keys=[normPh(phone),(email||"").toLowerCase().trim()].filter(Boolean);
  const seen=new Set(),list=[];keys.forEach(k=>(gIdx[k]||[]).forEach(e=>{const id=e.day+"|"+e.name+"|"+e.status+"|"+e.done;if(!seen.has(id)){seen.add(id);list.push(e)}}));
  if(!list.length)return null;const t=todayKey();
  const visits=list.filter(e=>e.status!=="noshow"&&e.status!=="cancelled"&&(e.done||e.day<t));
  const ns=list.filter(e=>e.status==="noshow").length,cx=list.filter(e=>e.status==="cancelled").length;
  if(!visits.length&&!ns&&!cx)return null;
  const byDay=list.slice().sort((a,b)=>a.day<b.day?1:-1);
  return {visits:visits.length,ns,cx,last:visits.map(e=>e.day).sort().pop()||"",notes:(byDay.find(e=>e.notes)||{}).notes||"",
    name:(byDay.find(e=>e.name&&e.name!=="Walk-in")||{}).name||"",email:(byDay.find(e=>e.email)||{}).email||""};
}
function regStar(phone,email){const r=regInfo(phone,email);if(!r)return "";return r.ns?`<span class="rgs bad" title="${r.ns} no-show">⚠${r.ns}</span>`:r.visits?`<span class="rgs" title="${r.visits} visits">⭐${r.visits}</span>`:""}
async function showReg(elId,phone,email){
  const el=$(elId);if(!el)return;if(!normPh(phone)&&!(email||"").includes("@")){el.innerHTML="";return}
  await guestIndex();const r=regInfo(phone,email);regLast[elId]=r;
  if(!r){el.innerHTML="";return}
  const fill=elId==="nbReg"&&(r.name&&!$("nbName").value.trim()||r.email&&!$("nbEmail").value.trim());
  el.innerHTML=`<div class="regc${r.ns?" bad":""}"><b>${r.visits>=3?"⭐ Regular":r.visits?"↩ Been before":"Known number"}${r.name?" · "+esc(r.name):""}</b>
    <span>${r.visits} visit${r.visits===1?"":"s"}${r.last?" · last "+esc(shortDate(r.last)):""}${r.cx?` · ${r.cx} cancelled`:""}</span>
    ${r.ns?`<span class="ns">⚠ ${r.ns} no-show${r.ns===1?"":"s"} before — consider confirming by phone</span>`:""}
    ${r.notes?`<small${isAlg(r.notes)?' class="alg"':""}>Notes last time: ${esc(r.notes)}</small>`:""}
    ${fill?`<button data-regfill>Use their details</button>`:""}</div>`;
}
// profile card on the booking form (works even for first-time profiles added by hand)
async function showProf(phone){const el=$("nbProf");if(!el)return;const P=prof(phone);if(!P){el.innerHTML="";return}
  if(P.bday&&!$("nbBday").value)$("nbBday").value=bdayTxt(P.bday);
  el.innerHTML=(P.allergy?`<div class="regc bad"><b>⚠ Allergy on file: ${esc(P.allergy)}</b><span>Added to the booking notes so the kitchen sees it</span></div>`:"")+(P.notes?`<div class="regc"><small>📝 ${esc(P.notes)}</small></div>`:"");
  if(P.allergy&&!($("nbNotes").value||"").includes(P.allergy))$("nbNotes").value=[P.allergy,$("nbNotes").value.trim()].filter(Boolean).join(" · ").slice(0,200)}
$("nbPhone").addEventListener("input",e=>{showReg("nbReg",e.target.value,$("nbEmail").value);showProf(e.target.value)});
$("nbEmail").addEventListener("change",e=>showReg("nbReg",$("nbPhone").value,e.target.value));
$("nbReg").addEventListener("click",e=>{if(!e.target.closest("[data-regfill]"))return;const r=regLast.nbReg;if(!r)return;
  if(r.name&&!$("nbName").value.trim())$("nbName").value=r.name;if(r.email&&!$("nbEmail").value.trim())$("nbEmail").value=r.email;
  if(r.notes&&!$("nbNotes").value.trim()&&isAlg(r.notes))$("nbNotes").value=r.notes;showReg("nbReg",$("nbPhone").value,$("nbEmail").value);toast("Details filled in")});

// ---- booking reminders (tomorrow by default) ----
var rmDay=null,rmState=null;
function remindMsg(k,b){const first=((b.guests[0]||{}).name||"").split(" ")[0]||"there";const tm=dayLabel(k)==="Tomorrow"?"tomorrow ("+shortDate(k)+")":"on "+shortDate(k);
  return `Hi ${first}, just a reminder of your table for ${partyOf(b)} at ${R.name} ${tm}${b.time?" at "+b.time:""}. Reply YES to confirm, or call us on ${R.tel} if your plans change. Grazie!`}
function openReminders(){
  rmDay=addDays(todayKey(),1);$("bkOv").classList.remove("show");
  openX("remind","Reminders","",async e=>{
    const nav=e.target.closest("[data-rd]");if(nav){const nk=addDays(rmDay,+nav.dataset.rd);if(nk<todayKey())return;rmDay=nk;renderRemind();return}
    const cp=e.target.closest("[data-rc]");if(cp){const b=rmState&&bkRef(rmState,cp.dataset.rc);if(b)copyText(remindMsg(rmDay,b),"Message copied");return}
    const mk=e.target.closest("[data-rm],[data-rl]");if(!mk)return;
    const st=rmState,b=st&&bkRef(st,mk.dataset.rm||mk.dataset.rl);if(!b)return;if(readOnly){toast("View only");return}
    b.reminded=mk.dataset.rm&&b.reminded?0:Date.now();try{await saveDay(rmDay,st)}catch(_){toast("Couldn't save");return}
    if(mk.dataset.rm)renderRemind();else setTimeout(renderRemind,400);
  });
  renderRemind();
}
async function renderRemind(){
  const k=rmDay;$("xTitle").textContent="Reminders · "+dayLabel(k);$("xFoot").innerHTML=`<button class="btn sec" data-xdone>Close</button>`;
  const st=await loadDay(k);if(k!==rmDay||xKind!=="remind")return;rmState=st;
  const rows=allBk(st).filter(x=>!x.b.walkin);
  const n=rows.filter(x=>x.b.reminded).length;
  $("xSub").textContent=rows.length?`${n} of ${rows.length} reminded`:"Text or email guests the day before";
  $("xBody").innerHTML=`<div class="wknav"><button data-rd="-1">‹</button><b>${esc(longDate(k))}</b><button data-rd="1">›</button></div>`+(rows.length?rows.map(x=>{
    const g=x.b.guests[0]||{},m=remindMsg(k,x.b),ph=(g.phone||"").replace(/[^\d+]/g,"");
    const mt=x.b.email?mailto({to:x.b.email,subject:`Your table at ${R.name} — ${shortDate(k)}`,body:m}):"";
    return `<div class="rmrow${x.b.reminded?" done":""}"><div class="rmh"><b>${esc(x.b.time||"—")} · ${regStar(g.phone,x.b.email)}${esc(g.name||"Guest")} · ${partyOf(x.b)}</b><span>${esc(gname(x.g))}${x.b.status==="confirmed"?" · confirmed":""}</span></div>
      <div class="rmb">${ph?`<a class="open" data-rl="${x.ref}" href="sms:${esc(ph)}?&body=${encodeURIComponent(m)}" target="_blank" rel="noopener">💬 Text</a>`:`<span class="miss">No phone</span>`}
      ${mt?`<a class="open" data-rl="${x.ref}" href="${esc(mt)}" target="_blank" rel="noopener">✉ Email</a>`:""}
      <button data-rc="${x.ref}">Copy</button><button class="mark${x.b.reminded?" done":""}" data-rm="${x.ref}">${x.b.reminded?"✓ Reminded":"Mark done"}</button></div></div>`}).join("")
    :`<div class="empty">No bookings on this day.</div>`)+`<p class="trial">Text opens your phone's messages with the reminder written. Nothing is sent automatically.</p>`;
}
$("bkRemind").onclick=openReminders;
guestIndex();


