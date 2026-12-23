// every time a takeaway order is sent, one receipt (the whole takeaway so far) prints on the till printer
function pickupReceipt(){if(!ord||!ord.pickup||ord.walk||!canThermal())return;
  const B=billOf(ordTickets());if(!B.lines.length)return;
  const L=billLines(B),who=[(ord.pname||"").trim(),(ord.pphone||"").trim()].filter(Boolean).join(" · ");
  L.splice(L.findIndex(x=>"rule" in x),0,...[ord.pat?PL.t("Collection "+ord.pat,"l",1):null,who?PL.t(who):null].filter(Boolean));
  // just a reference slip that goes with the order: no review / social QR codes (saves paper)
  printJob("till","bill","Receipt Takeaway "+ord.pno,L,"full",[],"",true)}
// cx (optional) describes a bill that isn't the open order, e.g. a paid one from All orders:
// {pickup,pno,head,at,notes:{lineKey:[notes]},tnotes:[order notes],noPays}
function billLines(B,tab,cx){cx=cx||{};
  const pk="pickup" in cx?cx.pickup:!!(ord&&ord.pickup),pno="pno" in cx?cx.pno:ord&&ord.pno;
  const when=new Date(cx.at||Date.now()).toLocaleString("en-GB",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});
  // takeaways: the number prints big and centred so it can be matched to the bag at a glance
  const L=pk?[PL.t("TAKEAWAY","c",1),PL.t("#"+pno,"c",1,4),PL.lr(tab||"",when),PL.rule()]
    :[PL.lr((cx.head||gnameLong(curGroup()))+(tab?" · "+tab:""),when),PL.rule()];
  B.lines.forEach(l=>{L.push(PL.lr(`${qf(l.q,1)} x ${itName(l.n)}`,money(l.q*l.p)));(cx.notes&&cx.notes[l.k]||[]).forEach(n=>L.push(PL.t("  "+n)));if(l.d)L.push(PL.lr(`  > ${idiscLabel(l.d)}`,"-"+money(l.dAmt)))});
  (cx.tnotes||[]).forEach(n=>L.push(PL.t("Note: "+n)));
  L.push(PL.rule(),PL.lr("Subtotal",money(B.sub)));
  if(B.itemDisc)L.push(PL.lr("Item discounts","-"+money(B.itemDisc)));
  if(B.autoDisc)L.push(PL.lr(tkLabel(B),"-"+money(B.autoDisc)),PL.t("Food only: no sides/sauces/deals"));
  if(B.disc)L.push(PL.lr(`Discount ${B.disc.type==="pct"?B.disc.value+"%":""}${B.disc.reason?" ("+B.disc.reason+")":""}`,"-"+money(B.orderDiscAmt)));
  L.push(PL.rule("="),PL.lr("TOTAL",money(B.total),1,2),PL.rule("="));
  if(!cx.noPays){B.pays.forEach(p=>L.push(PL.lr(p.m==="deposit"?"Deposit paid":`Paid ${p.m}`,"-"+money(p.a))));
  if(B.pays.length)L.push(PL.lr("LEFT TO PAY",money(B.left),1))}
  L.push(PL.gap(),PL.t("Grazie! Thank you for","c"),PL.t("dining with us.","c"));
  return L;
}
function reportLines(){
  const R=buildReport(),top=Object.entries(R.items).sort((a,b)=>b[1].q-a[1].q).slice(0,8);
  const L=[PL.t("END OF DAY REPORT","c",1,2),PL.t("Trattoria 57","c",1),PL.t(longDate(dateKey),"c"),PL.rule(),
    PL.lr("TAKINGS",money(R.paidAmt),1),PL.lr("Card",money(R.card)),PL.lr("Cash",money(R.cash)),...(R.dep?[PL.lr("Deposits (before)",money(R.dep))]:[]),PL.rule(),
    PL.lr("TIPS (not in takings)",money(R.tips),1),PL.lr("Card tips",money(R.tipCard)),PL.lr("Cash tips",money(R.tipCash))];
  if(R.discTotal)L.push(PL.lr(`Discounts (${R.discN} bills)`,money(R.discTotal)));
  if(R.voids.length)L.push(PL.lr(`Voids (${R.voids.length})`,money(R.voidTotal)));
  if(R.openAmt)L.push(PL.lr(`Still open (${R.openTables})`,money(R.openAmt)));
  L.push(PL.rule(),PL.lr("Covers",R.covers),PL.lr("Spend per head",R.covers?money((R.sales-R.discTotal)/R.covers):"-"),PL.lr("Orders",R.all.length),PL.lr("Avg kitchen time",R.served.length?mins(R.avgKitchen):"-"),PL.rule());
  if(top.length){L.push(PL.t("BEST SELLERS","l",1));top.forEach(([n,x],i)=>L.push(PL.lr(`${i+1}. ${n} x${x.q}`,money(x.v))));L.push(PL.rule())}
  const w=Object.entries(R.byW).sort((a,b)=>b[1]-a[1]);if(w.length){L.push(PL.t("SALES BY WAITER","l",1));w.forEach(([k,v])=>L.push(PL.lr(k,money(v))));L.push(PL.rule())}
  if(R.voids.length){L.push(PL.t("VOIDS","l",1));R.voids.forEach(x=>L.push(PL.lr(`${x.q}x ${x.n} (${x.r||"-"})`,money(x.v))));L.push(PL.rule())}
  const sh=Object.entries(R.staffH);L.push(PL.t("STAFF HOURS","l",1));sh.forEach(([id,ms])=>L.push(PL.lr(R.names[id]||"Unknown",hm(ms))));L.push(PL.lr("Total",hm(R.labour)),PL.rule());
  L.push(PL.lr("Bookings",`${R.bk.length} (${R.bGuests} guests)`),PL.lr("No-shows / cancelled",`${R.noShows} / ${R.cancels}`),PL.lr("Walk-outs",String(R.walkouts)),PL.rule(),...onlineLines(R));
  L.push(PL.t("CASH-UP","l",1),PL.lr("Cash takings",money(R.cash)),PL.lr("+ Cash tips",money(R.tipCash)),PL.lr("Cash expected",money(R.cash+R.tipCash),1),PL.lr("Card machine total",money(R.card+R.tipCard)),PL.gap(),PL.t("Counted: £__________"),PL.gap(),PL.t("Signed: ____________"),PL.rule("="),PL.t("TRATTORIA 57","c",1),PL.t("Italian Kitchen & Bar","c"));
  return L;
}
const PRN={till:"till",bar:"bar",kitchen:"kitchen"};
const rcpPrinter=()=>{try{const v=localStorage.getItem("t57-rcp");return PRN[v]||"till"}catch(e){return "till"}};
const prName=t=>({till:"till",bar:"bar",kitchen:"kitchen"})[t]||"bar";
function pickPrinter(then,what){
  let last="";try{last=localStorage.getItem("t57-printer")||""}catch(_){}
  setTimeout(()=>{if(last){const b=document.querySelector(`#xBody [data-pt="${last}"]`);if(b)b.classList.add("lastp")}},0);
  openX("printer","Which printer?",what||"",e=>{const b=e.target.closest("[data-pt]");if(!b)return;closeX();try{localStorage.setItem("t57-printer",b.dataset.pt)}catch(_){}then(b.dataset.pt)});
  $("xBody").innerHTML=`<div class="wgrid"><button data-pt="till"><span class="av" style="background:#3f5f86">🧾</span><b>Till printer</b></button><button data-pt="bar"><span class="av" style="background:var(--wine)">🍸</span><b>Bar printer</b></button><button data-pt="kitchen"><span class="av" style="background:var(--olive-dk)">🍝</span><b>Kitchen printer</b></button></div>`;
  $("xFoot").innerHTML=`<button class="btn sec" data-xdone>Cancel</button>`;
}


