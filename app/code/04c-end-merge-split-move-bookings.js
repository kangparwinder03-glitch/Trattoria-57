// a party has gone: joined tables go back to how they normally stand (Table 4, 10 and 11 stay as their pairs)
function unjoinAfter(g){if(!g||g.length<2||activeFor(g).length)return;
  // …unless the next party has already gone on: they keep their own tables
  const on=state.groups.filter(x=>x.some(i=>g.includes(i))&&state.bookings[leadOf(x)]),keep=DEFAULT_GROUPS().filter(d=>d.every(i=>g.includes(i)&&!on.some(x=>x.includes(i))));
  const ng=state.groups.filter(x=>on.includes(x)||!x.some(i=>g.includes(i))).concat(keep);
  if(JSON.stringify(ng)!==JSON.stringify(state.groups))commit(ng,new Set(g),true)}
function endBooking(L,kind){
  const bk=state.bookings[L];if(!bk)return;const g=groupFor(L);
  state.done=(state.done||[]).concat([Object.assign({},bk,{status:kind,label:gname(g),paidAt:Date.now()})]).slice(-300);
  delete state.bookings[L];delete carts[L];delete cartOwner[L];dropPend(L);save();unjoinAfter(g);render();
  toast(kind==="noshow"?`${gname(g)} marked no-show · table free`:kind==="walkout"?`🚶 ${gname(g)} walked out · table free`:`Booking cancelled · ${gname(g)} free`);
}
function askEnd(L,kind){
  if(readOnly){toast("View only");return}
  const bk=state.bookings[L];if(!bk)return;const who=(bk.guests[0]&&bk.guests[0].name)||"this booking";
  if(activeFor(groupFor(L)).length){toast("This table still has orders — take payment, or delete the orders (manager) first",4500);return}
  if(kind==="cancelled"&&bk.walkin)kind="walkout";
  ask(kind==="noshow"?`${who} didn't turn up?`:kind==="walkout"?`${gname(groupFor(L))} walked out?`:`Cancel ${who}'s booking?`,
      kind==="noshow"?"Marks it as a no-show and frees the table. It's kept in the day report.":kind==="walkout"?"They sat down but left without ordering. The table goes back to free and it's counted as a walk-out in the day report.":"Frees the table. The booking is kept in the records as cancelled.",
      ()=>{if($("ordOv").classList.contains("show"))closeOrder();if($("sheetOv").classList.contains("show"))closeSheet();endBooking(L,kind)});
}
$("oStrip").addEventListener("click",e=>{if(e.target.closest("[data-wf]")&&ord&&!ord.pickup){const L=leadOf(curGroup());closeOrder();openSheet(L,"first");return}const b=e.target.closest("[data-end]");if(!b||!ord)return;askEnd(leadOf(curGroup()),b.dataset.end)});
$("shNoShow").onclick=()=>{askEnd(leadOf(groupFor(sheetGroup[0])),"noshow")};
$("shWalkOut").onclick=()=>{askEnd(leadOf(groupFor(sheetGroup[0])),"walkout")};
$("shClear").onclick=()=>{const slot=sheetSlot;
  if(String(slot).startsWith("q:")){if(readOnly){toast("View only");return}const id=slot.slice(2),b=state.later[id];if(!b)return;const who=(b.guests[0]&&b.guests[0].name)||"this booking";
    ask(`Cancel ${who}'s ${b.time} booking?`,"Takes it off this table. It's kept in the records as cancelled.",()=>{const bk=state.later[id];if(!bk)return;
      state.done=(state.done||[]).concat([Object.assign(bareBk(bk),{status:"cancelled",label:gname(tablesOf(state,bk)),paidAt:Date.now()})]).slice(-300);delete state.later[id];save();
      if($("sheetOv").classList.contains("show"))closeSheet();toast(`${who}'s ${bk.time} booking cancelled`)});return}
  askEnd(leadOf(groupFor(sheetGroup[0])),"cancelled")};
