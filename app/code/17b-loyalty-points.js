// ---------- ⭐ Loyalty points (⭐ Manager → App manager → Loyalty points) ----------
// Off until the manager switches it on. Then the app card works like this:
//   first scan ever  → the welcome offer: today's loyalty % (Settings, or the special event %) off this bill, once per card for good
//   every scan after → no discount; the card is put on the bill and earns points when the bill is paid (£1 = 10 points by default)
//   rewards          → staff tap Use on the card's sheet: the points come off and the dish goes free on this bill
// Where things live (the shared database, so every tablet, the till and the app see the same numbers):
//   settings/app "pts"  the switch, points per £1 and the rewards list      loypts/<code>  the card's points balance
//   loylog/<id>         every scan, welcome offer, points earned, reward used and manual change (the record)
//   loybill/<ticket>    which card is on an open bill (kept off the ticket itself: guests' table QR pages can read tickets)
// The app reads the balance and its history through the order service (POST {a:"pts"}). Training mode never saves points.
const PTS_RW_DEF=[{pts:500,k:"item",n:"Pizza all'Aglio"},{pts:1000,k:"cat",cat:"Desserts"}];
function cleanPtsRw(r){r=r&&typeof r==="object"?r:{};const pts=Math.max(0,Math.min(100000,Math.round(+r.pts)||0)),k=r.k==="cat"?"cat":"item";
  return k==="cat"?{pts,k,cat:str(r.cat,40)}:{pts,k,n:str(r.n,100)}}
function cleanPts(v){v=v&&typeof v==="object"?v:{};
  const per=v.per===undefined||v.per===null||v.per===""?10:Math.max(1,Math.min(100,Math.round(+v.per)||10));
  const rw=(Array.isArray(v.rw)?v.rw:PTS_RW_DEF).slice(0,10).map(cleanPtsRw).filter(r=>r.pts>0&&(r.cat||r.n)).sort((a,b)=>a.pts-b.pts);
  return {on:v.on===true,per,rw:rw.map(r=>Object.assign(r,{t:ptsWhat(r)}))}}
const ptsDish=n=>EN_OF[n]||n;
function ptsWhat(r){return r.k==="cat"?"Free "+r.cat.toLowerCase().replace(/s$/,"")+" (any one)":"Free "+ptsDish(r.n).toLowerCase()}
let ptsCfg=cleanPts(null);const ptsCache={},ptsAsk={};
const ptsFor=total=>Math.max(0,Math.floor((+total||0)*ptsCfg.per+1e-6));
const ptsBase=()=>db?(db.base||db):null;
function cleanPtsDoc(v){v=v&&typeof v==="object"?v:{};const n=x=>Math.max(0,Math.round(+x||0));return {bal:n(v.bal),earned:n(v.earned),spent:n(v.spent),wel:+v.wel||0,at:+v.at||0}}
async function ptsGet(code){const sn=await ptsBase().doc("loypts/"+code).get();const p=cleanPtsDoc(sn&&sn.exists?sn.data():null);ptsCache[code]=p;return p}
async function ptsPut(code,p){p=Object.assign(cleanPtsDoc(p),{at:Date.now()});await ptsBase().doc("loypts/"+code).set(p);ptsCache[code]=p;return p}
async function ptsLog(e){if(TRAIN||readOnly)return;try{await ptsBase().doc("loylog/"+uid()).set(Object.assign({by:waiter?waiter.name:"",at:Date.now()},e))}catch(_){}}
// which card is on a bill: loyBills[first ticket id] = {code,name} or null (none); unknown = look it up
const loyBills={},loyAsk={};
function loyBillOf(B){const id=B.anchor&&B.anchor.id;if(!id)return null;if(id in loyBills)return loyBills[id];loyBillPeek(id);return null}
const loyBillClean=d=>d&&!d.off&&/^[A-Z0-9]{8}$/.test(d.code||"")?{code:d.code,name:str(d.name,40)||"Customer"}:null;
function loyBillPeek(id){if(loyAsk[id]||!ptsBase())return;loyAsk[id]=1;
  ptsBase().doc("loybill/"+id).get().then(sn=>{loyBills[id]=loyBillClean(sn&&sn.exists?sn.data():null);if(loyBills[id]&&ord&&$("ordOv").classList.contains("show")&&!ord.review)renderOrder()}).catch(()=>{}).finally(()=>{delete loyAsk[id]})}
