// ---- split bill & part payments ----
let spl={n:2,sel:{},ppl:[],share:false};
function openSplit(){
  spl={n:2,sel:{},ppl:[],share:false};
  openX("split","Split the bill","",async e=>{
    if(await personClick(e))return;
    const sp=e.target.closest("[data-sp]"),si=e.target.closest("[data-si]"),un=e.target.closest("[data-sundo]");
    if(si){const B=billOf(ordTickets()),l=B.lines.find(x=>x.k===si.dataset.si);if(!l)return;let r=l.q-(B.itPaid[l.k]||0);if(r<0.01)r=0;
      spl.sel[l.k]=Math.max(0,Math.min(r,(spl.sel[l.k]||0)+(+si.dataset.d)));renderSplit();return}
    if(un){const B=billOf(ordTickets());const i=+un.dataset.sundo;const p=B.pays[i];if(!p)return;if(p.m==="deposit"){toast("That's the booking's deposit: change it on the booking (💷 Deposit)",4500);return}
      const pt=B.tips.filter(x=>x.at===p.at).reduce((a,x)=>a+x.a,0);
      ask(`Remove ${money(p.a)} ${p.m} payment?`,"Only if it was taken by mistake."+(pt?` Its ${money(pt)} tip comes off too.`:""),async()=>{await patchTicket(B.anchor,{pays:B.pays.filter((_,j)=>j!==i),tips:B.tips.filter(x=>x.at!==p.at)});ticketsChanged();renderSplit()});return}
    if(!sp)return;const k=sp.dataset.sp;
    if(k==="n-"||k==="n+"){spl.n=Math.max(2,Math.min(MAXPARTY,spl.n+(k==="n+"?1:-1)));renderSplit();return}
    const st=splitNums();
    const pm=/c$/.test(k)?"card":"cash",tipAsk=(amt,what,fn)=>{if(!(amt>0))return;askPay(`${money(amt)} by ${pm}?`,what,amt,pm,fn)};
    if(k==="ec"||k==="eh")tipAsk(st.each,`One of ${spl.n} even shares.`,tip=>recordPay(st.each,pm,{},"",tip));
    if(k==="ic"||k==="ih"){const it={...spl.sel},amt=st.selAmt;tipAsk(amt,"For the items picked.",tip=>{spl.sel={};recordPay(amt,pm,it,"",tip)})}
    if(k==="ac"||k==="ah"){const f=$("spAmt"),v=Math.round(parseFloat(String(f&&f.value||"").replace(/[£,\s]/g,""))*100)/100;
      if(!(v>0)){toast("Type the amount first");if(f)f.focus();return}
      if(v>st.B.left+0.004){toast(`Only ${money(st.B.left)} left to pay`);return}
      tipAsk(v,"Part payment. The rest stays on the bill.",tip=>recordPay(v,pm,{},"",tip))}
  });
  renderSplit();
}
function splitNums(){
  const B=billOf(ordTickets()),ratio=B.sub>0?B.total/B.sub:1;
  const share=Math.round(B.total/spl.n*100)/100,each=B.left-share<0.05?B.left:share;
  const oRatio=(B.sub-B.itemDisc-B.autoDisc)>0?B.total/(B.sub-B.itemDisc-B.autoDisc):1;
  const selAmt=Math.min(B.left,Math.round(B.lines.reduce((a,l)=>a+(spl.sel[l.k]||0)*(l.net/l.q),0)*oRatio*100)/100);
  return {B,each,selAmt};
}
function renderSplit(){
  if(!ord||xKind!=="split")return;const {B,each,selAmt}=splitNums();
  $("xSub").textContent=`${ord.pickup?"Takeaway #"+ord.pno:gnameLong(curGroup())} · total ${money(B.total)}`;
  const paidShares=B.pays.filter(p=>!Object.keys(p.it||{}).length).length;
  $("xBody").innerHTML=`<div class="spsum"><div><span>Total</span><b>${money(B.total)}</b></div><div><span>Paid</span><b>${money(B.paidSoFar)}</b></div><div class="lft"><span>Left</span><b>${money(B.left)}</b></div></div>
   ${ord.pickup?"":personHtml(B)}
   <div class="gl-title"${ord.pickup?"":` style="margin-top:18px"`}><span>Split evenly</span>${paidShares?`<em>${paidShares} paid</em>`:""}</div>
   <div class="sprow"><div class="step"><button data-sp="n-">−</button><span>${spl.n} people</span><button class="add" data-sp="n+">+</button></div><b>${money(each)} each</b></div>
   <div class="payrow"><button class="btn card" data-sp="ec"${B.left?"":" disabled"}>💳 Card ${money(each)}</button><button class="btn cash" data-sp="eh"${B.left?"":" disabled"}>💵 Cash ${money(each)}</button></div>
   <div class="gl-title" style="margin-top:18px"><span>Or pay an amount</span><em>e.g. some cash, rest on card</em></div>
   <div class="sprow"><span style="font-weight:700">£</span><input id="spAmt" type="text" inputmode="decimal" autocomplete="off" placeholder="${B.left?money(B.left).replace("£",""):"0.00"}" style="flex:1;min-width:0;font-size:20px;padding:10px 12px;border:1px solid #d9cfb3;border-radius:10px;margin-left:8px"${B.left?"":" disabled"}></div>
   <div class="payrow"><button class="btn card" data-sp="ac"${B.left?"":" disabled"}>💳 Card this amount</button><button class="btn cash" data-sp="ah"${B.left?"":" disabled"}>💵 Cash this amount</button></div>
   <div class="gl-title" style="margin-top:18px"><span>Or pay for items</span>${B.disc?`<em>discount shared out</em>`:""}</div>
   ${B.lines.map(l=>{let r=Math.max(0,l.q-(B.itPaid[l.k]||0));if(r<0.01)r=0;const q=spl.sel[l.k]||0;
     return `<div class="spit${r?"":" paid"}"><span>${esc(l.n)}<small>${money(l.p)} · ${r?qf(r)+" to pay":"paid ✓"}</small></span>${r?`<div class="step">${q?`<button data-si="${esc(l.k)}" data-d="-1">−</button><span>${q}</span>`:""}<button class="add" data-si="${esc(l.k)}" data-d="1">+</button></div>`:""}</div>`}).join("")}
   <div class="payrow" style="margin-top:10px"><button class="btn card" data-sp="ic"${selAmt?"":" disabled"}>💳 Card ${money(selAmt)}</button><button class="btn cash" data-sp="ih"${selAmt?"":" disabled"}>💵 Cash ${money(selAmt)}</button></div>
   ${B.pays.length?`<div class="gl-title" style="margin-top:18px"><span>Paid so far</span></div>`+B.pays.map((p,i)=>`<div class="spit"><span>${p.m==="cash"?"💵 Cash":p.m==="deposit"?"💷 Deposit":"💳 Card"} · ${timeOf(p.at)}${p.who?" · "+esc(p.who):""}<small>${Object.keys(p.it||{}).length?Object.entries(p.it).map(([k,q])=>qf(q)+"× "+esc(k.split("|")[0])).join(", "):"Even share"}${p.tab?" · 👤 "+esc(p.tab):""}${(()=>{const t=B.tips.filter(x=>x.at===p.at).reduce((a,x)=>a+x.a,0);return t?" · + "+money(t)+" tip":""})()}</small></span><b>${money(p.a)}</b><button class="vd" data-sundo="${i}" title="Remove">✕</button></div>`).join(""):""}`;
  $("xFoot").innerHTML=`<button class="btn pri" data-xdone style="max-width:none">Done</button>`;
}
// ---- split by person: add people (a name or Person 1, 2 …), tap a person, tap what they had, each pays their own ----
// Uses the same guest bills as 👤 + Guest on the menu, so the Orders & bill screen, receipts and history all match.
function personHtml(B){
  const all=ordTickets(),names=tabNames(all),sel=spl.ppl.filter(n=>names.includes(n)&&!tabPaid(B,n));spl.ppl=sel;
  const tPaid={};B.pays.filter(p=>!p.tab).forEach(p=>Object.entries(p.it||{}).forEach(([k,q])=>tPaid[k]=(tPaid[k]||0)+q));
  const rows=[];B.live.forEach(t=>t.items.forEach((x,xi)=>{if(x.v)return;const who=[x.g].concat(shOf(x)||[]).filter(Boolean);
    const paid=who.find(n=>tabPaid(B,n)),lock=paid?"paid":tPaid[x.n+"|"+x.p]?"part":"";
    const mine=sel.length&&(sel.length===1?!shOf(x)&&x.g===sel[0]:shOf(x)&&shOf(x).length===sel.length&&sel.every(n=>shOf(x).includes(n)));
    rows.push(`<button class="ppit${who.length?" own":""}${mine?" mine":""}${lock?" lock":""}" data-pa="${t.id}|${xi}"><span>${x.q}× ${esc(x.n)}${x.note?`<small>${esc(x.note)}</small>`:""}</span><em>${lock==="paid"?"✓ "+esc(paid)+" paid":who.length?(shOf(x)?"🤝 "+esc(who.join(" + "))+` · ${money(x.q*x.p/who.length)} each`:"👤 "+esc(who[0])):"Table"}</em><b>${money(x.q*x.p)}</b></button>`)}));
  const ppl=names.map(n=>{const TB=tabBill(all,n),pd=tabPaid(B,n);
    return `<div class="tabrow${pd?" paid":""}"><span><b>👤 ${esc(n)}</b><small>${TB.lines.length?TB.lines.map(l=>qf(l.q)+"× "+esc(l.n)).join(", "):"Nothing yet"}</small></span><b class="amt">${money(TB.total)}</b>
      ${pd?`<em>Paid ${pd.m} ✓</em>`:TB.total?`<div class="tbtns">${canThermal()?`<button data-pprint="${esc(n)}">🧾</button>`:""}<button class="card" data-ppay="card" data-pn="${esc(n)}">💳</button><button class="cash" data-ppay="cash" data-pn="${esc(n)}">💵</button></div>`:""}</div>`}).join("");
  const TT=tabBill(all,"");
  return `<div class="gl-title"><span>Split by person</span>${names.length?`<em>${names.filter(n=>tabPaid(B,n)).length}/${names.length} paid</em>`:""}</div>
   <div class="tabchips ppchips">${names.map(n=>{const pd=tabPaid(B,n);return `<button data-pp="${esc(n)}" class="${sel.includes(n)?"on":""}${pd?" pdone":""}">${pd?"✓":"👤"} ${esc(n)}</button>`}).join("")}${names.length>1?`<button data-pshare class="shtog${spl.share?" on":""}">🤝 Share an item</button>`:""}</div>
   <div class="sprow ppadd"><input id="ppName" type="text" maxlength="20" autocomplete="off" placeholder="Name, or leave blank for Person ${names.length+1}"><button class="btn sec" data-padd>+ Person</button></div>
   ${names.length?`<div class="tabnote" style="margin:2px 0 8px">${spl.share?(sel.length>1?`Tap items to share them between ${esc(sel.join(" & "))} (each pays an equal part). Tap 🤝 again when done.`:"Sharing: tap everyone who shared it (2 or more), then tap the item."):sel.length?`Tap what <b>${esc(sel[0])}</b> had to move it onto them, one at a time. Tap it again to put it back on the table.`:"Tap a person above, then tap the items they had. For a dish or bottle they shared, tap 🤝 Share an item."}${sel.length===1&&!all.some(t=>t.items.some(x=>!x.v&&shareOf(x,sel[0])>0))?` <button class="pprm" data-prm="${esc(sel[0])}">Remove ${esc(sel[0])}</button>`:""}</div>
   <div class="pplist">${rows.join("")}</div>${ppl}
   <div class="tabrow shared"><span><b>🍽 Still on the table</b><small>${TT.lines.length?TT.lines.map(l=>qf(l.q)+"× "+esc(l.n)).join(", "):"Nothing left on the table"}</small></span><b class="amt">${money(TT.total)}</b></div>`
   :`<div class="tabnote" style="margin:2px 0 4px">For a group paying separately: add each person, then move the items they had onto them.</div>`}`}
