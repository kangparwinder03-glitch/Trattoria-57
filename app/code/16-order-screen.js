// ---- order sheet ----
function openOrder(id,tab,preRef){   // preRef "q:<id>": pre-order food for a later booking on this table
  const g=groupFor(id),L=leadOf(g);
  ackGroup(g);
  {const k=partyKey(L);if(carts[L])carts[L]=carts[L].filter(x=>x&&ITEMS[x.n]);
   if(carts[L]&&carts[L].length&&cartOwner[L]!==k){delete carts[L];toast("Cleared items a previous party never sent")}cartOwner[L]=k}
  ord={lead:L,tab:tab||"menu",cat:CATS[0],review:false,openedAt:Date.now()};
  {const b=preRef?bkRef(state,preRef):state.bookings[L],seen=new Set(),gs=[];(b&&b.guests||[]).forEach(x=>{const n=str(x&&x.name||"",20).trim();const k=n.toLowerCase();
     if(n&&!/^(walk-?in|guest|table)\b/i.test(n)&&!seen.has(k)){seen.add(k);gs.push(n)}});
   if(gs.length>=2)ord.guests=gs}   // 2+ names on the booking: each gets a tab ("Food for: 👤 Anna") so they can pay separately
  if(preRef&&bkRef(state,preRef))startPre(preRef);
  else{const b=state.bookings[L];if(b&&!b.walkin&&dateKey>todayKey())startPre("b:"+L)}   // a booking on a later day: the order is a pre-order
  sheetGroup=g;render();
  $("ordOv").classList.add("show");renderOrder();
}
function curGroup(){if(ord&&ord.pickup)return [];return groupsOf(state.tables).find(g=>g.includes(ord.lead))||[ord.lead]}
function pickupActive(pno){return tickets.filter(t=>t.pickup&&t.pno===pno&&!t.closed)}
function ordTickets(){return ord&&ord.pickup?pickupActive(ord.pno):activeFor(curGroup())}
function pickupPool(){const used=new Set(tickets.filter(t=>t.pickup).map(t=>t.pno));const pool=[];for(let i=10;i<=99;i++)if(!used.has(i))pool.push(i);
  if(!pool.length)for(let i=100;i<=999;i++)if(!used.has(i))pool.push(i);
  for(let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]]}return pool}
function newPickupNo(){return pickupPool()[0]}
// numbers that must never repeat between tablets (takeaway #, order #): the database hands each one out once.
// No connection → keep the first one (as before), so taking orders never waits on the Wi-Fi.
async function claimNo(kind,cands){if(!db||!db.claim||readOnly||!cands.length)return cands[0];
  for(const n of cands.slice(0,30)){try{const ok=await Promise.race([db.claim("claims",kind+"-"+dateKey+"-"+n,{kind,n,date:dateKey,at:Date.now(),by:waiter?waiter.name:""}),new Promise((_,no)=>setTimeout(()=>no(new Error("timeout")),5000))]);if(ok)return n}catch(e){return n}}
  return cands[0]}
function openPickup(pno,tab){
  const pool=pno?[pno]:pickupPool(),p=pool[0];const ex=tickets.find(t=>t.pickup&&t.pno===p);
  if(!pno){delete carts["P"+p]}cartOwner["P"+p]="pickup";   // a brand-new pickup always starts with an empty basket
  ord={pickup:true,pno:p,lead:"P"+p,tab:tab||"menu",cat:firstFood(),review:false,pname:ex?ex.pname:"",pphone:ex?ex.pphone:"",walk:!!(ex&&ex.walk),pat:ex?ex.pat||"":"",patOk:!!ex};   // patOk: Now or a time was actually picked
  sheetGroup=null;$("ordOv").classList.add("show");renderOrder();
  if(!pno){const o=ord;o.fresh=true;o.pnoClaim=claimNo("pno",pool).then(n=>{o.pnoClaim=null;renumber(o,n)})}
}
// another tablet or a website order got this takeaway number a moment earlier: move the basket over to the number this tablet was given.
// (Before, if the other order had already shown up here, this one kept its number and the two customers' bills were mixed together.)
function renumber(o,n){const p=o.pno;if(!n||n===p)return;
  const c=carts["P"+p];delete carts["P"+p];delete cartOwner["P"+p];carts["P"+n]=c||[];cartOwner["P"+n]="pickup";o.pno=n;o.lead="P"+n;
  if(ord===o){renderOrder();toast(`${o.walk?"Bar":"Takeaway"} number is #${n} (another order took #${p})`,4000)}}