async function loyBillSet(id,v){loyBills[id]=v;if(TRAIN||readOnly)return;await ptsBase().doc("loybill/"+id).set(v?Object.assign({},v,{at:Date.now()}):{off:true,at:Date.now()})}
// paying: always ask the database (another tablet may have scanned the card), this tablet's copy if offline
async function loyBillGet(id){if(TRAIN)return loyBills[id]||null;try{const sn=await ptsTimeout(ptsBase().doc("loybill/"+id).get(),5000);loyBills[id]=loyBillClean(sn&&sn.exists?sn.data():null)}catch(_){}return loyBills[id]||null}
const ptsWhere=()=>ord?(ord.pickup?"Takeaway #"+ord.pno:gname(curGroup())):"";
const ptsTimeout=(p,ms)=>Promise.race([p,new Promise((_,no)=>setTimeout(()=>no(new Error("timeout")),ms||8000))]);
// the card's balance for the bill panel, looked up once in the background
function ptsPeek(code){if(ptsCache[code]||ptsAsk[code]||!ptsBase())return;ptsAsk[code]=1;ptsGet(code).then(()=>{if(ord&&$("ordOv").classList.contains("show")&&!ord.review)renderOrder()}).catch(()=>{}).finally(()=>{delete ptsAsk[code]})}
// the gold button (and the points line) under the bill
function loyBtnHtml(B){
  const L=loyNow();
  if(!ptsCfg.on)return L.pct?`<button class="btn loybtn" data-f="loy">${B.disc&&B.disc.reason==="Loyalty card"?"⭐ Loyalty card on · scan another":"⭐ Scan loyalty card · "+L.pct+"% off"}</button>`:"";
  const c=loyBillOf(B);
  if(!c)return `<button class="btn loybtn" data-f="loy">⭐ Scan loyalty card${L.pct?" · "+L.pct+"% first visit, then points":" · points"}</button>`;
  const p=ptsCache[c.code];if(!p)ptsPeek(c.code);
  return `<div class="rc-l rc-pay"><span>⭐ ${esc(c.name)} · loyalty points${p?` (has ${p.bal})`:""}</span><span>+${ptsFor(B.total)} when paid</span></div>
    <button class="btn loybtn" data-f="loy">⭐ ${esc(c.name)}${p?" · "+p.bal+" points":""} · rewards</button>`}
