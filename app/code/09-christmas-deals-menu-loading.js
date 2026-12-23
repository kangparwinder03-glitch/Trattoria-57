// ---- Christmas Day 2026 (Fri 25 Dec, sittings 12:30 & 15:30, £20 deposit pp): put in once as the first manager section ----
const XMAS_SECS=[{n:"Christmas",set:true}];
const XMAS_DISHES=[
  ["Paté di Fegatini di Pollo","s","Chicken Liver Pâté","Homemade chicken liver pâté, cranberry sauce and warm crostini"],
  ["Brodo Natalizio della Nonna","s","Christmas Broth","Grandma's Christmas broth, winter vegetables, herbs and pearl barley"],
  ["Baccalà Fritto","s","Salt Cod in Beer Batter","Salt cod in crisp beer batter, mixed leaves, balsamic glaze, chilli jam"],
  ["Crostini al Caprino","s","Goat's Cheese Crostini","Warm goat's cheese crostini, roast cherry tomatoes, onion marmalade"],
  ["Tacchino Arrosto di Natale","m","Roast Turkey","Traditional roast turkey with all the festive trimmings"],
  ["Salmone in Crosta alle Erbe","m","Herb Crust Salmon","Citrus baked salmon, garlic & herb crust, asparagus, red pepper coulis"],
  ["Pollo alla Toscana","m","Tuscan Chicken","Chicken breast, creamy tomato sauce, sun-dried tomatoes, spinach, Parmesan"],
  ["Medaglioni di Filetto al Montepulciano","m","Beef Fillet Medallions","Beef fillet medallions, rich red wine, mushroom and tomato sauce"],
  ["Ravioli ai Funghi Porcini","m","Porcini Ravioli","Porcini ravioli, wild mushrooms, spring onion, truffle oil, watercress"],
  ["Profiteroles al Cioccolato Bianco","d","White Choc Profiteroles","Profiteroles with white chocolate sauce"],
  ["Tiramisù della Casa","d","Christmas Tiramisu","Our homemade Italian tiramisù"],
  ["Budino al Toffee","d","Sticky Toffee Pudding","Sticky toffee pudding"]].map(([n,c,en,d])=>({n,cat:"Christmas",p:0,d,c,en}));
const XMAS_DEALS=[["xmas-adult","Christmas Menu Adult",74.95,"3 courses · mince pie & coffee to finish"],
  ["xmas-child","Christmas Menu Child",34.95,"Children 11 and under · same choices, smaller portions"]].map(([id,n,p,d])=>({id,n,p,d,on:true,days:[],from:"",to:"",sec:"Christmas",
  slots:[{l:"Starter",from:["cat:Christmas#s"],later:false},{l:"Main",from:["cat:Christmas#m"],later:false},{l:"Dessert",from:["cat:Christmas#d"],later:false}],addons:[]}));
const hhmmOk=v=>/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v||""))?String(v):"";
function cleanDeal(x){if(!x||typeof x!=="object")return null;const n=str(x.n,40).replace(/\s+/g," ").trim();if(!n)return null;
  const slots=(Array.isArray(x.slots)?x.slots:[]).slice(0,5).map(s=>({l:str(s&&s.l,30).trim(),from:[...new Set((Array.isArray(s&&s.from)?s.from:[]).map(f=>str(f,70)).filter(f=>/^(cat|item):./.test(f)))].slice(0,80),later:!!(s&&s.later)}));
  return {id:str(x.id,24)||("d"+Date.now().toString(36)),n,p:Math.max(0,Math.min(999,Math.round(+x.p*100)/100||0)),d:str(x.d||"",80),on:x.on!==false,
    days:[...new Set((Array.isArray(x.days)?x.days:[]).map(Number).filter(v=>v>=0&&v<7))],from:hhmmOk(x.from),to:hhmmOk(x.to),slots,sec:str(x.sec,24),
    addons:(Array.isArray(x.addons)?x.addons:[]).slice(0,6).map(a=>({n:str(a&&a.n,40).replace(/\s+/g," ").trim(),p:Math.max(0,Math.min(99,Math.round(+(a&&a.p)*100)/100||0))})).filter(a=>a.n)}}
