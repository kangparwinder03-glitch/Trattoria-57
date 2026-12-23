// ---- name tabs: one table, separate bills (e.g. shared food, everyone pays their own drinks) ----
// an item can belong to one guest (x.g) or be shared between several (x.sh, e.g. a bottle of wine for two)
const shOf=x=>Array.isArray(x.sh)&&x.sh.length?x.sh:null;
function shareOf(x,name){const s=shOf(x);if(s)return s.includes(name)?1/s.length:0;return (x.g||"")===name?1:0}
const ownerOf=x=>{const s=shOf(x);return s?s.join(" + "):(x.g||"")};
// quantities on a guest's bill can be a share: ½, ⅓ … (onPaper = plain text for the printer)
function qf(q,onPaper){if(Math.abs(q-Math.round(q))<1e-6)return String(Math.round(q));
  const F=[[1/2,"½","1/2"],[1/3,"⅓","1/3"],[2/3,"⅔","2/3"],[1/4,"¼","1/4"],[3/4,"¾","3/4"]];const w=Math.floor(q+1e-6),r=q-w;
  const f=F.find(([v])=>Math.abs(v-r)<1e-6);if(f)return (w?w+(onPaper?" ":""):"")+(onPaper?f[2]:f[1]);return (Math.round(q*100)/100).toFixed(2)}
function tabNames(all){const set=[];if(ord&&ord.guests&&!ord.pickup)ord.guests.forEach(n=>{if(!set.includes(n))set.push(n)});(all||[]).forEach(t=>t.items.forEach(x=>{[x.g].concat(shOf(x)||[]).forEach(n=>{if(n&&!set.includes(n))set.push(n)})}));
  if(ord&&ord.guests)ord.guests.forEach(n=>{if(!set.includes(n))set.push(n)});if(ord)cart().forEach(x=>{if(x.g&&!set.includes(x.g))set.push(x.g)});return set}
function tabFor(n){const d=BAR_CATS.has(ITEMS[n].cat);return (d?ord.gDrink:ord.gFood)||""}
function tabChips(drinks){
  if(ord.pickup)return "";const names=tabNames(ordTickets()),cur=(drinks?ord.gDrink:ord.gFood)||"";
  const nIn=g=>cart().filter(x=>(x.g||"")===g&&ITEMS[x.n]&&BAR_CATS.has(ITEMS[x.n].cat)===drinks).reduce((a,x)=>a+x.q,0),badge=g=>{const k=nIn(g);return k?` <i class="tcn">${k}</i>`:""};
  return `<div class="tabchips"><span class="tcl">${drinks?"Drinks for":"Food for"}</span><button data-tab="" class="${cur?"":"on"}">🍽 Table${badge("")}</button>${names.map(n=>`<button data-tab="${esc(n)}" class="${cur===n?"on":""}">👤 ${esc(n)}${badge(n)}</button>`).join("")}<button data-tab="+" class="add">+ Guest</button></div>`}
function tabChip(v){
  const drinks=BAR_CATS.has(ord.cat);
  if(v==="+"){const names=tabNames(ordTickets());let n=prompt("Guest name (or seat number)",`Seat ${names.length+1}`);n=str(n||"",20).trim();if(!n)return;
    if(n.toLowerCase()==="table")n="Table guest";ord.guests=(ord.guests||[]);if(!ord.guests.includes(n)&&!names.includes(n))ord.guests.push(n);v=n}
  if(drinks)ord.gDrink=v;else ord.gFood=v;renderOrder()}
// the bill for one tab ("" = shared table): same discounts as the whole bill, shared out fairly
function tabBill(all,name){return tabBillBy(all,x=>shareOf(x,name))}
function tabBillBy(all,keep){
  const B=billOf(all),live=B.live;if(!live.length)return Object.assign(billOf([]),{live:[]});
  const copies=live.map((t,i)=>Object.assign({},t,{items:t.items.map(x=>{const w=+keep(x)||0;return w<=0?null:w>=1?x:Object.assign({},x,{q:x.q*w})}).filter(Boolean),pays:[]}));
  let disc=B.disc;if(disc&&disc.type==="amt"){const base=B.sub-B.itemDisc-B.autoDisc;disc=Object.assign({},disc,{type:"pct",value:base>0?B.orderDiscAmt/base*100:0})}
  // a £ off on one dish is shared by how much of that dish is on this bill
  const qIn={};copies.forEach(t=>t.items.forEach(x=>{if(!x.v)qIn[x.n+"|"+x.p]=(qIn[x.n+"|"+x.p]||0)+x.q}));const idisc={};
  Object.entries(B.idisc||{}).forEach(([k,d])=>{if(!qIn[k])return;const l=B.lines.find(y=>y.k===k);idisc[k]=d.t==="pct"||!l?d:Object.assign({},d,{v:d.v*qIn[k]/l.q})});
  copies[0].disc=disc;copies[0].idisc=idisc;
  const TB=billOf(copies);
  TB.live=copies.filter(t=>t.items.length);return TB}