async function personClick(e){
  const B=billOf(ordTickets()),all=ordTickets(),el=s=>e.target.closest(s);
  let b=el("[data-padd]");if(b){if(readOnly){toast("View only");return true}
    const f=$("ppName"),names=tabNames(all);let n=str((f&&f.value)||"",20).trim();if(!n){let i=names.length+1;while(names.includes("Person "+i))i++;n="Person "+i}
    if(n.toLowerCase()==="table")n="Table guest";if(names.includes(n)){toast(n+" is already on this bill");return true}
    ord.guests=(ord.guests||[]);ord.guests.push(n);spl.ppl=[n];spl.share=false;renderSplit();return true}
  b=el("[data-pp]");if(b){const n=b.dataset.pp;if(tabPaid(B,n)){toast(n+" has already paid");return true}
    spl.ppl=spl.share?(spl.ppl.includes(n)?spl.ppl.filter(x=>x!==n):spl.ppl.concat([n])):[n];renderSplit();return true}
  b=el("[data-pshare]");if(b){spl.share=!spl.share;if(!spl.share)spl.ppl=spl.ppl.slice(0,1);renderSplit();return true}
  b=el("[data-prm]");if(b){const n=b.dataset.prm;ord.guests=(ord.guests||[]).filter(x=>x!==n);spl.ppl=[];renderSplit();return true}
  b=el("[data-ppay]");if(b){payTab(b.dataset.pn,b.dataset.ppay);return true}
  b=el("[data-pprint]");if(b){printTab(b.dataset.pprint);return true}
  b=el("[data-pa]");if(b){await assignOne(b.dataset.pa);return true}
  return false}
