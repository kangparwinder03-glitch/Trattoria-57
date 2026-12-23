// ---- menu edits (manager): price changes, new items, removed items — stored once, synced to every device ----
const BASE_MENU=JSON.parse(JSON.stringify(MENU));
let menuOv={price:{},desc:{},hide:[],add:[],xl:{}};
// extra large: per dish, either a fixed extra ("2" = +£2.00) or a percentage ("15%")
function xlRule(v){const t=String(v==null?"":v).replace(/[£\s+]/g,"");if(!t)return null;const pc=/%$/.test(t),x=Math.round(parseFloat(t)*100)/100;
  if(!isFinite(x)||x<=0||(pc?x>200:x>999))return null;return pc?x+"%":x.toFixed(2)}
function xlAdd(p,r){return /%$/.test(r)?Math.round(p*parseFloat(r))/100:+r}
const xlName=n=>n+" (XL)";
// Trattoria 57 only does one size: extra large is switched off everywhere (till, tablet, website, app).
// The XL items stay registered so an old order that already has an "(XL)" line still prices and prints.
const XL_ON=false;
function addXL(){for(const k in ITEMS)if(ITEMS[k].xl)delete ITEMS[k];
  // every food dish can go extra large; the waiter types the extra (or it uses the manager's preset for that dish)
  for(const n of Object.keys(ITEMS)){const b=ITEMS[n];if(!b||b.half||b.alias||b.xl||b.custom||b.deal||b.dealAddon||BAR_CATS.has(b.cat)||pastaStarterOf(n))continue;const r=(menuOv.xl||{})[n]||"";
    ITEMS[xlName(n)]=Object.assign({},b,{n:xlName(n),p:Math.round((b.p+(r?xlAdd(b.p,r):0))*100)/100,hidden:true,xl:n,xlr:r})}}
