// ---------- end-of-day report ----------
let repUnlockUntil=0;
function catOf(n){return ITEMS[n]?ITEMS[n].cat:"Other"}
function dayRange(k){const s=new Date(k+"T00:00:00").getTime();return [s,s+864e5]}
function buildReport(src){
  const all=(src?src.tk:tickets).filter(t=>t.items.length&&!t.hold&&!t.rejected);
  const sub=t=>t.items.reduce((a,x)=>a+lv(x),0);
  const sales=all.reduce((a,t)=>a+sub(t),0);
  const paid=all.filter(t=>t.closed&&t.paid),open=all.filter(t=>!t.closed);
  const net=t=>sub(t)-(t.discAmt||0);
  const payM=m=>paid.reduce((a,t)=>a+(t.pays||[]).filter(x=>x.m===m).reduce((b2,x)=>b2+x.a,0),0);
  const card=paid.filter(t=>t.paid==="card").reduce((a,t)=>a+net(t),0)+payM("card"),cash=paid.filter(t=>t.paid==="cash").reduce((a,t)=>a+net(t),0)+payM("cash"),dep=Math.round(payM("deposit")*100)/100;   // deposits were paid before the night
  const tipM=m=>Math.round(paid.reduce((a,t)=>a+tipOf(t,x=>x.m===m),0)*100)/100,tipCard=tipM("card"),tipCash=tipM("cash"),tipN=paid.reduce((a,t)=>a+(t.tips||[]).length,0);
  const voids=[];all.forEach(t=>t.items.forEach(x=>{if(x.v)voids.push({n:x.n,q:x.q,v:x.q*x.p,r:x.vr,by:x.vb,label:t.label})}));
  const byW={};all.forEach(t=>{const k=t.byName||(t.qr?"QR (customers)":t.walk?"Bar walk-up":t.pickup?"Takeaway":"Not logged in");byW[k]=(byW[k]||0)+net(t)});
  const discTk=paid.filter(t=>t.discAmt>0),discTotal=discTk.reduce((a,t)=>a+t.discAmt,0);
  const discBy={};discTk.forEach(t=>{if(t.discBy&&Object.keys(t.discBy).length){Object.entries(t.discBy).forEach(([k,v])=>discBy[k]=(discBy[k]||0)+v);return}const k=(t.disc&&t.disc.reason)||"Other";discBy[k]=(discBy[k]||0)+t.discAmt});
  const openAmt=open.reduce((a,t)=>a+sub(t),0);
  const openTables=new Set(open.map(t=>t.label)).size;
  const covers=all.reduce((a,t)=>a+(t.covers||0),0);
  const items={},cats={},hours={};
  all.forEach(t=>{const h=new Date(t.createdAt).getHours();hours[h]=(hours[h]||0)+sub(t);
    t.items.forEach(x=>{if(x.v)return;const it=items[x.n]||(items[x.n]={q:0,v:0});it.q+=x.q;it.v+=x.q*x.p;const c=catOf(x.n);cats[c]=(cats[c]||0)+x.q*x.p})});
  const itemsSold=Object.values(items).reduce((a,x)=>a+x.q,0);
  const served=all.filter(t=>t.tSrv&&t.createdAt);
  const avgKitchen=served.length?served.reduce((a,t)=>a+(t.tSrv-t.createdAt),0)/served.length:0;
  const slowest=served.slice().sort((a,b)=>(b.tSrv-b.createdAt)-(a.tSrv-a.createdAt))[0];
  const [ds,de]=src?[src.ds,src.de]:dayRange(dateKey);const names=allStaffMap();const staffH={};
  shifts().forEach(x=>{const st=Math.max(x.in,ds),en=Math.min(x.out||Date.now(),de);if(en<=st)return;
    let ms=en-st;x.breaks.forEach(b=>{const bs=Math.max(b.s,st),be=Math.min(b.e||en,en);if(be>bs)ms-=be-bs});staffH[x.staff]=(staffH[x.staff]||0)+Math.max(0,ms)});
  const labour=Object.values(staffH).reduce((a,x)=>a+x,0);
  const bk=src?src.bk:Object.values(state.bookings).concat(Object.values(state.later||{}),state.done||[]);const bGuests=bk.reduce((a,b)=>a+partyOf(b),0),bConf=bk.filter(b=>b.status==="confirmed").length,noShows=bk.filter(b=>b.status==="noshow").length,cancels=bk.filter(b=>b.status==="cancelled").length,walkouts=bk.filter(b=>b.status==="walkout").length;
  // 🌐 online (website / app) bookings and takeaways, counted on their own. A booking's bill is found by the moment it was paid:
  // paying a table stamps the same paidAt on its tickets and on the booking it closes.
  const billAt={};all.forEach(t=>{if(!t.pickup&&t.closed&&t.paidAt)billAt[t.paidAt]=(billAt[t.paidAt]||0)+net(t)});
  const onBk=bk.filter(b=>webBk(b)&&b.status!=="cancelled"),onPaid=onBk.filter(b=>b.paidAt&&billAt[b.paidAt]!=null&&b.status!=="noshow"&&b.status!=="walkout");
  const online={bk:onBk.length,guests:onBk.reduce((a,b)=>a+partyOf(b),0),paidN:onPaid.length,spend:Math.round(onPaid.reduce((a,b)=>a+billAt[b.paidAt],0)*100)/100,
    noShows:onBk.filter(b=>b.status==="noshow").length,cancels:bk.filter(b=>webBk(b)&&b.status==="cancelled").length};
  const webTk=all.filter(t=>t.pickup&&t.web);online.ta=new Set(webTk.map(t=>t.date+"#"+t.pno)).size;online.taV=Math.round(webTk.reduce((a,t)=>a+net(t),0)*100)/100;
  online.total=Math.round((online.spend+online.taV)*100)/100;
  // everything else: phone bookings, walk-ins, the bar and phone takeaways (the "normal" side)
  online.all=Math.round(all.reduce((a,t)=>a+net(t),0)*100)/100;online.normal=Math.round(Math.max(0,online.all-online.total)*100)/100;
  online.pct=online.all>0?Math.round(online.total/online.all*100):0;
  return {online,voids,voidTotal:voids.reduce((a,x)=>a+x.v,0),byW,noShows,cancels,walkouts,discTotal,discBy,discN:discTk.length,all,sales,paidAmt:card+cash+dep,card,cash,dep,tipCard,tipCash,tips:Math.round((tipCard+tipCash)*100)/100,tipN,openAmt,openTables,covers,items,cats,hours,itemsSold,served,avgKitchen,slowest,staffH,names,labour,bk,bGuests,bConf};
}
const mins=ms=>Math.round(ms/60000)+" min";
// 🌐 the two online tiles on the day, week and month reports
function onlineKpis(R){const O=R.online;
  return `<div class="kpi"><span>🌐 Online bookings</span><b>${money(O.spend)}</b><small>${O.bk} ${O.bk===1?"booking":"bookings"} · ${O.guests} guests · ${O.paidN} ${O.paidN===1?"bill":"bills"} paid${O.noShows?` · ${O.noShows} no-show${O.noShows===1?"":"s"}`:""}</small></div>
    <div class="kpi"><span>🌐 Online takeaways</span><b>${money(O.taV)}</b><small>${O.ta} ${O.ta===1?"order":"orders"} from the website</small></div>
    <div class="kpi"><span>🌐 Online total</span><b>${money(O.total)}</b><small>${O.pct}% of sales</small></div>
    <div class="kpi"><span>☎ Phone &amp; walk-in</span><b>${money(O.normal)}</b><small>${O.all>0?100-O.pct:0}% of sales · everything not online</small></div>`}