function cart(){if(ord.pre)return ord.pre.cart;return carts[ord.lead]||(carts[ord.lead]=[])}
function startPre(ref){const b=bkRef(state,ref),p=b&&b.pre;ord.pre={ref,L:ord.lead,key:dateKey,cart:p?JSON.parse(JSON.stringify(p.items)):[],when:p&&dateKey>todayKey()?p.when:"day"};ord.note=p?p.note:"";ord.review=!!p;ord.tab="menu"}
function closeOrder(){$("ordOv").classList.remove("show");ord=null;sheetGroup=null;render();applySnapshotLater()}
$("oClose").onclick=closeOrder;
$("ordOv").addEventListener("pointerdown",e=>{if(e.target===$("ordOv"))closeOrder()});
document.querySelector("#ordOv .otabs").addEventListener("click",e=>{
  const bt=e.target.closest("button");if(!bt||!ord)return;
  if(bt.dataset.t==="booking"){const L=ord.lead,q=ord.pre&&String(ord.pre.ref).startsWith("q:")?ord.pre.ref:null;$("ordOv").classList.remove("show");ord=null;openSheet(L,q);return}
  ord.tab=bt.dataset.t;ord.review=false;renderOrder();
});
$("oCats").addEventListener("click",e=>{const bt=e.target.closest("button");if(!bt)return;
  if(bt.dataset.side){const d=bt.dataset.side==="drinks";if(BAR_CATS.has(ord.cat)===d)return;
    ord[BAR_CATS.has(ord.cat)?"lastDrink":"lastFood"]=ord.cat;
    ord.pop=null;ord.cat=(d?ord.lastDrink:ord.lastFood)||(d?CATS.find(k=>BAR_CATS.has(k)):firstFood());renderOrder();$("oBody").scrollTop=0;return}
  ord.pop=null;ord.q="";ord.cat=bt.dataset.c;renderOrder();$("oBody").scrollTop=0});
$("oCats").addEventListener("input",e=>{if(e.target.id!=="mSearch"||!ord)return;ord.q=e.target.value;ord.pop=null;const pos=e.target.selectionStart;renderOrder();
  const i=$("mSearch");if(i){i.focus();try{i.setSelectionRange(pos,pos)}catch(_){}if(i.value)acShow(i);else acHide()}$("oBody").scrollTop=0});
