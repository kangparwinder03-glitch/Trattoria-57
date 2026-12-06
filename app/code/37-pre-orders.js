// ---- party pre-orders: the order screen, the PRE-ORDER kitchen ticket and printing it at the set time ----
const preCount=p=>p&&Array.isArray(p.items)?p.items.filter(x=>!isDeal(x.n)).reduce((a,x)=>a+(x.q||1),0):0;   // a set menu / deal line is only its price: its dishes are counted
const preDay=(key,p)=>p.when==="before"?addDays(key,-1):key;
const preDue=(key,p)=>new Date(preDay(key,p)+"T"+preAt()+":00").getTime();
function preWhenTxt(key,p){const d=preDay(key,p),t=todayKey();return (d===t?"today":d===addDays(t,1)?"tomorrow":shortDate(d))+" at "+preAt()}
function preStrip(b){const P=ord.pre,p=b&&b.pre,day=P.key,when=P.when;
  return `<div class="ostrip pre"><b>📋 PRE-ORDER for ${esc(shortDate(day))}${b&&b.time?" · "+esc(b.time):""}</b>
    <button data-prew="day" class="${when==="day"?"on":""}">Print on the day · ${preAt()}</button><button data-prew="before" class="${when==="before"?"on":""}">Print the day before · ${preAt()}</button>
    ${p?`<button data-predel>🗑 Remove pre-order</button>`:""}
    <small>${p?`Saved: ${preCount(p)} dishes${p.by?" by "+esc(p.by):""}. `:""}Add the food, then Save. The kitchen gets a big PRE-ORDER ticket ${esc(preWhenTxt(day,{when}))}${p&&p.pv?" (already printed: changes print again, marked UPDATED)":""}. Nothing goes on the bill until the party arrives.</small></div>`}
function preTodayStrip(b){const p=b.pre;
  if(p.sent)return `<div class="ostrip pre"><b>📋 Pre-order sent to the kitchen at ${timeOf(p.sent)}</b></div>`;
  const pr=p.pv?`printed in the kitchen at ${timeOf(p.printedAt)}`:`prints in the kitchen ${esc(preWhenTxt(dateKey,p))}`;
  return `<div class="ostrip pre"><b>📋 Pre-ordered: ${preCount(p)} dishes · ${pr}</b><button class="go" data-prego>🔥 Party's here: send it</button><button data-preedit>✏️ Change</button>
    <small>${p.items.map(x=>`${x.q||1}× ${esc(x.n)}`).join(" · ")}</small></div>`}
async function savePre(){const P=ord.pre,b=state.bookings[P.L];
  if(readOnly){toast("View only — you can't save bookings");return}
  if(!b||P.key!==dateKey){toast("That booking has moved — close and open the table again");return}
  const items=JSON.parse(JSON.stringify(P.cart)),old=b.pre;
  if(!items.length){toast("Add some food first, or tap Remove pre-order");return}
  b.pre=cleanPre({items,note:(ord.note||"").trim(),when:P.when,ver:Date.now(),pv:old?old.pv:0,printedAt:old?old.printedAt:0,by:waiter?waiter.name:(old&&old.by)||""});
  save();closeOrder();toast(`📋 Pre-order saved: ${preCount(b.pre)} dishes · prints in the kitchen ${preWhenTxt(P.key,b.pre)}`,5000);setTimeout(preTick,1500)}