// Dec 2026: two tables booked separately become one bigger party. Everything from both bookings is kept: every guest name and
// phone, both sets of notes, the email, the online-booking mark and both pre-orders. Returns {b} or {err} (nothing is changed then).
function mergeBookings(a,o){
  if(!a||!o)return {err:"One of the bookings has gone — try again"};
  if(a.pre&&a.pre.sent||o.pre&&o.pre.sent)return {err:"A pre-order on one of these tables was already sent to the kitchen — merge them by hand"};
  const who=(o.guests.find(x=>x.name.trim())||{}).name||"Guest",size=partyOf(a)+partyOf(o);
  if(size>MAXPARTY)return {err:`That makes ${size} guests — the most one booking can hold is ${MAXPARTY}`};
  const onamed=o.guests.filter(x=>x.name.trim()||x.phone.trim());
  if(a.guests.length+onamed.length>60)return {err:"Too many guest names to fit on one booking"};
  // the booking keeps this table's time, email, status and online mark, so the automatic emails see the same booking
  // (nobody gets a new "we've got your booking" or "cancelled" email). The other party's details go in its notes.
  const extra=[webBk(o)?"online booking":"",o.status==="confirmed"?"confirmed":"",o.email?"email "+o.email:"",o.notes.trim()].filter(Boolean).join(" · ");
  const notes=[a.notes.trim(),`+ ${who}${o.time?" ("+o.time+")":""}${extra?": "+extra:""}`].filter(Boolean).join(" · ");
  if(notes.length>200)return {err:"The two bookings' notes are too long to fit together — shorten one first"};
  let pre=a.pre||o.pre||null;
  if(a.pre&&o.pre){const items=a.pre.items.concat(o.pre.items);if(items.length>150)return {err:"The two pre-orders are too long to fit together"};
    const pn=[a.pre.note,o.pre.note].filter(Boolean).join(" · ");if(pn.length>200)return {err:"The two pre-orders' notes are too long to fit together"};
    // a new version: if either was already printed, the kitchen gets the whole thing again marked UPDATED
    pre={items,note:pn,when:a.pre.when==="before"||o.pre.when==="before"?"before":"day",ver:Date.now(),pv:a.pre.pv||o.pre.pv||0,printedAt:a.pre.printedAt||o.pre.printedAt||0,by:a.pre.by||o.pre.by||""}}
  const b=cleanBooking(Object.assign({},a,{notes,guests:a.guests.concat(onamed),size,xc:Math.min(60,(a.xc||0)+(o.xc||0)),pre}));
  if(!pre)delete b.pre;
  return {b}}
