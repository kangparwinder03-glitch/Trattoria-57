// ---- open tables list ----
function openTables(){
  const rows=[];
  for(const g of groupsOf()){
    const L=leadOf(g),b=state.bookings[L],act=activeFor(g);
    if(!b&&!act.length)continue;
    const live=act.filter(t=>!t.hold),held=act.filter(t=>t.hold);
    const total=billOf(act).total;
    const items=live.reduce((a,t)=>a+t.items.reduce((s2,x)=>s2+x.q,0),0);
    const first=act.length?Math.min(...act.map(t=>t.createdAt)):0;
    const tags=[];
    if(held.length)tags.push(["hold","📱 QR to check"]);
    const fk=flashFor(g);if(fk==="call"){const f=Object.values(flashes).find(x=>x.kind==="call"&&x.tables.some(i=>g.includes(i)));tags.push(["call",f&&f.what==="bill"?"💷 Bill":f&&f.what==="ready"?"🔔 Food ready":"🙋 Waiter"])}
    for(const st of ["kitchen","bar"]){const mine=live.filter(t=>stOf(t)===st);if(!mine.length)continue;
      let s3="served";for(const k of ["new","received","preparing"])if(mine.some(t=>t.status===k)){s3=k;break}
      tags.push([s3,(st==="bar"?"Bar: ":"Food: ")+(s3==="new"?"sent":s3==="preparing"?(st==="bar"?"making":"cooking"):s3)])}
    const attn=held.length||fk==="call"||fk==="srv";
    rows.push({g,L,b,total,items,first,tags,attn,ordered:act.length>0});
  }
  return rows;
}
// a takeaway paid up front stays on the floor tiles and in Open tables with a red PAID until 50 minutes after its collection time
// (no time picked: 30 minutes after ordering), or until someone taps it and marks it collected (owner, 30 Nov)
const TA_KEEP=50,TA_ASAP=30;
function taUntil(list){const first=Math.min(...list.map(t=>t.createdAt)),pat=(list.find(t=>t.pat)||{}).pat;if(!pat)return first+TA_ASAP*60000;
  const [h,m]=pat.split(":").map(Number),d=new Date(first);d.setHours(h,m,0,0);return d.getTime()+TA_KEEP*60000}
