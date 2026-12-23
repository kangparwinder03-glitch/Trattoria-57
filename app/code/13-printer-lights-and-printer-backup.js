// ---- printer lights: each printer tablet reports in every ~15s; green = printing, amber = last print failed, red = app off / no signal ----
let printers={};
function updPrinters(){let el=$("prnLights");const st=Object.keys(printers);
  if(!st.length){if(el)el.remove();return}
  if(!el){el=document.createElement("button");el.id="prnLights";el.className="prnl";$("status").after(el);el.onclick=()=>openKRoute()}
  el.innerHTML="🖨 "+["kitchen","bar","till"].filter(k=>printers[k]).map(k=>{const [c,t]=prnState(printers[k]);return `<span class="pd ${c}" title="${prName(k)}: ${esc(t)}"><i></i>${prName(k)}</span>`}).join("")+(krOn()?`<span class="pd amber" title="Kitchen tickets are printing on the ${prName(kRoute.to)} printer"><i></i>🍝→${prName(kRoute.to)}</span>`:"")}
// why a printer can't print right now ("" = fine, or we've never heard from it)
function prnDown(k){const p=printers&&printers[k];if(!p)return "";const [c,t]=prnState(p);return c==="red"?t.charAt(0).toUpperCase()+t.slice(1):""}
const PRN_STALE=180000;   // printer tablets/PCs report in once a minute (and straight away when something changes)
function prnState(p){const age=Date.now()-(+p.at||0);
  if(p.off)return ["red","printing switched off"];if(p.down&&age<=PRN_STALE)return ["red",p.msg||"printer off or out of range"];if(age>PRN_STALE)return ["red","not heard from for "+Math.round(age/60000)+" min — check the printer tablet"];
  if(p.ok===false)return ["amber",p.msg||"last print failed — check paper / power"];return ["green","printing OK"]}
function subscribePrinters(){const base=db&&db.base?db.base:db;if(!base)return;subscribeKRoute();
  base.collection("printers").onSnapshot(sn=>{printers={};sn.docs.forEach(d=>{printers[d.id]=d.data()||{}});updPrinters()},()=>{})}
setInterval(updPrinters,15000);
// ---- tablet check-in: once a minute each tablet says "I'm on" (devices/<id>), so the dashboard can show it green / red.
// Tiny write, nothing else depends on it, and a failed one is just skipped. Not on customers' phones (QR) or the till computer's own window.
// The id comes along (?dev=) when a tablet moves from the website to the till computer, so it stays one tablet on the dashboard.
let devId="";try{const m=/[?&]dev=([a-z0-9]{8,24})(?:&|$)/.exec(location.search);devId=(m&&m[1])||localStorage.getItem("t57-devid")||(Date.now().toString(36)+Math.random().toString(36).slice(2,8));localStorage.setItem("t57-devid",devId)}catch(_){}
let devModel="";try{navigator.userAgentData&&navigator.userAgentData.getHighEntropyValues(["model"]).then(v=>{devModel=String(v.model||"").slice(0,40)}).catch(()=>{})}catch(_){}
function devName(){const ua=navigator.userAgent,m=/Android [\d.]+; ([^;)]+)/.exec(ua),mdl=devModel||(m&&m[1]!=="K"?m[1].trim():"");
  return (mdl||(/iPad|Macintosh.*Mobile/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)?"iPad":/Android/.test(ua)?"Android tablet":/iPhone/.test(ua)?"iPhone":/Windows/.test(ua)?"Windows PC":/Mac/.test(ua)?"Mac":"Tablet")).slice(0,40)}
async function checkIn(){const base=db&&db.base?db.base:db;if(!base||!devId||view==="guest"||/Electron/i.test(navigator.userAgent))return;
  try{await base.collection("devices").doc(devId).set({at:Date.now(),name:devName(),mode:devMode||"manager",ver:String(APP_VER||""),off:false})}catch(_){}}
setTimeout(()=>{checkIn();setInterval(checkIn,60000)},5000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkIn()});
// ---- 🍝→🧾 kitchen printer broken: kitchen tickets print on the till (or bar) printer instead, in the kitchen layout ----
// One switch for every tablet (settings/kroute). Each tablet watches for kitchen orders the kitchen printer hasn't printed;
// the first one to claim an order sends it as a print job (so it prints once) and marks it printed, so the kitchen printer
// won't print it again when it comes back.
let kRoute={to:"kitchen",at:0,by:""};
const krOn=()=>kRoute.to!=="kitchen";
function subscribeKRoute(){const base=db&&db.base?db.base:db;if(!base||!base.doc)return;
  base.doc("settings/kroute").onSnapshot(sn=>{const d=sn&&sn.exists?sn.data()||{}:{};
    kRoute={to:["till","bar"].includes(d.to)?d.to:"kitchen",at:+d.at||0,by:str(d.by,40)};updPrinters();setTimeout(krTick,500)},()=>{})}
async function setKRoute(to){const base=db&&db.base?db.base:db;if(!base){toast("Not connected — check the internet");return}
  kRoute={to,at:Date.now(),by:waiter?waiter.name:""};updPrinters();
  try{await base.doc("settings/kroute").set(kRoute);toast(to==="kitchen"?"🍝 Kitchen tickets back on the kitchen printer":`🍝 Kitchen tickets now print on the ${prName(to)} printer (every tablet)`,5000);setTimeout(krTick,300)}
  catch(e){toast("Couldn't save — check the internet and try again")}}
