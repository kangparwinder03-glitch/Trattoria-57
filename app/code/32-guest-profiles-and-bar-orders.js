// ---- guest profiles: one per phone number (visits, spend, favourites, birthday, allergies, notes) ----
const guestStore=useColl("guests",()=>{if(xKind==="guests")renderGuests()});guestStore.start();
function prof(phone){const k=normPh(phone);return k?guestStore.docs[k]||null:null}
function bkProf(b){const lead=(b.guests&&b.guests[0])||{};return prof(lead.phone)}
function parseBday(v){const m=String(v||"").trim().match(/^(\d{1,2})\s*[\/.\- ]\s*(\d{1,2})$/);if(!m)return "";const d=+m[1],mo=+m[2];if(d<1||d>31||mo<1||mo>12)return "";return String(mo).padStart(2,"0")+"-"+String(d).padStart(2,"0")}
const bdayTxt=b=>b?b.slice(3)+"/"+b.slice(0,2):"";
function daysToBday(b){if(!b)return 999;const t=new Date();t.setHours(0,0,0,0);let d=new Date(t.getFullYear(),+b.slice(0,2)-1,+b.slice(3));if(d<t)d=new Date(t.getFullYear()+1,+b.slice(0,2)-1,+b.slice(3));return Math.round((d-t)/864e5)}
const bdayWhen=n=>n===0?"today 🎉":n===1?"tomorrow":n<7?"in "+n+" days":"in "+n+" days";
async function upsertGuest(phone,patch){const k=normPh(phone);if(!k||readOnly)return;
  const cur=guestStore.docs[k]||{phone,created:Date.now(),visits:0,spend:0,items:{}};
  const nx=Object.assign({},cur,patch,{phone:cur.phone||phone,updated:Date.now()});try{await guestStore.put(k,nx)}catch(e){}}
function recordVisit(bk,B,label){const lead=(bk.guests&&bk.guests[0])||{};if(!normPh(lead.phone))return;
  const P=prof(lead.phone)||{},items=Object.assign({},P.items||{});B.lines.forEach(l=>{items[l.n]=(items[l.n]||0)+l.q});
  const top=Object.entries(items).sort((a,b)=>b[1]-a[1]).slice(0,30);
  upsertGuest(lead.phone,Object.assign({name:lead.name||P.name||"",visits:(P.visits||0)+1,spend:Math.round(((P.spend||0)+B.total)*100)/100,items:Object.fromEntries(top),last:dateKey,lastTable:label},
    bk.email&&!P.email?{email:bk.email}:{},isAlg(bk.notes)&&!P.allergy?{allergy:bk.notes}:{}))}
function favs(P,n){return Object.entries(P.items||{}).sort((a,b)=>b[1]-a[1]).slice(0,n||3).map(x=>x[0])}
function profStrip(b){const P=bkProf(b);if(!P)return "";const d=daysToBday(P.bday),f=favs(P,3);
  const bits=[P.visits?`${P.visits>=3?"⭐ Regular":"↩ Been before"} · ${P.visits} visit${P.visits===1?"":"s"}${P.last?" · last "+shortDate(P.last):""}`:"👤 Known guest",
    f.length?"Usually: "+f.join(", "):"",d<=7?"🎂 Birthday "+bdayWhen(d):""].filter(Boolean);
  return (P.allergy&&!(b.notes||"").includes(P.allergy)?`<div class="ostrip alg"><b>⚠ Allergy on file: ${esc(P.allergy)}</b></div>`:"")+
    `<div class="ostrip prof"><span>${bits.map(esc).join(" · ")}${P.notes?`<i>📝 ${esc(P.notes)}</i>`:""}</span></div>`}