// a card was scanned and found (c = the card as it was before this scan)
async function ptsScan(code,c){
  $("discOv").classList.remove("show");
  const B=billOf(ordTickets());if(!B.anchor){toast("Send the order first");return}
  if(!ptsBase()){toast("Not connected. Try again in a moment");return}
  let p;try{p=await ptsTimeout(ptsGet(code))}catch(e){toast("Couldn't check the points. Try again");return}
  const name=str(c.name,40)||"Customer",L=loyNow(),where=ptsWhere();
  // the welcome offer: only on a card's very first scan (cards scanned before points were switched on have had it)
  const first=!p.wel&&!(+c.uses>0)&&L.pct>0;
  try{await ptsTimeout(loyBillSet(B.anchor.id,{code,name}))}catch(e){delete loyBills[B.anchor.id];toast("Couldn't save the card on this bill. Try again");return}
  if(first){
    if(!TRAIN&&!readOnly){try{await ptsPut(code,Object.assign(p,{wel:Date.now()}))}catch(e){toast("Couldn't save the card. Try again");loyBillSet(B.anchor.id,null).catch(()=>{});return}}
    await ptsLog({k:"welcome",code,name,pct:L.pct,where,what:L.pct+"% welcome offer"+(L.ev?" · "+(L.ev.name||"special event"):"")});
    await setDisc({type:"pct",value:L.pct,reason:"Loyalty card",note:("Welcome offer · "+name+(L.ev?" · "+(L.ev.name||"special event"):"")).slice(0,80)},true);
  }else{await ptsLog({k:"scan",code,name,where,bal:p.bal});ticketsChanged()}
  renderOrder();openPts(code,first?L.pct:0);
}
// the card's sheet: balance, what this bill will add, and the rewards to use now
let ptsSheet=null;
function openPts(code,welcome){
  const B=billOf(ordTickets()),c=loyBillOf(B);if(!c||c.code!==code){openLoyScan();return}
  ptsSheet={code,name:c.name,welcome:welcome||0,msg:""};
  openX("pts","⭐ "+c.name,"Loyalty card "+code.slice(0,4)+" "+code.slice(4),e=>{const b=e.target.closest("button");if(!b)return;
    if(b.dataset.ptsrw!==undefined){ptsRedeem(+b.dataset.ptsrw);return}
    if(b.hasAttribute("data-ptsscan")){closeX();openLoyScan();return}
    if(b.hasAttribute("data-ptsoff")){const B2=billOf(ordTickets());if(B2.anchor){loyBillSet(B2.anchor.id,null).catch(()=>{});ptsLog({k:"off",code,name:c.name,where:ptsWhere()});renderOrder()}closeX();toast("Loyalty card taken off this bill");return}
  });
  renderPts();if(!ptsCache[code])ptsGet(code).then(renderPts).catch(()=>{});
}
const ptsFits=(l,r)=>!isDeal(l.n)&&!isPizzaAddon(l.n)&&(r.k==="cat"?catOf(l.n)===r.cat:(l.n===r.n||l.n===xlName(r.n)));
function ptsLine(B,r){
  const fits=B.lines.filter(l=>!l.d&&ptsFits(l,r));
  return fits.sort((a,b)=>a.p-b.p)[0]||null}   // the reward is one dish: the plain size when there's a choice
function renderPts(){if(xKind!=="pts"||!ptsSheet)return;const S=ptsSheet,p=ptsCache[S.code],B=billOf(ordTickets()),bal=p?p.bal:0;
  const wel=S.welcome?`<p style="font-size:18px;font-weight:800;color:var(--pine);text-align:center;margin:4px 0 10px">🎉 First visit: ${S.welcome}% welcome offer is on this bill</p>`
    :p&&p.wel?`<p class="trial" style="text-align:center">Welcome offer already used on ${new Date(p.wel).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"})}. From now on this card collects points.</p>`:"";
  $("xBody").innerHTML=wel+`<div class="loybig"><b>${p?bal+" points":"…"}</b><span>This bill adds +${ptsFor(B.total)} points when it's paid (£1 = ${ptsCfg.per} points)</span></div>`+
    (S.msg?`<p class="trial">${esc(S.msg)}</p>`:"")+
    `<div class="gl-title"><span>🎁 Rewards</span></div>`+
    (ptsCfg.rw.length?ptsCfg.rw.map((r,i)=>{const ok=p&&bal>=r.pts,line=ptsLine(B,r);
      return `<div class="gprow"><span style="flex:1"><b>${r.pts} points · ${esc(r.t)}</b><small>${!p?"Checking…":!ok?"Needs "+(r.pts-bal)+" more points":line?"Ready: "+esc(line.n)+" on this bill goes free (−"+money(line.p)+")":B.lines.some(l=>ptsFits(l,r))?"Ready: already free on this bill (one per dish)":"Ready: add the "+esc(r.k==="cat"?r.cat.toLowerCase().replace(/s$/,""):ptsDish(r.n))+" to the bill and send it first"}</small></span><button class="btn ${ok&&line?"pri":"sec"}" data-ptsrw="${i}" ${ok&&line?"":"disabled"}>Use</button></div>`}).join(""):`<p class="trial">No rewards set yet (⭐ Manager → App manager → Loyalty points).</p>`)+
    `<p class="trial">Points are added by themselves when the bill is paid.</p>`;
  $("xFoot").innerHTML=`<button class="btn sec" data-ptsoff>Take card off bill</button><button class="btn sec" data-ptsscan>Scan another card</button><button class="btn pri" data-xdone>Done</button>`}
