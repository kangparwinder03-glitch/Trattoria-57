// ---- pizza extras: priced Extra meat / veg / fish on every pizza, each with "what?" written underneath ----
// the extra goes on the bill as its own line (Extra Meat (pizza) £2.00) and on the pizza's kitchen note ("+ extra meat: chicken")
const pizzaExtras=n=>{const it=ITEMS[n];if(!it||it.cat!=="Pizza"||isPizzaAddon(it.alias||n))return [];
  return ((MENU.find(m=>m[0]==="Pizza")||[0,[]])[1]).map(x=>x[0]).filter(k=>isPizzaAddon(k)&&ITEMS[k]&&!ITEMS[k].hidden)};
// pasta extras (owner, 28 Nov): priced Extra meat / Extra veg on every pasta (starter-size too), same "which one?" box as pizza
const pastaExtras=n=>{const it=ITEMS[n],b=it&&(it.alias||n);if(!it||isPizzaAddon(b)||!(it.cat==="Pasta"||pastaStarterOf(b)))return [];
  return ((MENU.find(m=>m[0]==="Pasta")||[0,[]])[1]).map(x=>x[0]).filter(k=>isPizzaAddon(k)&&ITEMS[k]&&!ITEMS[k].hidden)};
// sauces (owner, 28 Nov): steaks, meat, chicken and fish list every "Sauce: …" from Sauces & Extras with its price;
// tapping one puts it on the bill as its own line (Sauce: Pepe £3.00) and on the dish's kitchen note ("+ pepe sauce")
const SAUCE_RE=/steak|fracosta|filetto di bue|sirloin|rib ?eye|t-bone|rump/i;
const isSauce=k=>/^Sauce:/i.test(String(k));
const saucesFor=n=>{const it=ITEMS[n];if(!it||it.custom||it.half||isDeal(n))return [];
  if(!(["Meat","Poultry","Fish"].includes(it.cat)||SAUCE_RE.test(n+" "+(it.d||""))))return [];
  return ((MENU.find(m=>m[0]==="Sauces & Extras")||[0,[]])[1]).map(x=>x[0]).filter(k=>isSauce(k)&&ITEMS[k]&&!ITEMS[k].hidden)};
const sauceEn=k=>{const e=KIT_EN[k]||EN_OF[k];return e&&e!==k?String(e).replace(/^Sauce:\s*/i,""):""};
const addonsFor=n=>[...pizzaExtras(n),...pastaExtras(n),...saucesFor(n)];
const exPh=k=>/meat/i.test(k)?"Which meat? e.g. chicken":/fish/i.test(k)?"Which fish? e.g. prawns":/\(pasta\)$/i.test(k)?"Which veg? e.g. mushrooms":"Which veg? e.g. pineapple";
// the priced add-on rows (Extras? / Sauce?) for the pop-up and the deal customiser; btn(k) gives the button's data attributes
function exRows(keys,exOn,btn,inp){const ex=keys.filter(k=>!isSauce(k)),sa=keys.filter(isSauce);
  const b=k=>`<button ${btn(k)} class="mx${k in exOn?" on":""}">${esc(exLabel(k))}${isSauce(k)&&sauceEn(k)?` <i>${esc(sauceEn(k))}</i>`:""} <small>+${money(priceOf(k))}</small></button>`;
  return (sa.length?`<div class="pq mix pex psauce"><span>Sauce?</span>${sa.map(b).join("")}</div>`:"")+
    (ex.length?`<div class="pq mix pex"><span>Extras?</span>${ex.map(b).join("")}</div>`:"")+
    ex.filter(k=>k in exOn&&exAsk(k)).map(k=>`<div class="pqrow pexw"><label>${esc(exLabel(k))}:</label><input ${inp(k)} data-ac="note" placeholder="${exPh(k)}" maxlength="40" value="${esc(exOn[k]||"")}"></div>`).join("")}