$("oStrip").addEventListener("click",e=>{if(!ord||ord.pickup)return;
  const w=e.target.closest("[data-prew]");if(w&&ord.pre){ord.pre.when=w.dataset.prew;renderOrder();return}
  if(e.target.closest("[data-predel]")&&ord.pre){const L=ord.pre.L;ask("Remove this pre-order?","The food saved for this party is deleted. The booking stays.",()=>{const b=state.bookings[L];if(b){delete b.pre;save()}closeOrder();toast("Pre-order removed")});return}
  if(e.target.closest("[data-preedit]")){startPre(ord.lead);renderOrder();return}
  if(e.target.closest("[data-prego]")){const b=state.bookings[leadOf(curGroup())];if(!b||!b.pre)return;
    carts[ord.lead]=JSON.parse(JSON.stringify(b.pre.items)).concat(carts[ord.lead]||[]);keepCarts();
    ord.note=["PRE-ORDER",b.pre.note].filter(Boolean).join(" · ");ord.fromPre=b.pre.ver;ord.tab="menu";ord.review=true;ord.covers=Math.max(1,partyOf(b));renderOrder();
    toast("Check it, then tap Send to kitchen");return}
});
// the ticket: big and bold so it can't be mistaken for tonight's orders
function preLines(key,x,upd){const b=x.b,p=b.pre,L=[],t=todayKey();
  const nm=(b.guests[0]&&b.guests[0].name)||"Party",items=p.items.filter(i=>!i.v&&!isDeal(i.n));
  const crs=i=>{const c=courseOf(i.n);return i.wm&&c==="s"?"m":i.ws&&c==="m"?"s":c};
  L.push(PL.t("*** KITCHEN ***","c",1));
  L.push(PL.t("PRE-ORDER","c",1,3));
  if(upd)L.push(PL.t("UPDATED - BIN THE LAST ONE","c",1,2));
  L.push(PL.rule("="));
  L.push(PL.t(key===t?"TODAY":key===addDays(t,1)?"TOMORROW":"","c",1,3));
  L.push(PL.t(new Date(key+"T12:00:00").toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"}).toUpperCase(),"c",1,3));
  L.push(PL.t(b.time||"--:--","c",1,4));
  L.push(PL.rule("="));
  L.push(PL.t(gnameLong(x.g).toUpperCase(),"l",1,2));
  L.push(PL.t(`${nm} · ${partyOf(b)} guests`,"l",1,2));
  L.push(PL.t(`${preCount(p)} dishes${p.by?" · taken by "+p.by:""}`));
  L.push(PL.rule());
  const sec=(title,list)=>{if(!list.length)return;L.push(PL.gap());L.push(PL.t(title,"c",1,2));L.push(PL.rule());
    list.forEach(i=>{L.push(PL.t(`${i.q||1} x ${kitchenEn(i.n)}`,"l",1,2));if(i.g)L.push(PL.t("   for: "+i.g,"l",1));
      if(Array.isArray(i.pc))i.pc.filter(v=>typeof v==="string"&&v).forEach(v=>L.push(PL.t("   - "+v)));
      if(i.px)L.push(PL.t("   + "+i.px));if(i.dn&&!String(i.note||"").includes(i.dn))L.push(PL.t("   > "+i.dn,"l",1));if(i.note)L.push(PL.t((isAlg(i.note)?"   > !! ":"   > ")+i.note,"l",1,isAlg(i.note)?2:1))})};
  const food=items.filter(i=>ITEMS[i.n]&&ITEMS[i.n].station!=="bar"||!ITEMS[i.n]);
  sec("STARTERS",food.filter(i=>crs(i)==="s"));sec("MAINS",food.filter(i=>crs(i)!=="s"&&crs(i)!=="d"));sec("DESSERTS",food.filter(i=>crs(i)==="d"));
  sec("DRINKS (bar)",items.filter(i=>ITEMS[i.n]&&ITEMS[i.n].station==="bar"));
  L.push(PL.rule());
  if(p.note)L.push(PL.t("NOTE: "+p.note,"l",1,2));
  if(b.notes)L.push(PL.t("BOOKING: "+b.notes,"l",1,isAlg(b.notes)?2:1));
  if(isAlg(p.note)||isAlg(b.notes)||items.some(i=>isAlg(i.note)))L.push(PL.t("!! ALLERGY - CHECK NOTES !!","c",1,2));
  L.push(PL.rule());
  L.push(PL.t("Prep ticket. Nothing to cook until","c"));L.push(PL.t("the waiter sends it when the party arrives.","c"));
  L.push(PL.t("Printed "+new Date().toLocaleString("en-GB",{weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}),"c"));
  return L}
function preList(st){const out=[];for(const g of unitsOf(st.groups))tableDay(st,g).forEach(x=>{if(x.b.pre)out.push({ref:x.ref,b:x.b,g})});return out}
// every minute each tablet checks today's and tomorrow's pre-orders; the first one past its print time sends it to the kitchen printer.
// The database lets only one tablet claim each version, so it prints once. Changed after printing → prints again, marked UPDATED.
let preBusy=false,preTmrAt=0;
async function preTick(){if(preBusy||!db||readOnly||db.guest||!db.supa)return;preBusy=true;
  try{const t=todayKey(),keys=[t];
    // tomorrow's "print the day before" ones: only after today's print time, and only every 10 minutes (each check downloads tomorrow's plan)
    if(Date.now()>=new Date(t+"T"+preAt()+":00").getTime()&&(dateKey===addDays(t,1)||Date.now()-preTmrAt>=600000)){keys.push(addDays(t,1));if(dateKey!==addDays(t,1))preTmrAt=Date.now()}
    for(const key of keys){const st0=await loadDay(key);
    for(const x of preList(st0)){const p=x.b.pre;if(p.sent||!p.ver||p.pv===p.ver||Date.now()<preDue(key,p))continue;
      const id="pre-"+key+"-"+x.ref.replace(":","")+"-"+p.ver;
      let ok=true;if(db.claim){try{ok=await Promise.race([db.claim("claims",id,{kind:"pre",date:key,at:Date.now(),by:waiter?waiter.name:""}),new Promise((_,no)=>setTimeout(()=>no(new Error("timeout")),5000))])}catch(e){continue}}
      const target=TRAIN&&db.base?db.base:db,ref=target.collection("printjobs").doc(id);
      if(!ok){try{const sn=await ref.get();if(sn.exists)continue}catch(e){continue}}   // claimed by another tablet that hasn't finished: it will
      if(!trainNoPrint()){let lines=preLines(key,x,p.pv>0);if(TRAIN)lines=[PL.t("** TRAINING - NOT REAL **","c",1),PL.rule()].concat(lines);
        try{await ref.set({to:"kitchen",kind:"preorder",title:(TRAIN?"TRAINING ":"")+"PRE-ORDER "+shortDate(key)+" "+(x.b.time||""),lines,logo:"small",social:[],review:"",reviews:[],date:key,createdAt:Date.now(),by:"Pre-order"})}catch(e){continue}}
      const st=await loadDay(key),bb=bkRef(st,x.ref);if(bb&&bb.pre&&bb.pre.ver===p.ver){bb.pre.pv=p.ver;bb.pre.printedAt=Date.now();await saveDay(key,st)}
      toast(`📋 Pre-order for ${(x.b.guests[0]&&x.b.guests[0].name)||"a party"} (${shortDate(key)} ${x.b.time||""}) sent to the kitchen printer`,5000)}}}
  catch(e){}finally{preBusy=false}}
setInterval(preTick,60000);setTimeout(preTick,8000);
