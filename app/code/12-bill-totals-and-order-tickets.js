const PREP_CHIPS=["No onion","No chilli","Extra hot","Well done","Medium","Rare","Starter size","Halal"];
const DISC_REASONS=["Takeaway","Friends & family","Promotion","Voucher","Staff meal","Complaint","Other"];
function cleanIdisc(x){const o={};if(x&&typeof x==="object")Object.keys(x).slice(0,60).forEach(k=>{const d=x[k];if(!d||typeof d!=="object")return;const t=d.t==="amt"?"amt":"pct";const v=Math.max(0,Math.min(t==="pct"?100:9999,+d.v||0));if(v>0)o[str(k,100)]={t,v,r:str(d.r,30),by:str(d.by,40)}});return o}
function cleanNumMap(x){const o={};if(x&&typeof x==="object")Object.keys(x).slice(0,20).forEach(k=>{const v=+x[k];if(v>0)o[str(k,40)]=Math.round(v*100)/100});return o}
const idiscLabel=d=>(d.t==="pct"?d.v+"% off":money(d.v)+" off")+(d.r?" · "+d.r:"");
function cleanDisc(x){if(!x||typeof x!=="object")return null;const type=["pct","amt","none"].includes(x.type)?x.type:null;if(!type)return null;
  return {type,value:Math.max(0,Math.min(type==="pct"?100:9999,+x.value||0)),reason:str(x.reason,40),note:str(x.note,80),by:str(x.by,40)}}
// one bill = all live tickets for a table group or a pickup number. Discount lives on the oldest ticket.
function billOf(list){
  const live=list.filter(t=>!t.hold&&!t.rejected).sort((a,b)=>a.createdAt-b.createdAt);
  const lines={};live.forEach(t=>t.items.forEach(x=>{if(x.v)return;const k=x.n+"|"+x.p;const l=lines[k]||(lines[k]={k,n:x.n,p:x.p,q:0});l.q+=x.q}));
  const sub=live.reduce((a,t)=>a+t.items.reduce((s2,x)=>s2+lv(x),0),0);
  const anchor=live[0]||null;let disc=anchor&&anchor.disc;
  if(disc&&disc.type==="none")disc=null;
  // per-item discounts (e.g. pickup deal on pizzas only)
  const idisc=anchor&&anchor.idisc||{};let itemDisc=0;const discBy={};
  Object.values(lines).forEach(l=>{const g=l.q*l.p,d=idisc[l.k];l.dAmt=0;
    if(d){l.d=d;l.dAmt=Math.round((d.t==="pct"?g*d.v/100:Math.min(g,d.v))*100)/100;itemDisc+=l.dAmt;const r=d.r||"Item discount";discBy[r]=(discBy[r]||0)+l.dAmt}
    l.net=g-l.dAmt});
  itemDisc=Math.round(itemDisc*100)/100;
  // automatic takeaway discount: off food lines only (not drinks, sauces, sides or deals) (and lines that already have their own discount)
  const tko=live.reduce((m,t)=>t.pickup&&!t.walk?Math.max(m,t.tko||0):m,0);let autoDisc=0;
  Object.values(lines).forEach(l=>{l.aAmt=0;if(tko&&!l.d&&tkOk(l.n)){l.aAmt=Math.round(l.q*l.p*tko+1e-6)/100;l.net-=l.aAmt;autoDisc+=l.aAmt}});
  autoDisc=Math.round(autoDisc*100)/100;if(autoDisc){const r="Takeaway "+tko+"%";discBy[r]=(discBy[r]||0)+autoDisc}
  const base=sub-itemDisc-autoDisc;
  let orderDiscAmt=0;if(disc)orderDiscAmt=disc.type==="pct"?Math.round(base*disc.value)/100:Math.min(base,disc.value);
  orderDiscAmt=Math.round(orderDiscAmt*100)/100;if(orderDiscAmt){const r=disc.reason||"Discount";discBy[r]=(discBy[r]||0)+orderDiscAmt}
  const discAmt=Math.round((itemDisc+autoDisc+orderDiscAmt)*100)/100;
  const total=Math.max(0,Math.round((sub-discAmt)*100)/100);
  const pays=anchor?anchor.pays||[]:[];const paidSoFar=Math.round(pays.reduce((a,x)=>a+x.a,0)*100)/100;
  const itPaid={};pays.forEach(x=>Object.entries(x.it||{}).forEach(([k,q])=>itPaid[k]=(itPaid[k]||0)+q));
  const tips=anchor?anchor.tips||[]:[];
  return {live,tips,lines:Object.values(lines),sub,disc,discAmt,itemDisc,autoDisc,tko,orderDiscAmt,discBy,idisc,total,anchor,pays,paidSoFar,itPaid,left:Math.max(0,Math.round((total-paidSoFar)*100)/100)};
}
const discLabel=d=>d?(d.type==="pct"?d.value+"% off":money(d.value)+" off")+(d.reason?" · "+d.reason:""):"";
function activeFor(g){if(typeof tickets==="undefined")return [];return tickets.filter(t=>!t.closed&&t.tables.some(i=>g.includes(i)))}
function orderStatus(g){
  const a=activeFor(g).filter(t=>!t.hold);if(!a.length)return null;
  let st="served";for(const s of ["new","received","preparing"])if(a.some(t=>t.status===s)){st=s;break}
  let items=0,total=0;a.forEach(t=>t.items.forEach(x=>{if(x.v)return;items+=x.q;total+=x.q*x.p}));
  return {st,items,total};
}
// storage: shared db when available, otherwise this browser (syncs across tabs)
function localTickets(){try{return (JSON.parse(localStorage.getItem(LK+"tk-"+dateKey)||"[]")||[]).map(t=>cleanTicket(t.id,t)).filter(Boolean)}catch(e){return []}}
function storeLocal(){try{localStorage.setItem(LK+"tk-"+dateKey,JSON.stringify(tickets))}catch(e){}}
addEventListener("storage",e=>{if(!db&&e.key===LK+"tk-"+dateKey){tickets=localTickets();ticketsChanged()}});
addEventListener("storage",e=>{if(!db&&e.key===LK+"p23-"+dateKey){const v=loadLocal(dateKey);if(v&&!dragging){state=v;render();if(view==="guest")renderGuest();if(typeof syncCalls==="function")syncCalls()}}});
function subscribeTickets(){
  if(ticketUnsub){ticketUnsub();ticketUnsub=null}
  if(!db){tickets=localTickets();ticketsChanged();return}
  const key=dateKey;
  ticketUnsub=db.collection("tickets").where("date","==",key).onSnapshot(sn=>{
    if(key!==dateKey)return;
    tickets=withOutbox(sn.docs.map(d=>cleanTicket(d.id,d.data())).filter(Boolean));ticketsChanged();
  },()=>{});
}