// Guests sheet (Staff → Guests): birthdays coming up, search, edit
let gq="",gEdit=null;
function openGuests(){gq="";gEdit=null;openX("guests","Guests","Profiles build up automatically from bookings and paid bills",e=>{
  const ed=e.target.closest("[data-gedit]");if(ed){gEdit=ed.dataset.gedit;renderGuests();return}
  if(e.target.closest("[data-gnew]")){gEdit="new";renderGuests();return}
  if(e.target.closest("[data-gback]")){gEdit=null;renderGuests();return}
  if(e.target.closest("[data-gsent]")){const k=e.target.closest("[data-gsent]").dataset.gsent;const P=guestStore.docs[k];if(P)upsertGuest(P.phone,{bdaySent:new Date().getFullYear()});return}
  if(e.target.closest("[data-gsave]")){saveGuestForm();return}
  if(e.target.closest("[data-gdel]")){const k=gEdit;ask("Delete this guest profile?","Their visit history on old bookings stays.",async()=>{await guestStore.del(k);gEdit=null;renderGuests()})}
});renderGuests()}
function bdayMsg(P){const first=(P.name||"").split(" ")[0]||"there";return `Happy birthday ${first}! 🎂 From all of us at Trattoria 57. Pop in this week and the dessert's on us. Book: 01282 816554`}
function renderGuests(){
  if(xKind!=="guests")return;const all=Object.entries(guestStore.docs);
  if(gEdit){const k=gEdit,P=k==="new"?{}:guestStore.docs[k]||{};
    $("xBody").typingHTML=`<div class="gform"><div class="fld"><label>Name</label><input id="gfName" maxlength="60" value="${esc(P.name||"")}"></div>
      <div class="fld"><label>Phone</label><input id="gfPhone" type="tel" maxlength="30" value="${esc(P.phone||"")}"${k==="new"?"":" readonly"}></div>
      <div class="fld"><label>Birthday (dd/mm)</label><input id="gfBday" maxlength="5" inputmode="numeric" value="${esc(bdayTxt(P.bday))}"></div>
      <div class="fld"><label>Allergies (warned every visit)</label><input id="gfAlg" maxlength="120" value="${esc(P.allergy||"")}" placeholder="e.g. Nut allergy"></div>
      <div class="fld"><label>Notes &amp; preferences</label><input id="gfNotes" maxlength="200" value="${esc(P.notes||"")}" placeholder="Likes window table, Peroni drinker…"></div>
      ${P.visits?`<p class="trial">${P.visits} visits · spent ${money(P.spend||0)} · average ${money((P.spend||0)/P.visits)}${P.lastTable?" · last at "+esc(P.lastTable):""}<br>Favourites: ${esc(favs(P,5).join(", ")||"—")}</p>`:""}</div>`;
    $("xFoot").innerHTML=`<button class="btn sec" data-gback>‹ Back</button>${k==="new"?"":`<button class="btn dng" data-gdel>Delete</button>`}<button class="btn pri" data-gsave>Save</button>`;return}
  const yr=new Date().getFullYear();
  const bd=all.filter(([k,P])=>P.bday&&daysToBday(P.bday)<=14).sort((a,b)=>daysToBday(a[1].bday)-daysToBday(b[1].bday));
  const q=gq.toLowerCase().trim(),qd=q.replace(/\D/g,"");
  const list=all.filter(([k,P])=>!q||(P.name||"").toLowerCase().includes(q)||(qd.length>=3&&k.includes(qd))).sort((a,b)=>(b[1].visits||0)-(a[1].visits||0)||(a[1].name||"").localeCompare(b[1].name||"")).slice(0,80);
  $("xBody").typingHTML=`<div class="gl-title"><span>🎂 Birthdays · next 2 weeks</span><em>${bd.length}</em></div>
    ${bd.length?bd.map(([k,P])=>{const n=daysToBday(P.bday),sent=P.bdaySent===yr;
      return `<div class="gprow"><span><b>${esc(P.name||P.phone)}</b><small>${esc(bdayTxt(P.bday))} · ${bdayWhen(n)}${P.visits?" · "+P.visits+" visits":""}</small></span>${sent?`<em>Texted ✓</em>`:`<a class="btn sec smsb" data-gsent="${k}" href="sms:${encodeURIComponent(P.phone)}?body=${encodeURIComponent(bdayMsg(P))}">💬 Text</a>`}</div>`}).join(""):`<p class="trial">No birthdays in the next two weeks. Add them on bookings or here.</p>`}
    <div class="gl-title" style="margin-top:14px"><span>All guests</span><em>${all.length}</em></div>
    <input id="gSearch" placeholder="Search name or phone" value="${esc(gq)}" style="width:100%;margin-bottom:8px">
    ${list.map(([k,P])=>`<button class="gprow gbtn" data-gedit="${k}"><span><b>${esc(P.name||"(no name)")}${P.allergy?' <i class="alg">⚠</i>':""}${P.bday?" 🎂":""}</b><small>${esc(P.phone||"")}${P.visits?` · ${P.visits} visit${P.visits===1?"":"s"} · ${money(P.spend||0)}`:""}${P.last?" · last "+esc(shortDate(P.last)):""}</small></span><span class="chev">›</span></button>`).join("")||`<p class="trial">No guests yet.</p>`}`;
  $("xFoot").innerHTML=`<button class="btn sec" data-gnew>+ Add guest</button><button class="btn pri" data-xdone>Done</button>`;
  const si=$("gSearch");if(si&&document.activeElement!==si&&gq){si.focus();si.setSelectionRange(gq.length,gq.length)}}
