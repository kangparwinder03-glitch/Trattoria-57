// ---- ⭐ Manager → 🔒 Closed orders: every finished bill, any day, read only ----
// Opens like the order screen (orders sent + the bill) but nothing can be changed. Reprint the receipt or the order slips.
let coDay=null,coList=null,coOpen=null,coF="all",coQ="",coTab="bill",coLoading=false;
const coSrc=()=>coDay===dateKey?tickets:(coList||[]);
const coPaid=x=>x.closed&&x.paid&&!x.rejected;
function openClosedOrders(keep){
  if(!keep){coDay=dateKey;coList=null;coOpen=null;coF="all";coQ="";coTab="bill"}
  openX("closed","🔒 Closed orders","Every finished bill. Tap one to see everything that happened on it.",coClick);
  if(keep||coDay===dateKey)renderClosed();else coLoad()}
async function coLoad(){coList=null;if(coDay===dateKey){renderClosed();return}
  coLoading=true;renderClosed();const k=coDay;let L=[];
  try{L=await ticketsBetween(k,k)}catch(_){toast("Couldn't load that day — check the internet")}
  if(k!==coDay)return;coList=L;coLoading=false;renderClosed()}
// one closed bill: the orders paid together (or closed together without paying, e.g. deleted)
function coBills(src){
  const done=src.filter(t=>t.items.length&&!t.hold&&(t.closed||t.rejected)).sort((a,b)=>a.createdAt-b.createdAt);
  const seen=new Set(),out=[],key=t=>t.pickup?"p"+t.pno:t.tables.slice().sort((a,b)=>a-b).join("+")||t.label,when=t=>t.updatedAt||t.createdAt;
  done.forEach(t=>{if(seen.has(t.id))return;let list;
    if(coPaid(t)){const R=aoBill(t,src);list=R?R.list:[t]}
    else list=done.filter(x=>!seen.has(x.id)&&!coPaid(x)&&key(x)===key(t)&&Math.abs(when(x)-when(t))<180000);
    list.forEach(x=>seen.add(x.id));out.push(coBill(list,src))});
  return out.sort((a,b)=>b.at-a.at)}
function coBill(list,src){
  const pt=list.find(coPaid),R=pt?aoBill(pt,src):null,t0=list[0];
  const B=R?R.B:billOf(list),tbs=[...new Set(list.flatMap(x=>x.tables))];
  const head=t0.pickup?(t0.walk?"Bar walk-up #":"Takeaway #")+t0.pno:tbs.length?gnameLong(tbs):t0.label;
  const voids=list.flatMap(x=>x.items.filter(i=>i.v).map(i=>Object.assign({tk:x},i)));
  const orig=list.reduce((a,x)=>a+x.items.reduce((s,i)=>s+i.q*i.p,0),0);
  const tip=Math.round((R?B.tips:[]).reduce((a,x)=>a+x.a,0)*100)/100;
  const state=R?"paid":list.every(x=>x.rejected||x.items.every(i=>i.v))?"del":"closed";
  const at=R?R.cx.at:Math.max(...list.map(x=>x.updatedAt||x.createdAt));
  const staff=[...new Set(list.map(x=>x.byName).filter(Boolean).concat(R?R.pays.map(p=>p.who).filter(Boolean):[]))];
  return {id:(R?R.a:t0).id,list,R,B,head,who:R?R.who:head+(t0.pname?" · "+t0.pname:""),icon:t0.walk?"🍸":t0.pickup?"🍕":"🪑",
    voids,orig,tip,state,at,opened:Math.min(...list.map(placedOf)),staff,pname:t0.pname||"",
    label:state==="paid"?"Paid "+(pt.paid==="split"?"split":pt.paid):state==="del"?(list.every(x=>x.rejected)?"Rejected":"Deleted"):"Closed · not paid"}}
function coMatch(C,f,q){f=f||coF;q=(q==null?coQ:q).trim().toLowerCase();
  if(f==="paid"&&C.state!=="paid")return false;
  if(f==="cx"&&!C.voids.length&&C.state==="paid")return false;
  if(f==="disc"&&!(C.R&&C.B.discAmt))return false;
  if(!q)return true;
  return [C.head,C.pname,...C.staff,...C.list.map(x=>"#"+x.no),...C.list.flatMap(x=>x.items.map(i=>i.n))].some(s=>String(s).toLowerCase().includes(q))}