let ptsBusy=false;
async function ptsRedeem(i){const S=ptsSheet,r=ptsCfg.rw[i];if(!S||!r||ptsBusy)return;if(readOnly){toast("View only");return}
  const B=billOf(ordTickets()),line=ptsLine(B,r);if(!B.anchor||!line){renderPts();return}
  ask("Use "+r.pts+" points?",S.name+" gets "+line.n+" free (−"+money(line.p)+"). The points come off the card now.",async()=>{
    if(ptsBusy)return;ptsBusy=true;
    try{let p;try{p=await ptsTimeout(ptsGet(S.code))}catch(e){S.msg="Couldn't check the points. Nothing has been used. Try again.";renderPts();return}
      if(p.bal<r.pts){S.msg="Not enough points any more ("+p.bal+").";renderPts();return}
      const B2=billOf(ordTickets()),l2=ptsLine(B2,r);if(!B2.anchor||!l2){renderPts();return}
      const apply=()=>patchTicket(B2.anchor,{idisc:{...B2.idisc,[l2.k]:{t:"amt",v:l2.p,r:"Reward "+r.pts+" pts",by:waiter?waiter.name:""}}});
      if(TRAIN){await apply();ticketsChanged();renderOrder();S.msg="🎓 Training: "+l2.n+" is free on this bill. Points are NOT taken off in training.";renderPts();return}
      const bal=p.bal-r.pts;
      try{await ptsPut(S.code,Object.assign(p,{bal,spent:p.spent+r.pts}))}catch(e){S.msg="Couldn't save. Nothing has been used. Try again.";renderPts();return}
      try{await apply()}catch(e){try{await ptsPut(S.code,Object.assign(p,{bal:bal+r.pts,spent:p.spent-r.pts}))}catch(_){}S.msg="Couldn't put the reward on the bill. The points are back. Try again.";renderPts();return}
      await ptsLog({k:"redeem",code:S.code,name:S.name,pts:-r.pts,bal,rw:r.t,what:"1 × "+l2.n+" free (−"+money(l2.p)+")",amt:l2.p,where:ptsWhere()});
      ticketsChanged();renderOrder();S.msg="✅ "+l2.n+" is free on this bill. "+r.pts+" points used, "+bal+" left.";renderPts()}
    finally{ptsBusy=false}})}
// the bill was paid: add its points to the card, once (the record "loylog/e-<bill>" can only ever be made once)
async function ptsEarn(billId,c,total,where){const n=ptsFor(total);if(!billId||!c||!ptsCfg.on||n<=0)return;
  if(TRAIN){setTimeout(()=>toast("🎓 Training: "+c.name+" would get +"+n+" points (not saved)",4500),2500);return}
  const base=ptsBase();if(!base||typeof base.claim!=="function")return;
  try{const p=await ptsTimeout(ptsGet(c.code)),bal=p.bal+n;
    const won=await ptsTimeout(base.claim("loylog","e-"+billId,{k:"earn",code:c.code,name:c.name,pts:n,bal,amt:Math.round(total*100)/100,where,by:waiter?waiter.name:"",at:Date.now()}));
    if(!won)return;   // already added on another tablet
    await ptsPut(c.code,Object.assign(p,{bal,earned:p.earned+n}));
    setTimeout(()=>toast(`⭐ ${c.name}: +${n} points · ${bal} in total`,4500),2500)}
  catch(e){setTimeout(()=>toast("⚠ "+c.name+"'s points weren't saved. Add "+n+" in ⭐ Manager → App manager → Loyalty points",8000),2500)}}

