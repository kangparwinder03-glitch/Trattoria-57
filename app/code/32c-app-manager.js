// ---------- 📱 App manager (⭐ Manager → App manager) ----------
// What the customer app shows, changed here and live in the app straight away (it reads settings/app through the
// order service with the menu): the home banner, the takeaway offer wording, which home sections show and in what
// order, the festive look, the restaurant's story and reviews. Prices, dishes and deals stay in their own editors
// (linked from here), and the takeaway and loyalty % stay in Settings. "Send a notification" reaches every app.
const APP_SECTIONS=[["banner","Banner"],["offer","Takeaway offer"],["specials","Deals & specials"],["card","Loyalty card"],["book","Book a table"],["story","Our story"],["reviews","Reviews"],["find","Find us & hours"]];
const APP_LINKS=[["","No button"],["/menu","Menu"],["/book","Book a table"],["/orders","My 57 (loyalty card)"],["tel","Call us"]];
let appDoc=null,appUnsub=null;
function cleanApp(v){v=v&&typeof v==="object"?v:{};const sec=Array.isArray(v.order)?v.order.filter(k=>APP_SECTIONS.some(x=>x[0]===k)):[];
  APP_SECTIONS.forEach(([k])=>{if(!sec.includes(k))sec.push(k)});
  const bd=x=>typeof x==="string"&&/^\d{4}-\d\d-\d\d$/.test(x)?x:"";
  return {banner:{from:bd(v.banner&&v.banner.from),until:bd(v.banner&&v.banner.until),on:!!(v.banner&&v.banner.on),title:str(v.banner&&v.banner.title,60),text:str(v.banner&&v.banner.text,200),btn:str(v.banner&&v.banner.btn,30),link:APP_LINKS.some(x=>x[0]===(v.banner&&v.banner.link))?v.banner.link:""},
    offerTitle:str(v.offerTitle,60),offerText:str(v.offerText,200),festive:["auto","on","valentine","off"].includes(v.festive)?v.festive:"auto",
    order:sec,hide:Array.isArray(v.hide)?v.hide.filter(k=>APP_SECTIONS.some(x=>x[0]===k)):[],
    story:str(v.story,1200),devEmail:str(v.devEmail,80),del:cleanDel(v.del),feat:{collect:!(v.feat&&v.feat.collect===false),pre:!(v.feat&&v.feat.pre===false)},reviews:(Array.isArray(v.reviews)?v.reviews:[]).slice(0,8).map(r=>({t:str(r&&r.t,300),who:str(r&&r.who,40)})),
    pts:cleanPts(v.pts),updatedAt:+v.updatedAt||0}}
// 🛵 Delivery (App manager): the order service reads these from settings/app "del". Card only, no takeaway discount.
function cleanDel(d){d=d&&typeof d==="object"?d:{};const n=(v,lo,hi,def)=>{const x=+v;return v===""||v==null||!isFinite(x)?def:Math.max(lo,Math.min(hi,x))};
  let bands=(Array.isArray(d.bands)?d.bands:[]).slice(0,6).map(b=>({mi:Math.round(n(b&&b.mi,0,30,0)*10)/10,fee:Math.round(n(b&&b.fee,0,50,0)*100)/100})).filter(b=>b.mi>0).sort((a,b)=>a.mi-b.mi);
  if(!bands.length)bands=[{mi:2,fee:2},{mi:4,fee:3},{mi:6,fee:4}];
  return {on:d.on===true,bands,min:n(d.min,0,200,15),free:n(d.free,0,500,0),lead:Math.round(n(d.lead,20,180,45)),perSlot:Math.round(n(d.perSlot,1,30,3))}}
