// ---- guest profiles: one per phone number (visits, spend, favourites, birthday, allergies, notes) ----
const guestStore=useColl("guests",()=>{if(xKind==="guests")renderGuests()});guestStore.start();
function prof(phone){const k=normPh(phone);return k?guestStore.docs[k]||null:null}
function bkProf(b){const lead=(b.guests&&b.guests[0])||{};return prof(lead.phone)}
function parseBday(v){const m=String(v||"").trim().match(/^(\d{1,2})\s*[\/.\- ]\s*(\d{1,2})$/);if(!m)return "";const d=+m[1],mo=+m[2];if(d<1||d>31||mo<1||mo>12)return "";return String(mo).padStart(2,"0")+"-"+String(d).padStart(2,"0")}
const bdayTxt=b=>b?b.slice(3)+"/"+b.slice(0,2):"";
function daysToBday(b){if(!b)return 999;const t=new Date();t.setHours(0,0,0,0);let d=new Date(t.getFullYear(),+b.slice(0,2)-1,+b.slice(3));if(d<t)d=new Date(t.getFullYear()+1,+b.slice(0,2)-1,+b.slice(3));return Math.round((d-t)/864e5)}
const bdayWhen=n=>n===0?"today 🎉":n===1?"tomorrow":n<7?"in "+n+" days":"in "+n+" days";
async function upsertGuest(phone,patch){const k=normPh(phone);if(!k||readOnly)return;
  const cur=guestStore.docs[k]||{phone,created:Date.now(),visits:0,spend:0,items:{}};
  const nx=Object.assign({},cur,patch,{phone:cur.phone||phone,updated:Date.now()});try{await guestStore.put(k,nx)}catch(e){}}
function recordVisit(bk,B,label){const lead=(bk.guests&&bk.guests[0])||{};if(!normPh(lead.phone))return;
  const P=prof(lead.phone)||{},items=Object.assign({},P.items||{});B.lines.forEach(l=>{items[l.n]=(items[l.n]||0)+l.q});
  const top=Object.entries(items).sort((a,b)=>b[1]-a[1]).slice(0,30);
  upsertGuest(lead.phone,Object.assign({name:lead.name||P.name||"",visits:(P.visits||0)+1,spend:Math.round(((P.spend||0)+B.total)*100)/100,items:Object.fromEntries(top),last:dateKey,lastTable:label},
    bk.email&&!P.email?{email:bk.email}:{},isAlg(bk.notes)&&!P.allergy?{allergy:bk.notes}:{}))}
function favs(P,n){return Object.entries(P.items||{}).sort((a,b)=>b[1]-a[1]).slice(0,n||3).map(x=>x[0])}
function profStrip(b){const P=bkProf(b);if(!P)return "";const d=daysToBday(P.bday),f=favs(P,3);
  const bits=[P.visits?`${P.visits>=3?"⭐ Regular":"↩ Been before"} · ${P.visits} visit${P.visits===1?"":"s"}${P.last?" · last "+shortDate(P.last):""}`:"👤 Known guest",
    f.length?"Usually: "+f.join(", "):"",d<=7?"🎂 Birthday "+bdayWhen(d):""].filter(Boolean);
  return (P.allergy&&!(b.notes||"").includes(P.allergy)?`<div class="ostrip alg"><b>⚠ Allergy on file: ${esc(P.allergy)}</b></div>`:"")+
    `<div class="ostrip prof"><span>${bits.map(esc).join(" · ")}${P.notes?`<i>📝 ${esc(P.notes)}</i>`:""}</span></div>`}