function coClick(e){
  const nv=e.target.closest("[data-conav]");if(nv){const n=nv.dataset.conav;coDay=n==="today"?todayKey():addDays(coDay,+n);if(coDay>todayKey())coDay=todayKey();coOpen=null;coLoad();return}
  const f=e.target.closest("[data-cof]");if(f){coF=f.dataset.cof;renderClosed();return}
  const tb=e.target.closest("[data-cotab]");if(tb){coTab=tb.dataset.cotab;renderClosed();return}
  if(e.target.closest("[data-coback]")){coOpen=null;renderClosed();return}
  const C=coOpen&&coBills(coSrc()).find(x=>x.id===coOpen);
  if(e.target.closest("[data-corcp]")&&C&&C.R){const R=C.R;
    pickPrinter(to=>{printJob(to,"receipt","Receipt "+R.head+" (copy)",aoReceiptLines(R),"full",...qrPair());openClosedOrders(true);toast("🧾 Receipt sent to the printer")},"Reprint the customer's receipt");return}
  if(e.target.closest("[data-copdf]")&&C&&C.R){const R=C.R;
    offerPdf(receiptPdf(R.B,{who:R.who,at:R.cx.at,notes:R.cx.notes,tnotes:R.cx.tnotes,pays:R.pays}),`Trattoria57_Receipt_${R.head.replace(/[^A-Za-z0-9+]/g,"")}_${coDay}.pdf`);return}
  const sl=e.target.closest("[data-coslip]");if(sl&&C){const t=C.list.find(x=>x.id===sl.dataset.coslip);
    if(t)pickPrinter(to=>{reprintTo(to,t,"Order "+(t.no||"")+" "+t.label+" (copy)");openClosedOrders(true)},"Reprint this order slip");return}
  const o=e.target.closest("[data-coid]");if(o){coOpen=o.dataset.coid;coTab="bill";renderClosed();$("xBody").scrollTop=0}}
function renderClosed(){
  if(xKind!=="closed")return;
  const C=coOpen&&!coLoading&&coBills(coSrc()).find(x=>x.id===coOpen);
  if(coOpen&&C)return renderClosedOne(C);coOpen=null;
  $("xTitle").textContent="🔒 Closed orders";$("xSub").textContent="Every finished bill. Tap one to see everything that happened on it.";
  const today=todayKey(),dl=coDay===today?"Today":coDay===addDays(today,-1)?"Yesterday":shortDate(coDay);
  $("xBody").innerHTML=`<div class="conav"><button data-conav="-1" aria-label="Day before">‹</button><b>${dl}<small>${longDate(coDay)}</small></b><button data-conav="1" aria-label="Day after"${coDay>=today?" disabled":""}>›</button>${coDay!==today?`<button class="cotoday" data-conav="today">Today</button>`:""}</div>
    <input class="cosearch" id="coQ" type="search" placeholder="🔍 Table, takeaway number, name, staff or dish" value="${esc(coQ)}" autocomplete="off">
    <div id="coRows"></div>`;
  $("coQ").oninput=e=>{coQ=e.target.value;renderClosedRows()};
  renderClosedRows();
  $("xFoot").innerHTML=`<button class="btn pri" data-xdone>Done</button>`}
function renderClosedRows(){const el=$("coRows");if(!el)return;
  if(coLoading){el.innerHTML=`<p class="trial">Loading ${esc(shortDate(coDay))}…</p>`;return}
  const all=coBills(coSrc()),cnt=k=>all.filter(C=>coMatch(C,k,"")).length;
  const list=all.filter(C=>coMatch(C)),tot=list.filter(C=>C.state==="paid").reduce((a,C)=>a+C.B.total,0);
  el.innerHTML=`<div class="aofilt">${[["all","All"],["paid","Paid"],["cx","Voids & deletions"],["disc","Discounts"]].map(([k,l])=>`<button data-cof="${k}" class="${coF===k?"on":""}">${l} <b>${cnt(k)}</b></button>`).join("")}</div>
    ${list.map(C=>`<button class="corow ${C.state}" data-coid="${C.id}"><span class="coic">${C.icon}</span><span class="comain"><b>${esc(C.head)}${C.pname&&C.list[0].pickup?` · ${esc(C.pname)}`:""}</b>
      <small>${timeOf(C.opened)}–${timeOf(C.at)} · ${C.list.length} order${C.list.length===1?"":"s"}${C.staff.length?" · "+esc(C.staff.join(", ")):""}</small>
      <span class="coflags"><em class="aost ${C.state==="paid"?"paid":"del"}">${esc(C.label)}</em>${C.voids.length&&C.state==="paid"?`<em class="cofl v">✕ ${C.voids.reduce((a,v)=>a+v.q,0)} voided</em>`:""}${C.R&&C.B.discAmt?`<em class="cofl d">🏷 −${money(C.B.discAmt)}</em>`:""}${C.tip?`<em class="cofl t">Tip ${money(C.tip)}</em>`:""}</span></span>
      <span class="coamt">${C.state==="paid"?money(C.B.total):`<s>${money(C.orig)}</s>`}<i>›</i></span></button>`).join("")||`<p class="trial">${all.length?"Nothing matches.":"No closed orders on this day yet."}</p>`}
    ${list.length?`<p class="cosum">${list.length} bill${list.length===1?"":"s"} · ${money(tot)} paid</p>`:""}`}