const onlineLines=R=>{const O=R.online;return [PL.t("ONLINE","l",1),PL.lr(`Bookings (${O.bk}, ${O.guests} guests)`,money(O.spend)),PL.lr("  Bills paid",String(O.paidN)),
  PL.lr(`Takeaways (${O.ta})`,money(O.taV)),PL.lr(`Online total (${O.pct}%)`,money(O.total),1),PL.lr(`Phone & walk-in (${O.all>0?100-O.pct:0}%)`,money(O.normal),1),PL.rule()]};
function onlineText(R){const O=R.online;
  return `\nOnline bookings: ${O.bk} (${O.guests} guests) · ${O.paidN} bills paid · spent ${money(O.spend)}${O.noShows?` · ${O.noShows} no-shows`:""}${O.cancels?` · ${O.cancels} cancelled`:""}\nOnline takeaways: ${O.ta} orders · ${money(O.taV)}\nOnline total: ${money(O.total)} (${O.pct}% of sales)\nPhone & walk-in: ${money(O.normal)} (${O.all>0?100-O.pct:0}% of sales)\n`}
const onlineXl=(R,kv)=>[kv("Online bookings",R.online.bk),kv("Online booking guests",R.online.guests),kv("Online booking bills paid",R.online.paidN),kv("Online bookings spend",xm(R.online.spend)),
  kv("Online takeaway orders",R.online.ta),kv("Online takeaways",xm(R.online.taV)),kv("Online total",xm(R.online.total)),kv("Phone & walk-in",xm(R.online.normal)),kv("Online share of sales",R.online.all>0?{v:R.online.total/R.online.all,s:"pct"}:"—"),[]];