// ================= website takeaway orders (supabase/functions/t57-takeway) =================
// The website's takeaway menu is published from here, so price changes, new dishes and hidden dishes reach it straight away.
// Out-of-stock dishes are read from the stock list by the website itself. No drinks online.
var webMenuSent="",webMenuT=0;
// No drinks online (owner, 30 Nov): food only (one size, no extra large since 18 Dec), half & half, extras, sauces and deals like on the tablets.
function webMenuDoc(){const cats=[],items=[],addons={};
  const enOf=n=>{const b=pastaStarterOf(n);if(b){const e=EN_OF[b]||EN_SHOW[b]||"";return e?e+" (starter size)":""}return EN_OF[n]||EN_SHOW[n]||""};
  const isAd=n=>isPizzaAddon(n)||isPizzaAddon(String(n).replace(/ \(Starter\)$/,""));   // extras are offered on their dish, not on their own
  const food=n=>{const it=ITEMS[n];return !!it&&!BAR_CATS.has(it.cat)&&it.station!=="bar"&&!isAd(n)};
  const ch=n=>{const c=CHOICES[n];return Array.isArray(c)&&c.length?c.filter(food).length||!c.some(x=>ITEMS[x])?c.slice(0,60):null:null};
  const addAd=k=>{if(!addons[k]&&ITEMS[k])addons[k]={p:priceOf(k),kn:kitchenEn(k),tk:tkOk(k),l:exLabel(k),ask:exAsk(k)?exPh(k):"",sauce:isSauce(k)}};
  const dish=(n,p,d,cat)=>{const o={n,en:enOf(n),kn:kitchenEn(n),d:d||"",cat,p,tk:tkOk(n)};const c=ch(n);if(c)o.ch=c;
    const x=XL_ON&&ITEMS[xlName(n)];if(x){o.xl=x.xlr?priceOf(x.n):Math.round((priceOf(n)+xlHalf(n))*100)/100}
    const ex=addonsFor(n);if(ex.length){o.ex=ex;ex.forEach(addAd)}
    const q=optsFor(n),op=(q.opts||[]).filter(t=>t!=="Starter size");if(op.length)o.op=op;if(q.cook)o.ck=1;if(q.alg)o.al=1;   // the same quick options as the tablet's dish pop-up
    return o};
  const setSec=c=>{const o=ownSec(c);return !!(o&&(o.set||o.off))};   // set-menu sections (e.g. Christmas Day) are dine-in only, not on the takeaway menu
  MENU.forEach(([cat,list])=>{if(BAR_CATS.has(cat)||cat==="Deals"||setSec(cat))return;const got=list.filter(([n,p])=>p>0&&!isAd(n));if(!got.length)return;cats.push(cat);
    got.forEach(([n,p,d])=>items.push(dish(n,p,d,cat)))});
  pizzaExtras(halfChoices("Pizza")[0]||"").forEach(addAd);
  const halves={};["Pizza","Garlic Pizzas"].forEach(c=>{const l=halfChoices(c).filter(n=>ITEMS[n]&&!ITEMS[n].hidden);if(l.length>1&&cats.includes(c))halves[c]=l});
  const deals=[];dealsNow().forEach(D=>{if(!D.on||!ITEMS[D.n]||!ITEMS[D.n].deal||(D.sec&&setSec(D.sec)))return;
    const slots=D.slots.map((sl,i)=>({i,l:sl.l||"Choice "+(i+1),ch:dealChoices(sl).filter(food)})).filter(sl=>sl.ch.length);   // drinks (e.g. the coffee) aren't sold online
    if(!slots.length)return;slots.forEach(sl=>sl.ch.forEach(n=>{if(!items.some(x=>x.n===n)&&ITEMS[n])items.push(Object.assign(dish(n,ITEMS[n].p,ITEMS[n].d,ITEMS[n].cat),{only:1}))}));
    deals.push({n:D.n,p:priceOf(D.n),d:D.d||"",when:dealWhen(D),days:D.days||[],from:D.from||"",to:D.to||"",slots,ad:(D.addons||[]).map(a=>({n:dealAddonName(a,D),l:a.n,p:priceOf(dealAddonName(a,D))})),dropped:D.slots.length-slots.length})});
  return {cats,items,addons,halves,deals,done:DONENESS,alg:ALG_CHIPS}}
