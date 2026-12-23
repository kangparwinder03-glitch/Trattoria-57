// ---------- controls ----------
(function(){let p=null;try{p=localStorage.getItem("t57-view")}catch(e){}
  const r=stage.getBoundingClientRect();view3d=p==="3d";
  $("viewBtn").textContent=view3d?"3D":"2D";$("viewBtn").classList.toggle("on",view3d);})();
$("viewBtn").onclick=()=>{view3d=!view3d;try{localStorage.setItem("t57-view",view3d?"3d":"2d")}catch(e){}$("viewBtn").textContent=view3d?"3D":"2D";$("viewBtn").classList.toggle("on",view3d);fit();animCam()};

$("zoomIn").onclick=()=>{zoom=Math.min(3.2,zoom*1.3);animCam()};
$("zoomOut").onclick=()=>{zoom=Math.max(.6,zoom/1.3);animCam()};
$("fitBtn").onclick=()=>{fit();animCam()};
// turn the plan either way; this tablet remembers it (turning back to the automatic way = automatic again)
$("turnBtn").onclick=()=>{const want=!rot;try{localStorage.setItem("t57-rot",want===autoRot?"auto":(want?"1":"0"))}catch(e){}
  fit();animCam();toast(want?"Plan turned sideways — tap ⟲ again to turn back":"Plan the normal way round — tap ⟲ to turn it")};
$("areaBar").addEventListener("click",e=>{
  const lt=e.target.closest("[data-lt]");if(lt){layerT=lt.dataset.lt;render();return}
  const a=e.target.closest("[data-area]");if(a){area=a.dataset.area;try{localStorage.setItem("t57-area",area)}catch(_){}applyArea();return}
  if(e.target.closest("#modeBtn")){mode=mode==="tiles"?"map":"tiles";try{localStorage.setItem("t57-mode",mode)}catch(_){}applyArea()}});
$("tilesView").addEventListener("click",e=>{if(e.target.closest(".barfold")){area="all";try{localStorage.setItem("t57-area",area)}catch(_){}applyArea();return}const t=e.target.closest(".tile");if(!t)return;
  if(t.dataset.p){if(t.dataset.paid||t.dataset.web)askCollected(+t.dataset.p);else openPickup(+t.dataset.p,"sent");return}tableTap(+t.dataset.t)});
// tap a paid takeaway, or any website takeaway (card or cash): see the whole order first, with the phone number.
// Paid: press Collected. Cash still to pay: Take payment opens the order to take it, then it shows PAID and can be marked collected.
let collPno=0,collPaid=false;
function askCollected(pno){const r=pickupRows().find(x=>x.pno===pno);if(!r)return;collPno=pno;collPaid=r.paid;
  const ph=(r.list.find(t=>t.pphone)||{}).pphone||"",stTxt=r.st==="served"?"ready to collect":r.sched?"scheduled":r.st==="preparing"?"cooking":"sent to the kitchen";
  let rc;
  if(r.paid){const R=aoBill(r.list.find(t=>t.paidAt)||r.list[0],r.list);rc=R?aoReceiptHtml(R).replace(/<div style="display:flex;gap:8px;margin-top:10px">[\s\S]*<\/div><\/div>$/,"</div>"):`<div class="empty">Paid ${money(r.total)}</div>`}   // no reprint buttons here
  else{const B=billOf(r.list),notes={};r.list.forEach(x=>x.items.forEach(i=>{if(i.v||!i.note)return;const k=i.n+"|"+i.p,arr=notes[k]||(notes[k]=[]);if(!arr.includes(i.note))arr.push(i.note)}));
    const tn=[...new Set(r.list.map(x=>x.note).filter(Boolean))];
    rc=`<div class="rcpt">${B.lines.map(l=>`<div class="rc-l"><span>${l.q} × ${esc(l.n)}${(notes[l.k]||[]).map(n=>`<i>${esc(n)}</i>`).join("")}</span><span>${money(l.q*l.p)}</span></div>`).join("")}
      ${tn.map(n=>`<div class="rc-l"><span><i>Note: ${esc(n)}</i></span></div>`).join("")}
      ${B.autoDisc?`<div class="rc-l rc-disc"><span>${tkLabel(B)}</span><span>−${money(B.autoDisc)}</span></div>`:""}
      <div class="rc-l rc-tot"><span>TO PAY${r.web?" (cash)":""}</span><span>${money(B.total)}</span></div></div>`}
  $("collTitle").innerHTML=`Takeaway #${pno} ${webBadge(r,"")||(r.paid?`<span class="tpaid">PAID</span>`:"")}`;
  $("collSub").textContent=[r.name||"No name given",r.pat?"collection "+r.pat:"no time picked",r.items+" items",...(r.paid?[]:[stTxt])].join(" · ");
  $("collBody").innerHTML=(ph?`<div class="collph">📞 <b>${esc(ph)}</b></div>`:`<div class="collph none">📞 No phone number given</div>`)+rc+
    (r.paid?`<p class="trial" style="margin-top:10px">If nobody presses Collected, it leaves the floor by itself at ${timeOf(r.until)}.</p>`:`<p class="trial" style="margin-top:10px">Cash on collection: take the payment when they come in. After that it shows PAID, and you can mark it collected.</p>`);
  $("collYes").textContent=r.paid?"✓ Collected":"💷 Take payment";
  $("collOv").classList.add("show")}
