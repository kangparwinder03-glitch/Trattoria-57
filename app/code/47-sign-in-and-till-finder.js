// ---------- lockdown: tablets sign in once; customers' phones (QR menu) use a limited guest connection ----------
let sbc=null,sbUser="";
const isLocked=()=>{try{return localStorage.getItem("t57-locked")==="1"}catch(_){return false}};
function makeGuestDb(sb){
  let cache=null,busy=false;const subs=new Set(),ns=TRAIN?"train":"";
  const base=n=>String(n).replace(/^train_/,"");
  async function pull(){if(busy)return;busy=true;try{const {data,error}=await sb.rpc("t57_guest",{ns,d:dateKey});if(!error){cache=data||{};subs.forEach(s=>s())}}catch(_){}busy=false}
  setInterval(()=>{if(!document.hidden)pull()},15000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)pull()});pull();
  const sd=(id,data)=>({id,exists:data!=null,data:()=>data==null?undefined:clone(data),metadata:{fromCache:false,hasPendingWrites:false}});
  const docData=(c,id)=>{if(!cache)return undefined;c=base(c);
    if(c==="plan23")return id===dateKey?cache.plan:undefined;
    if(c==="stock")return id==="main"?cache.stock:undefined;
    if(c==="settings")return id==="menu"?cache.menu:id==="main"?cache.main:id==="live"?cache.live:undefined;
    const arr=c==="tickets"?cache.tickets:c==="calls"?cache.calls:null;const r=arr&&arr.find(x=>x.id===id);return r?r.data:undefined};
  const rows=(c,w)=>{if(!cache)return [];c=base(c);const arr=(c==="tickets"?cache.tickets:c==="calls"?cache.calls:[])||[];
    return arr.filter(r=>r&&r.data&&w.every(([f,op,v])=>{const a=r.data[f];return op==="=="?a===v:op===">="?a>=v:op==="<="?a<=v:op===">"?a>v:op==="<"?a<v:true}))};
  const many=r=>({docs:r.map(x=>sd(x.id,x.data)),size:r.length,empty:!r.length});
  function docRef(c,id){return {id,
    get:async()=>{if(!cache)await pull();return sd(id,docData(c,id))},
    set:async d=>{const {data,error}=await sb.rpc("t57_guest_put",{c,i:id,d});if(error||data!==true){const e=new Error("not allowed");e.code="denied";throw e}setTimeout(pull,300)},
    update:async()=>{},delete:async()=>{},
    onSnapshot:cb=>{let last;const s=()=>{const d=docData(c,id),j=JSON.stringify(d===undefined?null:d);if(j===last)return;last=j;cb(sd(id,d))};subs.add(s);if(cache)s();return ()=>subs.delete(s)}}}
  function query(c,w){return {where:(f,op,v)=>query(c,w.concat([[f,op,v]])),doc:id=>docRef(c,id),
    get:async()=>{if(!cache)await pull();return many(rows(c,w))},
    onSnapshot:cb=>{let last;const s=()=>{const r=rows(c,w),j=JSON.stringify(r);if(j===last)return;last=j;cb(many(r))};subs.add(s);if(cache)s();return ()=>subs.delete(s)}}}
  return {collection:n=>query(n,[]),doc:p=>{const i=p.indexOf("/");return docRef(p.slice(0,i),p.slice(i+1))},supa:true,guest:true};
}
function showLogin(after,cancelable){
  let ov=$("loginOv");
  if(!ov){ov=document.createElement("div");ov.id="loginOv";ov.className="loginov";document.body.appendChild(ov)}
  ov.innerHTML=`<form class="loginbox" autocomplete="on"><img src="icon-192.png" alt="" width="72" height="72"><h2>Sign in this tablet</h2>
    <p>Use the restaurant login. You only need to do this once on each tablet.</p>
    <input id="lgEmail" type="email" placeholder="Restaurant email" autocomplete="username" required>
    <input id="lgPass" type="password" placeholder="Password" autocomplete="current-password" required>
    <div id="lgErr" class="lgerr"></div>
    <button class="btn pri" type="submit">Sign in</button>${cancelable?`<button class="btn sec" type="button" data-lgx>Not now</button>`:""}</form>`;
  ov.classList.add("show");setTimeout(()=>$("lgEmail").focus(),100);
  ov.querySelector("[data-lgx]")?.addEventListener("click",()=>ov.classList.remove("show"));
  ov.querySelector("form").onsubmit=async e=>{e.preventDefault();const btn=ov.querySelector("button[type=submit]");btn.disabled=true;$("lgErr").textContent="";
    try{const {data,error}=await sbc.auth.signInWithPassword({email:$("lgEmail").value.trim(),password:$("lgPass").value});
      if(error)throw error;sbUser=(data.user&&data.user.email)||"";try{sbc.realtime.setAuth(data.session.access_token)}catch(_){}
      ov.classList.remove("show");toast("🔐 Signed in — this tablet stays signed in");after&&after()}
    catch(err){btn.disabled=false;$("lgErr").textContent=/invalid/i.test(err.message||"")?"Wrong email or password":"Couldn't sign in — check the internet and try again"}};
}
function openSignIn(){
  if(!sbc){toast("Sign-in only works on the restaurant website");return}
  if(!sbUser){showLogin(()=>{if(!db||db.guest)startDb(makeSupaDb(sbc));else location.reload()},true);return}
  ask("This tablet is signed in",`Signed in as ${sbUser}. Sign out only if you're giving this tablet away — it will stop working until someone signs in again.`,async()=>{try{await sbc.auth.signOut()}catch(_){}sbUser="";location.reload()},"Sign out");
}
function makeSbc(lib){
  const tFetch=(url,opts)=>{opts=opts||{};const ac=new AbortController(),tm=setTimeout(()=>ac.abort(),12000);
    if(opts.signal){if(opts.signal.aborted)ac.abort();else opts.signal.addEventListener("abort",()=>ac.abort())}
    return fetch(url,Object.assign({},opts,{signal:ac.signal})).finally(()=>clearTimeout(tm))};
  sbc=lib.createClient(SUPA_URL,SUPA_KEY,{auth:{persistSession:true,autoRefreshToken:true,storageKey:"t57-auth",lock:async(n,t,fn)=>await fn()},global:{fetch:tFetch}});
}
async function bootSupa(lib){
  makeSbc(lib);
  let session=null;try{session=(await sbc.auth.getSession()).data.session}catch(_){}
  if(session){sbUser=(session.user&&session.user.email)||"";try{sbc.realtime.setAuth(session.access_token)}catch(_){}}
  let locked=isLocked();
  try{const r=await sbc.rpc("t57_locked");if(!r.error&&r.data===true){locked=true;try{localStorage.setItem("t57-locked","1")}catch(_){}}}catch(_){}
  // if this tablet ever loses its sign-in, ask straight away rather than showing an empty floor
  try{sbc.auth.onAuthStateChange(ev=>{if(ev==="SIGNED_OUT"&&isLocked()&&view!=="guest"&&!(db&&db.guest)){sbUser="";setStatus("local","Not signed in");showLogin(()=>location.reload(),false)}})}catch(_){}
  if(session){if(await findTill())return;startDb(makeSupaDb(sbc));setInterval(()=>{if(!document.hidden&&!appBusy())findTill()},150000);return}
  if(!locked){startDb(makeSupaDb(sbc));return}
  if(view==="guest"){startDb(makeGuestDb(sbc));return}
  setStatus("local","Not signed in");showLogin(()=>startDb(makeSupaDb(sbc)),false);
}
// ---- staff tablets on the website move over to the till computer when it's running on the same Wi-Fi ----
let myIp=null,myIpAt=0;
async function publicIp(){if(myIp&&Date.now()-myIpAt<1800000)return myIp;
  try{const ac=new AbortController(),tm=setTimeout(()=>ac.abort(),4000);const r=await fetch("https://api.ipify.org?format=json",{signal:ac.signal,cache:"no-store"});clearTimeout(tm);myIp=(await r.json()).ip||null;myIpAt=Date.now()}catch(_){myIp=null}
  return myIp}