const XL_DEFAULT=2;
const xlHalf=b=>Math.round(priceOf(b)*50)/100;   // +50% of the dish
// a line's price: extra large lines carry the extra the waiter typed (xa)
// custom requests: typed by the waiter, own price; registered as hidden items so the rest of the app treats them like dishes
function regCustom(n,p,st,cat){if(!n||(ITEMS[n]&&!ITEMS[n].custom))return;ITEMS[n]={n,p:Math.max(0,+p||0),d:"Custom request",cat:cat||(st==="bar"?"Soft Drinks":"Starters"),station:st==="bar"?"bar":"kitchen",hidden:true,custom:true}}
let custLog=[];try{custLog=JSON.parse(localStorage.getItem("t57-custom")||"[]").filter(x=>x&&x.n).slice(0,200);custLog.forEach(x=>regCustom(x.n,x.p,x.st,x.cat))}catch(e){custLog=[]}
function logCustom(n,p,st,cat){custLog=[{n,p,st,cat},...custLog.filter(x=>x.n.toLowerCase()!==n.toLowerCase())].slice(0,200);try{localStorage.setItem("t57-custom",JSON.stringify(custLog))}catch(e){}}
// predictive text for custom requests: whole menu names, past requests, then single-word completion
const CU_EXTRA=["no cheese","extra cheese","no chilli","extra chilli flakes","no tomato","no sauce","no butter","no salt","no onion","no garlic","no mushrooms","gluten free","dairy free","sauce on the side","well done","extra","without","half portion","small portion","large portion","plain pasta with butter","plain pasta with tomato sauce","chips","side salad","mixed vegetables","garlic bread","birthday dessert with candle","bread and butter","olive oil","balsamic","ketchup","mayonnaise","mustard","cream","ice","lemon"];
function cuSuggest(t){const q=t.toLowerCase().trim();if(!q)return [];
  const names=[...custLog.map(x=>x.n),...MENU.flatMap(c=>c[1].map(x=>x[0])),...Object.values(EN_OF),...CU_EXTRA];
  const seen=new Set(),out=[],push=x=>{const k=x.toLowerCase();if(!seen.has(k)&&k!==q){seen.add(k);out.push(x)}};
  names.filter(n=>n.toLowerCase().startsWith(q)).forEach(push);
  names.filter(n=>n.toLowerCase().split(/[\s']+/).some(w=>w.startsWith(q))).forEach(push);
  names.filter(n=>q.length>2&&n.toLowerCase().includes(q)).forEach(push);
  // finish the last word you're typing (e.g. "margherita no chee" → "margherita no cheese")
  const tail=[];const ws=t.split(/(\s+)/);   // the last 1–3 words you're typing, e.g. "no chee"
  for(let k=1;k<=3;k++){const cut=ws.length-(2*k-1);if(cut<=0)break;tail.push([ws.slice(0,cut).join(""),ws.slice(cut).join("")])}
  const fix=(typed,word)=>/^[a-z]/.test(typed)?word.toLowerCase():word;
  for(const [pre,tl] of tail.reverse()){const l=tl.toLowerCase();
    names.filter(n=>n.length>l.length&&n.toLowerCase().startsWith(l)).sort((x,y)=>x.length-y.length).slice(0,3).forEach(n=>push(pre+fix(tl,n)))}
  const m=t.match(/^(.*?)(\S+)$/);if(m&&m[1]){const w=m[2].toLowerCase(),words=new Set(names.flatMap(n=>n.split(/\s+/)));
    [...words].filter(x=>x.length>w.length&&x.toLowerCase().startsWith(w)).sort((x,y)=>x.length-y.length).slice(0,3).forEach(x=>push(m[1]+fix(m[2],x)))}
  return out.slice(0,6)}
function cuChips(t){const q=t.trim();return cuSuggest(t).map(x=>{const i=x.toLowerCase().indexOf(q.toLowerCase());return `<button data-cus="${esc(x)}">${i>=0&&q?esc(x.slice(0,i))+"<b>"+esc(x.slice(i,i+q.length))+"</b>"+esc(x.slice(i+q.length)):esc(x)}</button>`}).join("")}
// ── predictive typing: the rest of the best guess shows faded inside the box; tap ✓ (or Enter) to take it ──
let noteLog=[];try{noteLog=JSON.parse(localStorage.getItem("t57-notes")||"[]").slice(0,300)}catch(e){}
function learnNote(t){String(t||"").split(/,\s*/).map(x=>x.trim()).filter(x=>x.length>2&&x.length<60).forEach(x=>{noteLog=[x,...noteLog.filter(y=>y.toLowerCase()!==x.toLowerCase())].slice(0,300)});try{localStorage.setItem("t57-notes",JSON.stringify(noteLog))}catch(e){}}
function notePhrases(){const o=new Set([...noteLog,...(typeof ALG_CHIPS!=="undefined"?ALG_CHIPS:[]),...(typeof PREP_CHIPS!=="undefined"?PREP_CHIPS:[]),...CU_EXTRA,
  "no onions","no garlic","no chilli","no mushrooms","no olives","no tomatoes","no peppers","no sauce","no butter","no salt","no pepper","nut allergy","gluten allergy","dairy allergy","shellfish allergy","egg allergy","coeliac","vegetarian","vegan","halal","medium rare","medium","medium well","well done","rare","bring with mains","bring with starters","bring first","kids first","birthday","anniversary","cut into slices","cut in half","extra crispy","sauce on the side","dressing on the side","extra chilli flakes","extra cheese","extra sauce","small portion"]);return [...o]}
function lev(a,b,max){if(Math.abs(a.length-b.length)>max)return max+1;let prev=[...Array(b.length+1).keys()];
  for(let i=1;i<=a.length;i++){const cur=[i];let best=i;for(let j=1;j<=b.length;j++){cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));if(cur[j]<best)best=cur[j]}if(best>max)return max+1;prev=cur}return prev[b.length]}
const acNorm=t=>t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"");
function acDict(){const src=[...notePhrases(),...MENU.flatMap(c=>c[1].flatMap(x=>[x[0],x[2]||""])),...Object.values(EN_OF),...custLog.map(x=>x.n)];
  const d=new Map();src.forEach(p=>String(p).split(/[\s,·&()\/]+/).forEach(w=>{const k=acNorm(w).replace(/[^a-z']/g,"");if(k.length>=2&&!d.has(k))d.set(k,w.replace(/[^A-Za-zÀ-ÿ']/g,""))}));return d}