$("shJoin").onclick=()=>{
  if(readOnly){toast("View only");return}
  const g=groupFor(sheetGroup[0]),L=leadOf(g),z=T[L].zone,hp=homePos(L);
  const fits=o=>layoutFrom(state.groups.filter(x=>!x.some(i=>g.includes(i)||o.includes(i))).concat([g.concat(o)])).ok;   // only offer tables that can really go next to this one
  const free=unitsOf(state.groups).filter(o=>!o.some(i=>g.includes(i))&&canJoin(g,o)&&(!state.bookings[leadOf(o)]||!state.bookings[leadOf(o)].walkin&&farApart(state.bookings[L],state.bookings[leadOf(o)])&&tMin(state.bookings[L].time)<tMin(state.bookings[leadOf(o)].time))&&!activeFor(o).length&&fits(o))
    .map(o=>{const p=homePos(leadOf(o));return {o,d:Math.hypot(p.x-hp.x,p.y-hp.y)}}).sort((a,b)=>a.d-b.d).slice(0,12);
  // spare tables still in storage that can stand next to this table go at the top
  const inUse=new Set(state.groups.flat()),spares=["tb","round"].map(ch=>SPARES.filter(i=>T[i].ch===ch&&!inUse.has(i)).map(i=>[i]).find(o=>canJoin(g,o)&&fits(o))).filter(Boolean);
  // booked tables nearby that can be merged into this table's booking (not ones already eating)
  const here=state.bookings[L],merge=here&&!sheetSlot?unitsOf(state.groups).filter(o=>!o.some(i=>g.includes(i))&&canJoin(g,o)&&state.bookings[leadOf(o)]&&!activeFor(o).length&&fits(o))
    .map(o=>{const p=homePos(leadOf(o));return {o,d:Math.hypot(p.x-hp.x,p.y-hp.y)}}).sort((a,b)=>a.d-b.d).slice(0,8):[];
  const noRoom=!spares.length&&SPARES.some(i=>!inUse.has(i))?`<div class="note">No room on the plan for an extra table next to ${esc(gname(g))}. Add it to a table nearby, or move this party to a table with more space.</div>`:"";
  if(!free.length&&!spares.length&&!merge.length){toast("No more tables fit next to "+gname(g)+" — try starting the group from another table");return}
  closeSheet();
  openX("join","🔗 Join "+gname(g)+" with…","Nearest free tables first",ev=>{
    const m=ev.target.closest("[data-jm]");
    if(m){const o=m.dataset.jm.split(",").map(Number),ob=state.bookings[leadOf(o)],ow=ob&&((ob.guests.find(x=>x.name.trim())||{}).name||"Guest");closeX();
      const chk=mergeBookings(state.bookings[leadOf(g)],ob);if(chk.err){toast(chk.err,5000);return}
      ask(`Merge ${ow}'s booking into this one?`,`${gname(g)} and ${gname(o)} join, and the two bookings become one party of ${chk.b.size}${chk.b.time?" at "+chk.b.time:""}. All names, phone numbers, notes and pre-orders are kept.`,()=>{
        if(readOnly){toast("View only");return}
        // look again: another tablet may have changed either table while the question was up
        const g2=groupFor(g[0]),o2=groupFor(o[0]),La=leadOf(g2),Lo=leadOf(o2);
        if(g2.join()!==g.join()||o2.join()!==o.join()||activeFor(o2).length){toast("Those tables just changed — try again");return}
        const r=mergeBookings(state.bookings[La],state.bookings[Lo]);if(r.err){toast(r.err,5000);return}
        const keepA=state.bookings[La],keepO=state.bookings[Lo];
        dropPend(La);dropPend(Lo);state.bookings[La]=r.b;delete state.bookings[Lo];
        const ng=state.groups.filter(x=>!x.some(i=>g2.includes(i)||o2.includes(i))).concat([g2.concat(o2)]);
        if(commit(ng,new Set(o2)))toast(`${gname(g2.concat(o2))} joined · one booking of ${r.b.size}`,5000);
        else{state.bookings[La]=keepA;state.bookings[Lo]=keepO;render()}});
      return}
    const b=ev.target.closest("[data-jn]");if(!b)return;
    const o=b.dataset.jn.split(",").map(Number);closeX();
    const ng=state.groups.filter(x=>!x.some(i=>g.includes(i)||o.includes(i))).concat([g.concat(o)]);
    if(commit(ng,new Set(o)))toast((isSpare(o[0])?tlabel(o[0])+" added to "+gname(g):gname(g.concat(o))+" joined")+" · "+seatsOf(g.concat(o))+" seats")});
  const mergeHtml=merge.length?`<div class="gl-title"><span>🔀 Merge a booked table into this booking</span></div><div class="hubg">${merge.map(({o})=>{const ob=state.bookings[leadOf(o)],nm=(ob.guests.find(x=>x.name.trim())||{}).name||"Guest";
      return `<button data-jm="${o.join(",")}"><span class="ic">🔀</span><b>${esc(gname(o))} · ${esc(nm)}</b><small>${esc(ob.time||"—")} · ${partyOf(ob)} guests${ob.pre&&!ob.pre.sent?" · 📋":""}</small></button>`}).join("")}</div>`:"";
  $("xBody").innerHTML=mergeHtml+noRoom+(spares.length?`<div class="gl-title"><span>➕ Bring out an extra table</span></div><div class="hubg">${spares.map(o=>`<button data-jn="${o.join(",")}" class="spare"><span class="ic">${T[o[0]].ch==="round"?"⭕":"▭"}</span><b>Extra ${T[o[0]].ch==="round"?"round":"square"} table</b><small>${seatsOf(o)} seats · ${esc(tname(o[0]))}</small></button>`).join("")}</div>`:"")+
    (free.length&&(spares.length||merge.length)?`<div class="gl-title"><span>Tables on the floor</span></div>`:"")+`<div class="hubg">${free.map(({o})=>`<button data-jn="${o.join(",")}"><span class="ic">${T[o[0]].ch==="round"?"⭕":"▭"}</span><b>${esc(gname(o))}</b><small>${seatsOf(o)} seats${state.bookings[leadOf(o)]?" · then booked "+esc(state.bookings[leadOf(o)].time):""}</small></button>`).join("")}</div>`;
  $("xFoot").innerHTML=`<button class="btn sec" data-xdone style="max-width:none">Cancel</button>`;
};
const splitUnits=g=>pairName(g)?g.map(i=>[i]):piecesOf(g);
function splitGroup(g){
  Object.values(state.later||{}).forEach(b=>{if(!b.tb&&g.includes(b.table))b.tb=tablesOf(state,b).slice()});
  // a joined group that contains a whole pair (e.g. 1+2) splits back to "Table 1" + "Table 2"; a lone pair splits into its halves
  const keep=pairName(g)?[]:PAIRS.filter(p=>p.ids.every(i=>g.includes(i))).map(p=>p.ids.slice());
  const stay=new Set(keep.flat().concat([leadOf(g)]));const moved=new Set(g.filter(i=>!stay.has(i)||(keep.length&&!keep.some(k=>k.includes(i))&&i!==leadOf(g))));
  const ng=state.groups.filter(x=>!x.includes(g[0])).concat(keep);
  const units=splitUnits(g);
  if(!commit(ng,moved))return false;
  const free=units.filter(u=>!isSpare(u[0])&&!state.bookings[leadOf(u)]&&!laterFor(state,u).length).map(gname);
  toast("Tables split"+(free.length&&free.length<units.length?` · ${free.join(", ")} free to book`:" — back in their places"),4000);return true}