const tabPaid=(B,n)=>B.pays.find(p=>p.tab===n);
function tabsHtml(all){
  if(ord.pickup)return "";const names=tabNames(all).filter(n=>all.some(t=>!t.hold&&t.items.some(x=>!x.v&&shareOf(x,n)>0)));if(!names.length)return "";
  const B=billOf(all),rows=names.map(n=>{const TB=tabBill(all,n),pd=tabPaid(B,n);
    return `<div class="tabrow${pd?" paid":""}"><span><b>👤 ${esc(n)}</b><small>${TB.lines.map(l=>qf(l.q)+"× "+esc(l.n)).join(", ")}</small></span><b class="amt">${money(TB.total)}</b>
      ${pd?`<em>Paid ${pd.m} ✓</em>`:`<div class="tbtns">${canThermal()?`<button data-tprint="${esc(n)}">🧾</button>`:""}<button class="card" data-tpay="card" data-tname="${esc(n)}">💳</button><button class="cash" data-tpay="cash" data-tname="${esc(n)}">💵</button></div>`}</div>`}).join("");
  const TT=tabBill(all,""),tablePaid=Math.round(B.pays.filter(p=>!p.tab).reduce((a,p)=>a+p.a,0)*100)/100;
  return `<div class="tabsbox"><div class="gl-title"><span>Separate bills</span><em>${names.filter(n=>tabPaid(B,n)).length}/${names.length} paid</em></div>${canThermal()?`<button class="btn sec" data-tprintall style="width:100%;margin:4px 0 8px">🧾 One receipt with everyone's own total</button>`:""}${rows}
    <div class="tabrow shared"><span><b>🍽 Table (shared)</b><small>${TT.lines.length?TT.lines.map(l=>qf(l.q)+"× "+esc(l.n)).join(", "):"Nothing shared"}</small></span><b class="amt">${money(TT.total)}</b>${canThermal()&&TT.lines.length?`<div class="tbtns"><button data-tprint="">🧾</button></div>`:""}</div>
    <div class="tabnote">${TT.total?`Table bill: pay with the buttons below, or ➗ Split bill to share it evenly.${tablePaid?` ${money(tablePaid)} paid so far.`:""}`:"When every guest has paid, the table clears."}</div></div>`}
function guestSplitLines(all){
  const names=tabNames(all).filter(n=>all.some(t=>!t.hold&&t.items.some(x=>!x.v&&shareOf(x,n)>0))),B=billOf(all);
  const L=[PL.lr(gnameLong(curGroup()),new Date().toLocaleString("en-GB",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"})),PL.rule()];
  const part=(title,TB)=>{if(!TB.lines.length)return;L.push(PL.t(title,"l",1));TB.lines.forEach(l=>L.push(PL.lr(`${qf(l.q,1)} x ${itName(l.n)}`,money(l.q*l.p))));
    if(TB.itemDisc||TB.disc)L.push(PL.lr("  Discount","-"+money(Math.round((TB.sub-TB.total)*100)/100)));L.push(PL.lr("  Totale "+title,money(TB.total),1),PL.rule())};
  names.forEach(n=>part(n,tabBill(all,n)));part("Tavolo (shared)",tabBill(all,""));
  L.push(PL.rule("="),PL.lr("TOTAL",money(B.total),1,2),PL.rule("="),PL.gap(),PL.t("Grazie! Thank you for","c"),PL.t("dining with us.","c"));return L}
function printTab(n){const all=ordTickets(),TB=tabBill(all,n);if(!TB.lines.length)return;
  printJob(rcpPrinter(),"bill","Bill "+gname(curGroup())+" · "+(n||"Table"),billLines(TB,n||"Table"),"full",...qrPair());toast("Printing "+(n||"table")+"'s bill")}
function payTab(n,m){
  const all=ordTickets(),B=billOf(all),TB=tabBill(all,n);if(tabPaid(B,n)){toast(n+" has already paid");return}
  let amt=Math.min(TB.total,B.left);if(amt<=0)return;
  const others=tabNames(all).filter(x=>x!==n&&!tabPaid(B,x)&&tabBill(all,x).total>0);
  if(!others.length&&!tabBill(all,"").total&&Math.abs(B.left-amt)<0.05)amt=B.left;
  askPay(`${n} paid ${money(amt)} by ${m}?`,TB.lines.map(l=>qf(l.q)+"× "+l.n).join(", "),amt,m,async tip=>{
    const it={};TB.lines.forEach(l=>{it[l.k]=l.q});
    if(settings.autoRc!==false&&canThermal()){const L=billLines(TB,n);L.splice(L.length-3,0,PL.lr("PAID ("+m+")",money(amt),1),PL.rule(),...tipLines(tip,amt));
      printJob(rcpPrinter(),"receipt","Receipt "+gname(curGroup())+" · "+n,L,"full",...qrPair())}
    await recordPay(amt,m,it,n,tip)})}
async function retab(key){
  if(readOnly){toast("View only");return}
  const [tid,xi]=key.split("|"),t=tickets.find(x=>x.id===tid);if(!t)return;const it=t.items[+xi];if(!it)return;
  const B=billOf(ordTickets());const pd=[it.g].concat(shOf(it)||[]).find(n=>n&&tabPaid(B,n));if(pd){toast(pd+" has already paid");return}
  const opts=[""].concat(tabNames(ordTickets()).filter(n=>!tabPaid(B,n)));const nx=opts[(opts.indexOf(it.g||"")+1)%opts.length];
  if(opts.length<2){toast("Add a guest first (+ Guest on the menu)");return}
  // a dish's paid extras / sauce / mixer (and a deal's dishes) go with it
  const lids=new Set();if(it.lid)lids.add(it.lid);let grow=true;while(grow){grow=false;ordTickets().forEach(kt=>kt.items.forEach(y=>{if(y.of&&lids.has(y.of)&&y.lid&&!lids.has(y.lid)){lids.add(y.lid);grow=true}}))}
  const set=y=>{delete y.sh;if(nx)y.g=nx;else delete y.g};
  for(const kt of ordTickets()){const items=kt.items.map(y=>Object.assign({},y));let ch=false;
    items.forEach((y,i)=>{if((kt===t&&i===+xi)||(!y.v&&y.of&&lids.has(y.of)&&(y.g||"")===(it.g||"")&&!shOf(y))){set(y);ch=true}});
    if(ch)await patchTicket(kt,{items})}
  toast(`${it.n} → ${nx||"Table"}`);ticketsChanged()}