$("collNo").onclick=()=>$("collOv").classList.remove("show");
$("collOv").addEventListener("pointerdown",e=>{if(e.target===$("collOv"))$("collOv").classList.remove("show")});
$("collYes").onclick=async()=>{$("collOv").classList.remove("show");if(!collPaid){openPickup(collPno,"sent");return}
  if(readOnly){toast("View only");return}const r=pickupRows().find(x=>x.pno===collPno);if(!r)return;
  for(const t of r.list)await patchTicket(t,{collected:true});toast(`#${collPno} collected`);ticketsChanged()};
$("resetBtn").onclick=()=>{if(readOnly){toast("View only");return}if(Date.now()>=mgrUntil){mgrCheck(()=>$("resetBtn").click(),"Resetting the layout needs a manager");return}
  ask("Reset the layout?","All joined tables split back to their own spots (tables 4, 10 and 11 go back to one table each). Bookings stay on their first table.",()=>{
    const all=new Set();for(let i=1;i<=N;i++)all.add(i);commit(DEFAULT_GROUPS(),all);toast("Layout reset")})};
$("hideHint").onclick=()=>{$("hint").style.display="none";try{localStorage.setItem("t57-3d-hint","0")}catch(e){}};
try{if(localStorage.getItem("t57-3d-hint")==="0")$("hint").style.display="none"}catch(e){}
addEventListener("resize",()=>{fit();applyCam()});

// ---------- dates ----------
function setDate(k){
  layerT="";dateKey=k;$("dateInput").value=k;
  const d=new Date(k+"T12:00:00");const today=todayKey();
  $("dateLabel").textContent=k===today?"Today":d.toLocaleDateString(undefined,{weekday:"short",day:"numeric",month:"short"});
  setDayBanner();
  state=loadLocal(k)||defaultState();synced=loadSynced(k)||(Object.keys(state.bookings).length?null:(()=>{const s=clone(state);s._k=k;return s})());if(sheetGroup)closeSheet();if(typeof closeOrder==="function"&&ord)closeOrder();render();subscribe();if(typeof subscribeTickets==="function")subscribeTickets();
}
// the date banner: another day, or a special / closed day (📅 Website manager → Special open & closed days)
function setDayBanner(){const bn=$("dateBanner");if(!bn)return;const k=dateKey,today=todayKey(),d=new Date(k+"T12:00:00"),note=dayNote(k);
  bn.classList.toggle("show",k!==today||!!note);
  bn.innerHTML=(k!==today?`📅 Viewing ${esc(d.toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"}))}`:"📅 Today")+(note?` · ${esc(note)}`:"")+(k!==today?` <button id="backToday">Back to today</button>`:"")}