// 22 Dec 2026: with a booking on them, tapping joined tables opens the menu, so Split was hidden behind "Booking details".
// It's on the first screen now, and asks first: it says which table keeps the booking and whether the party still fits.
function askSplit(g0){
  if(readOnly){toast("View only");return}
  const g=groupFor(g0[0]),day=tableDay(state,g).filter(x=>x.now);if(g.length<2)return;
  if(activeFor(g).length){toast(`${gname(g)} has an unpaid bill — take payment before splitting these tables`,5000);return}
  const go=()=>{
    if(groupFor(g[0]).join()!==g.join()){toast("Those tables just changed — try again");return}
    if(!splitGroup(g))return;
    if($("sheetOv").classList.contains("show"))closeSheet();
    // a pre-order being typed in stays open so nothing is lost; otherwise back to the floor plan
    if(ord&&$("ordOv").classList.contains("show")){const b=ord.pre&&bkRef(state,ord.pre.ref),n=l=>l.reduce((a,x)=>a+x.q,0);
      if(ord.pre&&n(ord.pre.cart)!==n(b&&b.pre?b.pre.items:[]))renderOrder();else closeOrder()}};
  if(!day.length){go();return}
  const units=splitUnits(g),keeps=units.map(u=>({u,bs:u.includes(leadOf(g))?day:[]})).filter(x=>x.bs.length);
  const free=units.filter(u=>!isSpare(u[0])&&!keeps.some(k=>k.u===u)).map(gname);
  ask(`Split ${gnameLong(g)}?`,keeps.map(({u,bs})=>bs.map(x=>{const n=partyOf(x.b),c=seatsOf(u);
      return `${(x.b.guests[0]&&x.b.guests[0].name)||"Guest"} (${x.b.time||"no time"}, ${n} guests) stays on ${gname(u)}${n>c?`, which only seats ${c}`:""}.`}).join(" ")).join(" ")+
    (free.length?` ${free.join(", ")} will be free then.`:"")+(joinedUp(g)?" Only want them apart after this party? Press Cancel: you can already book each table on its own for later.":""),go)}
$("shSplit").onclick=()=>askSplit(sheetGroup);
$("oStrip").addEventListener("click",e=>{if(!ord||ord.pickup)return;if(e.target.closest("[data-split]"))askSplit(curGroup());
  else if(e.target.closest("[data-blater]")){const L=leadOf(curGroup());closeOrder();openSheet(L,"add")}});