// moves ONE of an item onto the picked person (or shares it between the picked people); tapping it again puts it back on the table
async function assignOne(key){
  if(readOnly){toast("View only");return}
  const [tid,xi]=key.split("|"),t=tickets.find(x=>x.id===tid);if(!t)return;const it=t.items[+xi];if(!it||it.v)return;
  const B=billOf(ordTickets()),sel=spl.ppl.slice();
  const pd=[it.g].concat(shOf(it)||[]).find(n=>n&&tabPaid(B,n));if(pd){toast(pd+" has already paid for this");return}
  if(B.pays.some(p=>!p.tab&&(p.it||{})[it.n+"|"+it.p])){toast("Some "+it.n+" was already paid with “pay for items” below");return}
  if(!sel.length||spl.share&&sel.length<2){toast(spl.share?"Tap the people who shared it first":tabNames(ordTickets()).length?"Tap a person first":"Add a person first");return}
  const same=sel.length===1?!shOf(it)&&it.g===sel[0]:!!shOf(it)&&shOf(it).length===sel.length&&sel.every(n=>shOf(it).includes(n));
  // the move is worked out again on the cloud's newest copy of the order (another tablet may have just changed it), checked a moment
  // later and put back if another tablet's save wiped it out. A dish's paid extras, sauce or mixer (and a deal's dishes) move with it.
  const to=same?{}:sel.length===1?{g:sel[0]}:{sh:sel.slice()},nid=l=>l+"."+Date.now().toString(36).slice(-5)+Math.random().toString(36).slice(2,4);
  const nl=it.lid&&it.q>1?nid(it.lid):it.lid,plan=new Map(),addM=(tk,m)=>{if(!plan.has(tk))plan.set(tk,[]);plan.get(tk).push(m)};
  addM(t,{it,to,newLid:nl,newOf:it.of||""});
  const kids=(lid,newLid,depth)=>{if(!lid||depth>2)return;ordTickets().forEach(kt=>kt.items.filter(y=>!y.v&&y.of===lid&&ownKey(y)===ownKey(it)).forEach(y=>{
    const cl=y.lid&&y.q>1?nid(y.lid):y.lid;addM(kt,{it:y,to,newLid:cl,newOf:newLid});kids(y.lid,cl,depth+1)}))};
  kids(it.lid,nl,0);
  for(const [tk,ms] of plan)await moveUnits(tk,ms);
  ticketsChanged();renderSplit();
  toast(`1× ${it.n} → ${same?"Table":sel.join(" & ")}`)}
