// ---- Report → All orders: every order that day, open any, delete (manager) ----
let aoOpen=null,aoDel=null,aoF="all";
function openAllOrders(){aoOpen=null;aoDel=null;aoF="all";
  openX("allord","All orders · "+$("dateLabel").textContent,"Tap an order to see what was on it",e=>{
    const f=e.target.closest("[data-aof]");if(f){aoF=f.dataset.aof;renderAllOrders();return}
    if(e.target.closest("[data-aoprint]")){const all=tickets.filter(t=>t.items.length&&!t.hold).sort((a,b)=>b.createdAt-a.createdAt).filter(t=>aoF==="all"||aoState(t)[0]===aoF);
      {const f0=aoF;pickPrinter(to=>{printJob(to,"orders","Orders list",aoListLines(all),"small");openAllOrders();aoF=f0;renderAllOrders()},"Print the orders list")};return}
    const rc=e.target.closest("[data-aorcp]");if(rc){const t=tickets.find(x=>x.id===rc.dataset.aorcp),R=t&&aoBill(t);if(R){const f0=aoF,id0=aoOpen;pickPrinter(to=>{printJob(to,"receipt","Receipt "+R.head+" (copy)",aoReceiptLines(R),"full",...qrPair());openAllOrders();aoF=f0;aoOpen=id0;renderAllOrders()},"Reprint the customer's receipt")};return}
    const rf=e.target.closest("[data-aorpdf]");if(rf){const t=tickets.find(x=>x.id===rf.dataset.aorpdf),R=t&&aoBill(t);if(R)offerPdf(receiptPdf(R.B,{who:R.who,at:R.cx.at,notes:R.cx.notes,tnotes:R.cx.tnotes,pays:R.pays}),`Trattoria57_Receipt_${R.head.replace(/[^A-Za-z0-9+]/g,"")}_${dateKey}.pdf`);return}
    const rp=e.target.closest("[data-aorep]");if(rp){const t=tickets.find(x=>x.id===rp.dataset.aorep);if(t){const f0=aoF;pickPrinter(to=>{reprintTo(to,t,"Order "+(t.no||"")+" "+t.label);openAllOrders();aoF=f0;aoOpen=t.id;renderAllOrders()},"Reprint this order")};return}
    const d=e.target.closest("[data-aodel]");if(d){const go=()=>{aoDel=d.dataset.aodel;renderAllOrders()};if(Date.now()<repUnlockUntil)go();else mgrCheck(go,"Deleting orders needs a manager");return}
    if(e.target.closest("[data-aoback]")){aoDel=null;renderAllOrders();return}
    const r=e.target.closest("[data-aodr]");if(r){const t=tickets.find(x=>x.id===aoDel);if(!t)return;
      delCore([t],r.dataset.aodr,!t.closed).then(()=>{toast(`Order ${t.no||""} deleted · ${r.dataset.aodr}`);aoDel=null;ticketsChanged();renderAllOrders()});return}
    const o=e.target.closest("[data-aoid]");if(o){aoOpen=aoOpen===o.dataset.aoid?null:o.dataset.aoid;renderAllOrders()}});
  renderAllOrders()}
// a paid order's whole bill: every ticket closed in the same payment (a table can send several orders)
function aoBill(t,src){if(!t.closed||!t.paid||t.rejected)return null;
  const list=(src||tickets).filter(x=>x.closed&&x.paid&&!x.rejected&&!x.hold&&(t.paidAt?x.paidAt===t.paidAt:x.id===t.id)&&(x.pickup?x.pno===t.pno:!t.pickup)).sort((a,b)=>a.createdAt-b.createdAt);
  if(!list.length)return null;const B=billOf(list),a=B.anchor||list[0];
  const tbs=[...new Set(list.flatMap(x=>x.tables))];
  const head=a.pickup?"Takeaway #"+a.pno:tbs.length?gnameLong(tbs):a.label;
  const notes={};list.forEach(x=>x.items.forEach(i=>{if(i.v||!i.note)return;const k=i.n+"|"+i.p,arr=notes[k]||(notes[k]=[]);if(!arr.includes(i.note))arr.push(i.note)}));
  const tnotes=[...new Set(list.map(x=>x.note).filter(Boolean))];if(B.disc&&B.disc.note)tnotes.push("Discount: "+B.disc.note);
  const pays=B.pays.length?B.pays.map(p=>({l:"PAID "+p.m+(p.tab?" ("+p.tab+")":""),a:p.a,at:p.at,who:p.who})):[{l:"PAID ("+(a.paid==="split"?"split":a.paid)+")",a:B.total,at:a.paidAt,who:""}];
  return {list,B,a,head,who:a.pickup?head+(a.pname?" · "+a.pname:""):head,cx:{pickup:a.pickup,pno:a.pno,head,at:a.paidAt||a.updatedAt||a.createdAt,notes,tnotes,noPays:true},pays}}