async function findTill(){
  try{if(window.T57_HUB||window.claude||view==="guest"||/Android|Electron/i.test(navigator.userAgent)||/[?&]online\b/.test(location.search))return false;
    let g=0;try{g=+sessionStorage.getItem("t57-hubtry")||0}catch(_){}if(Date.now()-g<600000)return false;
    const {data,error}=await sbc.from("t57_docs").select("data").eq("coll","hub").eq("id","main").maybeSingle();
    const h=!error&&data&&data.data;if(!h||!h.url||!h.pub||Date.now()-(+h.at||0)>330000)return false;
    if(await publicIp()!==h.pub)return false;   // not in the restaurant (e.g. checking from home): stay online
    try{sessionStorage.setItem("t57-hubtry",String(Date.now()))}catch(_){}
    try{keepCarts()}catch(_){}
    location.replace(h.url+(devId?"?dev="+devId:"")+location.hash);return true}catch(_){return false}}
// ---- opened from the till computer ----
let hubMode="";
function hubBadge(m){hubMode=m;document.body.dataset.hub=m}
function showHubLogin(after){
  let ov=$("loginOv");if(!ov){ov=document.createElement("div");ov.id="loginOv";ov.className="loginov";document.body.appendChild(ov)}
  ov.innerHTML=`<form class="loginbox" autocomplete="on"><img src="icon-192.png" alt="" width="72" height="72"><h2>Link this tablet to the till</h2>
    <p>Sign in once with the restaurant login. This tablet then works from the till computer.</p>
    <input id="lgEmail" type="email" placeholder="Restaurant email" autocomplete="username" required>
    <input id="lgPass" type="password" placeholder="Password" autocomplete="current-password" required>
    <div id="lgErr" class="lgerr"></div><button class="btn pri" type="submit">Sign in</button></form>`;
  ov.classList.add("show");setTimeout(()=>$("lgEmail").focus(),100);
  ov.querySelector("form").onsubmit=async e=>{e.preventDefault();const btn=ov.querySelector("button[type=submit]");btn.disabled=true;$("lgErr").textContent="";
    const email=$("lgEmail").value.trim(),password=$("lgPass").value;
    try{const r=await fetch("/hub/pair",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password,name:navigator.platform||""})});
      const j=await r.json().catch(()=>({}));if(!r.ok||!j.token)throw new Error(j.error||"Couldn't link");
      try{localStorage.setItem("t57-hub-token",j.token)}catch(_){}
      // also sign in online, so this tablet can carry on if the till computer is ever off
      if(sbc){try{const {data}=await sbc.auth.signInWithPassword({email,password});sbUser=(data&&data.user&&data.user.email)||""}catch(_){}}
      ov.classList.remove("show");toast("🔐 Linked to the till computer");after(j.token)}
    catch(err){btn.disabled=false;$("lgErr").textContent=/fetch|network|Failed/i.test(err.message)?"Can't reach the till computer: is it on?":err.message}};
}
async function bootHub(){
  const H=window.T57_HUB||{};let tok=H.token||"";if(!tok)try{tok=localStorage.getItem("t57-hub-token")||""}catch(_){}
  setStatus("saving","Connecting to the till…");
  const libP=loadSupaLib("/hub/lib/supabase.js").then(l=>{if(!sbc)makeSbc(l);return l}).catch(()=>null);
  let p=tok?await makeHubDb(tok).ping():null;
  if(!tok||(p&&!p.linked)){await libP;tok=await new Promise(done=>showHubLogin(done))}
  const hubDb=makeHubDb(tok);
  let onlineDb=null;
  const online=async()=>{if(onlineDb)return onlineDb;if(!await libP||!sbc)return null;
    try{const ss=(await sbc.auth.getSession()).data.session;if(!ss)return null;sbUser=(ss.user&&ss.user.email)||"";try{sbc.realtime.setAuth(ss.access_token)}catch(_){}}catch(_){return null}
    onlineDb=makeSupaDb(sbc);return onlineDb};
  // the till computer's own screen: straight onto this computer once its first copy from online is done
  // (until then it works online, or waits: saving into the empty copy could wipe a day's bookings)
  p=await hubDb.ping();
  if(H.token&&p&&p.ready){startDb(makeFlexDb(hubDb));hubBadge("till");return}
  let first=hubDb;if(!(p&&p.ready)){const o=await online();if(o)first=o}
  const flex=makeFlexDb(first);startDb(flex);hubBadge(first===hubDb?"till":"online");
  hubDb.watch(async up=>{
    if(!up&&flex.now===hubDb){const o=await online();if(o&&flex.now===hubDb){flex.switchTo(o);hubBadge("online");toast("☁ The till computer isn't answering: carrying on online",4500)}}
    else if(up&&flex.now!==hubDb){try{await hubDb.api({op:"pullnow"},20000)}catch(_){}
      flex.switchTo(hubDb);hubBadge("till");toast("🖥 Back on the till computer",3000)}});
}
function startDb(d){db=TRAIN?nsDb(d):d;subscribeLive();subscribePrinters();subscribeAlexa();subscribe();subscribeSettings();subscribeTickets();startStaffStores();gIdx=null}
if(window.claude&&typeof window.claude.use==="function"){
  window.claude.use("db").then(d=>{if(!d){setStatus("local","This device");return}startDb(d)}).catch(()=>setStatus("local","This device"));
}else if(window.T57_HUB&&view!=="guest"){
  bootHub().catch(()=>setStatus("local","Can't reach the till computer"));
}else if(SUPA_URL&&location.protocol.startsWith("http")){
  setStatus("saving","Connecting…");
  loadSupaLib().then(bootSupa).catch(()=>setStatus("local","Offline — this device only"));
}

