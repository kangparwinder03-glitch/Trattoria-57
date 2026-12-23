// ---------- large party enquiries (7 to 20 guests, from the website and the app) ----------
// Sent with t57_web_enquiry (supabase/web-bookings.sql). Nothing goes on the floor plan by itself: staff call the customer,
// then press ✓ Confirm here (only then does the customer get "Your table is confirmed") or ✕ Decline. Confirm opens the
// new-booking form already filled in, so the party goes on the floor plan straight away. A confirmed enquiry that isn't on
// the floor plan yet stays listed (here, at the top of Bookings, and on the orange button) until it is given a table.
// The orange "Party enquiries" button shows at the bottom while any are waiting or still need a table.
let enqSeen=null;const enqWebDone=new Set();
const enqStore=useColl("webbook",()=>{renderEnqBadge();if(xKind==="enq")renderEnq();renderBkEnq();fixEnqWeb()},q=>q.where("enq","==",true));enqStore.start();
// 21 Dec 2026: before version 142, an enquiry given a table was saved without the online mark, so it had no ONLINE badge and the
// reports counted it as a phone booking. Put the mark back on those bookings (once per enquiry on this device; the last 60 days and ahead).
function fixEnqWeb(){if(readOnly||TRAIN)return;const from=new Date(Date.now()-60*864e5).toISOString().slice(0,10);
  for(const [id,q] of Object.entries(enqStore.docs)){if(enqWebDone.has(id)||!q||!q.enq||q.status!=="confirmed")continue;
    const m=/^(\d{4}-\d\d-\d\d) (\d\d:\d\d)$/.exec(String(q.booked||""));if(!m||m[1]<from)continue;enqWebDone.add(id);
    const nm=String(q.name||"").trim().toLowerCase();
    loadDay(m[1]).then(st=>{let ch=false;
      Object.values(st.bookings||{}).concat(Object.values(st.later||{}),st.done||[]).forEach(b=>{
        if(b&&!b.walkin&&!b.web&&b.time===m[2]&&String((b.guests&&b.guests[0]||{}).name||"").trim().toLowerCase()===nm){b.web=true;ch=true}});
      return ch?saveDay(m[1],st):null}).catch(()=>enqWebDone.delete(id))}}
function enqList(){return Object.entries(enqStore.docs).filter(([,q])=>q&&q.enq&&q.status==="enquiry").map(([id,q])=>({id,...q})).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))}
// confirmed on the till but not put on the floor plan yet (no table): these must not vanish
function enqNeed(){const t=todayKey();return Object.entries(enqStore.docs).filter(([,q])=>q&&q.enq&&q.status==="confirmed"&&!q.table&&!q.booked&&String(q.date||"")>=t).map(([id,q])=>({id,...q})).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))}
function renderEnqBadge(){const L=enqList(),N=enqNeed(),b=$("sEnqBtn");if(!b)return;b.hidden=!L.length&&!N.length;$("sEnq").textContent=L.length+N.length;
  b.querySelector("span").textContent=L.length?"Party enquiries":"Parties need a table";
  const ids=L.map(q=>q.id);if(enqSeen&&ids.some(id=>!enqSeen.has(id)))toast("👥 New large party enquiry: tap Party enquiries at the bottom");enqSeen=new Set(ids)}
function openEnq(){openX("enq","👥 Large party enquiries","From the website and the app. Call them first, then Confirm or Decline",e=>{
  const c=e.target.closest("[data-enqok]"),d=e.target.closest("[data-enqno]");const id=(c||d)&&(c||d).dataset[c?"enqok":"enqno"];if(!id)return;
  const q=enqStore.docs[id];if(!q)return;const who=`${q.name||"Guest"}, ${q.size} guests, ${q.date} ${q.time}`;
  if(c){if(q.status==="confirmed"){enqToBooking(id);return}
    enqConfirm(id)}
  else enqDecline(id)});renderEnq()}
async function setEnq(id,st){if(readOnly){toast("View only");return false}const q=enqStore.docs[id];if(!q)return false;
  try{await enqStore.put(id,{...q,status:st,doneAt:Date.now()});toast(st==="confirmed"?"✓ Confirmed":"Declined");return true}catch(_){return false}}
// confirm without a table: it stays at the top of Bookings ("No table yet") until staff join tables on the day and give it one
function enqConfirm(id){const q=enqStore.docs[id];if(!q)return;
  ask("Confirm this party?",`${q.name||"Guest"}, ${q.size} guests, ${q.date} ${q.time}. They get a "Your table is confirmed" email now (if they gave an email). It stays at the top of Bookings until you give it a table.`,()=>setEnq(id,"confirmed"))}
function enqDecline(id){const q=enqStore.docs[id];if(!q)return;
  ask("Decline this enquiry?",`${q.name||"Guest"}, ${q.size} guests, ${q.date} ${q.time}. They get a "Sorry, we can't fit you in" email (if they gave an email).`,()=>setEnq(id,"declined"))}