function shift(n){const d=new Date(dateKey+"T12:00:00");d.setDate(d.getDate()+n);
  setDate(d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"))}
document.addEventListener("click",e=>{if(e.target.id==="backToday")setDate(todayKey())});
$("prevDay").onclick=()=>shift(-1);$("nextDay").onclick=()=>shift(1);
$("dateInput").addEventListener("change",e=>{if(/^\d{4}-\d{2}-\d{2}$/.test(e.target.value))setDate(e.target.value)});

// ---------- persistence ----------
function setStatus(cls,txt){const s=$("status");s.className="status "+cls;s.textContent=txt}
function loadLocal(k){try{const v=localStorage.getItem(LK+"p23-"+k);return v?sanitize(JSON.parse(v)):null}catch(e){return null}}
function saveLocal(){try{localStorage.setItem(LK+"p23-"+dateKey,JSON.stringify(state));if(synced&&synced._k===dateKey)localStorage.setItem(LK+"p23sync-"+dateKey,JSON.stringify(synced))}catch(e){}}
let synced=null;   // the plan exactly as the cloud last had it ({…, _k: day})
function loadSynced(k){try{const v=JSON.parse(localStorage.getItem(LK+"p23sync-"+k)||"null");if(v){const s=sanitize(v);s._k=k;return s}}catch(e){}return null}
function setSynced(s,k){synced=clone(s);synced._k=k}
let writing=false,again=false,pendingSnap=null;
// the cloud's own time on each copy of the floor plan: a copy older than the newest one seen is out of date (live updates can arrive
// after this tablet has already read a newer copy). Before this, a late copy briefly removed a table just seated here and shut its order screen.
let planSeen={k:"",at:0};
function planOld(k,sn){const at=Date.parse((sn&&sn.metadata&&sn.metadata.updatedAt)||"")||0;if(!at)return false;
  if(planSeen.k!==k)planSeen={k,at:0};if(at<planSeen.at)return true;planSeen.at=at;return false}
function markDirty(k,on){try{on?localStorage.setItem(LK+"p23dirty-"+k,"1"):localStorage.removeItem(LK+"p23dirty-"+k)}catch(e){}}
const isDirty=k=>{try{return localStorage.getItem(LK+"p23dirty-"+k)==="1"}catch(e){return false}};
async function save(){
  try{if(turnTables(state))setTimeout(()=>whenFree(render),0)}catch(e){}
  saveLocal();
  if(!db||readOnly){if(!db)setStatus("local","This device");return}
  if(writing){again=true;return}
  writing=true;setStatus("saving","Saving…");
  const key=dateKey;markDirty(key,true);
  try{
    if(!synced||synced._k!==key){const sv=loadSynced(key);if(sv)synced=sv;else{const sn=await db.doc("plan23/"+key).get();setSynced(sn.exists?sanitize(clone(sn.data())):defaultState(),key)}}
    const base=synced,patch=planPatch(base,state);
    if(Object.keys(patch).length){patch.updatedAt=Date.now();await db.doc("plan23/"+key).update(patch);if(synced===base){setSynced(applyPlanPatch(base,patch),key);saveLocal()}}
    setStatus("live","Saved · live");if(!again)markDirty(key,false);
    // changes other tablets made while this one was saving are picked up straight away
    try{const sn=await db.doc("plan23/"+key).get();if(sn.exists&&key===dateKey&&!again&&!planOld(key,sn)){rebase(sanitize(clone(sn.data())),key);afterRemote()}}catch(e){}}
  catch(err){
    if(err&&err.code==="invalid_argument"){readOnly=true;markDirty(key,false);setStatus("local","View only");toast("You have view-only access")}
    else if(err&&err.code==="quota_exceeded"){setStatus("local","Storage full");toast("Storage is full — couldn't save")}
    else setStatus("local","Not saved — retrying");
    if(err&&err.code==="unavailable"){writing=false;setTimeout(save,800+Math.random()*800);return}
  }
  writing=false;if(again){again=false;save()}
}
// the cloud copy changed: take it, then put back anything this tablet changed that the cloud hasn't got yet
function rebase(server,key){let mine;
  if(synced&&synced._k===key)mine=planPatch(synced,state);
  else{mine={};const A=server.bookings||{};for(const id in state.bookings||{})if(!A[id])mine["b:"+id]=clone(state.bookings[id]);const Q=server.later||{};for(const id in state.later||{})if(!Q[id])mine["q:"+id]=clone(state.later[id])}   // don't know what the cloud had: keep only tables this tablet added
  setSynced(server,key);
  let n=Object.keys(mine).length;state=n?applyPlanPatch(server,mine):clone(server);try{n+=checkBkPend()}catch(e){}saveLocal();if(n&&!writing)save();else if(n)again=true}
function applySnapshotLater(){if(pendingSnap&&!dragging&&!$("sheetOv").classList.contains("show")){const s=pendingSnap;pendingSnap=null;rebase(s,dateKey);afterRemote()}}
// a change from another tablet held back while the booking form was open is never left waiting (the app used to re-download everything every 20s, which hid this)
setInterval(applySnapshotLater,3000);
// another tablet changed the floor: redraw, and if the table open here was paid & cleared over there, say so and close it
// a party moved tables on another tablet: anything not yet sent from this tablet follows them
function followMoves(){for(const L in carts){if(!carts[L]||!carts[L].length||String(L).startsWith("P"))continue;const k=cartOwner[L];if(!k||k==="free"||partyKey(+L)===k)continue;
  const to=Object.keys(state.bookings).find(id=>partyKey(+id)===k);if(to&&to!==L&&!(carts[to]&&carts[to].length)){carts[to]=carts[L];cartOwner[to]=k;delete carts[L];delete cartOwner[L];keepCarts();
    if(ord&&!ord.pickup&&String(ord.lead)===String(L)){ord.lead=+to;sheetGroup=groupFor(+to);toast("Table moved to "+gname(groupFor(+to))+" — your items came too")}}}}
function afterRemote(){try{if(turnTables(state))setTimeout(save,0)}catch(e){}try{followMoves()}catch(e){}whenFree(render);
  if(ord&&!ord.pickup&&$("ordOv").classList.contains("show")){const g=groupFor(ord.lead);
    if(!state.bookings[leadOf(g)]&&!activeFor(g).length){const n=gname(g);delete carts[ord.lead];closeOrder();toast("🔔 "+n+" was paid & cleared on another tablet",4000)}}}
function subscribe(){
  if(!db)return;if(unsub){unsub();unsub=null}
  clearTimeout(loadTimer);
  loadTimer=setTimeout(()=>setStatus("local","Can't reach saved bookings yet"),10000);
  const key=dateKey;
  unsub=db.doc("plan23/"+key).onSnapshot(snap=>{
    if(key!==dateKey)return;
    if(!snap.metadata.fromCache){clearTimeout(loadTimer);if(!writing)setStatus("live","Saved · live")}
    if(snap.metadata.hasPendingWrites)return;
    // after a reload, remember what the cloud had last time so changes made here but never sent still go up
    if(!synced||synced._k!==key){const sv=loadSynced(key);if(sv)synced=sv;else if(isDirty(key)){if(writing)return;markDirty(key,false)}}
    // nothing saved in the cloud for this day (new day, or a manager reset): show a clean floor, not an old copy kept on this tablet
    if(!snap.exists){setSynced(defaultState(),key);if(Object.keys(state.bookings||{}).length||(state.done||[]).length){state=defaultState();saveLocal();for(const k in carts)delete carts[k];for(const k in cartOwner)delete cartOwner[k];keepCarts();render()}return}
    if(planOld(key,snap))return;   // an older copy arriving late (another tablet's save from a moment ago): never step back to it
    const s=sanitize(clone(snap.data()));
    if((dragging||$("sheetOv").classList.contains("show"))&&view!=="guest"){pendingSnap=s;return}   // only the booking form / a drag holds updates back
    rebase(s,key);afterRemote();if(view==="guest")renderGuest();if(typeof syncCalls==="function")syncCalls();
  },err=>{clearTimeout(loadTimer);setStatus("local",err&&err.code==="revoked"?"Offline":"This device")});
}

// ---------- toast ----------
function toast(m,ms){const t=$("toast");t.textContent=m;t.classList.add("show");clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove("show"),ms||2200)}