// ---- order lines changed from two tablets at once: redo the change on the newest copy, check it a moment later ----
const ownKey=y=>shOf(y)?"sh:"+shOf(y).slice().sort().join("|"):"g:"+(y.g||"");
const unitLike=(y,it)=>!y.v&&y.n===it.n&&y.p===it.p&&(y.note||"")===(it.note||"");
function regroup(items){const sig=y=>JSON.stringify(Object.assign({},y,{q:0,sh:shOf(y)?shOf(y).slice().sort():undefined})),out=[];
  items.forEach(y=>{const m=!y.v&&out.find(z=>!z.v&&sig(z)===sig(y));if(m)m.q+=y.q;else out.push(y)});return out}
async function itemsOp(t,op,done,tries){tries=tries||0;
  if(tkChain[t.id])await tkChain[t.id].catch(()=>{});   // this tablet's own last change goes first
  const raw=await freshRaw(t.id),src=raw?cleanTicket(t.id,raw).items:t.items;
  if(raw&&done(src))return;
  const out=op(src.map(y=>Object.assign({},y)));if(!out)return;
  await patchTicket(t,{items:out});
  if(tries<3)setTimeout(async()=>{const r=await freshRaw(t.id);if(r&&!done(cleanTicket(t.id,r).items)){await itemsOp(t,op,done,tries+1);ticketsChanged();if(xKind==="split")renderSplit()}},1500+Math.random()*700)}