// the large party part at the top of Bookings: enquiries to confirm, and confirmed parties with no table yet
function enqBkHtml(){const L=enqList(),N=enqNeed();const tel=q=>`<a href="tel:${esc(String(q.phone||"").replace(/[^\d+]/g,""))}">${esc(q.phone||"")}</a>`;let h="";
  if(L.length)h+=`<div class="bkday"><h4><span>👥 LARGE PARTY ENQUIRIES · CALL, THEN CONFIRM</span><span>${L.length}</span></h4>`+L.map(q=>`<div class="bkrow enqrow"><div class="tm">${esc(q.time||"—")}</div><div class="nm"><b>${esc(q.name||"Guest")} · ${+q.size||0}</b><small>${esc(dayLabel(q.date))} · ${tel(q)}${q.notes?" · "+esc(q.notes):""}</small></div><div class="tb" style="display:flex;gap:6px"><button class="btn sec" data-bkenqno="${esc(q.id)}">✕ Decline</button><button class="btn pri" data-bkenqok="${esc(q.id)}">✓ Confirm</button></div></div>`).join("")+`</div>`;
  if(N.length)h+=`<div class="bkday"><h4><span>✓ CONFIRMED PARTIES · NO TABLE YET</span><span>${N.length}</span></h4>`+N.map(q=>`<div class="bkrow enqrow"><div class="tm">${esc(q.time||"—")}</div><div class="nm"><b>${esc(q.name||"Guest")} · ${+q.size||0}</b><small>${esc(dayLabel(q.date))} · ${tel(q)} · join tables on the day, then give it a table</small></div><div class="tb"><button class="btn pri" data-bkenqtbl="${esc(q.id)}">📍 Give a table</button></div></div>`).join("")+`</div>`;
  return h}
function renderBkEnq(){const el=$("bkEnq");if(!el||!$("bkOv").classList.contains("show"))return;el.innerHTML=enqBkHtml();
  const e=$("bkBody").querySelector(".empty");if(e)e.hidden=!!el.innerHTML}
// open the new-booking form filled in from a confirmed enquiry; saving it marks the enquiry as on the floor plan
function enqToBooking(id){const q=enqStore.docs[id];if(!q)return;closeX();openNewBooking();nb.enq=id;
  if(/^\d{4}-\d{2}-\d{2}$/.test(q.date||"")&&q.date>=todayKey())$("nbDate").value=q.date;
  const tm=String(q.time||"");if(/^\d\d:\d\d$/.test(tm)){if(!TIMES.includes(tm))$("nbTime").insertAdjacentHTML("beforeend",`<option>${tm}</option>`);$("nbTime").value=tm}
  const sz=Math.max(1,Math.min(MAXPARTY,+q.size||2));$("nbSize").innerHTML=sizeOpts(sz);$("nbSize").value=String(sz);
  $("nbName").value=q.name||"";$("nbPhone").value=q.phone||"";$("nbEmail").value=q.email||"";$("nbNotes").value=("Large party (confirmed)"+(q.notes?" · "+q.notes:"")).slice(0,200);
  nbRefresh();toast("Pick a table for the party, then Save. Join tables on that day's floor plan first if none fits.")}
function renderEnq(){if(xKind!=="enq")return;const L=enqList(),N=enqNeed();
  $("xBody").innerHTML=(N.length?`<div class="gl-title"><span>✓ Confirmed, not on the floor plan yet</span></div>`+N.map(q=>`<div class="gprow"><span><b>${esc(q.name||"Guest")} · ${q.size} guests</b><small>${esc(q.date)} at ${esc(q.time)} · <a href="tel:${esc(String(q.phone||"").replace(/[^\d+]/g,""))}">${esc(q.phone||"")}</a>${q.notes?"<br>"+esc(q.notes):""}</small></span><span style="display:flex;gap:6px"><button class="btn pri" data-enqok="${esc(q.id)}">📍 Give a table</button></span></div>`).join("")+(L.length?`<div class="gl-title" style="margin-top:12px"><span>Waiting for a call back</span></div>`:""):"")+L.map(q=>`<div class="gprow"><span><b>${esc(q.name||"Guest")} · ${q.size} guests</b><small>${esc(q.date)} at ${esc(q.time)} · <a href="tel:${esc(String(q.phone||"").replace(/[^\d+]/g,""))}">${esc(q.phone||"")}</a>${q.email?" · "+esc(q.email):""}${q.notes?"<br>"+esc(q.notes):""}<br>${q.from==="app"?"From the app":"From the website"}</small></span><span style="display:flex;gap:6px"><button class="btn sec" data-enqno="${esc(q.id)}">✕ Decline</button><button class="btn pri" data-enqok="${esc(q.id)}">✓ Confirm</button></span></div>`).join("")||(N.length?"":`<p class="trial">No enquiries waiting.</p>`);
  $("xFoot").innerHTML=`<button class="btn pri" data-xdone>Done</button>`}
$("sEnqBtn").addEventListener("click",openEnq);