const exAsk=k=>/^extra /i.test(k);   // extra meat/veg/fish get a "which one?" box; the gluten free base does not
const exLabel=k=>isSauce(k)?String(k).replace(/^Sauce:\s*/i,""):String(k).replace(/\s*\((pizza|pasta)\)$/i,"").replace(/^Extra Vegetables$/i,"Extra veg").replace(/^Gluten free pizza base$/i,"Gluten free base").replace(/^Extra (\w)/,(m,a)=>"Extra "+a.toLowerCase());
const exText=L=>Object.entries(L.ex||{}).map(([k,d])=>"+ "+exLabel(k).toLowerCase()+(isSauce(k)?" sauce":"")+(String(d||"").trim()?": "+String(d).trim():""));
const exLineNote=(P,k)=>("for "+P.n+(String(P.ex[k]||"").trim()?": "+String(P.ex[k]).trim():"")).slice(0,120);
// quick options that drop down under a dish/drink the moment it's added
// items where the customer has to pick one (shown first in the drop-down; the order can't be sent without it)
// free side (fries, salad, mixed veg or no sides) with the chicken dishes that don't come with rice, the lamb shank and the steaks
const FREE_SIDES=["Fries","Salad","Mixed veg","No sides"];   // "No sides" = customer doesn't want one (no price change)
function freeSide(n){const it=ITEMS[n];if(!it||it.half||it.custom)return false;const t=n+" "+(it.d||"");
  if(/strogonoff|stroganoff/i.test(t))return false;
  return (it.cat==="Poultry"&&!/\brice\b/i.test(it.d||""))||/lamb shank|fracosta|filetto di bue|sirloin|fillet steak|rib ?eye|t-bone|rump/i.test(t)}
const CHOICES=new Proxy({"Mineral Water":["Still","Sparkling"],"Salad":["Mixed","Green","Tomato"],"Liqueur Coffee":["Irish","Baileys","Tia Maria","Amaretto"]},
  {get:(o,k)=>{const v=Reflect.get(o,k);return v!==undefined||typeof k!=="string"?v:(freeSide(k)?FREE_SIDES:undefined)}});
// kids pizza or pasta: choose from every pizza and pasta dish on the menu (follows menu edits)
Object.defineProperty(CHOICES,"Kids Pizza or Pasta",{enumerable:true,get(){const f=k=>(MENU.find(m=>m[0]===k)||[0,[]])[1].map(x=>x[0]);return [...f("Pizza").filter(n=>!isPizzaAddon(n)),...f("Pasta")]}});
const reEsc=t=>String(t).replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
const needsChoice=x=>CHOICES[x.n]&&!CHOICES[x.n].some(c=>(x.pc||[]).includes(c)||new RegExp("(^|[^\\w])"+reEsc(c)+"($|[^\\w])","i").test(x.note||""));
const DONENESS=["Blue","Rare","Medium rare","Medium","Medium well","Well done"];
// every food dish (not desserts) gets Extra cheese + Extra chilli flakes, first in the list
function optsFor(n){const o=optsBase(n),it=ITEMS[n];
  if(pizzaExtras(n).some(k=>/gluten/i.test(k)))o.opts=o.opts.filter(t=>t!=="Gluten free base");   // charged button under Extras instead
  if(it&&!BAR_CATS.has(it.cat)&&courseOf(n)!=="d")o.opts=["Extra cheese","Extra chilli flakes",...o.opts.filter(t=>t!=="Extra cheese"&&t!=="Extra chilli")];
  return o}
function optsBase(n){const it=ITEMS[n];if(!it)return {opts:[],cook:false,alg:false};const c=it.cat;
  if(c==="Hot Drinks")return {opts:["Oat milk","Soya milk","Decaf","Extra shot","Sugar on side","Extra hot"],alg:false};
  if(BAR_CATS.has(c))return {opts:drinkChips(c,n),mix:mixFor(n),alg:false};
  if(/steak|fracosta|filetto di bue|medaglioni di filetto|sirloin|rib ?eye|t-bone|rump/i.test(n+" "+(it.d||"")))return {opts:["No sauce","No tomatoes","No mushrooms"],cook:true,alg:true};   // sauces are priced buttons now (saucesFor)
  if((c==="Pizza"||c==="Garlic Pizzas")&&!isPizzaAddon(n))return {opts:["No onion","No chilli","No mushrooms","No olives","Extra cheese","Extra chilli","Well done","Halal","Gluten free base"],alg:true};
  if((c==="Pasta"&&!isPizzaAddon(n))||c==="Risotto")return {opts:["No onion","No garlic","No chilli","No mushrooms","Extra cheese","Gluten free pasta",...(ITEMS[n+STARTER_SIZE]?["Starter size"]:[])],alg:true};   // Starter size switches the line to the £8.90 starter (pop-up only)
  if(pastaStarterOf(n))return {opts:["No onion","No garlic","No chilli","No mushrooms","Extra cheese","Gluten free pasta"],alg:true};
  if(c==="Meat"||c==="Poultry"||c==="Fish")return {opts:["No sauce","Chips instead","Salad instead","Well done","Halal","No onion"].filter(t=>!freeSide(n)||!/instead/.test(t)),alg:true};
  if(c==="Children")return {opts:["No sauce","Plain","No cheese","Chips on side"],alg:true};
  return {opts:["No onion","No chilli","Halal","Extra hot"],alg:true}}
