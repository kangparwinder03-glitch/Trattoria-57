// ---- views (#floor / #kitchen / #staff / #report) ----
let view="floor";
// ---- tablet modes: what this device is for (set once, manager PIN to change) ----
let devMode="";try{devMode=localStorage.getItem("t57-devmode")||""}catch(e){}
// which device sent an order (kept on the order, shown in the order history): job, kind of device, its own short code, and whether it was working through the till
let devId="";try{devId=localStorage.getItem("t57-devid")||"";if(!devId){devId=Math.random().toString(36).slice(2,6).toUpperCase();localStorage.setItem("t57-devid",devId)}}catch(e){}
function devLabel(){const ua=navigator.userAgent||"";
  const kind=/iPad/.test(ua)||(/Macintosh/.test(ua)&&navigator.maxTouchPoints>1)?"iPad":/iPhone/.test(ua)?"iPhone":/Android/.test(ua)?"Android":/Electron/.test(ua)?"Till PC":/Windows/.test(ua)?"Windows":/Macintosh/.test(ua)?"Mac":"Device";
  const m=MODES[devMode];return `${m?m.name:"Manager"} ${kind}${devId?" "+devId:""} · ${window.T57_HUB&&hubMode==="till"?"via till":"online"}`.slice(0,40)}
const MODES={kitchen:{name:"Kitchen",icon:"🍝",views:["kitchen"],desc:"Kitchen orders screen only"},
  bar:{name:"Bar",icon:"🍸",views:["bar"],desc:"Bar orders, drinks orders & walk-up payments"},
  waiter:{name:"Waiter",icon:"🧑‍🍳",views:["floor","staff"],desc:"Floor, Takeaway, Bookings, Staff"},
  manager:{name:"Manager",icon:"⭐",views:null,desc:"Everything"}};
const allowedView=v=>{const m=MODES[devMode];return v==="guest"||!m||!m.views||m.views.includes(v)};
function applyMode(){
  Object.keys(MODES).forEach(k=>document.body.classList.toggle("mode-"+k,devMode===k));
  let c=$("modeChip");const m=MODES[devMode]||MODES.manager,locked=!!m.views;
  if(!c){c=document.createElement("button");c.id="modeChip";c.className="modechip";c.onclick=()=>openHubGated();$("status").before(c)}
  c.classList.toggle("mgr",!locked);c.textContent=locked?`🔒 ${m.name} tablet`:"⭐ Manager tablet"}
function openModePicker(){
  openX("devmode","This tablet is for…","Each tablet only shows what that job needs. Changing it later needs the manager PIN.",e=>{
    const b=e.target.closest("[data-dm]");if(!b)return;devMode=b.dataset.dm;try{localStorage.setItem("t57-devmode",devMode)}catch(_){}
    closeX();applyMode();const m=MODES[devMode];
    if(m&&m.views&&!m.views.includes(view))location.hash="#"+m.views[0];else route();
    toast(`${m?m.icon+" "+m.name:"⭐ Manager"} tablet`)});
  $("xBody").innerHTML=`<div class="dmgrid">${Object.entries(MODES).map(([k,m])=>`<button data-dm="${k}" class="${devMode===k||(!devMode&&k==="manager")?"on":""}"><b>${m.icon} ${m.name}</b><small>${m.desc}</small></button>`).join("")}</div>`;
  $("xFoot").innerHTML=`<button class="btn sec" data-xdone style="max-width:none">Cancel</button>`}