// the receipt exactly as the customer got it at the end (+ notes), payments listed once
function aoReceiptLines(R){const L=billLines(R.B,"",R.cx),tip=Math.round(R.B.tips.reduce((a,x)=>a+x.a,0)*100)/100;
  L.splice(L.length-3,0,...R.pays.map(p=>PL.lr(p.l,money(p.a),1)),PL.rule(),...tipLines(tip,R.pays.reduce((a,p)=>a+p.a,0)));return L}
function aoReceiptHtml(R,ro){const B=R.B,tip=Math.round(B.tips.reduce((a,x)=>a+x.a,0)*100)/100;
  return `<div class="rcpt${ro?" coread":""}">${ro?`<div class="rc-h"><i>TRATTORIA</i><b>57</b><small>ITALIAN KITCHEN &amp; BAR</small><span>55/57 Gisburn Road, Barnoldswick · 01282 816554</span></div>`:""}<div class="rc-m"><span>${esc(R.who)}${R.list.length>1?` · ${R.list.length} orders`:""}</span><span>Paid ${new Date(R.cx.at).toLocaleDateString("en-GB")} ${timeOf(R.cx.at)}</span></div>
    ${B.lines.map(l=>`<div class="rc-l"><span>${l.q} × ${esc(l.n)}${(R.cx.notes[l.k]||[]).map(n=>`<i>${esc(n)}</i>`).join("")}</span><span>${money(l.q*l.p)}</span></div>${l.d?`<div class="rc-l rc-disc"><span>↳ ${esc(idiscLabel(l.d))}</span><span>−${money(l.dAmt)}</span></div>`:""}`).join("")}
    ${R.cx.tnotes.map(n=>`<div class="rc-l"><span><i>Note: ${esc(n)}</i></span></div>`).join("")}
    <div class="rc-l rc-sub"><span>Subtotal</span><span>${money(B.sub)}</span></div>
    ${B.itemDisc?`<div class="rc-l rc-disc"><span>Item discounts</span><span>−${money(B.itemDisc)}</span></div>`:""}
    ${B.autoDisc?`<div class="rc-l rc-disc"><span>${tkLabel(B)}</span><span>−${money(B.autoDisc)}</span></div>`:""}
    ${B.disc?`<div class="rc-l rc-disc"><span>Discount (${esc(discLabel(B.disc))})</span><span>−${money(B.orderDiscAmt)}</span></div>`:""}
    ${!B.discAmt?`<div class="rc-l"><span><i>No discount</i></span></div>`:""}
    <div class="rc-l rc-tot"><span>TOTAL</span><span>${money(B.total)}</span></div>
    ${R.pays.map(p=>`<div class="rc-l rc-pay"><span>${p.l.replace(/^PAID/,"Paid")}${p.at?" · "+timeOf(p.at):""}${p.who?" · "+esc(p.who):""}</span><span>${money(p.a)}</span></div>`).join("")}
    ${B.tips.map(x=>`<div class="rc-l rc-pay"><span>Tip (${x.m})${x.at?" · "+timeOf(x.at):""}${x.who?" · "+esc(x.who):""}</span><span>${money(x.a)}</span></div>`).join("")}
    ${tip?`<div class="rc-l rc-tot"><span>TOTAL PAID</span><span>${money(B.total+tip)}</span></div>`:""}
    ${ro?`<div class="rc-f">Grazie! · Thank you for dining with us</div></div>`:`<div style="display:flex;gap:8px;margin-top:10px">${canThermal()?`<button class="btn sec" data-aorcp="${R.a.id}" style="flex:1">🧾 Reprint receipt</button>`:""}<button class="btn sec" data-aorpdf="${R.a.id}" style="flex:1">📄 Save receipt PDF</button></div></div>`}`}