// ---- the manager's page: switch, points per £1, rewards, look up a card, and the record ----
let ptsMgr={code:"",card:null,pts:null,log:null,recent:null,msg:""};
function ptsRows(list){return list.length?list.map(e=>{const d=e;const k={welcome:"🎉 Welcome offer",scan:"⭐ Scanned",earn:"➕ Points earned",redeem:"🎁 Reward used",adjust:"✏️ Changed by hand",off:"↩ Taken off a bill"}[d.k]||d.k;
  return `<div class="gprow"><span style="flex:1"><b>${k}${d.pts?` · ${d.pts>0?"+":""}${d.pts} pts`:""}${d.name?" · "+esc(d.name):""}</b><small>${esc(promoWhen(+d.at||0))} · ${esc(String(d.code||""))}${d.what?" · "+esc(d.what):""}${d.amt&&d.k==="earn"?" · bill "+money(+d.amt):""}${d.where?" · "+esc(d.where):""}${d.by?" · "+esc(d.by):""}${d.bal!==undefined?" · balance "+d.bal:""}</small></span></div>`}).join(""):`<p class="trial">Nothing yet.</p>`}
function openPtsMgr(){ptsMgr.msg="";
  openX("ptsmgr","⭐ Loyalty points","Welcome offer on the first scan, then points for every £1, and free dishes for points",async e=>{const b=e.target.closest("button");if(!b)return;
    if(b.hasAttribute("data-pmback")){closeX();openAppMgr();return}
    if(b.hasAttribute("data-pmon")){const on=!ptsCfg.on;
      ask(on?"Switch loyalty points on?":"Switch loyalty points off?",on?"From now: a card's first scan gets the welcome offer, then every bill with the card earns "+ptsCfg.per+" points per £1, and the app shows customers their points. Nothing is sent to customers.":"Cards go back to the "+settings.loyPct+"% off every time. Points stay saved on every card, ready for when it's back on.",()=>ptsSave({on}));return}
    if(b.hasAttribute("data-pmwel")){closeX();settingsAt("sLoy");return}
    if(b.hasAttribute("data-pmadd")){const f=ptsForm();f.rw.push({pts:(f.rw.length?f.rw[f.rw.length-1].pts:0)+500,k:"cat",cat:"Desserts"});ptsDraft=f;renderPtsMgr();return}
    if(b.dataset.pmdel!==undefined){const f=ptsForm();f.rw.splice(+b.dataset.pmdel,1);ptsDraft=f;renderPtsMgr();return}
    if(b.dataset.pmk){const f=ptsForm(),r=f.rw[+b.dataset.pmi];if(r){r.k=b.dataset.pmk;if(r.k==="cat"&&!r.cat)r.cat="Desserts";if(r.k==="item"&&!r.n)r.n="Pizza all'Aglio"}ptsDraft=f;renderPtsMgr();return}
    if(b.hasAttribute("data-pmsave")){ptsSave(ptsForm());return}
    if(b.hasAttribute("data-pmfind")){ptsFind(($("pmCode")||{}).value);return}
    if(b.hasAttribute("data-pmadj")){ptsAdjust();return}
    if(b.hasAttribute("data-pmrecent")){ptsRecent();return}
  });ptsDraft=null;renderPtsMgr()}
let ptsDraft=null;
function ptsForm(){const f=JSON.parse(JSON.stringify(ptsDraft||ptsCfg));if(!$("pmPer"))return f;
  f.per=$("pmPer").value;f.rw=[...document.querySelectorAll("[data-pmrw]")].map((row,i)=>{const r=f.rw[i]||{k:"cat"};const sel=row.querySelector("select");
    return r.k==="cat"?{pts:row.querySelector("input").value,k:"cat",cat:sel?sel.value:r.cat}:{pts:row.querySelector("input").value,k:"item",n:sel?sel.value:r.n}});return f}
async function ptsSave(patch){if(readOnly){toast("View only");return}if(!db){toast("Not connected — try again");return}
  const f=cleanPts(Object.assign({},ptsCfg,ptsDraft||{},patch));
  try{const sn=await db.doc("settings/app").get();const cur=sn&&sn.exists?sn.data()||{}:{};await db.doc("settings/app").set(Object.assign({},cur,{pts:f,updatedAt:Date.now()}));
    ptsCfg=f;ptsDraft=null;appDoc=cleanApp(Object.assign({},cur,{pts:f}));toast(patch&&patch.on!==undefined&&Object.keys(patch).length===1?(f.on?"⭐ Loyalty points are ON":"Loyalty points are off"):"Saved: live in the app")}
  catch(e){toast("Couldn't save — try again");return}renderPtsMgr()}