async function saveGuestForm(){
  const ph=$("gfPhone").value.trim();if(!normPh(ph)){toast("Add a phone number");return}
  const bdRaw=$("gfBday").value.trim(),bd=parseBday(bdRaw);if(bdRaw&&!bd){toast("Birthday as dd/mm, e.g. 14/03");return}
  await upsertGuest(ph,{name:$("gfName").value.trim(),bday:bd,allergy:$("gfAlg").value.trim(),notes:$("gfNotes").value.trim()});
  toast("Guest saved");gEdit=null;renderGuests()}
$("xBody").addEventListener("input",e=>{if(xKind==="guests"&&e.target.id==="gSearch"){gq=e.target.value;renderGuests();const si=$("gSearch");si.focus();si.setSelectionRange(gq.length,gq.length)}});
$("sGuestsBtn").onclick=()=>mgrCheck(openGuests,"The guest list (phone numbers) is for managers");$("sMenuBtn").onclick=()=>mgrCheck(openMenuEd,"Editing the menu needs a manager");

// ---- bar staff take drinks orders from the bar screen ----
function barTake(){
  const gs=groupsOf(state.tables).slice().sort((a,b)=>(isBar(Math.min(...b))-isBar(Math.min(...a)))||Math.min(...a)-Math.min(...b));
  openX("bartake","Drinks order for…","Pick the table, or Walk-up for someone paying at the bar",e=>{
    const b=e.target.closest("[data-bt]");if(!b)return;closeX();
    if(b.dataset.bt==="walk"){if(dateKey!==todayKey())setDate(todayKey());openPickup(0,"menu");ord.walk=true}else openOrder(+b.dataset.bt,"menu");
    ord.barMode=true;ord.cat=CATS.find(k=>BAR_CATS.has(k));renderOrder()});
  $("xBody").typingHTML=`<button class="btpick walk" data-bt="walk">🚶 Walk-up · pay now</button><div class="btgrid">${gs.map(g=>{const busy=activeFor(g).length;
    return `<button class="btpick${busy?" busy":""}${isBar(Math.min(...g))?" isbar":""}" data-bt="${leadOf(g)}">${esc(gname(g))}${busy?"<small>open</small>":""}</button>`}).join("")}</div>`;
  $("xFoot").innerHTML=`<button class="btn sec" data-xdone style="max-width:none">Cancel</button>`}
$("barTake").onclick=()=>{if(!waiter&&staffList().length){toast("Who's on the bar? Pick your name");pickWaiter(barTake);return}barTake()};

