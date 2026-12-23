// ---------- 🎟 Promo QR codes (⭐ Manager → App manager → Promo QR codes) ----------
// One-time codes for a treasure hunt or an Instagram post: "first to bring this in gets a free pizza".
// Each code is P57 + 8 random letters/digits (about a trillion possibilities, so made-up codes don't exist in the system).
// The manager picks the reward per batch (a free dish from a section, a named dish, £ off or % off), then prints the
// QR on the till printer and/or saves a picture for Instagram. Codes live in "promos/<code>".
// Scanning: same scanner as the loyalty card (on an open bill, or typed in the loyalty box). The code is used up by a
// first-wins claim ("promoclaim/<code>": an insert that only one device can ever make, on the till hub or online),
// so two tablets scanning the same copy at the same moment can't both get it. No connection = no reward (never guessed).
const PROMO_ABC="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // no I, O, 0, 1: easy to read out
const PROMO_RE=/^P57[A-HJ-NP-Z2-9]{8}$/;
const promoCode=v=>String(v||"").toUpperCase().replace(/[^A-Z0-9]/g,"");
function newPromoCode(){const a=new Uint8Array(8);crypto.getRandomValues(a);return "P57"+[...a].map(x=>PROMO_ABC[x%32]).join("")}
const promoCats=()=>CATS.filter(k=>catHas(k)&&k!=="Deals"&&k!=="Sauces & Extras");
function cleanPromo(v){v=v&&typeof v==="object"?v:{};const r=v.rw&&typeof v.rw==="object"?v.rw:{};
  const k=["cat","item","amt","pct"].includes(r.k)?r.k:"cat";
  const rw=k==="cat"?{k,cat:str(r.cat,40)||"Pizza"}:k==="item"?{k,n:str(r.n,100)}:{k,v:Math.max(0,Math.min(k==="pct"?100:500,+r.v||0))};
  const u=v.used&&typeof v.used==="object"?{at:+v.used.at||0,by:str(v.used.by,40),where:str(v.used.where,60),what:str(v.used.what,100),amt:+v.used.amt||0}:null;
  return {code:str(v.code,11),title:str(v.title,30),camp:str(v.camp,40),rw,to:/^\d{4}-\d\d-\d\d$/.test(v.to||"")?v.to:"",at:+v.at||0,by:str(v.by,40),off:!!v.off,used:u}}