// ---------- Manager hub: everything a manager does, in one place ----------
const HUB=[
  ["📊 Reports & money",[["rday","📅","Day report"],["rweek","📈","Weekly report"],["rmonth","🗓","Monthly report"],["allord","📋","All orders"],["closed","🔒","Closed orders"],["hours","⏱","Staff hours"]]],
  ["🍽 Menu & prices",[["menu","✏️","Edit menu & prices"],["deals","🏷","Deals & offers"],["hh","🍹","Happy hour"],["pmenu","🖨","Print the menu"]]],
  ["👥 People",[["staff","🧑‍🍳","Staff & their PINs"],["mpin","🔑","Change manager PIN"],["guests","👤","Guest profiles"]]],
  ["⚙ Restaurant",[["settings","✉️","Emails & restaurant settings"],["links","⭐","Review & social links"],["rcp","🧾","Receipts & printing"],["reset","↺","Reset floor layout"],["signin","🔐","Tablet sign-in"],["alexa","🔊","Kitchen Alexa"]]],
];
function openHub(){
  const m=MODES[devMode]||MODES.manager;
  openX("hub","⭐ Manager","Everything for managers in one place",hubClick);
  $("xBody").innerHTML=`<button class="vercard" id="verCard" data-hub="ver"><span class="ic">📲</span><span><b>App version ${APP_VER||"(test copy)"}</b><small>${APP_BUILD==="dev"?"not a published copy":"Installed "+buildWhen(APP_BUILD)}</small><em id="verState"></em></span></button><button class="hubtab" data-hub="mode"><span>📱 This tablet is for</span><b>${m.icon} ${esc(m.name)}</b><em>Change</em></button>`+
    HUB.map(([g,items])=>`<div class="gl-title"><span>${g}</span></div><div class="hubg">${items.map(([k,ic,t])=>`<button data-hub="${k}"><span class="ic">${ic}</span><b>${t}</b></button>`).join("")}</div>`).join("")+
    `<div class="gl-title"><span>🎓 Training</span></div><div class="hubg"><button data-hub="train"><span class="ic">${TRAIN?"✅":"🎓"}</span><b>${TRAIN?"Switch this tablet back to LIVE":"Switch this tablet to TRAINING"}</b></button>${TRAIN?`<button data-hub="trprn"><span class="ic">${TRAIN_PRINT?"🖨":"🚫"}</span><b>${TRAIN_PRINT?"Training printing ON: tap to stop printing":"Training printing OFF: tap to print"}</b></button>`:""}${TRAIN?"":`<button data-hub="golive" class="dng"><span class="ic">🚀</span><b>Go live — delete test data</b></button>`}</div>`;
  $("xFoot").innerHTML=`<button class="btn sec" data-xdone style="max-width:none">Close</button>`;
  fillVerCard();
}
function settingsAt(id){openSettings();setTimeout(()=>{const el=$(id);if(el){const f=el.closest(".fld")||el.closest("div")||el;f.scrollIntoView({block:"center",behavior:"smooth"});f.classList.add("hubflash");setTimeout(()=>f.classList.remove("hubflash"),1600)}},250)}
function hubReport(mode){repUnlockUntil=Date.now()+15*60000;repMode=mode;try{localStorage.setItem("t57-repmode",mode)}catch(_){}
  if(location.hash==="#report"){route();renderReport()}else location.hash="#report"}
function hubClick(e){
  const b=e.target.closest("[data-hub]");if(!b)return;const k=b.dataset.hub;
  if(k==="ver"){if(b.dataset.go)goNewVersion(b.dataset.go);else fillVerCard();return}
  mgrUntil=Math.max(mgrUntil,Date.now()+MGR_GRACE);closeX();
  ({mode:openModePicker,rday:()=>hubReport("day"),rweek:()=>hubReport("week"),rmonth:()=>hubReport("month"),allord:openAllOrders,closed:()=>openClosedOrders(),hours:openHours,
    menu:openMenuEd,deals:openDealsEd,hh:()=>settingsAt("hhOn"),pmenu:()=>pickPrinter(to=>printJob(to,"menu","Menu & prices",menuLines(),"full"),"Print the menu with prices"),
    staff:openManage,mpin:()=>askPin("New manager PIN","Choose a new 4-digit PIN",async v=>{try{await mgrStore.put("main",{pin:await hashPin(v,"manager")})}catch(_){return true}closePad();toast("Manager PIN changed");return true}),
    guests:openGuests,settings:()=>settingsAt("sOwner"),links:()=>settingsAt("sReview"),rcp:()=>settingsAt("sRcp"),qr:()=>{openSettings();$("setQr").click()},
    reset:()=>$("resetBtn").click(),
    train:()=>ask(TRAIN?"Back to live on this device?":"Switch this device to training?",TRAIN?"Real orders and bookings will show again.":"Practice freely: nothing you do will touch real orders, bookings or reports. Printouts are marked TRAINING. Other devices stay live.",()=>setTraining(!TRAIN)),
    trprn:()=>setTrainPrint(!TRAIN_PRINT),
    golive:goLive,signin:openSignIn,alexa:openAlexa})[k]();
}