function popHtml(n){if(isDeal(n))return dealPopHtml(n);const P=ord.pop,L=P.cur,have=new Set(L&&L.pc||[]),o=optsFor(n);
  const chip=(t,cls)=>`<button data-pq="${esc(t)}" class="${cls||""}${have.has(t)||(t==="Starter size"&&L&&pastaStarterOf(L.n))?" on":""}">${cls==="alg"?"⚠ ":""}${esc(t)}</button>`;
  const ch=CHOICES[n];
  const mx=o.mix&&o.mix.length?`<div class="pq mix"><span>Mixer?</span>${o.mix.map(([lab,m])=>`<button data-pmx="${esc(m)}" class="mx${L&&L.mx===m?" on":""}">${esc(lab)} <small>+${money(priceOf(m))}</small></button>`).join("")}</div>`:"";
  const xb=ITEMS[n]&&ITEMS[n].xl||n,xi=ITEMS[xlName(xb)],isXL=!!(L&&ITEMS[L.n]&&ITEMS[L.n].xl);
  const xa=isXL?Math.round((linePrice(L)-priceOf(xb))*100)/100:0;
  const xr=xi&&(XL_ON||isXL)?`<div class="pq choice xlrow"><span>Size?</span><button data-pxl="0" class="ch${isXL?"":" on"}">Regular</button><button data-pxl="1" class="ch${isXL?" on":""}">⬆ Extra large</button>${isXL?`<button data-pxh class="ch${Math.abs(xa-xlHalf(xb))<0.005?" on":""}">+50% <small>${money(xlHalf(xb))}</small></button><label class="xla">or +£<input data-pxa type="number" inputmode="decimal" step="0.10" min="0" max="99" value="${xa.toFixed(2)}"></label>`:""}</div>`:"";
  const exr=exRows(addonsFor(n),L&&L.ex||{},k=>`data-pex="${esc(k)}"`,k=>`data-pexn="${esc(k)}"`);
  return `<div class="mipop">${xr}${mx}${exr}${ch?`<div class="pq choice"><span>${freeSide(n)?"Free side?":"Which one?"}</span>${ch.map(t=>chip(t,"ch")).join("")}</div>`:""}${o.cook?`<div class="pq cook"><span>How cooked?</span>${DONENESS.map(t=>chip(t,"ck")).join("")}</div>`:""}
    <div class="pq">${o.opts.map(t=>chip(t)).join("")}</div>${o.alg?`<div class="pq">${ALG_CHIPS.map(t=>chip(t,"alg")).join("")}</div>`:""}
    <div class="pqrow"><input data-pn data-ac="note" placeholder="Anything else for this one?" maxlength="80" value="${esc(L&&L.px||"")}"><button class="pdone" data-pdone>${L&&L.note?"✓ Done":"No changes"}</button></div></div>`}
function popLine(){const P=ord.pop,c=cart();if(P.cur&&c.includes(P.cur))return P.cur;
  const plain=P.plain;if(!plain||!c.includes(plain))return null;
  let L;if(plain.q>1){plain.q--;L=Object.assign({n:plain.n,q:1,note:""},plain.g?{g:plain.g}:{});c.splice(c.indexOf(plain)+1,0,L)}else L=plain;
  L.pc=L.pc||[];L.px=L.px||"";P.cur=L;return L}
const popNote=L=>(isDeal(L.n)?[Object.keys(L.dl||{}).length?"price only, dishes listed separately":"",L.px.trim()]:[L.dn||"",...exText(L),...L.pc,L.px.trim()]).filter(Boolean).join(", ").slice(0,120);
