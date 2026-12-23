// ---------- emails (trial: compose only, sent from the user's own mail app) ----------
const R={name:"Trattoria 57",tag:"Italian Kitchen & Bar",addr:"55/57 Gisburn Road, Barnoldswick, Lancashire, BB18 5HB",tel:"01282 816554"};
// ---- happy hour: % off chosen drink categories on chosen days/times (prices change by themselves) ----
const HH_DEF_CATS=["Beer & Cider","Wine","Prosecco & Spritz","Spirits","Gin","Shots"];
function cleanHH(h){if(!h||typeof h!=="object")return null;const tm=v=>/^\d{2}:\d{2}$/.test(v||"")?v:"";
  return {on:!!h.on,from:tm(h.from)||"17:00",to:tm(h.to)||"19:00",pct:Math.max(1,Math.min(90,Math.round(+h.pct)||20)),
    days:Array.isArray(h.days)?h.days.map(Number).filter(d=>d>=0&&d<=6):[0,1,2,3,4,5,6],cats:Array.isArray(h.cats)?h.cats.filter(c=>typeof c==="string").slice(0,30):HH_DEF_CATS.slice()}}
function hhActive(){const h=settings&&settings.hh;if(!h||!h.on)return false;const d=new Date(),m=d.getHours()*60+d.getMinutes(),
  mm=v=>+v.slice(0,2)*60+ +v.slice(3),a=mm(h.from),b=mm(h.to);if(!h.days.includes(d.getDay()))return false;return a<=b?(m>=a&&m<b):(m>=a||m<b)}
