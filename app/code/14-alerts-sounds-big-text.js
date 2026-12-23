// ---- floor alerts: flash + chime when kitchen moves an order ----
const prevSt={};let stInit=false;
const flashes={};           // ticketId -> {kind:"prep"|"srv", until, tables, label}
let soundOn=true;try{soundOn=localStorage.getItem("t57-sound")!=="0"}catch(e){}
// Sounds are generated as small WAV files and played with <audio> (not muted by the iPhone silent switch).
function makeWav(notes,vol){
  const sr=22050,len=Math.ceil(sr*Math.max(...notes.map(n=>n[1]+n[2]))),data=new Float32Array(len);
  notes.forEach(([f,st,du])=>{const s0=Math.floor(st*sr),n=Math.floor(du*sr);
    for(let i=0;i<n&&s0+i<len;i++){const t=i/sr,env=Math.min(1,t/0.01)*Math.exp(-3.2*t/du);data[s0+i]+=Math.sin(2*Math.PI*f*t)*env*0.6+Math.sin(4*Math.PI*f*t)*env*0.15}});
  const buf=new ArrayBuffer(44+len*2),v=new DataView(buf),w=(o,str)=>{for(let i=0;i<str.length;i++)v.setUint8(o+i,str.charCodeAt(i))};
  w(0,"RIFF");v.setUint32(4,36+len*2,true);w(8,"WAVEfmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,"data");v.setUint32(40,len*2,true);
  for(let i=0;i<len;i++)v.setInt16(44+i*2,Math.max(-1,Math.min(1,data[i]*vol))*32767,true);
  return URL.createObjectURL(new Blob([buf],{type:"audio/wav"}));
}
const SFX={prep:new Audio(makeWav([[660,0,.5],[990,.14,.6]],.8)),srv:new Audio(makeWav([[880,0,.45],[1175,.2,.55],[1568,.4,.8]],.95)),
           neworder:new Audio(makeWav([[784,0,.3],[784,.32,.5]],.9)),
           // loud kitchen/bar alarm: bright rising beeps, twice, driven hard so it cuts through kitchen noise
           alarm:new Audio(makeWav([[988,0,.16],[1319,.18,.16],[1760,.36,.28],[988,.75,.16],[1319,.93,.16],[1760,1.11,.4]],1.9))};
Object.values(SFX).forEach(a=>{a.preload="auto";a.setAttribute("playsinline","")});
let audioReady=false;window.__t57snd=0;
function unlockAudio(){
  if(audioReady)return;
  const ps=Object.values(SFX).map(a=>{a.muted=true;const p=a.play();return p&&p.then?p.then(()=>{a.pause();a.currentTime=0;a.muted=false}):Promise.resolve()});
  Promise.all(ps).then(()=>{audioReady=true;updSnd()}).catch(()=>{Object.values(SFX).forEach(a=>a.muted=false);updSnd()});
}
// must run inside a real tap (pointerup/touchend/click count as a user gesture on iPhone; pointerdown does not)
["touchend","pointerup","click","keydown"].forEach(ev=>addEventListener(ev,unlockAudio,{capture:true}));
function updSnd(){
  document.querySelectorAll("[data-snd]").forEach(b=>{
    b.classList.toggle("off",!soundOn);b.classList.toggle("need",soundOn&&!audioReady);
    b.textContent=!soundOn?"🔕 Muted":audioReady?"🔔 Sound on":"🔈 Tap to enable sound"});
}
// ---- loud mode for the kitchen & bar: alarm + full-screen flash, repeats until someone taps ----
const loudOn={};["kitchen","bar","floor"].forEach(st=>{try{loudOn[st]=localStorage.getItem("t57-loud-"+st)!=="0"}catch(e){loudOn[st]=true}});
let nagT=null,nagStopT=null;
// kitchen is hands-off: no buttons for the chefs — orders show, ring for 10 seconds, and drop off the screen by themselves after 10 minutes
// (or sooner if someone swipes them away). Dropping off only hides them on the screen: the order, the bill and the history are untouched.
const HANDS_OFF={kitchen:true,bar:true},HANDS_OFF_MINS={kitchen:10,bar:10};
function newOrderAlert(st){
  if(!loudOn[st]){chime("neworder");return}
  chime("alarm");
  const ov=$("bigFlash");ov.querySelector("b").textContent=st==="bar"?"🍸 NEW DRINKS ORDER":"🍝 NEW ORDER";ov.querySelector("span").textContent=HANDS_OFF[st]?"":"Tap anywhere to stop";
  ov.className="bigflash";void ov.offsetWidth;ov.className="bigflash on"+(HANDS_OFF[st]?" passthru":"");
  clearInterval(nagT);
  if(HANDS_OFF[st]){  // chefs don't touch the screen: ring for ~10 seconds, then stop on its own
    let n=0;nagT=setInterval(()=>{if(++n>=3||view!==st){stopNag();return}chime("alarm")},3400);clearTimeout(nagStopT);nagStopT=setTimeout(stopNag,10000);return}
  nagT=setInterval(()=>{if(view!==st){stopNag();return}chime("alarm")},20000);
}
$("bigFlash").addEventListener("click",()=>stopNag());
// on the bar/kitchen screens the flash never eats a tap: the tap goes through to the button underneath and also stops the alarm
document.addEventListener("pointerdown",()=>{const f=$("bigFlash");if(f&&f.classList.contains("passthru")&&f.classList.contains("on"))stopNag()},true);
function updLoudFloor(){const b=$("loudFloor");if(b){b.textContent=loudOn.floor?"📢 Flash on":"🔉 Flash off";b.classList.toggle("on",loudOn.floor)}}
$("loudFloor").onclick=()=>{loudOn.floor=!loudOn.floor;try{localStorage.setItem("t57-loud-floor",loudOn.floor?"1":"0")}catch(_){}updLoudFloor();
  if(loudOn.floor)waiterAlert("srv","🔔 Example — food ready");else toast("Screen flash off — chime only")};
setTimeout(updLoudFloor,0);
let wfT=null;
function waiterAlert(kind,text){
  chime(kind==="srv"?"alarm":"neworder");
  if(!loudOn.floor)return;
  const ov=$("bigFlash");ov.querySelector("b").textContent=text;ov.querySelector("span").textContent="Tap to close";
  ov.className="bigflash";void ov.offsetWidth;ov.className="bigflash on"+(kind==="srv"?" green":"");
  clearTimeout(wfT);wfT=setTimeout(()=>{if(!nagT)ov.className="bigflash"},12000);
}
function stopNag(){clearInterval(nagT);nagT=null;const ov=$("bigFlash");if(ov)ov.className="bigflash"}
// ---- large text on the kitchen / bar screens (read from across the room); each tablet remembers ----
function updBig(){["kitchen","bar"].forEach(st=>{let on=false;try{on=localStorage.getItem("t57-big-"+st)==="1"}catch(e){}
  const sec=document.getElementById(st);if(sec)sec.classList.toggle("bigtext",on);
  document.querySelectorAll(`[data-big="${st}"]`).forEach(b=>{b.classList.toggle("on",on);b.textContent=on?"🔠 Large text on":"🔠 Large text"})})}
document.addEventListener("click",e=>{const b=e.target.closest("[data-big]");if(!b)return;const st=b.dataset.big;let on=false;try{on=localStorage.getItem("t57-big-"+st)==="1"}catch(_){}
  try{localStorage.setItem("t57-big-"+st,on?"0":"1")}catch(_){}updBig();toast(on?"Normal text":"Large text — easier to read from a distance")});
setTimeout(updBig,0);
// ---- vibration (phones/tablets with a motor; others just ignore it). Works even when the sound is muted ----
let vibOn=true;try{vibOn=localStorage.getItem("t57-vib")!=="0"}catch(e){}
const canVib=!!navigator.vibrate;
const tapped=()=>!navigator.userActivation||navigator.userActivation.hasBeenActive;
function buzz(p){if(!vibOn||!canVib||!tapped())return;try{navigator.vibrate(p)}catch(e){}}
const BUZZ={neworder:[220,90,220],alarm:[450,120,450,120,450],srv:[250,100,250,100,250],prep:[160],qr:[220,90,220],call:[450,120,450]};
function updVib(){document.querySelectorAll("[data-vib]").forEach(b=>{b.style.display=canVib?"":"none";b.classList.toggle("off",!vibOn);b.textContent=vibOn?"📳 Buzz on":"📴 Buzz off"})}
document.addEventListener("click",e=>{const b=e.target.closest("[data-vib]");if(!b)return;vibOn=!vibOn;try{localStorage.setItem("t57-vib",vibOn?"1":"0")}catch(_){}
  updVib();if(vibOn){buzz([300,120,300]);toast("Buzz on — this tablet vibrates on new orders and food ready (if it has a vibration motor)")}else toast("Buzz off on this tablet")});
setTimeout(updVib,0);
function chime(kind){
  buzz(BUZZ[kind]||[200]);
  if(!soundOn)return;
  const a=SFX[kind];if(!a)return;
  try{a.currentTime=0;const p=a.play();window.__t57snd++;if(p&&p.catch)p.catch(err=>{window.__t57err=err&&err.name;if(err&&err.name==="NotAllowedError"){audioReady=false;updSnd()}})}catch(e){}
}
const FL_RANK={prep:1,srv:2,qr:3,call:4};
function flashFor(g){
  if(typeof flashes==="undefined")return null;let k=null;const now=Date.now();
  for(const id in flashes){const f=flashes[id];if(f.until&&f.until<now){delete flashes[id];continue}
    if(f.tables.some(i=>g.includes(i))&&(!k||FL_RANK[f.kind]>FL_RANK[k]))k=f.kind}
  return k;
}
function alertText(f){
  if(f.kind==="qr")return "📱 "+esc(f.label)+" — new QR order, tap to check";
  if(f.kind==="call")return (f.what==="bill"?"💷 ":f.what==="ready"?"🔔 ":"🙋 ")+esc(f.label)+(f.what==="bill"?" — asking for the bill ✓":f.what==="ready"?" — food ready, take it out ✓":" — needs a waiter ✓");
  if(f.pno&&f.kind==="srv")return "🍕 Takeaway #"+f.pno+(f.st==="bar"?" — drinks ready for collection ✓":" — ready for collection ✓");
  if(f.pno)return "🍕 Takeaway #"+f.pno+(f.st==="bar"?" — drinks being made ✓":" — food preparing ✓");
  if(f.kind==="srv")return (f.st==="bar"?"🍷 ":"🔔 ")+esc(f.label)+(f.st==="bar"?" — drinks ready ✓":" — food ready ✓");
  return (f.st==="bar"?"🍸 ":"🍳 ")+esc(f.label)+(f.st==="bar"?" — drinks being made ✓":" — food preparing ✓");
}
let alertsOpen=false;
function renderAlerts(){
  const now=Date.now();const list=Object.entries(flashes).filter(([,f])=>!f.until||f.until>now);
  list.sort((a,b)=>FL_RANK[b[1].kind]-FL_RANK[a[1].kind]||(b[1].at||0)-(a[1].at||0));
  // one alert per table / pickup (the most important), so repeats don't pile up
  const seen={},one=[];list.forEach(([id,f])=>{const k=f.pno?"P"+f.pno:"T"+leadOf(groupFor(f.tables[0]));if(seen[k]){seen[k].n++;return}seen[k]={id,f,n:1};one.push(seen[k])});
  const max=one.length,shown=one.slice(0,max),more=one.length-shown.length;
  $("alertBar").innerHTML=shown.map(x=>`<div class="${x.f.kind}" data-t="${x.f.tables[0]}" data-fid="${esc(x.id)}">${alertText(x.f)}${x.n>1?` <b class="an">${x.n}</b>`:""}</div>`).join("")+
    (one.length>1?`<div class="ctl">${more>0?`<span class="clr" data-more>+${more} more</span>`:alertsOpen?`<span class="clr" data-less>Show less</span>`:""}<span class="clr" data-clr>Clear all</span></div>`:"");
}
$("alertBar").addEventListener("click",e=>{
  if(e.target.closest("[data-more]")){alertsOpen=true;renderAlerts();return}
  if(e.target.closest("[data-less]")){alertsOpen=false;renderAlerts();return}
  if(e.target.closest("[data-clr]")){alertsOpen=false;for(const id in flashes){if(flashes[id].kind==="qr")continue;if(flashes[id].kind==="call")doneCall(flashes[id].cid);delete flashes[id]}renderAlerts();render();return}
  const d=e.target.closest("[data-t]");if(!d)return;const f=flashes[d.dataset.fid];
  if(f&&f.pno){const p=f.pno;for(const id in flashes)if(flashes[id].pno===p)delete flashes[id];renderAlerts();if(f.kind==="srv")openPickup(p,"sent");return}
  if(f&&f.kind==="qr"){openOrder(+d.dataset.t,"sent");return}
  if(f&&f.kind==="call"){doneCall(f.cid);delete flashes[d.dataset.fid];renderAlerts();render();toast("Done ✓");return}
  const g=groupFor(+d.dataset.t);ackGroup(g);render()});
function ackGroup(g){let ch=false;for(const id in flashes){const f=flashes[id];if(f.kind==="qr")continue;if(f.tables.some(i=>g.includes(i))){if(f.kind==="call")doneCall(f.cid);delete flashes[id];ch=true}}if(ch){renderAlerts()}return ch}
function checkStatusChanges(){
  let fire=null,fireText="";const newSt=new Set();
  for(const t of tickets){
    const key=t.status+(t.hold?"h":"")+(t.wait?"w":"");const before=prevSt[t.id];prevSt[t.id]=key;
    if(t.hold&&!t.closed){flashes["qr-"+t.id]={kind:"qr",until:0,tables:t.tables,label:t.label};if(stInit&&before===undefined){fire="qr";fireText=`📱 New QR order — ${t.label}`}continue}
    delete flashes["qr-"+t.id];
    if(t.web&&stInit&&before===undefined&&t.station==="kitchen"){fire="qr";fireText=t.dlv?`🛵 New delivery — #${t.pno}${t.pat?" for "+t.pat:""} · PAID · ${t.dlv}`:`🌐 New website order — Takeaway #${t.pno}${t.pat?" for "+t.pat:""}${t.paid?" · PAID":" · cash"}`}
    if(!stInit||before===key||t.closed)continue;
    if(t.walk){delete flashes[t.id];continue}   // bar walk-ups are handled at the bar: no waiter alerts
    if(t.wait)continue;
    if((before===undefined||before==="newh"||before==="neww")&&t.status==="new"){newSt.add(stOf(t));continue}
    if(t.status==="served"&&!t.pickup)fireText=`🔔 ${t.label} — ${stOf(t)==="bar"?"drinks":"food"} ready`;
    else if(t.status==="served")fireText=t.dlv?`🛵 Delivery #${t.pno} — ready to go out · ${t.dlv}`:`🔔 Takeaway #${t.pno} — ready`;
    if(t.status==="preparing"){flashes[t.id]={kind:"prep",until:Date.now()+30000,tables:t.tables,label:t.label,st:stOf(t),pno:t.pickup?t.pno:0};fire=fire||"prep"}
    else if(t.status==="served"){flashes[t.id]={kind:"srv",until:0,tables:t.tables,label:t.label,st:stOf(t),pno:t.pickup?t.pno:0};fire="srv"}
    else delete flashes[t.id];
  }
  stInit=true;
  if(newSt.has(view))newOrderAlert(view);
  else if(view==="floor"&&(fire==="srv"||fire==="qr"))waiterAlert(fire,fireText||"🔔 Order update");
  else if(fire==="qr"){if(view!=="kitchen"&&view!=="bar"&&view!=="guest")chime("neworder")}else if(fire&&view!=="guest")chime(fire);
  renderAlerts();
}
setInterval(()=>{const before=Object.keys(flashes).length;flashFor([]);if(Object.keys(flashes).length!==before){whenFree(renderAlerts);if(!dragging)whenFree(render)}},2000);
document.addEventListener("click",e=>{const b=e.target.closest("[data-snd]");if(!b)return;
  if(soundOn&&!audioReady){unlockAudio();setTimeout(()=>chime("prep"),250);return}
  soundOn=!soundOn;try{localStorage.setItem("t57-sound",soundOn?"1":"0")}catch(_){}
  updSnd();if(soundOn)chime("prep");toast(soundOn?"Sound on":"Muted — tables still flash")});
setTimeout(updSnd,0);

let lastNewIds=null;
