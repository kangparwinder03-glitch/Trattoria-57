// ---- Kitchen Alexa (Voice Monkey): the tablet/phone that sends the order makes the kitchen Echo say "New order, Table 4" ----
let alexaCfg=null;
function subscribeAlexa(){const base=db&&db.base?db.base:db;if(!base||db.guest)return;try{base.doc("alexa/main").onSnapshot(sn=>{alexaCfg=sn.exists?sn.data():null},()=>{})}catch(_){}}
function alexaSay(list){
  const c=alexaCfg;if(!c||!c.on||!c.token||!c.device||trainNoPrint())return;
  const sayFor=list.filter(t=>t&&!t.hold&&!t.wait&&!t.rejected&&(stOf(t)==="kitchen"?c.kitchen!==false:!!c.bar));if(!sayFor.length)return;
  const names=[...new Set(sayFor.map(t=>t.pickup?(t.walk?"bar walk-up ":"pickup ")+t.pno:t.label))];
  const speech=(TRAIN?"Training. ":"")+(c.speech||"New order, {table}").replace("{table}",names.join(" and "));
  let u="https://api-v3.voicemonkey.io/announce?token="+encodeURIComponent(c.token)+"&device="+encodeURIComponent(c.device)+"&speech="+encodeURIComponent(speech)+"&chime="+encodeURIComponent("soundbank://soundlibrary/home/amzn_sfx_doorbell_chime_01");
  if(c.show){ // Echo Show screen: table, order number and the dishes
    const nos=[...new Set(sayFor.map(t=>t.no).filter(Boolean))].map(n=>"#"+n).join(" & ");
    const dishes=sayFor.flatMap(t=>t.items.filter(x=>!x.v).map(x=>x.q+" × "+x.n.replace(/ · .*/,""))).slice(0,6).join("\n");
    const txt=(TRAIN?"TRAINING\n":"")+"NEW ORDER  "+nos+"\n"+names.join(" + ")+(dishes?"\n\n"+dishes:"");
    u+="&text_display="+encodeURIComponent(txt)+"&text_display_size=34&text_display_bg_colour="+encodeURIComponent("#3e4a22")+"&display_seconds=10";}
  try{fetch(u,{mode:"no-cors"}).catch(()=>{})}catch(_){}
}
async function openAlexa(){
  const base=db&&db.base?db.base:db;if(!base||db.guest){toast("Needs the internet");return}
  let c={};try{const sn=await base.doc("alexa/main").get();c=(sn.exists&&sn.data())||{}}catch(_){}
  openX("alexa","🔊 Kitchen Alexa","An Echo in the kitchen says “New order, Table 4” when a ticket prints",async e=>{
    const v=()=>({on:$("axOn").checked,token:$("axTok").value.trim(),device:$("axDev").value.trim(),speech:$("axSay").value.trim()||"New order, {table}",
      show:$("axShow").checked?"1":"",kitchen:true,bar:$("axBar").checked,from:"web",readyKey:$("axKey").value});
    if(e.target.closest("[data-axtest]")){const x=v();if(!x.token||!x.device){toast("Add the token and speaker ID first");return}
      const u="https://api-v3.voicemonkey.io/announce?token="+encodeURIComponent(x.token)+"&device="+encodeURIComponent(x.device)+"&speech="+encodeURIComponent(x.speech.replace("{table}","Table 4"))+"&chime="+encodeURIComponent("soundbank://soundlibrary/home/amzn_sfx_doorbell_chime_01");
      try{await fetch(u,{mode:"no-cors"});toast("Sent — the Echo should speak in a few seconds")}catch(_){toast("Couldn't reach Voice Monkey")}return}
    if(e.target.closest("[data-axkey]")){const a=new Uint8Array(12);crypto.getRandomValues(a);$("axKey").value=[...a].map(x=>x.toString(16).padStart(2,"0")).join("");axUrl();toast("New secret code — tap Save, then put the new link in Voice Monkey");return}
    if(e.target.closest("[data-axcopy]")){copyText($("axUrl").textContent,"Link copied");return}
    if(e.target.closest("[data-axsave]")){try{await base.doc("alexa/main").set(v());closeX();toast("🔊 Kitchen Alexa saved — the kitchen printer picks it up within a minute")}catch(_){toast("Couldn't save — check the internet")}}
  });
  $("xBody").innerHTML=`<label style="display:flex;gap:10px;align-items:center;font-size:16px;margin-bottom:12px"><input type="checkbox" id="axOn" style="width:22px;height:22px" ${c.on?"checked":""}> <b>Switch on</b></label>
    <div class="fld" style="margin-bottom:10px"><label for="axTok">Voice Monkey API token <small>(Voice Monkey → Settings → API Credentials)</small></label><input id="axTok" type="password" autocomplete="off" value="${esc(c.token||"")}"></div>
    <div class="fld" style="margin-bottom:10px"><label for="axDev">Speaker ID <small>(Voice Monkey → Speakers → your kitchen speaker)</small></label><input id="axDev" autocomplete="off" value="${esc(c.device||"")}"></div>
    <div class="fld" style="margin-bottom:10px"><label for="axSay">What Alexa says <small>({table} becomes the table)</small></label><input id="axSay" value="${esc(c.speech||"New order, {table}")}"></div>
    <label style="display:flex;gap:10px;align-items:center;font-size:15px;margin-bottom:8px"><input type="checkbox" id="axShow" style="width:20px;height:20px" ${c.show?"checked":""}> Echo Show: show the table, order number and dishes on screen (for 10 seconds)</label>
    <label style="display:flex;gap:10px;align-items:center;font-size:15px;margin-bottom:8px"><input type="checkbox" id="axBar" style="width:20px;height:20px" ${c.bar?"checked":""}> Also announce bar orders</label>
    <p class="trial">The tablet or phone that sends the order tells Alexa straight away — no printer needed. The token is kept in your locked database — customers can't see it.</p>
    <div class="gl-title"><span>🔔 “Alexa, food ready” → every tablet</span></div>
    <p class="trial">Needs Voice Monkey Hobby + the small Supabase function. Use this link in the Voice Monkey Flow's <b>Web Request</b> (method GET), with your table-number variable at the end.</p>
    <input type="hidden" id="axKey" value="${esc(c.readyKey||"")}">
    <div id="axUrl" style="font:13px ui-monospace,monospace;background:#f3ecdc;border-radius:10px;padding:10px;word-break:break-all;margin-bottom:8px"></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sec" data-axcopy style="max-width:none">📋 Copy link</button><button class="btn sec" data-axkey style="max-width:none">🔑 ${c.readyKey?"New secret code":"Make secret code"}</button></div>`;
  window.axUrl=()=>{const k=$("axKey").value;$("axUrl").textContent=k?SUPA_URL+"/functions/v1/t57-ready?k="+k+"&t={TABLE}":"Tap “Make secret code” first."};axUrl();
  $("xFoot").innerHTML=`<button class="btn sec" data-axtest>🔊 Test</button><button class="btn pri" data-axsave>Save</button>`;
  $("xBody").scrollTop=0;
}
const openHubGated=()=>mgrCheck(openHub,"The manager area needs the manager PIN");
$("sHubBtn").onclick=openHubGated;
function route(){
  guestId=guestFromHash(location.hash);
  view=guestId?"guest":({"#kitchen":"kitchen","#bar":"bar","#staff":"staff","#report":"report"})[location.hash]||"floor";
  if(!allowedView(view)&&!(view==="report"&&Date.now()<repUnlockUntil)){const first=MODES[devMode].views[0];if(location.hash!=="#"+first){location.hash="#"+first;return}}
  document.body.classList.toggle("g",view==="guest");if(view==="guest"){gCat=null;renderGuest()}
  document.body.classList.toggle("bv",view==="bar");$("vBar").classList.toggle("on",view==="bar");
  document.body.classList.toggle("k",view==="kitchen");document.body.classList.toggle("s",view==="staff");document.body.classList.toggle("r",view==="report");
  $("vFloor").classList.toggle("on",view==="floor");$("vKitchen").classList.toggle("on",view==="kitchen");$("vStaff").classList.toggle("on",view==="staff");$("vReport").classList.toggle("on",view==="report");
  if(view==="floor"){fit();applyCam()}else if(view==="kitchen"||view==="bar")renderKitchen();else if(view==="staff")renderStaff();
  else if(view==="report"){renderReport();if(Date.now()>repUnlockUntil)managerGate(()=>{repUnlockUntil=Date.now()+15*60000;renderReport()})}
}
addEventListener("hashchange",route);
setTimeout(applyMode,0);
// keep the screen awake on kitchen / bar screens (and kitchen/bar tablets) while the app is open
let wakeLk=null;
async function keepAwake(){const want=(view==="kitchen"||view==="bar"||devMode==="kitchen"||devMode==="bar")&&!document.hidden;
  try{if(want&&!wakeLk&&navigator.wakeLock){wakeLk=await navigator.wakeLock.request("screen");wakeLk.addEventListener("release",()=>{wakeLk=null})}
      else if(!want&&wakeLk){await wakeLk.release();wakeLk=null}}catch(e){}}
addEventListener("hashchange",()=>setTimeout(keepAwake,50));document.addEventListener("visibilitychange",keepAwake);
["click","touchend"].forEach(ev=>addEventListener(ev,()=>{if(!wakeLk)keepAwake()},{passive:true}));setTimeout(keepAwake,500);

// confirm dialog
let confCb=null;
function hideUndo(){const b=$("undoBar");if(b){b.remove();clearInterval(undoT)}}   // a question or payment box never sits under the Undo bar
let askAt=0;function ask(title,text,cb){hideUndo();$("confTip").innerHTML="";$("confYes").textContent="Yes";$("confTitle").textContent=title;$("confText").textContent=text;confCb=cb;askAt=Date.now();$("confOv").classList.add("show")}
$("confNo").onclick=()=>{$("confOv").classList.remove("show");confCb=null};