const dealsNow=()=>menuOv.deals||DEFAULT_DEALS;
const isDeal=n=>!!(ITEMS[n]&&ITEMS[n].deal);
const dealAddonName=(a,D)=>a.n+" ("+D.n+")";
const newLid=()=>"l"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
function dealWhen(D){const ds=(D.days||[]).slice().sort((a,b)=>((a+6)%7)-((b+6)%7));
  const d=!ds.length||ds.length===7?"Every day":ds.length===1?DAY_LONG[ds[0]]:ds.map(i=>DAY_NAMES[i]).join(", ");
  return d+(D.from&&D.to?" "+D.from+"–"+D.to:"")}
function dealOn(D,t){t=t||new Date();if(D.days&&D.days.length&&!D.days.includes(t.getDay()))return false;
  if(D.from&&D.to){const m=t.getHours()*60+t.getMinutes(),mn=v=>{const [h,x]=v.split(":").map(Number);return h*60+x};if(m<mn(D.from)||m>mn(D.to))return false}return true}
// the dishes a choice offers: whole menu sections follow menu edits (new dishes appear, removed ones go)
// "cat:Christmas#s" = only the starters of a manager section (its dishes each have a course)
function dealChoices(s){const out=[];(s.from||[]).forEach(f=>{if(f.startsWith("cat:")){const [k,cr]=f.slice(4).split("#");((MENU.find(m=>m[0]===k)||[0,[]])[1]).forEach(([n])=>{if(!isPizzaAddon(n)&&!isDeal(n)&&(!cr||courseOf(n)===cr))out.push(n)})}
  else{const n=f.slice(5);if(ITEMS[n]&&!ITEMS[n].hidden&&!ITEMS[n].deal)out.push(n)}});return [...new Set(out)]}
const srcCat=f=>f.startsWith("cat:")?f.slice(4).split("#")[0]:(ITEMS[f.slice(5)]||{}).cat;
function applyDeals(){const old=new Set();for(const k in ITEMS)if(ITEMS[k].deal||ITEMS[k].dealAddon){old.add(k);delete ITEMS[k]}
  MENU.forEach(m=>{if(m[0]==="Deals")m[1].length=0;else if(isOwnSec(m[0]))m[1]=m[1].filter(x=>!old.has(x[0]))});
  const tops={};
  dealsNow().forEach(D=>{if(!D.on||!D.n||!D.slots.length||ITEMS[D.n])return;
    const bar=D.slots.every(s=>s.from.every(f=>BAR_CATS.has(srcCat(f))));   // a drinks-only deal goes to the bar
    // a deal can show in one of the manager's own sections (Christmas set menus) instead of the Deals tab
    const k=D.sec&&isOwnSec(D.sec)&&MENU.some(m=>m[0]===D.sec)?D.sec:"Deals",sec=MENU.find(m=>m[0]===k);
    ITEMS[D.n]={n:D.n,p:D.p,d:D.d,cat:k,station:bar?"bar":"kitchen",deal:D};
    if(k!=="Deals"){(tops[k]=tops[k]||[]).push([D.n,D.p,D.d||""]);return}
    (D.addons||[]).forEach(a=>{const an=dealAddonName(a,D);if(!ITEMS[an])ITEMS[an]={n:an,p:a.p,d:"",cat:"Deals",station:bar?"bar":"kitchen",hidden:true,dealAddon:true}});
    if(sec)sec[1].push([D.n,D.p,(D.d?D.d+" · ":"")+dealWhen(D)])});
  for(const k in tops){const m=MENU.find(x=>x[0]===k);m[1]=tops[k].concat(m[1])}}