function openKRoute(){
  openX("kroute","🍝 Kitchen tickets print on…","If the kitchen printer isn't working, kitchen orders can print on another printer in the same kitchen layout. Applies to every tablet.",e=>{
    const b=e.target.closest("[data-kr]");if(!b)return;closeX();setKRoute(b.dataset.kr)});
  const st=k=>printers[k]?prnState(printers[k])[1]:"no printer app heard from";
  $("xBody").innerHTML=`<div class="wgrid">${[["kitchen","🍝","Kitchen printer (normal)","var(--olive-dk)"],["till","🧾","Till printer","#3f5f86"],["bar","🍸","Bar printer","var(--wine)"]].map(([k,ic,t,c])=>
    `<button data-kr="${k}" class="${kRoute.to===k?"lastp":""}"><span class="av" style="background:${c}">${ic}</span><b>${t}${kRoute.to===k?" ✓":""}</b><small>${esc(st(k))}</small></button>`).join("")}</div>
    <p style="margin:12px 4px 0;font-size:13px;opacity:.8">Kitchen orders from the last 90 minutes that never printed will print straight away on the printer you pick. Reprints, pre-orders and cancelled slips for the kitchen go there too. Tap <b>Kitchen printer</b> to switch back when it's fixed.</p>`;
  $("xFoot").innerHTML=`<button class="btn sec" data-xdone>Close</button>`}
// the kitchen ticket as the kitchen printer prints it (same order, starters / mains / desserts, big dish names, no prices)
function krLines(t,to){const L=[PL.t("*** KITCHEN ***","c",1,2),PL.t("kitchen printer off: printed on "+prName(to),"c")];
  if(t.pickup){L.push(PL.rule("="),PL.t(t.dlv?"AT THE DOOR":"COLLECTION TIME","c",1),PL.t(t.pat||"ASAP","c",1,3),PL.t("TAKEAWAY","c",1),PL.t("#"+(t.pno||0),"c",1,3));
    const who=[t.pname,t.pphone].filter(s=>s&&s.trim()).join(" · ");if(who)L.push(PL.t(who,"c"))}
  else L.push(PL.t(String(t.label||"").toUpperCase(),"c",1,3));
  L.push(PL.t(`Order #${t.no||0} · ${timeOf(t.createdAt)}${t.covers?" · "+t.covers+" covers":""}`,"c"));
  if(t.qr)L.push(PL.t("Ordered by QR code","c"));else if(t.byName)L.push(PL.t("Waiter: "+t.byName,"c"));
  L.push(PL.rule("="));
  const its=kitItems(t.items).filter(x=>!x.v);let alg=isAlg(t.note);
  const put=x=>{L.push(PL.t(`${x.q}x ${x.en||kitchenEn(x.n)}`,"l",1,2));if(x.g)L.push(PL.t("   for: "+x.g,"l",1,2));
    if(x.note){const a=isAlg(x.note);if(a)alg=true;L.push(PL.t((a?"> !! ":"> ")+x.note,"l",1,a?2:1))}L.push(PL.gap())};
  if(!t.pickup&&its.some(x=>x.c)){let first=true;
    [["STARTERS",x=>x.c==="s"],["MAINS",x=>x.c==="m"||!x.c],["DESSERTS",x=>x.c==="d"]].forEach(([h,f])=>{const g=its.filter(f);if(!g.length)return;
      if(!first)L.push(PL.rule("="));first=false;L.push(PL.t("[ "+h+" ]","c",1,2),PL.rule());g.forEach(put)})}
  else its.forEach(put);
  L.push(PL.rule());
  if(t.note)L.push(PL.t("NOTE: "+t.note,"l",1,2),PL.rule());
  if(alg)L.push(PL.t("!! ALLERGY - CHECK NOTES !!","c",1,2));
  return L}
let krBusy=false;const krSeen=new Set();
async function krTick(){
  if(!krOn()||krBusy||!db||!db.supa||readOnly||db.guest||!Array.isArray(tickets))return;krBusy=true;
  try{const to=kRoute.to,from=Date.now()-90*60000;
    const list=tickets.filter(t=>t.station==="kitchen"&&!t.printed&&!t.hold&&!t.wait&&!t.rejected&&!t.closed&&t.items.some(x=>!x.v)&&(t.createdAt||0)>=from&&!krSeen.has(t.id)).sort((a,b)=>a.createdAt-b.createdAt);
    for(const t of list){if(!krOn())break;krSeen.add(t.id);
      let ok=true;if(db.claim){try{ok=await Promise.race([db.claim("claims","kr-"+t.id,{kind:"kroute",to,date:dateKey,at:Date.now(),by:waiter?waiter.name:""}),new Promise((_,no)=>setTimeout(()=>no(new Error("timeout")),5000))])}catch(e){krSeen.delete(t.id);continue}}
      if(!ok)continue;   // another tablet has it
      const label=t.pickup?"Takeaway #"+t.pno:t.label;
      await printJob(to,"order","KITCHEN "+label+" #"+(t.no||""),krLines(t,to),"small",[],"",true);
      try{await patchTicket(t,{printed:Date.now(),printedBy:to+" (kitchen printer off)"})}catch(e){}
      toast(`🍝 ${label} kitchen ticket printed on the ${prName(to)} printer`,3000)}}
  catch(e){}finally{krBusy=false}}
setInterval(krTick,4000);