function openAppMgr(){if(appUnsub){try{appUnsub()}catch(_){}appUnsub=null}
  if(db)appUnsub=db.doc("settings/app").onSnapshot(sn=>{if(sn.metadata.hasPendingWrites)return;appDoc=cleanApp(sn.exists?sn.data():{});renderAppMgr()},()=>{});
  appDoc=appDoc||cleanApp({});
  openX("app","📱 App manager","What the customer app shows. Saved changes are live in the app straight away",e=>{
    const g=e.target.closest("[data-ago]");if(g){const k=g.dataset.ago;closeX();({menu:openMenuEd,deals:openDealsEd,tk:()=>settingsAt("sTk"),loy:()=>settingsAt("sLoy"),promo:openPromoMgr,pts:openPtsMgr})[k]();return}
    const mv=e.target.closest("[data-amv]");if(mv){const [k,d]=mv.dataset.amv.split(":");const o=appForm().order,i=o.indexOf(k),j=i+(+d);if(j<0||j>=o.length)return;[o[i],o[j]]=[o[j],o[i]];saveApp({order:o});return}
    const hd=e.target.closest("[data-ahide]");if(hd){const k=hd.dataset.ahide,h=new Set(appForm().hide);h.has(k)?h.delete(k):h.add(k);saveApp({hide:[...h]});return}
    const fv=e.target.closest("[data-afest]");if(fv){saveApp({festive:fv.dataset.afest});return}
    if(e.target.closest("[data-adbadd]")){const f=appForm();if(f.del.bands.length<6){const l=f.del.bands[f.del.bands.length-1];f.del.bands.push({mi:Math.min(30,(l?l.mi:0)+2),fee:(l?l.fee:2)+1})}appDoc=f;renderAppMgr();return}
    const db_=e.target.closest("[data-adbdel]");if(db_){const f=appForm();if(f.del.bands.length>1)f.del.bands.splice(+db_.dataset.adbdel,1);appDoc=f;renderAppMgr();return}
    if(e.target.closest("[data-arevadd]")){const f=appForm();f.reviews.push({t:"",who:""});appDoc=f;renderAppMgr();return}
    const rd=e.target.closest("[data-arevdel]");if(rd){const f=appForm();f.reviews.splice(+rd.dataset.arevdel,1);saveApp(f);return}
    if(e.target.closest("[data-asave]")){saveApp(appForm());return}
    if(e.target.closest("[data-apush]")){sendAppPush();return}
    if(e.target.closest("[data-areq]")){sendAppReq();return}
    if(e.target.closest("[data-aphoto]")){$("aReqF").click();return}
  });renderAppMgr()}
// the form as typed now (unsaved text included)
function appForm(){const f=cleanApp(appDoc);const v=id=>($(id)||{}).value;
  if($("aBanOn")){f.banner={from:v("aBanF")||"",until:v("aBanU")||"",on:$("aBanOn").checked,title:str(v("aBanT")||"",60),text:str(v("aBanX")||"",200),btn:str(v("aBanB")||"",30),link:v("aBanL")||""};
    f.devEmail=str((v("aDev")||"").trim(),80);f.offerTitle=str(v("aOffT")||"",60);f.offerText=str(v("aOffX")||"",200);f.story=str(v("aStory")||"",1200);
    f.reviews=[...document.querySelectorAll("[data-arev]")].map(r=>({t:str(r.querySelector("textarea").value,300),who:str(r.querySelector("input").value,40)}))}
  if($("aFeatCol"))f.feat={collect:$("aFeatCol").checked,pre:$("aFeatPre")?$("aFeatPre").checked:(f.feat||{}).pre!==false};
  if($("aPtsOn"))f.pts=Object.assign({},f.pts,{on:$("aPtsOn").checked});
  if($("aDelOn"))f.del=cleanDel({on:$("aDelOn").checked,min:v("aDelMin"),free:v("aDelFree"),lead:v("aDelLead"),perSlot:v("aDelSlot"),
    bands:[...document.querySelectorAll("[data-adb]")].map(r=>({mi:r.querySelector("[data-mi]").value,fee:r.querySelector("[data-fee]").value}))});
  return f}
async function saveApp(patch){if(readOnly){toast("View only");return}if(!db){toast("Not connected — try again");return}
  const d=cleanApp({...appForm(),...patch,updatedAt:Date.now()});d.reviews=d.reviews.filter(r=>r.t);appDoc=d;
  try{await db.doc("settings/app").set(d);ptsCfg=d.pts;toast("Saved: live in the app")}catch(e){toast("Couldn't save — try again");return}renderAppMgr()}