function promoWhat(rw){return rw.k==="cat"?"Free "+rw.cat.toLowerCase().replace(/s$/,"")+" (any one)":rw.k==="item"?"Free "+rw.n:rw.k==="amt"?money(rw.v)+" off the bill":rw.v+"% off the bill"}
function promoTitleFor(rw){return (rw.k==="cat"?"FREE "+rw.cat.replace(/s$/,""):rw.k==="item"?"FREE "+rw.n:rw.k==="amt"?"£"+rw.v+" OFF":rw.v+"% OFF").toUpperCase().slice(0,30)}
const promoWhen=ms=>new Date(ms).toLocaleString("en-GB",{weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
// QR grid ("0101…" rows) for a code, from the same QR maker as the table labels
async function promoQrRows(text){if(!(await loadQr()))return null;
  const tmp=document.createElement("div");tmp.style.display="none";document.body.appendChild(tmp);
  try{const q=new window.QRCode(tmp,{text,width:64,height:64,correctLevel:window.QRCode.CorrectLevel.M})._oQRCode,n=q.getModuleCount(),rows=[];
    for(let r=0;r<n;r++){let row="";for(let c=0;c<n;c++)row+=q.isDark(r,c)?"1":"0";rows.push(row)}return rows}catch(_){return null}finally{tmp.remove()}}

// ---- the manager's page ----
let promoList={},promoClaims={},promoUnsub=[],promoForm={k:"cat",cat:"Pizza",n:"",v:"",title:"",camp:"",count:1,to:""},promoShowUsed=false;
const promoBase=()=>db?(db.base||db):null;
function promoStop(){promoUnsub.forEach(f=>{try{f()}catch(_){}});promoUnsub=[]}
function openPromoMgr(){promoStop();const B=promoBase();
  if(B){promoUnsub.push(B.collection("promos").onSnapshot(sn=>{const m={};sn.docs.forEach(d=>m[d.id]=cleanPromo(d.data()));promoList=m;if(xKind==="promo")renderPromoMgr()},()=>{}));
    promoUnsub.push(B.collection("promoclaim").onSnapshot(sn=>{const m={};sn.docs.forEach(d=>m[d.id]=d.data()||{});promoClaims=m;if(xKind==="promo")renderPromoMgr()},()=>{}))}
  openX("promo","🎟 Promo QR codes","One-time codes: the first person to bring one in gets the reward, then it's used up",e=>{
    const b=e.target.closest("button");if(!b)return;
    if(b.hasAttribute("data-pback")){promoStop();closeX();openAppMgr();return}
    if(b.dataset.prk){promoRead();promoForm.k=b.dataset.prk;renderPromoMgr();return}
    if(b.hasAttribute("data-pmake")){promoRead();makePromos();return}
    if(b.hasAttribute("data-pused")){promoShowUsed=!promoShowUsed;renderPromoMgr();return}
    if(b.dataset.popen){openPromo(b.dataset.popen);return}
  });renderPromoMgr()}
function promoRead(){if(!$("pfTitle"))return;const v=id=>($(id)||{}).value||"";
  Object.assign(promoForm,{cat:v("pfCat")||promoForm.cat,n:v("pfItem")||promoForm.n,v:v("pfVal"),title:v("pfTitle").trim(),camp:v("pfCamp").trim(),count:Math.max(1,Math.min(20,Math.round(+v("pfCount")||1))),to:v("pfTo")})}
function promoStatus(p){const c=promoClaims[p.code];
  if(p.used||c){const u=p.used||{at:+c.at||0,by:str(c.by,40),where:str(c.where,60)};return {k:"used",t:"✅ Claimed "+(u.at?promoWhen(u.at):"")+(u.where?" · "+u.where:"")+(u.by?" · "+u.by:"")}}
  if(p.off)return {k:"off",t:"🚫 Cancelled"};
  if(p.to&&todayKey()>p.to)return {k:"off",t:"⌛ Ended "+shortDate(p.to)};
  return {k:"live",t:"🟢 Not found yet"+(p.to?" · until "+shortDate(p.to):"")}}
function renderPromoMgr(){if(xKind!=="promo")return;const f=promoForm,cats=promoCats();
  const all=Object.values(promoList).sort((a,b)=>b.at-a.at),live=all.filter(p=>promoStatus(p).k==="live"),done=all.filter(p=>promoStatus(p).k!=="live");
  const dishes=Object.values(ITEMS).filter(x=>!x.half&&!x.xl&&!x.hidden&&!x.deal&&!isPizzaAddon(x.n)&&cats.includes(x.cat)).map(x=>x.n).sort();
  const sugg=promoTitleFor(f.k==="cat"?{k:"cat",cat:f.cat}:f.k==="item"?{k:"item",n:f.n||dishes[0]||""}:{k:f.k,v:+f.v||(f.k==="pct"?20:10)});
  const row=p=>{const s=promoStatus(p);return `<button class="gprow gbtn" data-popen="${esc(p.code)}"><span><b>${esc(p.title||promoTitleFor(p.rw))} · <span style="font-family:ui-monospace,monospace">${esc(p.code)}</span></b><small>${esc(promoWhat(p.rw))}${p.camp?" · "+esc(p.camp):""}<br>${esc(s.t)}</small></span><span class="chev">›</span></button>`};
  $("xBody").innerHTML=
    `<div class="gl-title"><span>＋ Make new codes</span></div>
     <p class="trial">Every code is different and only works once. Print it on the till printer to hide round town, or save it as a picture for Instagram. Codes that aren't on this list are turned down at the till.</p>
     <div class="gl-title"><span>What do they win?</span></div>
     <div class="dchips">${[["cat","🍕 A free dish from a section"],["item","🍝 A free named dish"],["amt","£ off the bill"],["pct","% off the bill"]].map(([k,t])=>`<button data-prk="${k}" class="${f.k===k?"on":""}">${t}</button>`).join("")}</div>`+
    (f.k==="cat"?`<div class="fld" style="margin:8px 0"><label for="pfCat">Section (any one dish from it is free: the dearest one on the bill)</label><select id="pfCat">${cats.map(k=>`<option ${k===f.cat?"selected":""}>${esc(k)}</option>`).join("")}</select></div>`:
     f.k==="item"?`<div class="fld" style="margin:8px 0"><label for="pfItem">Dish</label><select id="pfItem">${dishes.map(n=>`<option ${n===f.n?"selected":""}>${esc(n)}</option>`).join("")}</select></div>`:
     `<div class="fld" style="margin:8px 0"><label for="pfVal">${f.k==="amt"?"Pounds off the bill":"Percent off the bill"}</label><input id="pfVal" type="number" inputmode="decimal" min="1" max="${f.k==="pct"?100:500}" value="${esc(String(f.v||""))}" placeholder="${f.k==="pct"?"20":"10"}"></div>`)+
    `<div class="fld" style="margin:8px 0"><label for="pfTitle">Headline printed on it (blank = ${esc(sugg)})</label><input id="pfTitle" maxlength="30" value="${esc(f.title)}" placeholder="${esc(sugg)}"></div>
     <div class="fld" style="margin:8px 0"><label for="pfCamp">Name for this hunt (just for you, optional)</label><input id="pfCamp" maxlength="40" value="${esc(f.camp)}" placeholder="Instagram hunt, December"></div>
     <div class="pqrow" style="gap:10px"><div class="fld" style="flex:1;margin:8px 0"><label for="pfCount">How many codes</label><input id="pfCount" type="number" inputmode="numeric" min="1" max="20" value="${f.count}"></div>
     <div class="fld" style="flex:1;margin:8px 0"><label for="pfTo">Last day it works (optional)</label><input id="pfTo" type="date" value="${esc(f.to)}"></div></div>
     <button class="btn pri" data-pmake style="width:100%;margin:6px 0 14px">🎟 Make ${f.count>1?f.count+" codes":"the code"}</button>`+
    `<div class="gl-title"><span>🟢 Waiting to be found (${live.length})</span></div>`+(live.length?live.map(row).join(""):`<p class="trial">None yet.</p>`)+
    `<div class="gl-title"><span>✅ Claimed, cancelled or ended (${done.length})</span></div>`+
    (done.length?(promoShowUsed?done.map(row).join(""):`<button class="btn sec" data-pused>Show ${done.length}</button>`):`<p class="trial">None yet.</p>`);
  $("xFoot").innerHTML=`<button class="btn sec" data-pback>‹ App manager</button><button class="btn sec" data-xdone>Close</button>`}
async function makePromos(){
  if(readOnly){toast("View only");return}if(TRAIN){toast("🎓 Training: promo codes aren't made in training");return}
  const B=promoBase();if(!B||typeof B.claim!=="function"){toast("Not connected — try again");return}
  const f=promoForm;let rw;
  if(f.k==="cat")rw={k:"cat",cat:f.cat};else if(f.k==="item"){if(!f.n){toast("Pick the dish");return}rw={k:"item",n:f.n}}
  else{const v=Math.round((+f.v||0)*100)/100;if(!(v>0)||(f.k==="pct"&&v>100)){toast(f.k==="pct"?"Type the percent, e.g. 20":"Type the amount, e.g. 10");return}rw={k:f.k,v}}
  if(f.to&&f.to<todayKey()){toast("The last day is in the past");return}
  const title=(f.title||promoTitleFor(rw)).slice(0,30),made=[];
  for(let i=0;i<f.count;i++){for(let tries=0;tries<5;tries++){const code=newPromoCode();
      const p=cleanPromo({code,title,camp:f.camp,rw,to:f.to,at:Date.now(),by:waiter?waiter.name:"Manager"});
      try{if(await B.claim("promos",code,p)){made.push(code);promoList[code]=p;break}}catch(e){toast("Couldn't save — check the internet and try again");return}}}
  promoForm.title="";toast(`🎟 ${made.length} code${made.length===1?"":"s"} made`);
  if(made.length===1)openPromo(made[0]);else renderPromoMgr()}

// ---- one code: preview, print, picture, cancel / give back ----
function openPromo(code){const p=promoList[code];if(!p)return;
  openX("promo1","🎟 "+(p.title||promoTitleFor(p.rw)),code+" · "+promoWhat(p.rw),async e=>{const b=e.target.closest("button");if(!b)return;
    if(b.hasAttribute("data-pback")){openPromoMgr();return}
    if(b.hasAttribute("data-pprint")){pickPrinter(to=>{printPromo(p,to);openPromo(code)},"Where should the QR code print?");return}
    if(b.hasAttribute("data-ppic")){const png=await promoPicture(p);if(png)offerFile(png,`Trattoria57_${(p.title||"Promo").replace(/[^A-Za-z0-9]+/g,"_")}_${code}.png`,"image/png","Picture");return}
    if(b.hasAttribute("data-poff")){ask("Cancel this code?","Nobody will be able to use "+code+" after this. This can't be undone.",async()=>{try{await promoBase().doc("promos/"+code).update({off:true});toast("Code cancelled")}catch(_){toast("Couldn't save — try again")}openPromoMgr()});return}
    if(b.hasAttribute("data-pgive")){ask("Make this code work again?","Only if it was scanned by mistake. The discount it gave stays on that bill: take it off there if needed.",async()=>{
      try{await promoBase().doc("promoclaim/"+code).delete();await promoBase().doc("promos/"+code).update({used:null});toast("Code works again")}catch(_){toast("Couldn't save — try again")}openPromoMgr()});return}
  });
  const s=promoStatus(p);
  $("xBody").innerHTML=`<div style="text-align:center"><img id="pPrev" alt="QR code for ${esc(code)}" style="width:min(320px,80%);border-radius:12px;border:1.5px solid var(--parch2);background:#fff"></div>
    <p style="text-align:center;font-weight:800;font-size:15px;margin:10px 0 2px">${esc(s.t)}</p>
    <p class="trial" style="text-align:center">${esc(promoWhat(p.rw))}${p.camp?" · "+esc(p.camp):""} · made ${p.at?promoWhen(p.at):""}${p.by?" by "+esc(p.by):""}</p>
    ${s.k==="live"?`<p class="trial">🧾 <b>Print on till</b> gives a slip with the QR to hide round town. 🖼 <b>Picture for Instagram</b> saves a square picture to post. Whoever scans it first at the till gets it; any copy after that shows “already claimed”.</p>`:""}`;
  $("xFoot").innerHTML=`<button class="btn sec" data-pback>‹ All codes</button>`+(s.k==="live"?`<button class="btn sec" data-poff>🚫 Cancel code</button><button class="btn sec" data-ppic>🖼 Picture for Instagram</button><button class="btn pri" data-pprint>🧾 Print on till</button>`:s.k==="used"?`<button class="btn sec" data-pgive>↩ Make it work again</button>`:"");
  promoPicture(p,true).then(u=>{const im=$("pPrev");if(im&&u)im.src=u})}
// the till slip: a QR "label" picture (works on every printer app) then the wording, then the cut
async function printPromo(p,to){
  if(!canThermal()){toast("Printing works on the website version (GitHub link)");return}
  const rows=await promoQrRows(p.code);if(!rows){toast("Couldn't load the QR maker — check the internet");return}
  if(trainNoPrint()){toast("🎓 Training: printing is off, nothing printed");return}
  const target=TRAIN&&db.base?db.base:db,t0=Date.now(),title=p.title||promoTitleFor(p.rw);
  const lines=[PL.gap(),PL.t("YOU FOUND IT!","c",1,2),PL.t(promoWhat(p.rw),"c"),PL.rule(),
    PL.t("Bring this to Trattoria 57","c",1),PL.t("55/57 Gisburn Road, Barnoldswick","c"),PL.gap(),
    PL.t("The first person to show this at the till wins. One use only: once it's scanned, it's gone.","c")]
    .concat(p.to?[PL.t("Ends "+shortDate(p.to),"c",1)]:[]).concat([PL.gap(),PL.t("Code: "+p.code,"c",1),PL.rule()]);
  try{await target.collection("printjobs").doc(uid()).set({to,kind:"labels",title:"Promo QR "+p.code,labels:[{brand:"TRATTORIA 57",name:title,line3:"Scan at the till",line4:p.code,qr:rows}],w:72,h:36,gap:0,date:dateKey,createdAt:t0,by:waiter?waiter.name:""});
    await target.collection("printjobs").doc(uid()).set({to,kind:"bill",title:"Promo "+p.code,lines,logo:"none",social:[],review:"",reviews:[],date:dateKey,createdAt:t0+1,by:waiter?waiter.name:""});
    toast(`🧾 Sent to the ${prName(to)} printer`)}catch(e){toast("Couldn't send to printer — try again")}}
// a 1080×1350 picture (Instagram portrait) with the QR, or a data: URL for the preview
async function promoPicture(p,url){const rows=await promoQrRows(p.code);if(!rows){if(!url)toast("Couldn't load the QR maker — check the internet");return null}
  const W=1080,H=1350,c=document.createElement("canvas");c.width=W;c.height=H;const g=c.getContext("2d"),title=p.title||promoTitleFor(p.rw);
  g.fillStyle="#f6eedd";g.fillRect(0,0,W,H);g.strokeStyle="#7a1f2b";g.lineWidth=14;g.strokeRect(30,30,W-60,H-60);
  g.textAlign="center";g.fillStyle="#7a1f2b";g.font="bold 46px Georgia, serif";g.fillText("T R A T T O R I A   5 7",W/2,120);
  const fit=(t,sz,max,font)=>{do{g.font=font(sz);sz-=4}while(g.measureText(t).width>max&&sz>20)};
  g.fillStyle="#2f2a20";fit(title,120,W-140,s=>`900 ${s}px Georgia, serif`);g.fillText(title,W/2,260);
  g.font="40px system-ui, sans-serif";g.fillStyle="#5b5140";g.fillText("First to scan this at the till wins!",W/2,330);
  const n=rows.length,box=620,mod=Math.floor(box/(n+4)),qs=mod*(n+4),ox=(W-qs)/2,oy=380;
  g.fillStyle="#fff";g.fillRect(ox,oy,qs,qs);g.fillStyle="#000";
  rows.forEach((r,y)=>{for(let x=0;x<r.length;x++)if(r[x]==="1")g.fillRect(ox+(x+2)*mod,oy+(y+2)*mod,mod,mod)});
  g.fillStyle="#2f2a20";g.font="bold 44px ui-monospace, Menlo, monospace";g.fillText(p.code,W/2,oy+qs+70);
  g.font="36px system-ui, sans-serif";g.fillStyle="#5b5140";g.fillText(promoWhat(p.rw)+" · one use only",W/2,oy+qs+130);
  if(p.to)g.fillText("Ends "+shortDate(p.to),W/2,oy+qs+180);
  g.font="32px system-ui, sans-serif";g.fillText("55/57 Gisburn Road, Barnoldswick · 01282 816554",W/2,H-70);
  if(url)return c.toDataURL("image/png");
  return await new Promise(res=>c.toBlob(b=>{if(!b){res(null);return}b.arrayBuffer().then(a=>res(new Uint8Array(a)))},"image/png"))}

// ---- scanning a promo code on a bill ----
// Checks, in order: a real code (in the list, not cancelled or ended), not used, something on the bill it applies to;
// then claims it (first device wins) and only then puts the discount on. Training mode checks but doesn't use it up.
let promoBusy=false;
function promoSay(ok,title,text){openX("promoscan",ok?"🎉 "+title:"❌ "+title,"",null);
  $("xBody").innerHTML=`<p style="font-size:18px;line-height:1.4;margin:6px 0 4px">${esc(text)}</p>`;$("xFoot").innerHTML=`<button class="btn pri" data-xdone>OK</button>`}
async function redeemPromo(raw){const code=promoCode(raw);
  if(!PROMO_RE.test(code)){promoSay(false,"Not one of our codes","That code isn't a Trattoria 57 promo code.");return}
  if(!ord){toast("🎟 Promo code scanned: open the table's bill first, then scan it again",4500);return}
  if(readOnly){toast("View only");return}
  const B0=billOf(ordTickets());if(!B0.anchor){toast("Send the order first, then scan the promo code",4500);return}
  const base=promoBase();if(!base||typeof base.claim!=="function"){promoSay(false,"Not connected","Can't check promo codes right now. Try again in a moment: nothing has been used up.");return}
  if(promoBusy)return;promoBusy=true;
  try{let p=null;
    try{const sn=await base.doc("promos/"+code).get();p=sn&&sn.exists?cleanPromo(sn.data()):null}catch(e){promoSay(false,"Couldn't check the code","No connection. Try again in a moment: nothing has been used up.");return}
    if(!p){promoSay(false,"Not one of our codes",code+" isn't in the system. It may be made up or typed wrong. No discount.");return}
    const claimedMsg=u=>"Someone already used "+code+(u&&u.at?" on "+promoWhen(u.at):"")+(u&&u.where?" ("+u.where+")":"")+". It only works once. No discount.";
    if(p.used){promoSay(false,"Already claimed",claimedMsg(p.used));return}
    if(p.off){promoSay(false,"Code cancelled","This code was cancelled by the manager. No discount.");return}
    if(p.to&&todayKey()>p.to){promoSay(false,"Code has ended","This code ended on "+shortDate(p.to)+". No discount.");return}
    // what does it take off?
    const B=billOf(ordTickets()),rw=p.rw;let line=null,apply;
    if(rw.k==="cat"||rw.k==="item"){
      const fits=B.lines.filter(l=>!l.d&&!isDeal(l.n)&&!isPizzaAddon(l.n)&&(rw.k==="cat"?catOf(l.n)===rw.cat:(l.n===rw.n||l.n===xlName(rw.n))));
      line=fits.sort((a,b)=>b.p-a.p)[0];
      if(!line){const had=B.lines.some(l=>rw.k==="cat"?catOf(l.n)===rw.cat:l.n===rw.n);
        promoSay(false,had?"Already discounted":"Nothing to make free",had?"Every "+(rw.k==="cat"?rw.cat.toLowerCase():rw.n)+" on this bill already has a discount. Nothing has been used up."
          :"Add the "+(rw.k==="cat"?rw.cat.toLowerCase().replace(/s$/,""):rw.n)+" to the bill and send it first, then scan again. Nothing has been used up.");return}
      apply=async()=>{const m={...billOf(ordTickets()).idisc,[line.k]:{t:"amt",v:line.p,r:"Promo "+code,by:waiter?waiter.name:""}};await patchTicket(B.anchor,{idisc:m})}}
    else apply=async()=>{const d={type:rw.k,value:rw.v,reason:"Promotion",note:((p.title||"Promo")+" · "+code).slice(0,80),by:waiter?waiter.name:""};await patchTicket(B.anchor,{disc:d})};
    const what=line?"1 × "+line.n+" free (−"+money(line.p)+")":promoWhat(rw);
    const where=ord.pickup?"Takeaway #"+ord.pno:gname(curGroup());
    const go=()=>promoUse(base,p,code,line,what,where,apply,claimedMsg);
    if(!line&&B.disc&&B.disc.type!=="none"){ask("Replace the discount on this bill?","This bill already has "+discLabel(B.disc)+". The promo code ("+promoWhat(rw)+") replaces it.",go);return}
    await go();
  }finally{promoBusy=false}}
async function promoUse(base,p,code,line,what,where,apply,claimedMsg){
  if(TRAIN){await apply();ticketsChanged();renderOrder();promoSay(true,p.title||"Promo code","🎓 Training: "+what+". The code is NOT used up in training.");return}
  let won=false;const u={code,at:Date.now(),by:waiter?waiter.name:"",where,what};
  try{won=await Promise.race([base.claim("promoclaim",code,u),new Promise((_,no)=>setTimeout(()=>no(new Error("timeout")),8000))])}
  catch(e){promoSay(false,"Couldn't check the code","No connection. Try again in a moment: nothing has been used up.");return}
  if(!won){let c=null;try{const sn=await base.doc("promoclaim/"+code).get();c=sn&&sn.exists?sn.data():null}catch(_){}promoSay(false,"Already claimed",claimedMsg(c));return}
  try{await apply()}catch(e){try{await base.doc("promoclaim/"+code).delete()}catch(_){}promoSay(false,"Couldn't add the discount","Try scanning again: the code hasn't been used up.");return}
  ticketsChanged();renderOrder();
  try{await base.doc("promos/"+code).update({used:{...u,amt:line?line.p:0}})}catch(_){}   // the claim above is what counts; this is for the manager's list
  promoSay(true,p.title||"Promo code",what+". The code is now used up: any copy of it will be turned down.")}