// what happened, in time order (voids and discounts have no time of their own: they sit between the orders and the payment)
function coEvents(C){const ev=[],B=C.B,payAt=C.R?Math.min(...C.R.pays.map(p=>p.at||C.at)):C.at,mid=payAt-1;
  C.list.forEach(t=>{const st=stOf(t)==="bar"?"bar":"kitchen",n=t.items.reduce((a,i)=>a+i.q,0);
    const pl=placedOf(t),late=t.createdAt-pl>60000;   // held for a later time: taken first, sent to the kitchen later
    if(late)ev.push({at:pl,ic:t.web?"🌐":"📝",tx:`${t.web?"Website order":"Order"}${t.no?" #"+t.no:""} taken${t.pat?" · for "+t.pat:""}`,sub:`${n} item${n===1?"":"s"}${t.byName?" · "+t.byName:""}`});
    ev.push({at:t.createdAt,ic:t.qr?"📱":st==="bar"?"🍷":"🍳",tx:`${t.qr?"QR order":"Order"}${t.no?" #"+t.no:""} sent to the ${st}`,sub:late?`Held until ${t.pat?"before collection at "+t.pat:"fired"}`:`${n} item${n===1?"":"s"}${t.byName?" · "+t.byName:""}${t.pat&&t.pickup?" · for "+t.pat:""}`});
    if(t.rejected)ev.push({at:t.updatedAt||t.createdAt,ic:"🚫",tx:`QR order${t.no?" #"+t.no:""} rejected`,cls:"ev-x"});
    if(t.tSrv&&!t.rejected)ev.push({at:t.tSrv,ic:"✅",tx:`Order${t.no?" #"+t.no:""} marked ready by the ${st}`});
    t.items.filter(i=>i.v).forEach(i=>{const del=/^Deleted · /.test(i.vr||"");
      ev.push({at:mid,nt:1,ic:del?"🗑":"✕",tx:`${del?"Deleted":"Voided"} ${i.q}× ${i.n} · ${money(i.q*i.p)}`,sub:(del?i.vr.slice(10):i.vr||"No reason")+(i.vb?" · by "+i.vb:""),cls:"ev-x"})})});
  if(C.R){B.lines.filter(l=>l.d).forEach(l=>ev.push({at:mid,nt:1,ic:"🏷",tx:`Item discount: ${l.n} · ${idiscLabel(l.d)} · −${money(l.dAmt)}`,sub:l.d.by?"by "+l.d.by:"",cls:"ev-d"}));
    if(B.autoDisc)ev.push({at:mid,nt:1,ic:"🏷",tx:`${tkLabel(B)} · −${money(B.autoDisc)}`,sub:"Automatic · food only",cls:"ev-d"});
    if(B.disc)ev.push({at:mid,nt:1,ic:"🏷",tx:`Whole-bill discount: ${discLabel(B.disc)} · −${money(B.orderDiscAmt)}`,sub:[B.disc.note,B.disc.by?"by "+B.disc.by:""].filter(Boolean).join(" · "),cls:"ev-d"});
    C.R.pays.forEach(p=>ev.push({at:p.at||C.at,ic:/cash/.test(p.l)?"💵":/card/.test(p.l)?"💳":"💷",tx:`${p.l.replace(/^PAID/,"Paid")} · ${money(p.a)}`,sub:p.who?"by "+p.who:"",cls:"ev-p"}));
    B.tips.forEach(x=>ev.push({at:x.at||C.at,ic:"💝",tx:`Tip ${money(x.a)} by ${x.m}${x.tab?" ("+x.tab+")":""}`,sub:x.who?"taken by "+x.who:"",cls:"ev-p"}))}
  ev.push({at:C.at+1,ic:"🔒",tx:C.state==="paid"?`Bill closed · ${money(C.B.total)} paid${C.tip?" + "+money(C.tip)+" tip":""}`:C.label,cls:"ev-c"});
  return ev.sort((a,b)=>a.at-b.at)}