$("oCats").addEventListener("click",e=>{if(e.target.closest("[data-mq]")&&ord){ord.q="";renderOrder()}});
function renderOrder(){
  $("ordOv").classList.toggle("barmode",!!(ord&&ord.barMode));   // bar staff: big, bold, full-screen drinks screen
  if(!ord)return;ord._sig=ordSig();syncMixers(cart());
  const g=curGroup(),ids=g.slice().sort((a,b)=>a-b),b=ord.pickup?null:(ord.pre&&bkRef(state,ord.pre.ref))||state.bookings[leadOf(g)];
  if(ord.pickup){$("oTitle").innerHTML=ord.walk?`🍸 Bar walk-up <span style="color:var(--wine)">#${ord.pno}</span>`:`🍕 Takeaway <span style="color:var(--wine)">#${ord.pno}</span><span class="chip" style="background:#3f5f86">No table</span>`;
    $("oSub").textContent=ord.walk?(ord.pname?ord.pname+" · ":"")+"Served and paid at the bar":(ord.pname?ord.pname+(ord.pphone?" · "+ord.pphone:""):"Collection order")+(ord.pat?" · ⏰ ready for "+ord.pat:ord.patOk?" · ASAP":" · ⏰ pick Now or a time")+" · tell the customer their number";}
  else{const lb=ord.pre&&String(ord.pre.ref).startsWith("q:")?bkRef(state,ord.pre.ref):null,tg=lb?tablesOf(state,lb):g;$("oTitle").innerHTML=esc(gnameLong(tg))+`<span class="chip">${lb?seatsOf(tg)+(lb.xc||0):capOf(g)} seats</span>`;
  const lead=b&&b.guests[0]&&b.guests[0].name;
  $("oSub").textContent=(ord.pre?"📋 PRE-ORDER · "+shortDate(ord.pre.key)+" · ":"")+(b?`${lead||"Booked"}${b.time?" · "+b.time:""} · ${partyOf(b)} guests`:"Walk-in")+(waiter?" · 👤 "+waiter.name:"");}
  if(ord.pre)$("oStrip").innerHTML=preStrip(b);else
  {const waiting=!ord.pickup&&b&&!b.walkin&&!ordTickets().length;const lead=b&&b.guests[0]&&b.guests[0].name;
   const bal=(!ord.pickup&&b&&isAlg(b.notes)?`<div class="ostrip alg"><b>⚠ Booking note: ${esc(b.notes)}</b></div>`:"")+(!ord.pickup&&b?profStrip(b):"");
   $("oStrip").innerHTML=bal+(waiting?`<div class="ostrip"><b>⏳ Waiting for ${esc(lead||"guests")}${b.time?" · "+esc(b.time):""}</b><button class="ns" data-end="noshow">🚫 No-show</button><button class="cx" data-end="cancelled">Cancel booking</button><button class="wf" data-wf="1">🚶 Walk-in first</button></div>`:"")+
     (()=>{if(ord.pickup)return "";const q=laterFor(state,g);if(!q.length)return "";const n=q[0],nm=(n.guests[0]&&n.guests[0].name)||"Guest";
       return `<div class="ostrip nxt"><b>⏭ Next booking on this table: ${esc(n.time||"later")} · ${esc(nm)} · ${partyOf(n)}${q.length>1?` (+${q.length-1} more)`:""}${n.pre&&!n.pre.sent?` · 📋 pre-ordered ${preCount(n.pre)} dishes`:""}</b></div>`})()+
     (()=>{if(!ord.pickup||ord.walk)return "";const live=ordTickets().filter(t=>!t.closed&&t.pat);if(!live.length)return "";const held=live.filter(t=>t.wait&&t.fireAt);
       return `<div class="ostrip pat"><b>⏰ Collection ${esc(live[0].pat)}${held.length?" · goes to the kitchen at "+timeOf(Math.min(...held.map(t=>t.fireAt))):" · in the kitchen"}</b><button data-pat="change">Change time</button>${held.length?`<button class="cx" data-pat="now">🔥 Send now</button>`:""}</div>`})()+
     (!ord.pickup&&b&&b.pre&&dateKey===todayKey()?preTodayStrip(b):"")+
     (!ord.pickup&&b&&b.walkin&&!ordTickets().length&&!cart().length?`<div class="ostrip"><b>🪑 Walk-in · nothing ordered yet</b><button class="cx" data-end="walkout">🚶 Walked out</button></div>`:"");}
  if(!ord.pickup&&joinedUp(g)&&!ordTickets().length&&!String(ord.pre&&ord.pre.ref).startsWith("q:"))$("oStrip").innerHTML+=`<div class="ostrip"><b>🔗 ${esc(gnameLong(g))} are joined</b><button class="wf" data-blater="1">＋ Book one later</button><button class="cx" data-split="1">✂ Split tables</button></div>`;
  document.querySelector('#ordOv .otabs [data-t="booking"]').style.display=ord.pickup?"none":"";
  document.querySelector('#ordOv .otabs [data-t="sent"]').style.display=ord.pre?"none":"";
  document.querySelectorAll("#ordOv .otabs button").forEach(x=>x.classList.toggle("on",x.dataset.t===ord.tab));
  const act=ordTickets();document.querySelector('#ordOv .otabs [data-t="sent"]').textContent=act.length?`Orders & bill (${act.length})`:"Orders & bill";
  const c=cart(),count=c.reduce((a,x)=>a+x.q,0),sum=c.reduce((a,x)=>a+x.q*linePrice(x),0);
  const cats=$("oCats"),body=$("oBody"),foot=$("oFoot");
  if(ord.tab==="menu"&&!ord.review){
    cats.style.display="";
    const drinks=BAR_CATS.has(ord.cat),forTab=x=>ord.pickup||(x.g||"")===(((ITEMS[x.n]&&BAR_CATS.has(ITEMS[x.n].cat))?ord.gDrink:ord.gFood)||""),mineC=c.filter(forTab),
      cnt=d=>mineC.filter(x=>BAR_CATS.has(ITEMS[x.n].cat)===d).reduce((a,x)=>a+x.q,0);
    cats.typingHTML=`<div class="msearch"><input id="mSearch" data-ac="search" type="search" placeholder="🔎 Search the menu, e.g. peroni, diavola" value="${esc(ord.q||"")}" autocomplete="off">${ord.q?`<button data-mq>✕</button>`:""}</div>`+(hhActive()?`<div class="hhbar">🍹 Happy hour until ${settings.hh.to} · ${settings.hh.pct}% off ${settings.hh.cats.length>3?"drinks":settings.hh.cats.join(", ")}</div>`:"")+tabChips(drinks)+`<div class="sidetog">${ord.barMode?"":`<button data-side="food" class="${drinks?"":"on"}">🍝 Food${cnt(false)?` <b>${cnt(false)}</b>`:""}</button>`}<button data-side="drinks" class="${drinks?"on":""}">🍸 Drinks${cnt(true)?` <b>${cnt(true)}</b>`:""}</button></div>
      <div class="catrow">${CATS.filter(k=>BAR_CATS.has(k)===drinks&&showCat(k)).map(k=>{const n=mineC.filter(x=>ITEMS[x.n].cat===k&&!(x.of&&isSetSec(k))).reduce((a,x)=>a+x.q,0);
      return `<button data-c="${esc(k)}" class="${k===ord.cat?"on":""}${k==="Specials"||isOwnSec(k)?" spc":""}">${k==="Specials"?"⭐ ":/christmas|xmas/i.test(k)?"🎄 ":""}${esc(k)}${n?" · "+n:""}</button>`}).join("")}<button data-cujump class="cujump">✏️ Custom</button></div>`;
    const qq=(ord.q||"").trim().toLowerCase();
    const list=(qq?menuMatch(qq).slice(0,60):secList(ord.cat)).filter(([n])=>!WINE_ONLY(n));
    if(ord.half&&(qq||!HALF_CATS.has(ord.cat)))ord.half=null;
    const hq=mineC.filter(x=>ITEMS[x.n]&&ITEMS[x.n].half).reduce((a,x)=>a+x.q,0);
    if(ord.half){const h=ord.half;
      body.typingHTML=`<div class="halfbar"><b>½ + ½</b> Tap the <b>${h.a?"second":"first"} half</b>${h.a?` · 1st: ${esc(halfShort(h.a))}`:""}<button data-halfx>Cancel</button></div>`+
        halfChoices(ord.cat).filter(n=>n!==h.a).map(n=>`<div class="mi${outSet.has(n)?" out":""}" data-half="${esc(n)}"><div class="nm"><b>${esc(halfShort(n))}${enTag(n)}</b></div><div class="pr">${money(priceOf(n))}</div><div class="step">${outSet.has(n)?`<span class="oos">OUT</span>`:`<button class="add">½</button>`}</div></div>`).join("");
    }else
    body.typingHTML=(!qq&&HALF_CATS.has(ord.cat)&&halfChoices(ord.cat).length>1?`<div class="mi halfrow${hq?" has":""}" data-halfgo><div class="nm"><b>½ + ½ &nbsp;Half &amp; half pizza</b><small>${ord.cat==="Garlic Pizzas"?"Half garlic pizza, half any other":"Pick any two pizzas"} · charged at the dearer one${hq?` · ${hq} on this order`:""}</small></div><div class="step"><button class="add">+</button></div></div>`:"")+list.map(([n,p,d],i)=>{const q=mineC.filter(x=>x.n===n||(ITEMS[x.n]&&ITEMS[x.n].xl===n)||pastaStarterOf(x.n)===n).reduce((a,x)=>a+x.q,0);   // a pasta switched to Starter size still counts on its own row
      const stOn=ord.pop&&ord.pop.n===n&&ord.pop.cur&&pastaStarterOf(ord.pop.cur.n)===n,sq=mineC.filter(x=>pastaStarterOf(x.n)===n).reduce((a,x)=>a+x.q,0);
      const out=outSet.has(n),sub=!qq&&pastaStarterOf(n)&&!(i&&pastaStarterOf(list[i-1][0]))?`<div class="misub">🍝 Starter pastas · £8.90 · smaller portion</div>`:"";
      return sub+`<div class="mi${q?" has":""}${out?" out":""}" data-n="${esc(n)}"><div class="nm"><b>${esc(n)}${enTag(n)}</b>${d?`<small>${esc(d)}</small>`:""}</div><div class="pr">${stOn?`<s>${money(p)}</s> <b class="hhp">${money(priceOf(n+STARTER_SIZE))}</b><small style="display:block">starter</small>`:(priceOf(n)<p?`<s>${money(p)}</s> <b class="hhp">${money(priceOf(n))}</b>`:money(p))+(sq?`<small style="display:block">${sq} as starter ${money(priceOf(n+STARTER_SIZE))}</small>`:"")}</div>
      <div class="step">${q?`<button data-a="dec">−</button><span>${q}</span>`:""}${out?`<span class="oos">OUT</span>`:`<button class="add" data-a="inc">+</button>`}</div></div>${ord.pop&&ord.pop.n===n?popHtml(n):""}`}).join("")+
      (qq?"":`<div class="custbox"><b>✏️ Custom request</b><small>Anything not on the menu — goes to the ${drinks?"bar":"kitchen"}</small>
        <input id="cuN" data-ac="custom" placeholder="Start typing, e.g. pizza…" maxlength="60" autocomplete="off" autocapitalize="sentences" value="${esc((ord.cu&&ord.cu.n)||"")}">
        <div class="cusug" id="cuS">${cuChips((ord.cu&&ord.cu.n)||"")}</div>
        <div class="custrow"><label class="xla">£<input id="cuP" type="number" inputmode="decimal" min="0" max="999" step="0.10" placeholder="0.00" value="${esc((ord.cu&&ord.cu.p)||"")}"></label><button class="btn pri" data-cuadd>+ Add</button></div></div>`)+
      (qq&&!list.length?`<div class="qnone"><b>No dish called “${esc(ord.q.trim())}”</b>${c.length?`<button class="btn pri" data-qnote>➕ Add “${esc(ord.q.trim())}” to ${esc(c[c.length-1].n)}</button>`:""}<button class="btn sec" data-qcust>✏️ Custom request “${esc(ord.q.trim())}”</button></div>`:"")+
`<div class="empty" style="padding:18px">Allergies? Add a note on the next screen. Halal &amp; gluten free options available.</div>`;
    foot.typingHTML=count?`<button class="btn sec" data-f="clear">Clear</button><button class="btn pri" data-f="review">Review order · ${count} · ${money(sum)}</button>`
      :`<button class="btn pri" disabled style="opacity:.45">Tap dishes to add them</button>`;
  }else if(ord.tab==="menu"&&ord.review){
    cats.style.display="none";
    if(ord.covers==null)ord.covers=b?Math.max(1,partyOf(b)):2;
    const firstOrder=!act.length&&!ord.pickup&&!ord.pre;
    body.typingHTML=(ord.pickup&&!ord.walk&&c.length?patChips():"")+(ord.pickup&&c.length?`<div class="guests" style="gap:8px"><input id="pName" placeholder="Name (optional)" maxlength="40" value="${esc(ord.pname||"")}" style="flex:1.2"><input id="pPhone" type="tel" inputmode="tel" placeholder="Phone (optional)" maxlength="30" value="${esc(ord.pphone||"")}" style="flex:1"></div>`:"")+(firstOrder&&c.length?`<div class="guests"><b>Guests at table</b><div class="step"><button data-g="-1">−</button><span>${ord.covers}</span><button class="add" data-g="1">+</button></div></div>`:"")+(c.length?c.map((x,i)=>`<div class="cl" data-i="${i}"><div class="r1"><b>${esc(x.n)}</b><span class="pr">${money(linePrice(x)*x.q)}</span>
      <div class="step">${x.g?`<span class="gtag">👤 ${esc(x.g)}</span>`:""}${x.ds!=null?`<span title="Part of the deal above — change it from the Deals tab">${x.q}</span>`:`<button data-a="dec">−</button><span>${x.q}</span><button class="add" data-a="inc">+</button>`}</div></div>
      ${!ord.pickup&&courseOf(x.n)==="s"?`<div class="wmrow"><button class="wmbtn${x.wm?" on":""}" data-wm>${x.wm?"🍝 With main course":"🥗 Starter"}</button><span>${x.wm?"Goes out with the mains · tap to make it a starter again":"Tap if they want it with their main"}</span></div>`:""}
      ${!ord.pickup&&courseOf(x.n)==="m"?`<div class="wmrow"><button class="wmbtn${x.ws?" on":""}" data-ws>${x.ws?"🥗 As a starter":"🍝 Main course"}</button><span>${x.ws?"Goes out with the starters · tap to make it a main again":"Tap if they want it as a starter"}</span></div>`:""}
      ${outSet.has(x.n)?`<div class="note" style="margin:4px 0">⛔ Out of stock — remove this</div>`:""}
      ${ITEMS[x.n].station==="bar"?`<input class="ln" data-ac="note" placeholder="Note for the bar (e.g. no ice)" maxlength="120" value="${esc(x.note)}">
      <div class="qn">${x.of?"":drinkChips(ITEMS[x.n].cat,x.n).map(t=>`<button data-q="${t}">${t}</button>`).join("")}</div></div>`:`<input class="ln${isAlg(x.note)?" alg":""}" data-ac="note" placeholder="Note for kitchen (e.g. no onions)" maxlength="120" value="${esc(x.note)}">
      <div class="qn alg">${ALG_CHIPS.map(t=>`<button data-q="${t}">⚠ ${t}</button>`).join("")}</div>
      <div class="qn">${PREP_CHIPS.filter(t=>!(t==="Starter size"&&pastaStarterOf(x.n))).map(t=>`<button data-q="${t}">${t}</button>`).join("")}</div></div>`}`).join("")+
      ""+
      `<div class="cl"><b style="font-size:13px">Note for the whole table</b><input id="oNote" data-ac="note" placeholder="Allergies, timing…" maxlength="200" value="${esc(ord.note||"")}"></div>`
      :`<div class="empty">Nothing in this order yet.</div>`);
    foot.typingHTML=`<button class="btn sec" data-f="back">‹ Menu</button><button class="btn pri${ord.pickup&&!ord.walk&&!ord.patOk?" needpat":""}" data-f="send"${c.length?"":" disabled"}>${ord.pre?"📋 Save pre-order":c.every(x=>ITEMS[x.n].station==="bar")?"Send to bar":c.some(x=>ITEMS[x.n].station==="bar")?"Send to kitchen + bar":"Send to kitchen"} · ${money(sum)}</button>`;
  }else{
    cats.style.display="none";
    const all=act.slice().sort((a,b)=>a.createdAt-b.createdAt);let total=0;
    const heldN=all.filter(t=>t.hold).length;
    const hasTabs=!ord.pickup&&tabNames(all).length>0;   // only show the 👤 tab tags once guests have been added
    const lastBar=all.filter(t=>stOf(t)==="bar"&&!t.hold&&!t.rejected).pop();
    const tools=all.length?`<div class="otools">${lastBar?`<button data-f="repeat">🔁 Repeat drinks</button>`:""}${ord.pickup?"":`<button data-f="move">↔ Move table</button>`}${all.some(t=>t.wait&&!t.closed)?`<button data-fire="all" class="firebtn">🔥 Fire mains</button>`:""}${all.some(t=>!t.hold)?`<button data-f="split">➗ Split bill</button>`:""}${all.some(t=>!t.hold)?`<button data-f="delall" class="deltool">🗑 Delete order</button>`:""}</div>`:"";
    body.typingHTML=`<div class="sent">${tools}${heldN>1?`<button class="btn ok2" data-f="qrall" style="width:100%;margin-bottom:10px;padding:13px">✓ Approve all ${heldN} QR orders</button>`:""}${all.length?all.map(t=>{
      const sub=t.items.reduce((a,x)=>a+lv(x),0);if(!t.hold)total+=sub;
      return `<div class="st-card"${t.hold?' style="border-color:#3f5f86;background:#eef3f9"':""}><div class="h"><span>${t.qr?"📱 ":""}Order ${t.no||""} · ${timeOf(t.createdAt)}${t.byName?" · "+esc(t.byName):""}<span class="stpill ${stOf(t)==="bar"?"sp-bar":"sp-kit"}">${stOf(t)==="bar"?"Bar":"Kitchen"}</span>${t.wait?`<span class="stpill heldp">⏸ Held</span>`:""}${t.hold||t.items.every(x=>x.v)?"":`<button class="delt" data-delt="${t.id}" title="Delete this order">🗑</button>`}</span><span class="pill ${t.hold?"hold":t.status}">${t.hold?"QR · check":t.status}</span></div>
        ${t.items.map((x,xi)=>x.v?`<div class="ln void"><span><s>${x.q}× ${esc(x.n)}</s><i>VOID · ${esc(x.vr)}${x.vb?" · "+esc(x.vb):""}</i></span><span><s>${money(x.q*x.p)}</s></span></div>`
          :`<div class="ln"><span>${x.q}× ${esc(x.n)}${x.wm?`<em class="wmtag">with main</em>`:""}${x.ws?`<em class="wmtag">as starter</em>`:""}${ord.pickup||t.hold||!(x.g||hasTabs)?"":`<button class="gtag rt${ownerOf(x)?"":" g0"}" data-retab="${t.id}|${xi}">${shOf(x)?"🤝":"👤"} ${esc(ownerOf(x)||"Table")}</button>`}${x.note?`<i${isAlg(x.note)?' class="alg"':""}>${esc(x.note)}</i>`:""}</span><span>${money(x.q*x.p)}${t.hold?"":`<button class="vd" data-void="${t.id}|${xi}" title="Void">✕</button>`}</span></div>`).join("")}
        ${t.note?`<div class="ln"><i>Note: ${esc(t.note)}</i></div>`:""}
        ${t.hold?`<div class="qrbtns"><button class="btn no2" data-f="qrno" data-id="${t.id}">✕ Reject</button><button class="btn ok2" data-f="qrok" data-id="${t.id}">✓ Approve &amp; send</button></div>`:""}</div>`}).join("")+tabsHtml(all)+receiptHtml(billOf(all))
      :`<div class="empty">No orders sent for this table yet.</div>`}</div>`;
    const BB=billOf(all),part=BB.paidSoFar>0||(!ord.pickup&&all.some(t=>t.items.some(x=>x.g||shOf(x))));
    if(!ord.pickup&&!ord.pre&&dateKey===todayKey())depSync();
    foot.typingHTML=all.length?`<button class="btn sec" data-f="tomenu">+ Add</button><div class="payrow"><button class="btn card" data-f="close" data-pay="card">💳 ${part?"Rest card · "+money(BB.left):"Paid card"}</button><button class="btn cash" data-f="close" data-pay="cash">💵 ${part?"Rest cash · "+money(BB.left):"Paid cash"}</button></div>`
      :`<button class="btn pri" data-f="tomenu">Open menu</button>`;
  }
}
// the booking's deposit goes on the bill as a payment (on the first order), and follows the booking if it's changed
let depBusy=false;
async function depSync(){if(depBusy||readOnly||!ord||ord.pickup||ord.pre)return;
  const g=curGroup(),bk=state.bookings[leadOf(g)],B=billOf(ordTickets());if(!B.anchor)return;
  const want=bk&&bk.dep?bk.dep:null,i=B.pays.findIndex(p=>p.m==="deposit"),cur=i>=0?B.pays[i]:null;
  // never more than the bill (other payments taken off first): any deposit left over is shown to give back
  const other=Math.round(B.pays.filter(p=>p.m!=="deposit").reduce((a,p)=>a+p.a,0)*100)/100,amt=want?Math.round(Math.max(0,Math.min(want.a,B.total-other))*100)/100:0;
  if(amt>0?(cur&&Math.abs(cur.a-amt)<0.005):!cur)return;
  depBusy=true;try{const pays=B.pays.filter(p=>p.m!=="deposit");
    if(amt>0)pays.unshift({a:amt,m:"deposit",at:want.at||Date.now(),it:{},who:want.who||"",tab:""});
    await patchTicket(B.anchor,{pays});ticketsChanged()}catch(e){}finally{depBusy=false}}