// ↔ Move a booking to another table before the party has ordered (owner, 13 Dec 2026). Only the table on the floor plan changes:
// the customer's online booking and reference stay the same and no email or text goes out (booking emails are matched on the
// customer's phone/email and time, never the table). Once they have ordered, Move table on the order screen moves the bill too.
function bkMoveTargets(g,b,ref){const t=tMin(b.time);
  return unitsOf(state.groups).filter(o=>!o.some(i=>g.includes(i))&&!(activeFor(o).length&&!state.bookings[leadOf(o)])&&!(state.bookings[leadOf(o)]&&state.bookings[leadOf(o)].walkin&&t!=null&&t<=tMin(state.bookings[leadOf(o)].time)+turnMins()))
    .map(o=>({o,cl:clashesAt(state,o,b.time,ref)}))}
$("shMove").onclick=()=>{
  if(readOnly){toast("View only");return}
  const g=groupFor(sheetGroup[0]),L=leadOf(g),slot=sheetSlot,later=String(slot).startsWith("q:"),ref=later?slot:"b:"+L,b=bkRef(state,ref);if(!b)return;
  if(!later&&activeFor(g).length){toast("They've ordered already — open the table and use ↔ Move table on the order");return}
  const who=(b.guests[0]&&b.guests[0].name)||"this booking",list=bkMoveTargets(g,b,ref);
  if(!list.length){toast("No other table is free at "+(b.time||"that time"));return}
  closeSheet();
  openX("bkmove","↔ Move "+who+"'s "+(b.time||"")+" booking to…","From "+gname(g)+" · the online booking doesn't change and no email is sent",ev=>{const bt=ev.target.closest("[data-bm]");if(!bt)return;
    const it=list.find(x=>leadOf(x.o)===+bt.dataset.bm);if(!it)return;const to=it.o;closeX();
    const go=()=>{
      const cur=bkRef(state,ref);if(!cur||cur.time!==b.time||((cur.guests[0]||{}).name||"")!==((b.guests[0]||{}).name||"")){toast("That booking was changed on another tablet — open it again");return}
      const Lt=leadOf(to),mv=later?bareBk(cur):cur;
      if(later)delete state.later[ref.slice(2)];else delete state.bookings[L];
      const nref=placeBooking(state,Lt,mv);
      if(!later){if(carts[L]&&!(carts[Lt]&&carts[Lt].length)){carts[Lt]=carts[L];delete carts[L];if(cartOwner[L]){cartOwner[Lt]=cartOwner[L];delete cartOwner[L]}keepCarts()}}
      save();render();toast(`${who} (${b.time}) moved to ${gname(to)}`+(nref.startsWith("q:")?" · after the booking already there":""),4000)};
    if(it.cl.length)ask(`${gname(to)} has another booking close to ${b.time}`,`${clashTxt(it.cl)}. Each booking keeps the table ${turnTxt(turnMins())}. Move anyway?`,go);
    else ask(`Move ${who} → ${gname(to)}?`,`The ${b.time} booking moves from ${gname(g)} to ${gname(to)}. The customer's online booking stays the same and nothing is emailed.`,go)});
  const ok=list.filter(x=>!x.cl.length),near=list.filter(x=>x.cl.length);
  const btn=x=>`<button data-bm="${leadOf(x.o)}"><span class="ic">${T[x.o[0]].ch==="round"?"⭕":"▭"}</span><b>${esc(gname(x.o))}</b><small>${seatsOf(x.o)} seats${x.cl.length?" · has "+esc(clashTxt(x.cl)):""}</small></button>`;
  const sec=(z,t,l)=>{const m=l.filter(x=>T[x.o[0]].zone===z);return m.length?`<div class="gl-title"><span>${t}</span><em>${m.length}</em></div><div class="hubg">${m.map(btn).join("")}</div>`:""};
  $("xBody").innerHTML=(sec("din","Free at "+b.time+" · Restaurant",ok)+sec("bar","Free at "+b.time+" · Bar",ok))||`<div class="empty">No table is completely free at ${esc(b.time)}.</div>`;
  if(near.length)$("xBody").innerHTML+=`<div class="gl-title"><span>Another booking close by</span></div><div class="hubg">${near.map(btn).join("")}</div>`;
  $("xFoot").innerHTML=`<button class="btn sec" data-xdone style="max-width:none">Cancel</button>`;
};
$("shMail").onclick=()=>{const L=leadOf(groupFor(sheetGroup[0])),slot=sheetSlot;closeSheet();openMail(String(slot).startsWith("q:")?slot:"b:"+L)};