function aoState(t){if(t.rejected)return ["rej","Rejected"];if(t.items.length&&t.items.every(x=>x.v))return ["del","Deleted"];if(t.closed&&t.paid)return ["paid","Paid "+t.paid];if(t.closed)return ["paid","Closed"];return ["open","Open"]}
function renderAllOrders(){
  if(xKind!=="allord")return;
  if(aoDel){const t=tickets.find(x=>x.id===aoDel);if(!t){aoDel=null;return renderAllOrders()}
    const val=t.items.reduce((a,x)=>a+lv(x),0);
    $("xBody").innerHTML=`<div class="gl-title"><span>Delete order ${t.no||""} · ${esc(t.label)} · ${money(val)}</span></div>
      <p class="trial">${t.closed&&t.paid?"⚠ This order was already paid — deleting it takes "+money(val)+" off the takings.":"It comes off the bill."} It stays on the report under Voids with the reason.${t.status!=="served"&&!t.closed?" The "+(stOf(t)==="bar"?"bar":"kitchen")+" gets a CANCELLED slip.":""}</p>
      <div class="gl-title"><span>Why?</span></div><div class="dchips">${DEL_REASONS.map(r=>`<button data-aodr="${r}">${r}</button>`).join("")}</div>`;
    $("xFoot").innerHTML=`<button class="btn sec" data-aoback>‹ Back</button>`;return}
  const all=tickets.filter(t=>t.items.length&&!t.hold).sort((a,b)=>b.createdAt-a.createdAt);
  const cnt=k=>all.filter(t=>k==="all"||aoState(t)[0]===k).length;
  const list=all.filter(t=>aoF==="all"||aoState(t)[0]===aoF);
  $("xBody").innerHTML=`<div class="aofilt">${[["all","All"],["open","Open"],["paid","Paid"],["del","Deleted"]].map(([k,l])=>`<button data-aof="${k}" class="${aoF===k?"on":""}">${l} <b>${cnt(k)}</b></button>`).join("")}</div>
    ${list.map(t=>{const [k,lab]=aoState(t),val=t.items.reduce((a,x)=>a+lv(x),0),open=aoOpen===t.id,R=k==="paid"?aoBill(t):null;
      return `<div class="aorow ${k}${open?" open":""}"><button class="aohead" data-aoid="${t.id}"><span><b>${t.walk?"🍸":t.pickup?"🍕":""}${esc(t.label)}</b> · #${t.no||""} · ${timeOf(t.createdAt)} · ${stOf(t)==="bar"?"Bar":"Kitchen"}${t.byName?" · "+esc(t.byName):""}</span><em class="aost ${k}">${esc(lab)}${R&&R.B.discAmt?" · 🏷 −"+money(R.B.discAmt):""}</em><b class="amt">${money(val)}</b></button>
        ${open?`<div class="aoitems">${t.items.map(x=>`<div class="${x.v?"void":""}"><span>${x.q}× ${esc(x.n)}${x.g?" · "+esc(x.g):""}${x.note?` <i>${esc(x.note)}</i>`:""}${x.v?` <i>${esc(x.vr||"void")}${x.vb?" · "+esc(x.vb):""}</i>`:""}</span><span>${money(x.q*x.p)}</span></div>`).join("")}
          ${t.note?`<div><i>Note: ${esc(t.note)}</i></div>`:""}${R?`<div class="gl-title" style="margin-top:10px"><span>Final bill · what the customer paid</span></div>${aoReceiptHtml(R)}`:""}${canThermal()?`<button class="btn sec aodel" data-aorep="${t.id}">🖨 Reprint order slip</button>`:""}${k==="del"||k==="rej"?"":`<button class="btn dng aodel" data-aodel="${t.id}">🗑 Delete this order</button>`}</div>`:""}</div>`}).join("")||`<p class="trial">No orders here.</p>`}`;
  $("xFoot").innerHTML=`${canThermal()&&list.length?`<button class="btn sec" data-aoprint>🖨 Print list</button>`:""}<button class="btn pri" data-xdone>Done</button>`}