// a deal still missing a choice that has to be picked before sending (-1 = nothing missing)
const dealMissing=x=>{const D=ITEMS[x.n]&&ITEMS[x.n].deal;if(!D)return -1;return D.slots.findIndex((s,i)=>!(x.dl&&x.dl[i]))};
// a dish picked in a deal can be customised like any other: priced pizza extras, quick options, allergies, a note
function dealCusHtml(D,P,kid,i,pick){const open=P.dcus===i,sum=(kid.note||"").split(", ").filter(t=>t&&t!==D.n).join(", ");
  let h=`<div class="dcus"><button data-dcus="${i}" class="dcusb${open?" on":""}">✏️ ${open?"Close":"Customise"} ${esc(pick)}${sum&&!open?` <small>· ${esc(sum)}</small>`:""}</button>`;
  if(open){const dealGf=(D.addons||[]).some(a=>/gluten/i.test(a.n)),pex=addonsFor(pick).filter(k=>!(dealGf&&/gluten/i.test(k))),exOn=kid.ex||{},o=optsFor(pick),have=new Set(kid.pc||[]);o.opts=(o.opts||[]).filter(t=>t!=="Starter size");
    h+=`<div class="dcusbox">`+exRows(pex,exOn,k=>`data-dkex="${i}" data-v="${esc(k)}"`,k=>`data-dkexn="${i}" data-v="${esc(k)}"`)+
      (o.opts.length?`<div class="pq">${o.opts.map(t=>`<button data-dkq="${i}" data-v="${esc(t)}" class="${have.has(t)?"on":""}">${esc(t)}</button>`).join("")}</div>`:"")+
      (o.alg?`<div class="pq">${ALG_CHIPS.map(t=>`<button data-dkq="${i}" data-v="${esc(t)}" class="alg${have.has(t)?" on":""}">⚠ ${esc(t)}</button>`).join("")}</div>`:"")+
      `<div class="pqrow"><input data-dkn="${i}" data-ac="note" placeholder="Anything else for the ${esc(pick)}?" maxlength="80" value="${esc(kid.px||"")}"></div></div>`}
  return h+`</div>`}