function priceOf(n){const it=ITEMS[n];if(!it)return 0;if(hhActive()&&settings.hh.cats.includes(it.cat))return Math.round(it.p*(100-settings.hh.pct))/100;return it.p}
const PRE_TIMES=["10:00","11:00","12:00","13:00","14:00","14:30","15:00","15:30","16:00","17:00"];
function cleanPreAt(v){return PRE_TIMES.includes(v)?v:"15:00"}
const preAt=()=>cleanPreAt(settings.preAt);
function cleanTurn(v){v=Math.round(+v);return [60,90,120,150,180].includes(v)?v:90}
let settings={ownerEmail:"",auto:true,pickupPct:10,tkPct:15,loyPct:5,depositPolicy:"",review:"https://maps.app.goo.gl/sYsLiAabsE6TCct89",ta:"https://www.tripadvisor.co.uk/Restaurant_Review-g668053-d2211833-Reviews-Trattoria_57-Barnoldswick_Lancashire_England.html",autoRc:true,turn:90,ig:"https://www.instagram.com/trattoria_57/",fb:"https://www.facebook.com/share/1BcKcA1rHr/",hh:null};
const cleanLink=u=>{u=str(u,300).trim();if(!u)return "";return /^https?:\/\//.test(u)?u:"https://"+u};
const cleanUrl=u=>{u=str(u,200).trim();if(!u)return "";if(/^@?[A-Za-z0-9._]{2,30}$/.test(u))return "https://www.instagram.com/"+u.replace(/^@/,"")+"/";return /^https?:\/\//.test(u)?u:"https://"+u};
const pickPct=v=>v===undefined||v===null||v===""?10:Math.max(0,Math.min(50,+v||0));
// automatic takeaway discount (owner, 26-27 Nov): 15% off food only, not drinks, sauces, sides or deals. 0 = off.
const cleanTk=v=>v===undefined||v===null||v===""?15:Math.max(0,Math.min(50,Math.round(+v)||0));
const cleanLoy=v=>v===undefined||v===null||v===""?5:Math.max(0,Math.min(50,Math.round(+v)||0));   // app loyalty card %, 5 unless changed
// special event loyalty %: {pct, to:"YYYY-MM-DD" (last day, included), name} or null
const cleanLoyEv=v=>{if(!v||typeof v!=="object")return null;const pct=Math.max(0,Math.min(50,Math.round(+v.pct)||0)),to=/^\d{4}-\d{2}-\d{2}$/.test(v.to)?v.to:"";return pct&&to?{pct,to,name:str(v.name,30)}:null};
const tkPct=()=>settings.tkPct||0;
const TK_NO_CATS=new Set(["Sides","Sauces & Extras","Deals"]);   // never discounted (deals keep their own price, owner's choice 26 Nov)
// food only: no drinks of any kind (owner, 27 Nov), and no sides, sauces or deals
const tkOk=n=>{const it=ITEMS[n];return !(it&&(TK_NO_CATS.has(it.cat)||BAR_CATS.has(it.cat)||it.station==="bar"))&&!isDeal(n)};
const tkLabel=B=>`Takeaway discount ${B.tko}%`;
try{const v=JSON.parse(localStorage.getItem("t57-3d-settings")||"null");if(v)settings={ownerEmail:str(v.ownerEmail,80),auto:v.auto!==false,pickupPct:pickPct(v.pickupPct),tkPct:cleanTk(v.tkPct),loyPct:cleanLoy(v.loyPct),loyEv:cleanLoyEv(v.loyEv),depositPolicy:str(v.depositPolicy,600),review:cleanLink(v.review)||"https://maps.app.goo.gl/sYsLiAabsE6TCct89",autoRc:v.autoRc!==false,ig:cleanUrl(v.ig)||settings.ig,fb:v.fb===undefined?settings.fb:cleanUrl(v.fb),ta:v.ta===undefined?settings.ta:cleanLink(v.ta),hh:cleanHH(v.hh),turn:cleanTurn(v.turn),preAt:cleanPreAt(v.preAt)}}catch(e){}
function longDate(k){return new Date(k+"T12:00:00").toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric"})}
function shortDate(k){return new Date(k+"T12:00:00").toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"})}
let mailLead=null;
function composeFor(ref){
  if(typeof ref==="number"||/^\d+$/.test(ref))ref="b:"+ref;const b=bkRef(state,ref);if(!b)return null;const g=ref.startsWith("q:")?tablesOf(state,b):groupFor(+ref.slice(2));if(!g)return null;
  const tables=gnameLong(g);
  const named=b.guests.filter(x=>x.name.trim()),party=partyOf(b),cap=capOf(g);
  const lead=named[0]||{name:"",phone:""},first=(lead.name.split(" ")[0]||"there");
  const time=b.time||"(time to be confirmed)";
  const owner={to:settings.ownerEmail,
    subject:`New booking: ${lead.name||"Guest"}, ${party} ${party===1?"guest":"guests"}, ${shortDate(dateKey)} ${b.time||""}`.trim(),
    body:`New booking at ${R.name}\n\nDate: ${longDate(dateKey)}\nTime: ${time}\n${tables} (${cap} seats)\nGuests: ${party}\nStatus: ${b.status==="confirmed"?"Confirmed":"Waiting for customer to confirm"}\n\nLead guest: ${lead.name}${lead.phone?"\nPhone: "+lead.phone:""}${b.email?"\nEmail: "+b.email:""}\n\nGuest list:\n${named.map((x,i)=>`${i+1}. ${x.name}${x.phone?" — "+x.phone:""}`).join("\n")}${b.notes?"\n\nNotes: "+b.notes:""}`};
  const cust={to:b.email,
    subject:`Your table at ${R.name}: ${shortDate(dateKey)}${b.time?", "+b.time:""}`,
    body:`Hi ${first},\n\nThank you for booking with ${R.name}. Here are your details:\n\nDate: ${longDate(dateKey)}\nTime: ${time}\nGuests: ${party}\n\nPlease reply YES to this email to confirm your booking.\nIf your plans change, just reply or call us on ${R.tel}.\n\nWe look forward to seeing you.\n\n${R.name} · ${R.tag}\n${R.addr}\nTel: ${R.tel}`};
  return {owner,cust,b,tables};
}
function mailto(m){return "mailto:"+encodeURIComponent(m.to)+"?subject="+encodeURIComponent(m.subject)+"&body="+encodeURIComponent(m.body)}
function card(kind,title,m,sent,missing){
  if(missing)return `<div class="mcard"><h3>${title}</h3><div class="miss">${missing}</div></div>`;
  return `<div class="mcard"><h3>${title}</h3><div class="to">To: ${esc(m.to)}</div><div class="subj">${esc(m.subject)}</div><pre>${esc(m.body)}</pre>
    <div class="acts"><a class="open" href="${esc(mailto(m))}" target="_blank" rel="noopener">Open in mail app</a><button class="copy" data-k="${kind}">Copy</button>
    <button class="mark${sent?" done":""}" data-k="${kind}">${sent?"✓ Sent":"Mark as sent"}</button></div></div>`;
}
function openMail(L){
  const c=composeFor(L);if(!c){toast("Booking not found");return}
  mailLead=L;$("mailSub").textContent=`${c.tables} · ${shortDate(dateKey)}${c.b.time?" · "+c.b.time:""}`;
  const ownerMiss=settings.ownerEmail?"":`No owner email yet. <button data-act="settings">Add it in Settings</button>`;
  const custMiss=c.b.email?"":`No customer email on this booking. <button data-act="edit">Add one</button>`;
  $("mailBody").innerHTML=`<p class="trial">Trial mode: nothing is sent automatically. Open each email in your mail app (or copy it), send it, then tap “Mark as sent”.</p>`+
    card("owner","To the owner",c.owner,c.b.sentOwner,ownerMiss)+card("cust","To the customer",c.cust,c.b.sentCustomer,custMiss);
  $("mailOv").classList.add("show");
}
function closeMail(){$("mailOv").classList.remove("show");mailLead=null}
$("mailClose").onclick=closeMail;$("mailDone").onclick=closeMail;
$("mailOv").addEventListener("pointerdown",e=>{if(e.target===$("mailOv"))closeMail()});
$("mailBody").addEventListener("click",e=>{
  const bt=e.target.closest("button");if(!bt||mailLead==null)return;const L=mailLead;
  if(bt.dataset.act==="settings"){closeMail();openSettings();return}
  if(bt.dataset.act==="edit"){closeMail();const r=String(L),b0=bkRef(state,r.startsWith("q:")||r.startsWith("b:")?r:"b:"+r);if(!b0)return;openSheet(r.startsWith("q:")?b0.table:+r.replace("b:",""),r.startsWith("q:")?r:null);setTimeout(()=>$("fEmail").focus(),50);return}
  const c=composeFor(L);if(!c)return;const m=bt.dataset.k==="owner"?c.owner:c.cust;
  if(bt.classList.contains("copy")){const txt=`To: ${m.to}\nSubject: ${m.subject}\n\n${m.body}`;
    (navigator.clipboard?navigator.clipboard.writeText(txt):Promise.reject()).then(()=>toast("Email copied")).catch(()=>{
      const ta=document.createElement("textarea");ta.value=txt;document.body.appendChild(ta);ta.select();
      try{document.execCommand("copy");toast("Email copied")}catch(_){toast("Couldn't copy — select the text instead")}ta.remove()});}
  if(bt.classList.contains("mark")){if(readOnly){toast("View only");return}
    const b=bkRef(state,/^\d+$/.test(String(L))?"b:"+L:L);if(!b)return;const f=bt.dataset.k==="owner"?"sentOwner":"sentCustomer";
    b[f]=b[f]?0:Date.now();save();openMail(L)}
});
const DAYN=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
function fillHH(){const h=settings.hh||cleanHH({});$("hhOn").checked=!!(settings.hh&&settings.hh.on);$("hhFrom").value=h.from;$("hhTo").value=h.to;$("hhPct").value=h.pct;
  $("hhDays").innerHTML=[1,2,3,4,5,6,0].map(d=>`<label><input type="checkbox" value="${d}"${h.days.includes(d)?" checked":""}>${DAYN[d]}</label>`).join("");
  $("hhCats").innerHTML=CATS.filter(k=>BAR_CATS.has(k)).map(k=>`<label><input type="checkbox" value="${esc(k)}"${h.cats.includes(k)?" checked":""}>${esc(k)}</label>`).join("")}
function readHH(){return cleanHH({on:$("hhOn").checked,from:$("hhFrom").value,to:$("hhTo").value,pct:$("hhPct").value,
  days:[...$("hhDays").querySelectorAll("input:checked")].map(i=>+i.value),cats:[...$("hhCats").querySelectorAll("input:checked")].map(i=>i.value)})}
document.addEventListener("click",e=>{if(e.target.closest("#sDevMode")){const ov=document.querySelector(".overlay.show");if(ov)ov.classList.remove("show");openModePicker()}});
function skinNow(){try{const v=localStorage.getItem("t57-skin");return v==="glass"||v==="apple"?v:"classic"}catch(_){return"classic"}}
function skinMark(){const v=skinNow();document.querySelectorAll("#sSkin button").forEach(b=>b.classList.toggle("on",b.dataset.v===v))}
function setSkin(v){const r=document.documentElement.classList;r.remove("skin-glass","skin-apple");if(v==="glass"||v==="apple")r.add("skin-"+v);try{localStorage.setItem("t57-skin",v)}catch(_){}skinMark()}
document.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("#sSkin button");if(b)setSkin(b.dataset.v)});
function openSettings(){$("sOwner").value=settings.ownerEmail;$("sTk").value=settings.tkPct;$("sLoy").value=settings.loyPct;fillLoyEv();$("sDep").value=settings.depositPolicy||"";$("sAuto").checked=settings.auto;$("sIg").value=settings.ig||"";$("sReview").value=settings.review||"";$("sTa").value=settings.ta||"";fillHH();{const m=MODES[devMode];$("sDevModeLbl").textContent=m?m.icon+" "+m.name:"⭐ Manager (everything)"}$("sRcp").value=rcpPrinter();skinMark();$("sAutoRc").checked=settings.autoRc!==false;$("sFb").value=settings.fb||"";$("sTurn").value=String(turnMins());{const sel=$("sPreAt");if(!sel.options.length)sel.innerHTML=PRE_TIMES.map(t=>`<option value="${t}">${t}${t==="15:00"?" (an hour before opening)":""}</option>`).join("");sel.value=preAt()}$("setOv").classList.add("show")}
$("setBtn").onclick=()=>openHubGated();
$("setClose").onclick=()=>$("setOv").classList.remove("show");
$("setOv").addEventListener("pointerdown",e=>{if(e.target===$("setOv"))$("setOv").classList.remove("show")});
$("setSave").onclick=async()=>{
  const em=$("sOwner").value.trim();
  if(em&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){toast("That email doesn't look right");return}
  if($("lvOn").checked&&!readLoyEv()){toast("Special event: add a % and its last day");return}
  try{localStorage.setItem("t57-rcp",$("sRcp").value)}catch(_){}
  settings={ownerEmail:em,auto:$("sAuto").checked,pickupPct:settings.pickupPct,   /* old setting, unused */tkPct:cleanTk($("sTk").value),loyPct:cleanLoy($("sLoy").value),loyEv:readLoyEv(),depositPolicy:str($("sDep").value,600),review:cleanLink($("sReview").value),autoRc:$("sAutoRc").checked,ig:cleanUrl($("sIg").value),fb:cleanUrl($("sFb").value),ta:cleanLink($("sTa").value),hh:readHH(),turn:cleanTurn($("sTurn").value),preAt:cleanPreAt($("sPreAt").value)};
  try{localStorage.setItem("t57-3d-settings",JSON.stringify(settings))}catch(e){}
  $("setOv").classList.remove("show");toast("Settings saved");
  if(db&&!readOnly){try{await db.doc("settings/main").set({ownerEmail:settings.ownerEmail,auto:settings.auto,pickupPct:settings.pickupPct,tkPct:settings.tkPct,loyPct:settings.loyPct,loyEv:settings.loyEv||null,depositPolicy:settings.depositPolicy,review:settings.review,autoRc:settings.autoRc,ig:settings.ig,fb:settings.fb,ta:settings.ta,hh:settings.hh,turn:settings.turn,preAt:settings.preAt})}catch(e){}}
  ticketsChanged();
};
function subscribeSettings(){
  if(!db)return;
  publishWebMenu();
  db.doc("settings/menu").onSnapshot(sn=>{if(!sn.exists||sn.metadata.hasPendingWrites)return;menuOv=cleanMenuOv(sn.data());applyMenu();
    try{localStorage.setItem("t57-menu",JSON.stringify(menuOv))}catch(e){}if(ord&&$("ordOv").classList.contains("show")&&!ord.review)renderOrder();if(xKind==="menued"&&!meDirty)renderMenuEd()},()=>{});
  // ⭐ Loyalty points: the switch and rewards live in settings/app (App manager), needed at every bill
  db.doc("settings/app").onSnapshot(sn=>{if(sn.metadata.hasPendingWrites)return;ptsCfg=cleanPts(sn.exists?(sn.data()||{}).pts:null);
    if(ord&&$("ordOv").classList.contains("show")&&!ord.review)renderOrder();if(xKind==="ptsmgr"&&!ptsDraft)renderPtsMgr()},()=>{});
  // 📅 special open & closed days (Website manager), shown on the floor plan's date banner
  db.doc("settings/web").onSnapshot(sn=>{spDays=cleanSpDays(sn.exists?(sn.data()||{}).days:null);try{setDayBanner()}catch(_){}},()=>{});
  db.doc("settings/main").onSnapshot(sn=>{if(!sn.exists||sn.metadata.hasPendingWrites)return;const d=sn.data()||{};
    publishWebMenu();settings={ownerEmail:str(d.ownerEmail,80),auto:d.auto!==false,pickupPct:pickPct(d.pickupPct),tkPct:cleanTk(d.tkPct),loyPct:cleanLoy(d.loyPct),loyEv:cleanLoyEv(d.loyEv),depositPolicy:str(d.depositPolicy,600),review:cleanLink(d.review)||settings.review,autoRc:d.autoRc!==false,ig:cleanUrl(d.ig)||settings.ig,fb:d.fb===undefined?settings.fb:cleanUrl(d.fb),ta:d.ta===undefined?settings.ta:cleanLink(d.ta),hh:d.hh===undefined?settings.hh:cleanHH(d.hh),turn:d.turn===undefined?settings.turn:cleanTurn(d.turn),preAt:d.preAt===undefined?settings.preAt:cleanPreAt(d.preAt)};try{localStorage.setItem("t57-3d-settings",JSON.stringify(settings))}catch(e){}},()=>{});
}

