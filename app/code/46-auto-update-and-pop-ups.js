// ---------- auto-update (website only): checks for a newer published version and refreshes ----------
const APP_BUILD="20261222141000";const APP_VER=147;   // both stamped by the publish script
function buildWhen(b){const m=/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)/.exec(b||"");if(!m)return "";
  const d=new Date(Date.UTC(+m[1],m[2]-1,+m[3],+m[4],+m[5]));return d.toLocaleDateString("en-GB",{day:"numeric",month:"short"})+" "+d.toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"})}
async function latestVer(){try{const r=await fetch("version.json?t="+Date.now(),{cache:"no-store"});if(!r.ok)return null;return await r.json()}catch(_){return null}}
async function fillVerCard(){const el=$("verState");if(!el)return;el.textContent="Checking for updates…";
  const v=await latestVer();if(!$("verState"))return;
  if(!v||!v.build){el.textContent="Couldn't check right now (no internet?)";return}
  if(v.build===APP_BUILD){el.innerHTML="✅ Up to date";$("verCard").classList.remove("new")}
  else{$("verCard").classList.add("new");el.innerHTML=`⬆ Version ${v.ver||"new"} is out — <b>tap to update now</b>`;$("verCard").dataset.go=v.build}}
function appBusy(){return !!(document.querySelector(".overlay.show")||dragging||sheetGroup||(document.activeElement&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)))}
// Loop guard: if we just refreshed for build X and still aren't running X (the page was still cached, or the
// published page and version.json don't match), don't refresh or nag again for X for 10 minutes.
const UPD_KEY="t57-upd-tried";
function updTried(){try{return JSON.parse(sessionStorage.getItem(UPD_KEY)||"null")}catch(_){return null}}
function updSnoozed(v){const t=updTried();return !!(t&&t.b===v&&Date.now()-t.at<600000)}
function goNewVersion(v,tries){
  const b=document.getElementById("updBtn");if(b)b.remove();   // the banner goes as soon as it's tapped
  if(!tries)toast("Updating…",4000);
  // never reload while a save is still on its way (tries for up to ~10s, then goes anyway: nothing is lost, it's all on the tablet)
  if(typeof writing!=="undefined"&&(writing||again)&&(tries||0)<20){setTimeout(()=>goNewVersion(v,(tries||0)+1),500);return}
  try{keepCarts()}catch(e){}
  try{sessionStorage.setItem(UPD_KEY,JSON.stringify({b:v,at:Date.now()}))}catch(_){}
  location.replace(location.pathname+"?v="+encodeURIComponent(v)+location.hash)}
function newVersion(v){
  if(updSnoozed(v)){const b=document.getElementById("updBtn");if(b)b.remove();return}
  if(!appBusy()){goNewVersion(v);return}
  let b=document.getElementById("updBtn");
  if(b&&b.dataset.v!==v){b.remove();b=null}
  if(!b){b=document.createElement("button");b.id="updBtn";b.className="updbtn";b.dataset.v=v;b.textContent="✨ New version ready — tap to update";b.onclick=()=>goNewVersion(v);document.body.appendChild(b)}
}
if(!window.claude&&location.protocol.startsWith("http")&&APP_BUILD!=="dev"){
  const chk=async()=>{try{const r=await fetch("version.json?t="+Date.now(),{cache:"no-store"});if(!r.ok)return;const v=(await r.json()).build;
    if(v&&v!==APP_BUILD)newVersion(v);else{const b=document.getElementById("updBtn");if(b)b.remove()}}catch(_){}};
  setTimeout(chk,4000);setInterval(chk,60000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)chk()});
}
// ---------- pop-ups: whichever opens last always sits on top (e.g. "Which printer?" over the QR screen) ----------
(()=>{const ovs=[...document.querySelectorAll(".overlay")];const was=new WeakMap();
  const mo=new MutationObserver(list=>{list.forEach(m=>{const el=m.target,on=el.classList.contains("show");
    // renumber from the bottom every time, so layers never creep up to the ceiling over a long service (a box could end up hidden behind the order screen)
    if(on&&!was.get(el)){const shown=ovs.filter(o=>o!==el&&o.classList.contains("show")).sort((a,b)=>(+a.style.zIndex||50)-(+b.style.zIndex||50));
      shown.forEach((o,i)=>o.style.zIndex=String(50+i));el.style.zIndex=String(Math.min(79,50+shown.length))}
    if(!on&&was.get(el))el.style.zIndex="";was.set(el,on)})});
  ovs.forEach(o=>{was.set(o,o.classList.contains("show"));mo.observe(o,{attributes:true,attributeFilter:["class"]})})})();