// website takeaways: green ONLINE sign, with PAID (card online, or paid at the till) or NOT PAID (to pay on collection) under it
// website table bookings: the same green ONLINE sign, with BOOKING under it (older ones are known by "Website" at the start of the notes)
const webBk=b=>!!(b&&!b.walkin&&(b.web||/^Website\b/.test(b.notes||"")));
const webBkBadge=(b,cls)=>webBk(b)?`<span class="tweb${cls}"><b>ONLINE</b><i class="y">BOOKING</i></span>`:"";
function webBadge(p,cls){return p.web?`<span class="tweb${cls}"><b>ONLINE</b><i class="${p.paid?"y":"n"}">${p.paid?"PAID":"NOT PAID"}</i></span>`:""}
function pickupRows(){
  const by={},now=Date.now();tickets.filter(t=>t.pickup&&!t.walk&&!t.rejected&&!t.collected&&t.items.some(x=>!x.v)).forEach(t=>{(by[t.pno]=by[t.pno]||[]).push(t)});
  return Object.entries(by).filter(([p,list])=>list.some(t=>!t.closed)||(list.every(t=>t.paid)&&now<=taUntil(list))).map(([p,list])=>{let st="served";for(const k of ["new","received","preparing"])if(list.some(t=>t.status===k)){st=k;break}
    const paid=list.every(t=>t.closed&&t.paid);
    return {pno:+p,list,st,paid,until:paid?taUntil(list):0,total:billOf(list).total,items:list.reduce((a,t)=>a+t.items.reduce((s2,x)=>s2+x.q,0),0),
      first:Math.min(...list.map(t=>t.createdAt)),name:(list.find(t=>t.pname)||{}).pname||"",pat:(list.find(t=>t.pat)||{}).pat||"",sched:list.every(t=>t.wait),web:list.some(t=>t.web)}}).sort((a,b)=>(a.pat||"99")<(b.pat||"99")?-1:(a.pat||"99")>(b.pat||"99")?1:a.first-b.first);
}
function renderList(){
  const picks=pickupRows();
  const rows=openTables(),ord=rows.filter(r=>r.ordered).sort((a,b)=>(b.attn-a.attn)||(a.first-b.first)),wait=rows.filter(r=>!r.ordered);
  $("listN").textContent=ord.length+picks.length;
  if(!$("listOv").classList.contains("show"))return;
  const sum=ord.reduce((a,r)=>a+r.total,0);
  $("listSub").textContent=`${ord.length} tables ordering · ${picks.length} takeaways · ${wait.length} seated or booked, no order yet · ${money(sum)} open`;
  const row=r=>{const lead=r.b&&r.b.guests[0]&&r.b.guests[0].name;
    return `<div class="orow${r.attn?" attn":""}" data-t="${r.g[0]}"><div class="tn2">${esc(gname(r.g))}</div>
      <div class="who"><b>${esc(lead||"Walk-in")}${r.b?` · ${partyOf(r.b)} guests`:""}</b>${r.ordered?`${r.items} items · first order ${ago(r.first)}`:(r.b&&r.b.time?"Booked "+esc(r.b.time):"Seated")}
      ${r.tags.length?`<div class="tags">${r.tags.map(([c,t])=>`<span class="tg ${c}">${t}</span>`).join("")}</div>`:""}</div>
      <div class="amt">${r.ordered?money(r.total):"—"}<small>${r.ordered?"bill so far":""}</small></div></div>`};
  $("listBody").innerHTML=(ord.length?`<h4>ORDERED (${ord.length})</h4>`+ord.map(row).join(""):`<div class="empty">No tables have ordered yet.</div>`)+
    (picks.length?`<h4>🍕 PICKUP ORDERS (${picks.length})</h4>`+picks.map(p=>`<div class="orow${p.st==="served"&&!p.paid?" attn":""}" data-p="${p.pno}"${p.paid?' data-paid="1"':""}${p.web?' data-web="1"':""}><div class="tn2" style="color:#3f5f86">#${p.pno}${webBadge(p," sm")||(p.paid?`<span class="tpaid sm">PAID</span>`:"")}</div>
      <div class="who"><b>${p.web?"🌐 ":""}${esc(p.name||"Takeaway")}${p.pat?" · ⏰ for "+esc(p.pat):""}</b>${p.items} items · ordered ${ago(p.first)}<div class="tags"><span class="tg ${p.st}">${p.paid?"Paid · waiting for pickup":p.st==="served"?"Ready to collect":p.sched?"Scheduled":p.st==="preparing"?"Cooking":p.st}</span></div></div>
      <div class="amt">${money(p.total)}<small>${p.paid?"paid":"to pay"}</small></div></div>`).join(""):"")+
    (wait.length?`<h4>SEATED OR BOOKED · NO ORDER YET (${wait.length})</h4>`+wait.map(row).join(""):"");
}
$("pickBtn").onclick=()=>{if(dateKey!==todayKey())setDate(todayKey());openPickup(0,"menu")};
$("listBtn").onclick=()=>{$("listOv").classList.add("show");renderList()};
$("listClose").onclick=()=>$("listOv").classList.remove("show");
$("listOv").addEventListener("pointerdown",e=>{if(e.target===$("listOv"))$("listOv").classList.remove("show")});
$("listBody").addEventListener("click",e=>{const r2=e.target.closest(".orow");if(!r2)return;
  if(r2.dataset.p){$("listOv").classList.remove("show");if(r2.dataset.paid||r2.dataset.web)askCollected(+r2.dataset.p);else openPickup(+r2.dataset.p,"sent");return}const id=+r2.dataset.t,g=groupFor(id);
  $("listOv").classList.remove("show");if(state.bookings[leadOf(g)]||activeFor(g).length)openOrder(id,activeFor(g).length?"sent":"menu");else openSheet(id)});
setInterval(()=>{if($("listOv").classList.contains("show"))renderList()},30000);