// move ONE of line `it` (as it stands now, owned by whoever) onto owner `to` ({} = the table, {g}, {sh}); lid/of keep extras tied to their dish
// several such moves on one order are saved together
function moveUnits(t,ms){
  const cnt=(items,m)=>items.filter(y=>unitLike(y,m.it)&&ownKey(y)===ownKey(m.to)).reduce((a,y)=>a+y.q,0);
  const want=new Map();ms.forEach(m=>{const k=m.it.n+"|"+m.it.p+"|"+(m.it.note||"")+"|"+ownKey(m.to);want.set(k,(want.has(k)?want.get(k):cnt(t.items,m))+1);m.k=k});
  const done=items=>ms.every(m=>cnt(items,m)>=want.get(m.k));
  return itemsOp(t,items=>{let any=false;ms.forEach(m=>{const it=m.it,i=items.findIndex(y=>unitLike(y,it)&&ownKey(y)===ownKey(it)&&(y.lid||"")===(it.lid||"")&&(y.of||"")===(it.of||""));if(i<0)return;any=true;
    const one=Object.assign({},items[i],{q:1});delete one.g;delete one.sh;Object.assign(one,JSON.parse(JSON.stringify(m.to)));
    if(m.newLid)one.lid=m.newLid;else delete one.lid;if(m.newOf)one.of=m.newOf;else delete one.of;
    if(items[i].q>1){items[i].q--;items.splice(i+1,0,one)}else items[i]=one});return any?regroup(items):null},done)}
async function recordPay(amt,m,it,tab,tip){
  if(readOnly){toast("View only");return}
  const o=ord,B=billOf(ordTickets());if(!B.anchor)return;amt=Math.round(Math.min(amt,B.left)*100)/100;if(amt<=0)return;
  const at=Date.now(),pay=Object.assign({a:amt,m,at,it:it||{},who:waiter?waiter.name:""},tab?{tab}:{});
  await patchTicket(B.anchor,Object.assign({pays:B.pays.concat([pay])},tip>0?{tips:B.tips.concat([tipRec(tip,m,tab,at)])}:{}));
  const B2=billOf(tksOf(o));
  if(B2.left<=0.004){if(ord===o)closeX();toast("Bill fully paid"+(tip>0?` · ${money(tip)} tip`:""));await finishBill(m,0,o);return}
  toast(`${tab?tab+": ":""}${money(amt)} paid by ${m}${tip>0?` + ${money(tip)} tip`:""} · ${money(B2.left)} left`);ticketsChanged();if(ord===o){renderSplit();if(tab)renderOrder()}
  setTimeout(()=>paidCheck(o,B.anchor.id,payKey(pay),m,0),3000);
}
// the orders on the bill this order screen was opened for (the screen may have been closed since)
const grpOf=o=>o.pickup?[]:groupsOf(state.tables).find(g=>g.includes(o.lead))||[o.lead];
const tksOf=o=>o.pickup?pickupActive(o.pno):activeFor(grpOf(o));
// two halves paid on two tablets in the same second: each one still saw the other half as unpaid. Once both payments have arrived,
// the tablet that took the last one finishes the bill (only that one, so there's one receipt).
async function paidCheck(o,id,key,m,tries){
  const again=()=>{if(tries<6)setTimeout(()=>paidCheck(o,id,key,m,tries+1),3000)};
  const B=billOf(tksOf(o));if(!B.anchor||B.anchor.id!==id)return;
  if(B.left>0.004||tkBusy.has(id)){again();return}
  const last=B.pays.filter(p=>p.m!=="deposit").sort((a,b)=>(a.at||0)-(b.at||0)||(payKey(a)<payKey(b)?-1:1)).pop();if(!last||payKey(last)!==key)return;
  if(ord&&String(ord.lead)===String(o.lead)){closeX();o=ord}
  toast("Bill fully paid");await finishBill(m,0,o)}