// autocorrect the word you just finished (after space or comma): "chese " → "cheese "
function acFix(inp){const v=inp.value,m=v.match(/^(.*?)([A-Za-zÀ-ÿ']{3,})([\s,]+)$/);if(!m||inp.selectionStart!==v.length)return;
  const w=acNorm(m[2]),d=acDict();if(d.has(w))return;const max=w.length>=6?2:1;let best=null,bd=max+1;
  for(const [k,orig] of d){if(k.length<3)continue;const x=lev(w,k,max);if(x<bd||(x===bd&&best&&k.length===w.length&&best.length!==w.length)){bd=x;best=k}}
  if(best&&bd<=max){const fixed=/^[A-Z]/.test(m[2])?best[0].toUpperCase()+best.slice(1):best;inp.value=m[1]+fixed+m[3];try{inp.setSelectionRange(inp.value.length,inp.value.length)}catch(e){}inp._fixed=m[2]+"→"+fixed}}
function menuMatch(q){q=acNorm(q.trim());if(!q)return [];const rows=MENU.flatMap(([k,l])=>l.filter(x=>!setDish(x[0])).map(x=>[x[0],x[1],k+(x[2]?" · "+x[2]:"")]));
  const txt=r=>acNorm(r[0]+" "+r[2]+" "+(EN_OF[r[0]]||""));let hit=rows.filter(r=>txt(r).includes(q));if(hit.length)return hit;
  // nothing exact: forgive typos word by word ("margarita" → Margherita, "lasagne" → Lasagna)
  const qw=q.split(/\s+/).filter(Boolean);return rows.filter(r=>{const ws=txt(r).split(/[\s,·&()\/']+/).filter(Boolean);
    return qw.every(a=>ws.some(b=>b.startsWith(a)||lev(a,b.slice(0,Math.max(a.length,b.length)),a.length>=6?2:1)<=(a.length>=6?2:1)||(a.length>=4&&lev(a,b.slice(0,a.length),1)<=1)))})}
function acBest(v,kind){if(!v||/\s$/.test(v)&&kind!=="note")return "";
  if(kind==="search"){const lv=acNorm(v),names=[...MENU.flatMap(c=>c[1].map(x=>x[0])),...Object.values(EN_OF)];
    const h=names.filter(n=>acNorm(n).startsWith(lv)&&n.length>v.length).sort((a,b)=>a.length-b.length)[0]||names.map(n=>n.split(/\s+/)).flat().filter(w=>acNorm(w).startsWith(acNorm(v.split(/\s+/).pop()))&&w.length>v.split(/\s+/).pop().length).sort((a,b)=>a.length-b.length).map(w=>v.replace(/\S+$/,"")+w)[0];
    return h&&acNorm(h).startsWith(lv)?v+h.slice(v.length):""}
  if(kind==="custom"){const lv=v.toLowerCase();return cuSuggest(v).find(x=>x.toLowerCase().startsWith(lv)&&x.length>v.length)||""}
  const m=v.match(/^(.*,\s*)?([^,]*)$/),pre=m[1]||"",seg=m[2];if(seg.trim().length<2)return "";const ls=seg.toLowerCase();
  const all=notePhrases(),hit=all.filter(x=>x.toLowerCase().startsWith(ls)&&x.length>seg.length).sort((a,b)=>(noteLog.includes(b)-noteLog.includes(a))||a.length-b.length)[0];
  if(hit)return pre+seg+hit.slice(seg.length);
  const w=seg.match(/^(.*?)(\S+)$/);if(w&&w[2].length>=2){const lw=w[2].toLowerCase(),words=[...new Set(all.flatMap(x=>x.split(/\s+/)))].filter(x=>x.length>lw.length&&x.toLowerCase().startsWith(lw)).sort((a,b)=>a.length-b.length);
    if(words[0])return pre+w[1]+w[2]+words[0].slice(w[2].length)}
  return ""}
let acG=null,acB=null,acCur=null;
function acEls(){if(acG)return;acG=document.createElement("div");acG.className="acg";document.body.appendChild(acG);
  acB=document.createElement("button");acB.type="button";acB.className="acok";acB.textContent="✓";document.body.appendChild(acB);
  acB.addEventListener("pointerdown",e=>{e.preventDefault();e.stopPropagation();if(acCur)acTake(acCur)});acB.addEventListener("click",e=>{e.preventDefault();e.stopPropagation()})}
function acShow(inp){acEls();const v=inp.value,full=acBest(v,inp.dataset.ac);acCur=inp;
  inp._ac=full&&full.toLowerCase().startsWith(v.toLowerCase())&&full.length>v.length?full:"";
  if(!inp._ac||inp.selectionStart!==v.length||inp.scrollWidth>inp.clientWidth+2){acG.style.display="none";acB.style.display=inp._ac&&inp.selectionStart===v.length?"block":"none";if(inp._ac)acPos(inp,true);return}
  const cs=getComputedStyle(inp);["fontSize","fontFamily","fontWeight","letterSpacing","paddingLeft","paddingRight","lineHeight"].forEach(k=>acG.style[k]=cs[k]);
  acG.innerHTML=`<span style="visibility:hidden">${esc(v)}</span>${esc(inp._ac.slice(v.length))}`;acG.style.display="flex";acB.style.display="block";acPos(inp)}
function acPos(inp,onlyBtn){const r=inp.getBoundingClientRect(),cs=getComputedStyle(inp),bl=parseFloat(cs.borderLeftWidth)||0;
  if(!onlyBtn)Object.assign(acG.style,{left:(r.left+bl)+"px",top:r.top+"px",width:(r.width-bl-40)+"px",height:r.height+"px"});
  Object.assign(acB.style,{left:(r.right-36)+"px",top:(r.top+r.height/2-15)+"px"})}
function acTake(inp){if(!inp._ac)return;inp.value=inp._ac+(inp.dataset.ac==="note"?"":"");inp._ac="";
  inp.dispatchEvent(new Event("input",{bubbles:true}));inp.dispatchEvent(new Event("change",{bubbles:true}));try{inp.focus();inp.setSelectionRange(inp.value.length,inp.value.length)}catch(e){}
  if(inp.id==="cuN"){const it=ITEMS[inp.value];if(it&&!it.hidden&&$("cuP")){$("cuP").value=priceOf(inp.value).toFixed(2);if(ord)ord.cu=Object.assign(ord.cu||{},{p:$("cuP").value})}}acShow(inp)}
function acHide(){if(acG){acG.style.display="none";acB.style.display="none"}acCur=null}
document.addEventListener("scroll",()=>{if(acCur&&document.activeElement===acCur)acShow(acCur);else acHide()},true);window.addEventListener("resize",()=>{if(acCur)acShow(acCur)});
document.addEventListener("input",e=>{const t=e.target;if(t&&t.matches&&t.matches("input[data-ac]")){if(!(e.inputType||"").startsWith("delete"))acFix(t);acShow(t)}},true);
document.addEventListener("focusin",e=>{const t=e.target;if(t&&t.matches&&t.matches("input[data-ac]")&&t.value)acShow(t)});
document.addEventListener("focusout",e=>{const t=e.target;if(t&&t.matches&&t.matches("input[data-ac]"))setTimeout(()=>{if(acCur===t&&document.activeElement!==t)acHide()},150)});
document.addEventListener("keydown",e=>{const t=e.target;if(t&&t.matches&&t.matches("input[data-ac]")&&t._ac&&(e.key==="Tab"||e.key==="Enter"||e.key==="ArrowRight"&&t.selectionStart===t.value.length)){e.preventDefault();acTake(t)}},true);
function linePrice(x){if(x.cp!=null&&isFinite(+x.cp))return Math.round(+x.cp*100)/100;const it=ITEMS[x.n];if(it&&it.xl&&x.xa!=null&&isFinite(+x.xa))return Math.round((priceOf(it.xl)+(+x.xa))*100)/100;return priceOf(x.n)}
function cleanMenuOv(d){d=d&&typeof d==="object"?d:{};const o={price:{},desc:{},hide:[],add:[],xl:{}};
  if(d.xl&&typeof d.xl==="object")for(const k in d.xl){const r=xlRule(d.xl[k]);if(r)o.xl[enName(str(k,60))]=r}
  if(d.price&&typeof d.price==="object")for(const k in d.price){const v=Math.round(+d.price[k]*100)/100;if(isFinite(v)&&v>=0&&v<1000)o.price[enName(str(k,60))]=v}
  if(d.desc&&typeof d.desc==="object")for(const k in d.desc)o.desc[enName(str(k,60))]=str(d.desc[k],80);
  if(Array.isArray(d.hide))o.hide=d.hide.map(x=>enName(str(x,60))).filter(Boolean).slice(0,500);
  if(Array.isArray(d.deals))o.deals=d.deals.slice(0,30).map(cleanDeal).filter(Boolean);
  // the manager's own food sections (e.g. Christmas): {n, set: only sold inside a set menu, off: hidden from the tablets}
  const seed=!Array.isArray(d.secs);   // never had sections: the Christmas Day 2026 menu goes in once (owner's request, 1 Dec 2026)
  o.secs=[];(seed?XMAS_SECS:d.secs).forEach(x=>{const n=str(x&&x.n,24).replace(/\s+/g," ").trim();if(n&&!BASE_MENU.some(c=>c[0].toLowerCase()===n.toLowerCase())&&!o.secs.some(y=>y.n.toLowerCase()===n.toLowerCase())&&o.secs.length<12)o.secs.push({n,set:!!x.set,off:!!x.off})});
  const isSec=k=>BASE_MENU.some(c=>c[0]===k)||o.secs.some(y=>y.n===k),own=k=>o.secs.some(y=>y.n===k);
  const add=Array.isArray(d.add)?d.add.slice():[];if(seed)XMAS_DISHES.forEach(a=>{if(!add.some(x=>x&&x.n===a.n))add.push(a)});
  o.add=add.filter(a=>a&&a.n&&a.cat!=="Deals"&&isSec(a.cat)).map(a=>Object.assign({n:str(a.n,60).trim(),cat:a.cat,p:Math.max(0,Math.min(999,Math.round(+a.p*100)/100||0)),d:str(a.d||"",80)},
    own(a.cat)&&["s","m","d"].includes(a.c)?{c:a.c}:{},str(a.en,40).trim()?{en:str(a.en,40).trim()}:{})).slice(0,300);
  if(seed){const ds=o.deals||DEFAULT_DEALS.map(cleanDeal);XMAS_DEALS.forEach(D=>{if(!ds.some(x=>x.n===D.n))ds.push(cleanDeal(D))});o.deals=ds}
  if(o.deals)o.deals.forEach(D=>{if(D.sec&&!own(D.sec))delete D.sec});
  return o}
// ================= deals & offers (⭐ Manager → 🏷 Deals & offers) =================
// a deal is one priced line (e.g. Monday Special £19.90) with 1–5 choices underneath (starter, pizza or pasta, coffee…).
// staff pick one dish per choice; each picked dish goes to the kitchen/bar as its own £0.00 line, so starters print under
// STARTERS, mains under MAINS and the coffee goes to the bar. Priced add-ons (gluten free +£2) are their own lines on the bill.
const DAY_NAMES=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],DAY_LONG=["Sundays","Mondays","Tuesdays","Wednesdays","Thursdays","Fridays","Saturdays"];
const DEAL_COFFEES=["Espresso","Latte","Flat White","Cappuccino","White Coffee","Americano","Black Coffee"];
// used until a manager saves their own list in Deals & offers
const DEFAULT_DEALS=[
  {id:"monday",n:"Monday Special",p:19.90,d:"Any starter, pizza or pasta and a coffee",on:true,days:[1],from:"16:30",to:"21:00",
   slots:[{l:"Starter",from:["cat:Starters"],later:false},{l:"Pizza or pasta",from:["cat:Pizza","cat:Pasta"],later:false},{l:"Coffee",from:DEAL_COFFEES.map(n=>"item:"+n),later:false}],
   addons:[{n:"Gluten free pizza or pasta",p:2}]},
  {id:"mondaykids",n:"Kids Monday Special",p:8.90,d:"Any small meal and ice cream",on:true,days:[1],from:"16:30",to:"21:00",
   slots:[{l:"Meal",from:["cat:Children"],later:false}],addons:[]}];