function aoListLines(list){const L=[PL.t("ORDERS · "+$("dateLabel").textContent.toUpperCase(),"c",1),PL.t({all:"All",open:"Open",paid:"Paid",del:"Deleted"}[aoF]+" · "+list.length+" orders","c"),PL.rule()];let tot=0;
  list.slice().reverse().forEach(t=>{const v=t.items.reduce((a,x)=>a+lv(x),0);tot+=v;L.push(PL.lr(`${timeOf(t.createdAt)} #${t.no||""} ${t.label}`,money(v)),PL.t(`  ${stOf(t)==="bar"?"Bar":"Kitchen"} · ${aoState(t)[1]}${t.byName?" · "+t.byName:""}`))});
  L.push(PL.rule(),PL.lr("TOTAL",money(tot),1));return L}
// the kitchen printer's copies setting (T57 Printer app, sent with its heartbeat): print jobs to the kitchen come out that many times
const kitCopies=()=>Math.max(1,Math.min(5,Math.floor(+((typeof printers!=="undefined"&&printers.kitchen)||{}).copies)||1));
// a kitchen order slip in the chef's wording, big and bold (no prices): what anything reprinted on the kitchen printer looks like
function kitLines(t,head){const L=[PL.t("*** KITCHEN ***","c",1)];if(head)L.push(PL.t(head,"c",1,2));
  L.push(PL.t(t.label,"c",1,3),PL.t("order #"+(t.no||"")+" · "+timeOf(t.createdAt)+(t.byName?" · "+t.byName:""),"c",1),PL.rule("="));
  if(t.pickup&&!t.walk&&stOf(t)!=="bar")L.push(PL.t(t.dlv?"AT THE DOOR":"COLLECTION TIME","c",1),PL.t(t.pat||"ASAP","c",1,3),PL.rule("="));
  (stOf(t)==="bar"?t.items:kitItems(t.items)).filter(x=>!x.v).forEach(x=>{L.push(PL.t(`${x.q} x ${x.en||kitchenEn(x.n)}`,"l",1,2));if(x.g)L.push(PL.t("   for: "+x.g,"l",1));
    if(x.note)L.push(PL.t((isAlg(x.note)?"   > !! ":"   > ")+x.note,"l",1,isAlg(x.note)?2:1))});
  if(t.note)L.push(PL.rule(),PL.t("NOTE: "+t.note,"l",1,2));L.push(PL.rule("="));return L}
function reprintTo(to,t,title){if(to==="kitchen"){const L=kitLines(t,"REPRINT");for(let i=0;i<(krOn()?1:kitCopies());i++)printJob("kitchen","order","REPRINT "+title,L,"small",null,null,i>0)}
  else printJob(to,"order",title,orderLines(t),"small")}
function orderLines(t){const L=[PL.t(t.label+" · order #"+(t.no||""),"c",1),PL.t(timeOf(t.createdAt)+" · "+(stOf(t)==="bar"?"Bar":"Kitchen")+(t.byName?" · "+t.byName:"")+" · "+aoState(t)[1],"c"),PL.rule()];
  t.items.forEach(x=>{L.push(PL.lr((x.v?"VOID ":"")+x.q+" x "+x.n,money(x.q*x.p)));if(x.note)L.push(PL.t("  "+x.note));if(x.v&&x.vr)L.push(PL.t("  "+x.vr+(x.vb?" · "+x.vb:"")))});
  if(t.note)L.push(PL.t("Note: "+t.note));L.push(PL.rule(),PL.lr("TOTAL",money(t.items.reduce((a,x)=>a+lv(x),0)),1));return L}