// the deposit was more than the bill: what to give back
function depBack(x){const bk=ord&&!ord.pickup&&state.bookings[leadOf(curGroup())],d=bk&&bk.dep;const back=d?Math.round((d.a-x.a)*100)/100:0;
  return back>0.004?`<i>Deposit was ${money(d.a)}: give back ${money(back)}</i>`:""}
function receiptHtml(B){
  if(!B.live.length)return "";
  const who=ord&&ord.pickup?`Takeaway #${ord.pno}${ord.pname?" · "+esc(ord.pname):""}`:esc(gnameLong(curGroup()));
  const d=new Date();
  return `<div class="rcpt"><div class="rc-h"><i>TRATTORIA</i><b>57</b><small>ITALIAN KITCHEN &amp; BAR</small><span>55/57 Gisburn Road, Barnoldswick · 01282 816554</span></div>
    <div class="rc-m"><span>${who}</span><span>${d.toLocaleDateString("en-GB")} ${timeOf(d.getTime())}</span></div>
    <div class="rc-hint">Tap an item to give it a discount</div>
    ${B.lines.map(l=>`<div class="rc-l rc-it${l.d?" has":""}" data-ld="${esc(l.k)}"><span>${l.q} × ${esc(l.n)} <em>${XL_ON&&ITEMS[xlName(l.n)]?"⬆ ":""}🏷</em></span><span>${money(l.q*l.p)}</span></div>${l.d?`<div class="rc-l rc-idisc" data-ld="${esc(l.k)}"><span>↳ ${esc(idiscLabel(l.d))}</span><span>−${money(l.dAmt)}</span></div>`:""}`).join("")}
    <div class="rc-l rc-sub"><span>Subtotal</span><span>${money(B.sub)}</span></div>
    ${B.itemDisc?`<div class="rc-l rc-disc"><span>Item discounts</span><span>−${money(B.itemDisc)}</span></div>`:""}
    ${B.autoDisc?`<div class="rc-l rc-disc"><span>${tkLabel(B)}<i>Food only · not sides, sauces or deals</i></span><span>−${money(B.autoDisc)}</span></div>`:""}
    ${B.disc?`<div class="rc-l rc-disc"><span>Discount (${esc(discLabel(B.disc))})${B.disc.note?`<i>${esc(B.disc.note)}</i>`:""}</span><span>−${money(B.orderDiscAmt)}</span></div>`:""}
    <div class="rc-l rc-tot"><span>TOTAL</span><span>${money(B.total)}</span></div>
    ${B.pays.length?B.pays.map(x=>`<div class="rc-l rc-pay"><span>${x.m==="deposit"?"💷 Deposit paid before":"Paid "+(x.m==="cash"?"cash":"card")}${x.who?" · "+esc(x.who):""}${x.m==="deposit"?depBack(x):""}</span><span>−${money(x.a)}</span></div>`).join("")+`<div class="rc-l rc-tot"><span>LEFT TO PAY</span><span>${money(B.left)}</span></div>`:""}
    ${loyBtnHtml(B)}
    <div style="display:flex;gap:8px;margin-top:10px"><button class="btn sec" data-f="disc" style="flex:1">🏷 ${B.disc?"Change whole-bill discount":"Whole-bill discount"}</button><button class="btn sec" data-f="rpdf" style="flex:1">🧾 Receipt PDF</button>${canThermal()?`<button class="btn sec" data-f="tprint" style="flex:1">🧾 Print bill · ${prName(rcpPrinter())}</button>`:""}</div>
    <div class="rc-f">Grazie! · Thank you for dining with us</div></div>`;
}
function timeOf(ms){if(!ms)return "";const d=new Date(ms);return String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0")}
function ago(ms){const m=Math.max(0,Math.round((Date.now()-ms)/60000));return m<1?"just now":m+" min ago"}
// a QR order is priced from the menu when staff approve it (never from what the customer's phone sent)
function qrFix(t){const items=t.items.filter(x=>x.v||(ITEMS[x.n]&&!ITEMS[x.n].custom)).map(x=>x.v?x:Object.assign({},x,{p:priceOf(x.n)}));return {items,dropped:t.items.length-items.length}}
async function qrApprove(list){let dropped=0;for(const t of list){const f=qrFix(t);dropped+=f.dropped;await patchTicket(t,{hold:false,createdAt:Date.now(),items:f.items})}
  if(dropped)toast(`⚠ ${dropped} item${dropped===1?"":"s"} not on the menu taken off the QR order`,4500);return dropped}
async function qrDecision(bt){
  const t=tickets.find(x=>x.id===bt.dataset.id);if(!t)return;
  if(readOnly){toast("View only");return}
  if(bt.dataset.f==="qrok"){const d=await qrApprove([t]);alexaSay([Object.assign({},t,{hold:false})]);if(!d)toast(stOf(t)==="bar"?"Approved → bar":"Approved → kitchen");ticketsChanged()}
  else ask("Reject this QR order?","It won't be made or charged. Let the table know.",async()=>{await patchTicket(t,{hold:false,closed:true,rejected:true});toast("QR order rejected");ticketsChanged()});
}