async function ptsFind(raw){const code=loyCode(raw);ptsMgr={...ptsMgr,code,card:null,pts:null,log:null,msg:""};
  if(code.length!==8){ptsMgr.msg="Type the 8 letters and numbers under the barcode, or scan it.";renderPtsMgr();return}
  const base=ptsBase();if(!base){ptsMgr.msg="Not connected.";renderPtsMgr();return}
  ptsMgr.msg="Looking…";renderPtsMgr();
  try{const sn=await base.doc("loyalty/"+code).get();const c=sn&&sn.exists?sn.data():null;
    if(!c||c.off){ptsMgr.msg=c?"That card was deleted by its owner (Delete my data in the app).":"No card with that code.";renderPtsMgr();return}
    ptsMgr.card=c;ptsMgr.pts=await ptsGet(code);
    const lg=await base.collection("loylog").where("code","==",code).get();ptsMgr.log=lg.docs.map(d=>d.data()).sort((a,b)=>(+b.at||0)-(+a.at||0)).slice(0,60);ptsMgr.msg=""}
  catch(e){ptsMgr.msg="Couldn't look it up. Try again."}renderPtsMgr()}
async function ptsAdjust(){const M=ptsMgr;if(!M.card||!M.pts)return;if(readOnly){toast("View only");return}if(TRAIN){toast("🎓 Training: points aren't changed in training");return}
  const n=Math.round(+($("pmAdj")||{}).value||0),why=str((($("pmWhy")||{}).value||"").trim(),80);
  if(!n){toast("Type the points to add, or −points to take off");return}if(!why){toast("Say why, for the record");return}
  managerGate(async()=>{try{const p=await ptsGet(M.code),bal=Math.max(0,p.bal+n);await ptsPut(M.code,Object.assign(p,{bal,earned:n>0?p.earned+n:p.earned,spent:n<0?p.spent-n:p.spent}));
      await ptsLog({k:"adjust",code:M.code,name:str(M.card.name,40),pts:bal-p.bal+0,bal,what:why});toast("Points saved: "+bal);ptsFind(M.code)}catch(e){toast("Couldn't save — try again")}},"Changing points by hand needs a manager")}
async function ptsRecent(){const base=ptsBase();if(!base)return;ptsMgr.recent=null;ptsMgr.msg="";renderPtsMgr();
  try{const c=base.collection("loylog"),since=new Date(Date.now()-14*864e5).toISOString();
    const rows=typeof c.changedSince==="function"?await c.changedSince(since):(await c.get()).docs.map(d=>({data:d.data()}));
    ptsMgr.recent=rows.map(r=>r.data||{}).filter(d=>(+d.at||0)>Date.now()-14*864e5).sort((a,b)=>(+b.at||0)-(+a.at||0)).slice(0,300)}
  catch(e){ptsMgr.recent=[];toast("Couldn't load the record — try again")}renderPtsMgr()}