function publishWebMenu(){clearTimeout(webMenuT);webMenuT=setTimeout(async()=>{if(!db||readOnly||TRAIN||(typeof view!=="undefined"&&view==="guest"))return;
  const m=webMenuDoc(),body=JSON.stringify(m);if(body===webMenuSent||!m.items.length)return;
  try{const sn=await db.doc("settings/webmenu").get();const cur=sn&&sn.exists?sn.data():null;
    if(cur&&(+cur.ver||0)>(APP_VER||0))return;   // a tablet on a newer version looks after it
    if(cur&&JSON.stringify({cats:cur.cats,items:cur.items,addons:cur.addons,halves:cur.halves,deals:cur.deals,done:cur.done,alg:cur.alg})===body){webMenuSent=body;return}
    await db.doc("settings/webmenu").set(Object.assign({ver:APP_VER||0,at:Date.now()},m));webMenuSent=body}catch(e){}},4000)}
// a guest's takeaway history (website orders), newest first
function taHistory(P){const L=Array.isArray(P.taOrders)?P.taOrders:[];if(!P.ta&&!L.length)return "";
  return `<p class="trial">🛍 ${P.ta||L.length} takeaway${(P.ta||L.length)===1?"":"s"} · spent ${money(P.taSpend||0)}${P.lastTa?" · last "+esc(shortDate(P.lastTa)):""}</p>`+
    L.slice(0,15).map(o=>`<div class="gprow"><span><b>${esc(shortDate(o.d||""))} · #${+o.pno||0} · ${money(+o.t||0)}</b><small>${o.pay==="cash"?"Cash on collection":"Paid by card"}${o.pat?" · for "+esc(o.pat):""} · ${esc(o.list||"")}</small></span></div>`).join("")}
// ⭐ Manager → 🌐 Website takeaway orders: switch on/off, how to pay, how many per collection time
var webCfgDoc={},webCfgUnsub=null;
function webCfg(){const c=webCfgDoc||{};return {on:c.on!==false,card:c.card!==false,cash:c.cash!==false,perSlot:Math.max(1,Math.min(30,+c.perSlot||4)),cap:Math.max(20,Math.min(1000,+c.cap||100)),lead:Math.max(15,Math.min(180,+c.lead||30)),at:wMin(c.at,990),last:Math.max(wMin(c.at,990),wMin(c.last,1260)),fromMin:wFrom(c.from),msg:str(c.msg,160)}}
// what time of day online orders open, saved as "HH:MM" (owner, 13 Dec: any time, so 00:00 unless changed here)
function wFrom(v){const m=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(v||"");return m?+m[1]*60+ +m[2]:0}
// first and last collection time every day, minutes after midnight (4:30pm and 9pm unless changed here)
function wMin(v,d){const n=Math.round(+v);return v!==undefined&&v!==null&&v!==""&&isFinite(n)?Math.max(600,Math.min(1425,n)):d}
function wClock(m){let h=Math.floor(m/60);const mi=m%60,ap=h>=12?"pm":"am";h=h%12||12;return h+(mi?":"+String(mi).padStart(2,"0"):"")+ap}
function openWebOrders(){if(webCfgUnsub){try{webCfgUnsub()}catch(_){}webCfgUnsub=null}
  if(db)webCfgUnsub=db.doc("settings/takeaway").onSnapshot(sn=>{webCfgDoc=sn&&sn.exists?sn.data()||{}:{};renderWebOrders()},()=>{});
  openX("web","🌐 Website takeaway orders","Collection orders from the website arrive here like any takeaway",e=>{
  const t=e.target.closest("[data-wt]");if(t){const k=t.dataset.wt,c=webCfg();saveWebCfg({[k]:!c[k]});return}
  const n=e.target.closest("[data-wn]");if(n){const [k,d]=n.dataset.wn.split(":"),c=webCfg(),step={perSlot:1,cap:10,lead:15,at:15,last:15,fromMin:30}[k];saveWebCfg({[k]:c[k]+(+d)*step});return}
  if(e.target.closest("[data-wmsg]")){saveWebCfg({msg:($("wMsg")||{}).value||""});toast("Saved");return}});renderWebOrders()}