async function finishBill(pay,tip,o){
  o=o||ord;if(!o)return;if(ord===o)await depSync();const g=grpOf(o),all=tksOf(o),act=all.filter(t=>!t.hold),held=all.filter(t=>t.hold);
  if(!act.length)return;   // already finished
  const B=billOf(all),isP=!!o.pickup,pno=o.pno,now=Date.now(),cx={pickup:isP,pno,head:isP?"":gnameLong(g)},shut=()=>{if(ord===o)closeOrder();else render()};
  let pays=B.pays.slice();if(pays.length&&B.left>0)pays.push({a:B.left,m:pay,at:now,it:{},who:waiter?waiter.name:""});
  const tips=tip>0?B.tips.concat([tipRec(tip,pay)]):B.tips;
  const mode=pays.length?"split":pay;
  for(const t of act){const extra={};
    if(t===B.anchor){if(B.discAmt>0){extra.discAmt=B.discAmt;extra.discBy=B.discBy}if(B.disc){extra.disc={type:B.disc.type,value:B.disc.value,reason:B.disc.reason||"",note:B.disc.note||"",by:B.disc.by||""}}if(pays.length)extra.pays=pays;if(tips.length)extra.tips=tips}
    await patchTicket(t,Object.assign({closed:true,paid:mode,paidAt:now},extra))}
  for(const t of held)await patchTicket(t,{hold:false,closed:true,rejected:true});
  const how=(mode==="split"?"split payment":pay)+(tip>0?` + ${money(tip)} tip`:""),named=tabNames(all).length;
  // the table goes free straight away. Loyalty points (up to 5 seconds on slow internet) and the receipt come after: whatever happens
  // there, or if staff leave this screen or close the app meanwhile, a paid table never stays seated
  if(isP){for(const id in flashes)if(flashes[id].pno===pno)delete flashes[id];renderAlerts();toast(`Takeaway #${pno} paid · ${how}`)}
  else{const L=leadOf(g),bk=state.bookings[L];
    if(bk){dropPend(L);state.done=(state.done||[]).concat([Object.assign({},bk,{label:gname(g),paidAt:now})]).slice(-300);delete state.bookings[L];delete carts[L];delete cartOwner[L];save();
      try{recordVisit(bk,B,gname(g))}catch(e){}}
    unjoinAfter(g);gIdx=null;toast(`Paid · ${how} · table is free again`)}
  shut();ticketsChanged();
  try{
  if(ptsCfg.on&&B.anchor&&B.total>0){const lc=await loyBillGet(B.anchor.id);if(lc)ptsEarn(B.anchor.id,lc,B.total,isP?"Takeaway #"+pno:gname(g))}   // ⭐ points for this bill
  if(settings.autoRc!==false&&canThermal()&&B.live.length){
    let L;
    // guests who paid on their own already got their receipt; this one covers everything else the table paid for
    const paidTabs=new Set(pays.filter(p=>p.tab).map(p=>p.tab)),tablePays=pays.filter(p=>!p.tab);
    const tableTip=Math.round(tips.filter(x=>!x.tab).reduce((a,x)=>a+x.a,0)*100)/100;
    const paidLines=tot=>(tablePays.length?tablePays.map(p=>PL.lr("PAID "+p.m,money(p.a),1)):[PL.lr("PAID ("+pay+")",money(tot),1)]).concat(tableTip?[PL.rule(),...tipLines(tableTip,tablePays.length?tablePays.reduce((a,p)=>a+p.a,0):tot)].slice(0,-1):[]);
    if(named&&!isP){const TB=tabBillBy(all,x=>{const s=shOf(x);return s?s.filter(n=>!paidTabs.has(n)).length/s.length:!x.g||!paidTabs.has(x.g)});L=TB.live.some(t=>t.items.some(x=>!x.v))?billLines(TB,paidTabs.size?"":"Table",cx):null;if(L)L.splice(L.length-3,0,...paidLines(TB.total),PL.rule())}
    else{L=billLines(B,"",Object.assign({noPays:true},cx));L.splice(L.length-3,0,...paidLines(B.total),PL.rule())}
    if(L)
    printJob(rcpPrinter(),"receipt","Receipt "+(isP?"Takeaway "+pno:gname(g)),L,"full",...qrPair());
  }
  }catch(e){toast("⚠ Paid and closed, but the receipt didn't print. Print it from 🔒 Closed orders",6000)}
}