function renderPtsMgr(){if(xKind!=="ptsmgr")return;const f=cleanPts(ptsDraft||ptsCfg),on=ptsCfg.on,L=loyNow(),M=ptsMgr,cats=promoCats();
  const dishes=Object.values(ITEMS).filter(x=>!x.half&&!x.xl&&!x.hidden&&!x.deal&&!isPizzaAddon(x.n)&&cats.includes(x.cat)).map(x=>x.n).sort();
  $("xBody").innerHTML=
    `<button class="btn ${on?"pri":"sec"}" data-pmon style="width:100%;max-width:none;min-height:60px;font-size:19px;margin:2px 0 8px">${on?"⭐ Loyalty points are ON · tap to switch off":"Loyalty points are OFF · tap to switch on"}</button>
     <p class="trial">${on?"Live in the app and at the till.":"While it's off, the app card works as before: "+(settings.loyPct?settings.loyPct+"% off every time it's scanned.":"no discount (0% in Settings).")+" Set everything up below first; switching on is one tap."}</p>
     <div class="gl-title"><span>🎉 Welcome offer (first scan only)</span></div>
     <button class="gprow gbtn" data-pmwel><span><b>${L.pct?L.pct+"% off the first bill":"No welcome offer (0%)"}${L.ev?" · "+esc(loyEvLabel(L.ev)):""}</b><small>The loyalty card % in ⭐ Manager → Settings, with its special event % for a month or a season. Each card gets it once, ever.</small></span><span class="chev">›</span></button>
     <div class="gl-title"><span>➕ Points</span></div>
     <div class="fld" style="margin:8px 0"><label for="pmPer">Points for every £1 paid (after discounts, not tips)</label><input id="pmPer" type="number" inputmode="numeric" min="1" max="100" value="${f.per}"></div>
     <div class="gl-title"><span>🎁 Rewards</span></div>
     <p class="trial">Staff see these when they scan a card. The dish goes free on the bill and the points come off.</p>`+
    f.rw.map((r,i)=>`<div data-pmrw class="pqrow" style="margin:6px 0;align-items:center;gap:8px;flex-wrap:wrap"><input type="number" inputmode="numeric" min="10" max="100000" step="10" value="${r.pts}" style="width:100px" aria-label="Points"><span>points =</span>
      <span class="dchips" style="margin:0"><button data-pmk="item" data-pmi="${i}" class="${r.k==="item"?"on":""}">A dish</button><button data-pmk="cat" data-pmi="${i}" class="${r.k==="cat"?"on":""}">Any from a section</button></span>
      ${r.k==="cat"?`<select aria-label="Section">${cats.map(k=>`<option ${k===r.cat?"selected":""}>${esc(k)}</option>`).join("")}</select>`:`<select aria-label="Dish">${dishes.map(n=>`<option value="${esc(n)}" ${n===r.n?"selected":""}>${esc(ptsDish(n))}</option>`).join("")}</select>`}
      <button class="btn sec" data-pmdel="${i}">Remove</button></div>`).join("")+
    `<div class="pqrow" style="margin:6px 0 12px"><button class="btn sec" data-pmadd>＋ Add a reward</button><button class="btn pri" data-pmsave>Save points & rewards</button></div>
     <div class="gl-title"><span>🔎 Look up a card</span></div>
     <div class="pqrow" style="gap:8px;align-items:end"><div class="fld" style="flex:1;margin:0"><label for="pmCode">Scan the barcode or type the code</label><input id="pmCode" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(M.code)}" placeholder="e.g. K7QM 4X2P"></div><button class="btn pri" data-pmfind>Look up</button></div>`+
    (M.msg?`<p class="trial">${esc(M.msg)}</p>`:"")+
    (M.card&&M.pts?`<div class="loybig" style="margin-top:12px"><b>${M.pts.bal} points</b><span>${esc(str(M.card.name,40))} · earned ${M.pts.earned} · used ${M.pts.spent} · welcome offer ${M.pts.wel||+M.card.uses>0?"used":"not used yet"}</span></div>
      <div class="pqrow" style="gap:8px;flex-wrap:wrap;align-items:end"><div class="fld" style="width:120px;margin:0"><label for="pmAdj">Add points (−50 takes off)</label><input id="pmAdj" type="number" inputmode="numeric"></div><div class="fld" style="flex:1;margin:0"><label for="pmWhy">Why (for the record)</label><input id="pmWhy" maxlength="80" placeholder="e.g. forgot to scan on Friday"></div><button class="btn sec" data-pmadj>Save</button></div>
      <div class="gl-title"><span>This card's record</span></div>${ptsRows(M.log||[])}`:"")+
    `<div class="gl-title"><span>📜 Record: every scan, welcome offer, points and reward</span></div>`+
    (M.recent?ptsRows(M.recent):`<button class="btn sec" data-pmrecent>Show the last 14 days</button>`);
  $("xFoot").innerHTML=`<button class="btn sec" data-pmback>‹ App manager</button><button class="btn sec" data-xdone>Close</button>`;
  const pc=$("pmCode");if(pc)pc.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();ptsFind(pc.value)}}}