// ── app feel: a tiny tick on the buttons that matter, no long-press copy menus ──
document.addEventListener("pointerdown",e=>{const b=e.target.closest&&e.target.closest('[data-f="send"],[data-f="close"],[data-pay],#confYes,[data-cuadd],[data-xlmake],[data-tpay],[data-pdone],.add');
  if(b&&!b.disabled&&navigator.vibrate)try{navigator.vibrate(b.classList.contains("add")?6:12)}catch(err){}},{passive:true,capture:true});
document.addEventListener("contextmenu",e=>{if(!(e.target.closest&&e.target.closest("input,textarea")))e.preventDefault()});
})();

// ---------- computer with a mouse: sideways-scrolling rows (guest names, categories, buttons) ----------
// A tablet swipes these sideways; a mouse can't, so here the wheel moves them sideways and you can click-and-drag them.
// Only the mouse is handled: touch and pen work exactly as before.
(function(){
  const scrolls=(cs,o,a,b)=>/auto|scroll/.test(cs[o])&&a>b+1;
  // the nearest thing under the mouse that scrolls; it counts only if it scrolls sideways and not up/down
  function rowAt(t){for(let el=t&&t.nodeType===1?t:t&&t.parentElement;el&&el!==document.body&&el!==document.documentElement;el=el.parentElement){
    const cs=getComputedStyle(el),x=scrolls(cs,"overflowX",el.scrollWidth,el.clientWidth),y=scrolls(cs,"overflowY",el.scrollHeight,el.clientHeight);
    if(y)return null;if(x)return el}return null}
  addEventListener("wheel",e=>{if(e.ctrlKey||e.shiftKey||Math.abs(e.deltaX)>=Math.abs(e.deltaY))return;
    const r=rowAt(e.target);if(!r)return;e.stopPropagation();
    const max=r.scrollWidth-r.clientWidth;if((e.deltaY<0&&r.scrollLeft<=0)||(e.deltaY>0&&r.scrollLeft>=max-1))return;
    r.scrollLeft+=e.deltaY*(e.deltaMode===1?40:e.deltaMode===2?r.clientWidth:1);e.preventDefault()},{passive:false,capture:true});
  // click and drag sideways (a plain click still presses the button)
  let drag=null,eat=false;
  addEventListener("pointerdown",e=>{if(e.pointerType!=="mouse"||e.button!==0||e.target.closest("input,textarea,select"))return;
    const r=rowAt(e.target);if(r)drag={r,x:e.clientX,l:r.scrollLeft,on:false}},true);
  addEventListener("pointermove",e=>{if(!drag)return;if(!(e.buttons&1)){drag=null;return}const dx=e.clientX-drag.x;
    if(!drag.on&&Math.abs(dx)>6){drag.on=true;drag.r.style.cursor="grabbing"}if(drag.on){drag.r.scrollLeft=drag.l-dx;e.preventDefault()}},true);
  const end=()=>{if(drag&&drag.on){eat=true;drag.r.style.cursor="";setTimeout(()=>eat=false,0)}drag=null};
  addEventListener("pointerup",end,true);addEventListener("pointercancel",end,true);
  addEventListener("click",e=>{if(eat){eat=false;e.stopPropagation();e.preventDefault()}},true);
})();