// "Request a change": for bigger changes the developer makes (new screens, colours, anything not on this page).
// Goes to the developer's email (set below, or the owner's email) with the photo attached. Photos are shrunk here first.
let appReqPhoto="";
function appReqPick(f){if(!f)return;const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const k=Math.min(1,1280/Math.max(im.width,im.height)),c=document.createElement("canvas");
  c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);c.getContext("2d").drawImage(im,0,0,c.width,c.height);appReqPhoto=c.toDataURL("image/jpeg",.72);
  const p=$("aReqP");if(p){p.src=appReqPhoto;p.hidden=false}};im.src=r.result};r.readAsDataURL(f)}
async function sendAppReq(){const t=str(($("aReqX")||{}).value||"",1500).trim(),who=str(($("aReqW")||{}).value||"",40).trim();
  if(!t){toast("Describe the change first");return}if(TRAIN){toast("Training: nothing was sent");return}if(!db){toast("Not connected — try again");return}
  if(appReqPhoto.length>900000){toast("That photo is too big — try another");return}
  try{await (db.base||db).doc("appreq/"+uid()).set({text:t,who,photo:appReqPhoto,at:Date.now()});$("aReqX").value="";appReqPhoto="";const p=$("aReqP");if(p)p.hidden=true;toast("✉️ Request sent")}catch(e){toast("Couldn't send — try again")}}
async function sendAppPush(){const t=str(($("aPushT")||{}).value||"",60).trim(),b=str(($("aPushX")||{}).value||"",180).trim();
  if(!b){toast("Write the message first");return}if(TRAIN){toast("Training: nothing was sent");return}if(!db){toast("Not connected — try again");return}
  ask("Send this to everyone with the app?",(t?t+": ":"")+b+"\n\nIt goes to every phone that allows notifications from Trattoria 57. This can't be undone.",async()=>{
    try{await (db.base||db).doc("pushout/"+uid()).set({title:t||"Trattoria 57",body:b,at:Date.now(),by:(typeof myName==="function"?myName():"")||"Manager"});$("aPushT").value="";$("aPushX").value="";toast("📣 Sent to app users")}catch(e){toast("Couldn't send — try again")}})}