function dealPopHtml(n){const P=ord.pop,L=P.cur,D=ITEMS[n].deal,dl=L&&L.dl||{},dx=L&&L.dx||{},c=cart();
  const rows=D.slots.map((s,i)=>{const ch=dealChoices(s),pick=dl[i];
    const kid=pick&&L?c.find(x=>x.of===L.lid&&x.ds===i):null,have=new Set(kid&&kid.pc||[]);
    const sub=pick&&CHOICES[pick]?`<div class="pq choice dsub"><span>${esc(pick)}?</span>${CHOICES[pick].map(t=>`<button data-dsub="${i}" data-v="${esc(t)}" class="ch${have.has(t)?" on":""}">${esc(t)}</button>`).join("")}</div>`:"";
    const cus=kid?dealCusHtml(D,P,kid,i,pick):"";
    return `<div class="pq choice dslot"><span>${esc(s.l||"Choice "+(i+1))}?</span>${ch.map(t=>{const out=outSet.has(t);return `<button data-dpk="${i}" data-v="${esc(t)}" class="ch${pick===t?" on":""}${out?" dout":""}"${out?" disabled":""}>${esc(t)}${out?" · OUT":""}</button>`}).join("")}${ch.length?"":`<em class="dnone">Nothing on the menu for this choice — check Deals &amp; offers</em>`}</div>`+sub+cus}).join("");
  const ad=(D.addons||[]).length?`<div class="pq mix"><span>Add-ons?</span>${D.addons.map(a=>{const an=dealAddonName(a,D);return `<button data-dad="${esc(an)}" class="mx${dx[an]?" on":""}">${esc(a.n)} <small>+${money(priceOf(an))}</small></button>`}).join("")}</div>`:"";
  return `<div class="mipop deal">${dealOn(D)?"":`<div class="dwarn">⚠ ${esc(D.n)} is for ${esc(dealWhen(D))} — it isn't on right now</div>`}${rows}${ad}
    <div class="pqrow"><input data-pn data-ac="note" placeholder="Anything else for this deal?" maxlength="80" value="${esc(L&&L.px||"")}"><button class="pdone" data-pdone>✓ Done</button></div></div>`}
// a later choice (e.g. the coffee): the waiter adds it from the Deals tab when the table asks, free
function dealLaterRows(){const out=[];dealsNow().forEach(D=>{if(!ITEMS[D.n]||ITEMS[D.n].deal!==D)return;D.slots.forEach((s,i)=>{if(s.later)out.push([D,s,i])})});return out}
function applyMenu(){
  const hide=new Set(menuOv.hide);
  const out=BASE_MENU.map(([cat,list])=>[cat,list.map(([n,p,d])=>[n,menuOv.price[n]!=null?menuOv.price[n]:p,menuOv.desc[n]!=null?menuOv.desc[n]:d])]);
  // the manager's own sections go in after Deals (before Starters), in the order they were made
  const at=out.findIndex(x=>x[0]==="Deals")+1;out.splice(at,0,...(menuOv.secs||[]).map(x=>[x.n,[]]));
  menuOv.add.forEach(a=>{const c=out.find(x=>x[0]===a.cat);if(c&&!c[1].some(x=>x[0]===a.n))c[1].push([a.n,menuOv.price[a.n]!=null?menuOv.price[a.n]:a.p,menuOv.desc[a.n]!=null?menuOv.desc[a.n]:a.d])});
  const ex={};menuOv.add.forEach(a=>{ex[a.n]=a});
  out.forEach(([cat,list])=>list.forEach(([n,p,d])=>{ITEMS[n]=Object.assign({n,p,d,cat,station:BAR_CATS.has(cat)?"bar":"kitchen",hidden:hide.has(n)},ex[n]&&ex[n].c?{c:ex[n].c}:{},ex[n]&&ex[n].en?{en:ex[n].en}:{})}));
  MENU.length=0;out.forEach(([cat,list])=>MENU.push([cat,list.filter(x=>!hide.has(x[0]))]));CATS.length=0;MENU.forEach(m=>CATS.push(m[0]));addHalves();addAliases();applyDeals();addXL();publishWebMenu()}
try{const v=JSON.parse(localStorage.getItem("t57-menu")||"null");menuOv=cleanMenuOv(v||{});applyMenu()}catch(e){}
applyDeals();addXL();
const FLOW=["new","received","preparing","served"];
const ST_LABEL={new:"Sent",received:"Received",preparing:"Preparing",served:"✓ Served"};
const ST_BTN={new:"Mark received",received:"Start preparing",preparing:"Mark served"};
let tickets=[];            // tickets for the shown date
let ticketUnsub=null;
const carts={};           // draft orders per table group (by lead id)
const cartOwner={};       // which party a draft belongs to (so the next party at that table never inherits it)
// unsent items are kept on the tablet too, so an update or restart never loses an order being taken
(()=>{try{if(localStorage.getItem("t57-cartwipe")!=="6"){localStorage.removeItem("t57-carts");localStorage.removeItem("t57-tr-carts");localStorage.setItem("t57-cartwipe","6");return}
  const v=JSON.parse(localStorage.getItem(LK+"carts")||"null");if(!v||v.d!==todayKey()||!(Date.now()-(+v.at||0)<2*3600e3))return;
  for(const k in v.c||{}){const o=v.o&&v.o[k];const list=(v.c[k]||[]).filter(x=>x&&ITEMS[x.n]);if(o&&o!=="free"&&list.length){carts[k]=list;cartOwner[k]=o}}}catch(e){}})();
let cartsJson="";function keepCarts(){try{const c={},o={};for(const k in carts)if(carts[k]&&carts[k].length){c[k]=carts[k];if(cartOwner[k])o[k]=cartOwner[k]}
  const body=JSON.stringify({d:todayKey(),c,o});if(body!==cartsJson){cartsJson=body;const v=JSON.parse(body);v.at=Date.now();localStorage.setItem(LK+"carts",JSON.stringify(v))}}catch(e){}}
setInterval(keepCarts,1500);addEventListener("pagehide",keepCarts);document.addEventListener("visibilitychange",keepCarts);
const partyKey=L=>{const b=state.bookings[L];return b?[b.time,b.walkin?1:0,(b.guests[0]&&b.guests[0].name)||""].join("|"):"free"};
let ord=null;             // {lead, tab, cat, review}
let outSet=new Set();     // out-of-stock item names