function hbars(rows,fmt){const max=Math.max(...rows.map(r=>r[1]),1);
  return rows.map(([l,v,extra])=>`<div class="hb" title="${esc(l)}: ${esc(fmt(v))}"><span class="l">${esc(l)}</span><span class="t"><i style="width:${(v/max*100).toFixed(1)}%"></i></span><span class="v">${esc(extra||fmt(v))}</span></div>`).join("")}
function renderReport(){
  const el=$("repBody");
  if(Date.now()>repUnlockUntil){
    el.innerHTML=`<div class="rlock"><b style="font-size:17px;color:var(--ink)">Manager only</b><br>The day report shows takings and staff hours.<br><button class="btn pri" id="repUnlock" style="margin-top:14px;max-width:none">Enter manager PIN</button></div>`;return}
  if(repMode!=="day"){renderPeriod();return}
  const R=buildReport(),L=$("dateLabel").textContent;
  const top=Object.entries(R.items).sort((a,b)=>b[1].q-a[1].q||b[1].v-a[1].v).slice(0,10);
  const cats=Object.entries(R.cats).sort((a,b)=>b[1]-a[1]);
  const hs=Object.keys(R.hours).map(Number);const h0=hs.length?Math.min(12,...hs):12,h1=hs.length?Math.max(22,...hs):22;
  const hrs=[];for(let h=h0;h<=h1;h++)hrs.push([h,R.hours[h]||0]);const hmax=Math.max(...hrs.map(x=>x[1]),1);
  const staffRows=Object.entries(R.staffH).sort((a,b)=>b[1]-a[1]);
  el.innerHTML=`${repModeBar()}<div class="rhead"><h2>DAY REPORT · ${esc(L.toUpperCase())}</h2><button class="pri" id="repPdf">🖨 Print / PDF</button><button class="pri" id="repXlsx">📊 Excel</button>${canThermal()?`<button class="pri" id="repThermal">🧾 Thermal print</button>`:""}<button class="pri" id="repOrders">📋 All orders</button><button id="repCopy">Copy report</button><button id="repMail">✉ Email to owner</button></div>
  ${R.all.length?"":`<p class="trial">No orders on this day yet. Use the date arrows at the top to look at another day.</p>`}
  <div class="kpis">
    <div class="kpi hero"><span>Takings (paid)</span><b>${money(R.paidAmt)}</b><small>${R.openAmt?`+ ${money(R.openAmt)} still open on ${R.openTables} ${R.openTables===1?"table":"tables"}`:"All bills closed"}</small></div>
    <div class="kpi"><span>💳 Card</span><b>${money(R.card)}</b></div>
    <div class="kpi"><span>💵 Cash</span><b>${money(R.cash)}</b><small>for the till count</small></div>${R.dep?`<div class="kpi"><span>💷 Deposits</span><b>${money(R.dep)}</b><small>paid before the night</small></div>`:""}
    <div class="kpi"><span>🙏 Tips</span><b>${money(R.tips)}</b><small>${R.tips?`💳 ${money(R.tipCard)} · 💵 ${money(R.tipCash)} · not in takings`:"none taken"}</small></div>
    <div class="kpi"><span>🏷 Discounts</span><b>${money(R.discTotal)}</b><small>${R.discN} ${R.discN===1?"bill":"bills"}${Object.keys(R.discBy).length?" · "+Object.entries(R.discBy).map(([k,v])=>esc(k)+" "+money(v)).join(", "):""}</small></div>
    <div class="kpi"><span>Covers</span><b>${R.covers}</b><small>guests served</small></div>
    <div class="kpi"><span>Spend / head</span><b>${R.covers?money((R.sales-R.discTotal)/R.covers):"—"}</b></div>
    <div class="kpi"><span>Orders</span><b>${R.all.length}</b><small>${R.itemsSold} dishes</small></div>
    <div class="kpi"><span>Kitchen time</span><b>${R.served.length?mins(R.avgKitchen):"—"}</b><small>avg sent → served</small></div>
    ${onlineKpis(R)}
  </div>
  <div class="rgrid">
    <div class="rcard"><h3>BEST SELLERS</h3>${top.length?hbars(top.map(([n,x])=>[n,x.q,`${x.q} · ${money(x.v)}`]),v=>v+" sold"):`<p class="trial">—</p>`}</div>
    <div class="rcard"><h3>SALES BY SECTION</h3>${cats.length?hbars(cats.map(([c,v])=>[c,v]),money):`<p class="trial">—</p>`}</div>
    <div class="rcard"><h3>SALES BY HOUR</h3><div class="vb">${hrs.map(([h,v])=>`<div title="${h}:00 – ${money(v)}">${v?`<em>£${Math.round(v)}</em>`:""}<i style="height:${(v/hmax*90).toFixed(1)}%"></i></div>`).join("")}</div>
      <div class="vbx">${hrs.map(([h])=>`<span>${h}</span>`).join("")}</div></div>
    <div class="rcard"><h3>STAFF</h3>${staffRows.length?staffRows.map(([id,ms])=>`<div class="rrow"><span>${esc(R.names[id]||"Unknown")}</span><b>${hm(ms)}</b></div>`).join("")+
      `<div class="rrow"><span><b>Total labour</b></span><b>${hm(R.labour)}</b></div><div class="rrow"><span>Sales per staff hour</span><b>${R.labour>=30*60000?money(R.sales/(R.labour/3600e3)):"—"}</b></div>`:`<p class="trial">Nobody clocked in on this day.</p>`}</div>
    <div class="rcard"><h3>SALES BY WAITER</h3>${Object.keys(R.byW).length?hbars(Object.entries(R.byW).sort((a,b)=>b[1]-a[1]),money):`<p class="trial">—</p>`}</div>
    <div class="rcard"><h3>VOIDS · ${money(R.voidTotal)}</h3>${R.voids.length?R.voids.map(x=>`<div class="rrow"><span>${x.q}× ${esc(x.n)} · ${esc(x.label)}<small style="display:block;color:#6d6448">${esc(x.r||"")}${x.by?" · "+esc(x.by):""}</small></span><b>${money(x.v)}</b></div>`).join(""):`<p class="trial">No voids.</p>`}</div>
    <div class="rcard"><h3>BOOKINGS &amp; KITCHEN</h3>
      <div class="rrow"><span>Bookings</span><b>${R.bk.length}</b></div><div class="rrow"><span>Guests booked</span><b>${R.bGuests}</b></div>
      <div class="rrow"><span>Confirmed / pending</span><b>${R.bConf} / ${R.bk.length-R.bConf}</b></div>
      <div class="rrow"><span>🚫 No-shows / cancelled</span><b>${R.noShows} / ${R.cancels}</b></div><div class="rrow"><span>🚶 Walk-outs (left without ordering)</span><b>${R.walkouts}</b></div>
      <div class="rrow"><span>Takeaway orders</span><b>${new Set(R.all.filter(t=>t.pickup&&!t.walk).map(t=>t.pno)).size}</b></div>
      <div class="rrow"><span>Orders served</span><b>${R.served.length}</b></div>
      <div class="rrow"><span>Slowest order</span><b>${R.slowest?esc(R.slowest.label)+" · "+mins(R.slowest.tSrv-R.slowest.createdAt):"—"}</b></div></div>
  </div>`;
}
function reportText(){
  const R=buildReport(),L=longDate(dateKey);
  const top=Object.entries(R.items).sort((a,b)=>b[1].q-a[1].q).slice(0,10);
  let t=`TRATTORIA 57 — DAY REPORT\n${L}\n\nTakings (paid): ${money(R.paidAmt)}\n  Card: ${money(R.card)}\n  Cash: ${money(R.cash)}\n${R.dep?`  Deposits (paid before): ${money(R.dep)}\n`:""}Tips (not in takings): ${money(R.tips)}\n  Card tips: ${money(R.tipCard)}\n  Cash tips: ${money(R.tipCash)}\n`;
  if(R.discTotal)t+=`Discounts given: ${money(R.discTotal)} (${Object.entries(R.discBy).map(([k,v])=>k+" "+money(v)).join(", ")})\n`;
  if(R.openAmt)t+=`Still open: ${money(R.openAmt)} on ${R.openTables} table(s)\n`;
  t+=`\nCovers: ${R.covers}\nSpend per head: ${R.covers?money((R.sales-R.discTotal)/R.covers):"—"}\nOrders: ${R.all.length} (${R.itemsSold} dishes)\nAvg kitchen time: ${R.served.length?mins(R.avgKitchen):"—"}\n`;
  t+=`\nBest sellers:\n`+top.map(([n,x],i)=>`${i+1}. ${n} — ${x.q} (${money(x.v)})`).join("\n");
  t+=`\n\nSales by section:\n`+Object.entries(R.cats).sort((a,b)=>b[1]-a[1]).map(([c,v])=>`  ${c}: ${money(v)}`).join("\n");
  t+=`\n\nStaff hours:\n`+(Object.entries(R.staffH).map(([id,ms])=>`  ${R.names[id]||"Unknown"}: ${hm(ms)}`).join("\n")||"  none")+`\n  Total: ${hm(R.labour)}`;
  t+=`\n\nBookings: ${R.bk.length} (${R.bGuests} guests, ${R.bConf} confirmed, ${R.noShows} no-shows, ${R.cancels} cancelled, ${R.walkouts} walk-outs)\n`;
  t+=onlineText(R);
  return t;
}