function renderAppMgr(){if(xKind!=="app")return;const a=cleanApp(appDoc);
  const row=(go,ic,t,sub)=>`<button class="gprow gbtn" data-ago="${go}"><span><b>${ic} ${t}</b><small>${sub}</small></span><span class="chev">›</span></button>`;
  const fld=(id,label,val,max,area,ph)=>`<div class="fld" style="margin:8px 0"><label for="${id}">${label}</label>${area?`<textarea id="${id}" maxlength="${max}" rows="3" placeholder="${esc(ph||"")}">${esc(val)}</textarea>`:`<input id="${id}" maxlength="${max}" value="${esc(val)}" placeholder="${esc(ph||"")}">`}</div>`;
  $("xBody").innerHTML=
    `<div class="gl-title"><span>🔀 What the app offers</span></div>
     <p class="trial">Switch a feature off and the app hides it completely. Tap <b>Save changes</b> at the bottom.</p>
     <label class="gprow"><input type="checkbox" id="aFeatCol" ${a.feat.collect?"checked":""}> <span><b>🍕 Collection orders</b><small>Order in the app and collect, with the ${settings.tkPct}% takeaway discount. (The 🌐 Website takeaway orders switch also pauses these, and the website.)</small></span></label>
     <label class="gprow"><input type="checkbox" id="aFeatPre" ${a.feat.pre!==false?"checked":""}> <span><b>📋 Pre-order food for a booking</b><small>Customers type their booking reference (on the booking, in their email or text) and order their food in the app. It saves on the booking as a pre-order, prints on the PRE-ORDER kitchen ticket at the usual time, and you send it when they arrive. Nothing is paid in the app.</small></span></label>
     <label class="gprow"><input type="checkbox" id="aDelOn" ${a.del.on?"checked":""}> <span><b>🛵 Delivery orders</b><small>Customers type their address; the app works out the distance and adds the delivery charge (set below). Paid by card, no takeaway discount.</small></span></label>
     <p class="trial">With both off, the app shows the menu without ordering: no basket, just Call to order.</p>
     <label class="gprow"><input type="checkbox" id="aPtsOn" ${a.pts.on?"checked":""}> <span><b>⭐ Loyalty points</b><small>${a.pts.on?"On":"Off"}: the card's first scan gets the welcome offer (${settings.loyPct}% now), then ${a.pts.per} points for every £1 and free dishes for points (${esc(a.pts.rw.map(r=>r.pts+" = "+r.t.replace(/^Free /,"")).join(", ")||"no rewards yet")}). Off = the card is ${settings.loyPct}% off every time, as before.</small></span></label>`+
    row("pts","⭐","Loyalty points: rewards, look up a card, the record","Set the points per £1 and what they're worth, check a customer's points, and see every scan")+
    `<div class="gl-title"><span>📣 Send a notification</span></div>
     <p class="trial">Goes straight to every phone with the app (that allows notifications). For offers and news, not every day.</p>`+
    fld("aPushT","Title","",60,false,"Tonight only")+fld("aPushX","Message","",180,true,"2 for 1 on pizzas until 7pm. Book or order in the app.")+
    `<button class="btn pri" data-apush style="width:100%;margin:4px 0 12px">📣 Send to app users</button>`+
    `<div class="gl-title"><span>🏠 Home banner</span></div>
     <label class="gprow"><input type="checkbox" id="aBanOn" ${a.banner.on?"checked":""}> <span><b>Show a banner at the top of the app</b><small>For news, events or a special offer</small></span></label>`+
    fld("aBanT","Banner title",a.banner.title,60,false,"Christmas menu now booking")+fld("aBanX","Banner text",a.banner.text,200,true,"Three courses for £29.95, 1–24 December.")+
    fld("aBanB","Button text (optional)",a.banner.btn,30,false,"Book a table")+
    `<div class="pqrow" style="gap:10px"><div class="fld" style="flex:1;margin:8px 0"><label for="aBanF">Show from (optional)</label><input id="aBanF" type="date" value="${esc(a.banner.from||"")}"></div><div class="fld" style="flex:1;margin:8px 0"><label for="aBanU">Until (optional, comes off by itself after)</label><input id="aBanU" type="date" value="${esc(a.banner.until||"")}"></div></div>`+
    `<div class="fld" style="margin:8px 0"><label for="aBanL">Button goes to</label><select id="aBanL">${APP_LINKS.map(([k,t])=>`<option value="${k}" ${a.banner.link===k?"selected":""}>${t}</option>`).join("")}</select></div>`+
    `<div class="gl-title"><span>🏷 Offers & discounts</span></div>`+
    fld("aOffT","Takeaway offer headline (blank = the standard wording)",a.offerTitle,60,false,"15% off when you collect")+fld("aOffX","Takeaway offer text",a.offerText,200,true,"Order in the app and collect from the restaurant.")+
    row("tk","⚠️","Takeaway collection % (changes prices)","In Settings: "+settings.tkPct+"% off collection orders")+row("loy","⚠️","Loyalty card % (changes every card's discount)","In Settings: "+settings.loyPct+"% off with the app card"+(settings.loyPct?"":" (off)"))+
    row("promo","🎟","Promo QR codes","One-time codes for a free pizza, pasta or money off: hide them round town or post them on Instagram")+row("deals","🏷","Deals & specials","Deals switched on there show in the app by themselves")+row("menu","✏️","Menu, prices & photos of dishes","Changes show in the app by themselves")+
    `<div class="gl-title"><span>🛵 Delivery charges</span></div>
     <p class="trial">Delivery charge by distance (miles by road). The last line is the furthest you deliver.</p>`+
    a.del.bands.map((b,i)=>`<div class="pqrow" data-adb style="margin:6px 0;align-items:center;gap:8px"><span>Up to</span><input data-mi type="number" inputmode="decimal" min="0.5" max="30" step="0.5" value="${b.mi}" style="width:80px" aria-label="Miles"><span>miles: £</span><input data-fee type="number" inputmode="decimal" min="0" max="50" step="0.5" value="${b.fee.toFixed(2)}" style="width:90px" aria-label="Charge"><button class="btn sec" data-adbdel="${i}" ${a.del.bands.length>1?"":"disabled"}>Remove</button></div>`).join("")+
    `<button class="btn sec" data-adbadd style="margin:4px 0 8px">＋ Add a distance</button>`+
    `<div class="pqrow" style="gap:8px;flex-wrap:wrap">`+
      fld("aDelMin","Minimum order (£)",String(a.del.min),6,false,"15")+fld("aDelFree","Free delivery over (£, 0 = never)",String(a.del.free),6,false,"0")+
      fld("aDelLead","Earliest delivery (minutes from now)",String(a.del.lead),3,false,"45")+fld("aDelSlot","Deliveries per 15 minutes",String(a.del.perSlot),2,false,"3")+
    `</div><p class="trial">Tap <b>Save changes</b> below. Delivery orders arrive like website orders, marked 🛵 DELIVERY with the address, already paid.</p>`+
    `<div class="gl-title"><span>🧩 Home page layout</span></div><p class="trial">Order the sections with ▲ ▼; tap the eye to show or hide one.</p>`+
    a.order.map((k,i)=>{const t=(APP_SECTIONS.find(x=>x[0]===k)||[k,k])[1],off=a.hide.includes(k);return `<div class="gprow"><span style="flex:1"><b style="${off?"opacity:.45;text-decoration:line-through":""}">${t}</b></span><span style="display:flex;gap:6px"><button class="btn sec" data-ahide="${k}" aria-label="${off?"Show":"Hide"} ${t}">${off?"🙈":"👁"}</button><button class="btn sec" data-amv="${k}:-1" ${i?"":"disabled"} aria-label="Move ${t} up">▲</button><button class="btn sec" data-amv="${k}:1" ${i<a.order.length-1?"":"disabled"} aria-label="Move ${t} down">▼</button></span></div>`}).join("")+
    `<div class="gl-title"><span>🎄 Seasonal look (app and website)</span></div><p class="trial">Automatic: Christmas 1 Dec – 3 Jan, Valentine's 7 – 14 Feb, plain the rest of the year.</p><div class="gprow" style="flex-wrap:wrap;gap:6px">${[["auto","🗓 Automatic"],["on","🎄 Christmas"],["valentine","❤️ Valentine's"],["off","Plain"]].map(([k,t])=>`<button class="btn ${a.festive===k?"pri":"sec"}" data-afest="${k}">${t}</button>`).join("")}</div>`+
    `<div class="gl-title"><span>📖 Our story & reviews</span></div>`+fld("aStory","Our story (blank = the standard text)",a.story,1200,true,"Family-run since…")+
    a.reviews.map((r,i)=>`<div data-arev style="border-top:1px dashed var(--parch2);padding-top:6px"><div class="fld"><label>Review ${i+1}</label><textarea maxlength="300" rows="2">${esc(r.t)}</textarea></div><div class="pqrow" style="margin-top:6px"><input maxlength="40" placeholder="Name, e.g. Sarah, Google" value="${esc(r.who)}"><button class="btn sec" data-arevdel="${i}">Remove</button></div></div>`).join("")+
    `<button class="btn sec" data-arevadd style="margin:8px 0">＋ Add a review</button>`+
    `<div class="gl-title"><span>✉️ Request a bigger change</span></div><p class="trial">New screens, colours, new features, or anything this page can't do. Describe it (add a photo or screenshot if it helps) and it's emailed to whoever looks after the app.</p>`+
    fld("aReqX","What would you like changed?","",1500,true,"e.g. Add a gallery of the restaurant to the home page")+fld("aReqW","Your name","",40,false,"")+
    `<input type="file" id="aReqF" accept="image/*" hidden><img id="aReqP" alt="Photo to send" hidden style="max-width:160px;border-radius:8px;margin:6px 0">`+
    `<div class="pqrow" style="margin:6px 0 12px"><button class="btn sec" data-aphoto>📷 Add a photo</button><button class="btn pri" data-areq>✉️ Send request</button></div>`+
    `<div class="gl-title"><span>⚠️ Developer settings</span></div>`+fld("aDev","Send change requests to (email; blank = the owner's email in Settings)",a.devEmail,80,false,"name@example.com")+
    `<p class="trial">Colours, fonts and brand-new screens come as app updates. Everything on this page is live as soon as you save.${a.updatedAt?" Last saved "+new Date(a.updatedAt).toLocaleString("en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})+".":""}</p>`;
  $("xFoot").innerHTML=`<button class="btn sec" data-xdone>Close</button><button class="btn pri" data-asave>Save changes</button>`;
  const fi=$("aReqF");if(fi)fi.onchange=()=>appReqPick(fi.files&&fi.files[0]);if(appReqPhoto&&$("aReqP")){$("aReqP").src=appReqPhoto;$("aReqP").hidden=false}}