function coReceiptHtml(C){const R=C.R;
  if(!R)return `<div class="rcpt coread"><div class="rc-m"><span>${esc(C.who)}</span><span>${new Date(C.at).toLocaleDateString("en-GB")} ${timeOf(C.at)}</span></div><div class="rc-l"><span><i>Nothing was paid on this bill: every item was ${C.label==="Rejected"?"rejected":"voided or deleted"}.</i></span><span>${money(0)}</span></div></div>`;
  return aoReceiptHtml(R,true)}
function renderClosedOne(C){
  $("xTitle").innerHTML=`${C.icon} ${esc(C.head)} <span class="chip colock">🔒 Closed</span>`;
  $("xSub").textContent=`${shortDate(coDay)} · ${timeOf(C.opened)}–${timeOf(C.at)} · ${C.label}${C.R&&C.R.pays.some(p=>p.who)?" · "+[...new Set(C.R.pays.map(p=>p.who).filter(Boolean))].join(", "):""}`;
  const orders=C.list.map(t=>`<div class="st-card"><div class="h"><span>${t.qr?"📱 ":""}Order ${t.no||""} · ${timeOf(t.createdAt)}${t.byName?" · "+esc(t.byName):""}<span class="stpill ${stOf(t)==="bar"?"sp-bar":"sp-kit"}">${stOf(t)==="bar"?"Bar":"Kitchen"}</span></span>${canThermal()?`<button class="coslip" data-coslip="${t.id}" title="Reprint this order slip">🖨</button>`:""}<span class="pill ${t.rejected||t.items.every(x=>x.v)?"new":"served"}">${t.rejected?"Rejected":t.items.every(x=>x.v)?"Deleted":"Done"}</span></div>
      ${t.items.map(x=>x.v?`<div class="ln void"><span><s>${x.q}× ${esc(x.n)}</s><i>${/^Deleted · /.test(x.vr||"")?"DELETED · "+esc(x.vr.slice(10)):"VOID · "+esc(x.vr||"")}${x.vb?" · "+esc(x.vb):""}</i></span><span><s>${money(x.q*x.p)}</s></span></div>`
        :`<div class="ln"><span>${x.q}× ${esc(x.n)}${x.wm?`<em class="wmtag">with main</em>`:""}${x.ws?`<em class="wmtag">as starter</em>`:""}${x.g?` <em class="wmtag">👤 ${esc(x.g)}</em>`:""}${x.note?`<i${isAlg(x.note)?' class="alg"':""}>${esc(x.note)}</i>`:""}</span><span>${money(x.q*x.p)}</span></div>`).join("")}
      ${t.note?`<div class="ln"><i>Note: ${esc(t.note)}</i></div>`:""}</div>`).join("");
  const ev=coEvents(C);
  const tl=`<div class="cotl">${ev.map(x=>`<div class="ev ${x.cls||""}"><span class="t">${x.nt?"":timeOf(x.at)}</span><span class="i">${x.ic}</span><span class="d"><b>${esc(x.tx)}</b>${x.sub?`<small>${esc(x.sub)}</small>`:""}</span></div>`).join("")}</div>`;
  const nv=C.voids.length,nd=C.R?C.B.lines.filter(l=>l.d).length+(C.B.autoDisc?1:0)+(C.B.disc?1:0):0;
  $("xBody").innerHTML=`<div class="ostrip coro"><b>🔒 Closed order · read only</b><span>${C.state==="paid"?`Paid ${money(C.B.total)}${C.tip?" + "+money(C.tip)+" tip":""} at ${timeOf(C.R.cx.at)}`:esc(C.label)}${(()=>{const dl=C.voids.filter(v=>/^Deleted · /.test(v.vr||"")).length,vd=nv-dl;return (vd?` · ${vd} voided`:"")+(dl&&C.state==="paid"?` · ${dl} deleted`:"")})()}</span></div>
    <div class="cotabs"><button data-cotab="bill" class="${coTab==="bill"?"on":""}">Orders &amp; bill (${C.list.length})</button><button data-cotab="hist" class="${coTab==="hist"?"on":""}">What happened (${ev.length})</button></div>
    <div class="sent co">${coTab==="bill"?orders+coReceiptHtml(C):tl+(nv||nd?"":`<p class="trial">No voids, deletions or discounts on this bill.</p>`)}</div>`;
  $("xFoot").innerHTML=`<button class="btn sec" data-coback>‹ All closed</button>${C.R?`${canThermal()?`<button class="btn pri" data-corcp>🧾 Reprint receipt</button>`:""}<button class="btn sec" data-copdf>📄 Receipt PDF</button>`:""}`}