async function saveWebCfg(patch){if(readOnly){toast("View only");return}const c=Object.assign(webCfg(),patch);
  c.perSlot=Math.max(1,Math.min(30,c.perSlot));c.cap=Math.max(20,Math.min(1000,c.cap));c.lead=Math.max(15,Math.min(180,c.lead));c.at=wMin(c.at,990);c.last=Math.max(c.at,wMin(c.last,1260));c.fromMin=Math.max(0,Math.min(c.last,Math.round(+c.fromMin)||0));c.from=String(Math.floor(c.fromMin/60)).padStart(2,"0")+":"+String(c.fromMin%60).padStart(2,"0");delete c.fromMin;
  if(!db){toast("Not connected — try again");return}try{await db.doc("settings/takeaway").set(c);webCfgDoc=c}catch(e){toast("Couldn't save — try again");return}renderWebOrders()}
function renderWebOrders(){if(xKind!=="web")return;const c=webCfg();
  const tog=(k,on,off)=>`<button class="gprow gbtn" data-wt="${k}"><span><b>${c[k]?on:off}</b><small>Tap to ${c[k]?"switch off":"switch on"}</small></span><span class="chev">${c[k]?"✅":"⛔"}</span></button>`;
  const num=(k,label,fmt)=>`<div class="gprow"><span><b>${label}</b><small>${fmt(c[k])}</small></span><span style="display:flex;gap:6px"><button class="btn sec" data-wn="${k}:-1">−</button><button class="btn sec" data-wn="${k}:1">+</button></span></div>`;
  const today=tickets.filter(t=>t.web&&t.station!=="bar"||t.web&&!tickets.some(x=>x.web&&x.pno===t.pno&&x.station!=="bar")).sort((a,b)=>(a.pat||"99").localeCompare(b.pat||"99"));
  $("xBody").innerHTML=tog("on","🌐 Taking online orders","⛔ Online orders are OFF")+tog("card","💳 Card, Apple Pay & Google Pay","💳 Card payment is off")+tog("cash","💷 Cash on collection (text code check)","💷 Cash on collection is off")+
    num("fromMin","Take online orders from",v=>v?wClock(v)+" every day (the website shows the menu before then)":"Any time, day or night")+num("perSlot","Orders per 15-minute collection time",v=>v+" order"+(v===1?"":"s"))+num("at","First collection time",v=>wClock(v)+" every day")+num("last","Last collection time",v=>wClock(v)+" (never after closing)")+num("lead","Earliest collection",v=>v+" minutes after ordering")+num("cap","Biggest card order",v=>"£"+v)+
    `<div class="fld" style="margin:10px 0"><label for="wMsg">Message on the website when orders are off</label><div class="pqrow"><input id="wMsg" maxlength="160" value="${esc(c.msg)}" placeholder="We're not taking online orders right now. Please call us."><button class="pdone" data-wmsg>Save</button></div></div>`+
    `<div class="gl-title" style="margin-top:14px"><span>Today's website orders</span><em>${today.length}</em></div>`+
    (today.map(t=>{const all=tickets.filter(x=>x.web&&x.pno===t.pno);return `<div class="gprow"><span><b>#${t.pno} · ${esc(t.pname||"")}${t.pat?" · ⏰ "+esc(t.pat):""}</b><small>${t.dlv?"🛵 Delivery to "+esc(t.dlv)+" · paid by card":t.paid?"Paid by card":"Cash on collection"} · ${money(billOf(all).total)} · ${esc(t.pphone||"")}${t.collected?(t.dlv?" · delivered":" · collected"):""}</small></span></div>`}).join("")||`<p class="trial">No website orders yet today.</p>`)+
    `<p class="trial">Customers' names, phone numbers and past orders are saved under 👤 Guest profiles.</p>`;
  $("xFoot").innerHTML=`<button class="btn pri" data-xdone>Done</button>`}
