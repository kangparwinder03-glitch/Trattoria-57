// ---------- the till computer (Windows app) as the restaurant hub ----------
// Opened from the till computer (http://<till>:5757/), the tablets save and load everything there over the Wi-Fi:
// fast, and no internet data used. The till copies every change online within seconds. If the till goes off,
// the tablet switches to the online database by itself, and moves back when the till is on again.
function makeHubDb(tok){
  const subs=new Set(),inflight={},lastSent={};
  const snapDoc=(id,row,pending)=>({id,exists:!!row,data:()=>row?clone(row.data):undefined,metadata:{fromCache:false,hasPendingWrites:!!pending}});
  const okWhere=(data,w)=>w.every(([f,op,v])=>{const a=data?data[f]:undefined;return op==="=="?a===v:op===">="?a>=v:op==="<="?a<=v:op===">"?a>v:op==="<"?a<v:true});
  async function api(q,ms){const ac=new AbortController(),tm=setTimeout(()=>ac.abort(),ms||8000);let r;
    try{r=await fetch("/hub/api",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+tok},body:JSON.stringify(q),signal:ac.signal,cache:"no-store"})}
    catch(e){const x=new Error("till computer unreachable");x.code="unavailable";throw x}finally{clearTimeout(tm)}
    let j=null;try{j=await r.json()}catch(_){}
    if(r.status===401){const e=new Error("tablet not linked");e.code="unlinked";throw e}
    if(r.status===503){const e=new Error((j&&j.error)||"till not ready");e.code="unavailable";throw e}
    if(!r.ok){const e=new Error((j&&j.error)||"till error");e.code="unknown";throw e}return j}
  function refreshAll(){subs.forEach(s=>s.kick())}
  let es=null;
  function openStream(){if(es)return;try{es=new EventSource("/hub/events?t="+encodeURIComponent(tok));
    es.addEventListener("hello",()=>refreshAll());   // (re)connected: catch up on anything missed
    es.onmessage=m=>{let ev;try{ev=JSON.parse(m.data)}catch(_){return}subs.forEach(s=>{if(s.coll===ev.coll)s.apply(ev.data==null?null:{id:ev.id,data:ev.data},ev.id)})};
    es.onerror=()=>{}}catch(_){}}
  function closeStream(){if(es){try{es.close()}catch(_){}es=null}}
  function listen(coll,id,w,cb,ecb){
    openStream();let alive=true,t=null,running=false,again=false,loaded=false,rows=null;const k=coll+"/"+id;
    const emitDoc=row=>{const same=row&&lastSent[k]&&JSON.stringify(row.data)===lastSent[k];cb(snapDoc(id,row,same))};
    const emitColl=()=>{const arr=[...rows].map(([i,d])=>({id:i,data:d}));cb({docs:arr.map(r=>snapDoc(r.id,r,false)),size:arr.length,empty:!arr.length})};
    const run=async()=>{if(!alive)return;if(running){again=true;return}running=true;
      try{if(id){if(inflight[k]){running=false;setTimeout(run,300);return}
          const row=await api({op:"get",coll,id});if(!alive)return;loaded=true;emitDoc(row)}
        else{const r=await api({op:"list",coll,where:w});if(!alive)return;rows=new Map(r.map(x=>[x.id,x.data]));loaded=true;emitColl()}}
      catch(e){if(alive&&ecb)ecb(e)}
      running=false;if(again){again=false;run()}};
    const s={coll,kick:()=>{clearTimeout(t);t=setTimeout(run,120)},
      apply:(row,oldId)=>{if(!alive)return;if(!loaded||running){s.kick();return}const i=row?row.id:oldId;
        if(id){if(i!==id)return;if(inflight[k]){s.kick();return}emitDoc(row);return}
        if(row&&okWhere(row.data,w))rows.set(i,row.data);else if(rows.has(i))rows.delete(i);else return;emitColl()}};
    subs.add(s);run();
    return ()=>{alive=false;subs.delete(s)};
  }
  function docRef(coll,id){const k=coll+"/"+id;return {id,
    get:async()=>snapDoc(id,await api({op:"get",coll,id}),false),
    set:async data=>{inflight[k]=(inflight[k]||0)+1;lastSent[k]=JSON.stringify(data);try{await api({op:"set",coll,id,data})}finally{inflight[k]--}},
    update:async patch=>{inflight[k]=(inflight[k]||0)+1;try{await api({op:"merge",coll,id,patch})}finally{inflight[k]--}},
    delete:async()=>{await api({op:"del",coll,id})},
    onSnapshot:(cb,ecb)=>listen(coll,id,null,cb,ecb)}}
  function query(coll,w){return {where:(f,op,v)=>query(coll,w.concat([[f,op,v]])),doc:id=>docRef(coll,id),
    changedSince:since=>api({op:"since",coll,since}),
    get:async()=>{const r=await api({op:"list",coll,where:w});return {docs:r.map(x=>snapDoc(x.id,x,false)),size:r.length,empty:!r.length}},
    onSnapshot:(cb,ecb)=>listen(coll,null,w,cb,ecb)}}
  // is the till still there? (checked every few seconds; 2 misses in a row = gone, 2 answers in a row = back)
  async function ping(){const ac=new AbortController(),tm=setTimeout(()=>ac.abort(),3500);
    try{const r=await fetch("/hub/ping?t="+encodeURIComponent(tok),{cache:"no-store",signal:ac.signal});return r.ok?await r.json():null}catch(_){return null}finally{clearTimeout(tm)}}
  function watch(fn){let up=null,ok=0,bad=0;
    const go=async()=>{const p=await ping();if(p&&p.ready){ok++;bad=0}else{bad++;ok=0}
      if(up!==true&&ok>=2){up=true;fn(true)}else if(up!==false&&bad>=2){up=false;fn(false)}};
    setInterval(go,4000);go()}
  return {collection:name=>query(name,[]),doc:path=>{const i=path.indexOf("/");return docRef(path.slice(0,i),path.slice(i+1))},
    claim:async(c,i,x)=>(await api({op:"claim",coll:c,id:i,data:x||{}})).ok,supa:true,hub:true,api,ping,watch,openStream,closeStream,refreshAll};
}
// One database for the rest of the app, which can move between the till computer and the online one without the
// screens noticing: everything that's listening is moved across and gets fresh data.
function makeFlexDb(first){
  let cur=first;const L=new Set();
  function reg(make,cb,ecb){const l={un:null,go(){try{l.un&&l.un()}catch(_){}l.un=make(cur).onSnapshot(cb,ecb)}};L.add(l);l.go();
    return ()=>{try{l.un&&l.un()}catch(_){}L.delete(l)}}
  function dref(c,id){const r=()=>cur.collection(c).doc(id);return {id,get:()=>r().get(),set:d=>r().set(d),update:f=>r().update(f),delete:()=>r().delete(),
    onSnapshot:(cb,ecb)=>reg(d=>d.collection(c).doc(id),cb,ecb)}}
  function q(c,w){const r=d=>w.reduce((x,[f,o,v])=>x.where(f,o,v),d.collection(c));
    return {where:(f,o,v)=>q(c,w.concat([[f,o,v]])),doc:id=>dref(c,id),get:()=>r(cur).get(),
      changedSince:async s=>{const x=r(cur);if(typeof x.changedSince==="function")return x.changedSince(s);const sn=await x.get();return sn.docs.map(d=>({id:d.id,data:d.data(),updated_at:""}))},
      onSnapshot:(cb,ecb)=>reg(r,cb,ecb)}}
  return {collection:n=>q(n,[]),doc:p=>{const i=p.indexOf("/");return dref(p.slice(0,i),p.slice(i+1))},
    claim:(c,i,x)=>cur.claim?cur.claim(c,i,x):Promise.resolve(true),supa:true,
    get now(){return cur},switchTo(d){if(d===cur)return;const was=cur;cur=d;L.forEach(l=>l.go());if(was&&was.closeStream)was.closeStream()}};
}

function showTrainPrint(){const b=$("trainPrn");if(!b)return;b.textContent=TRAIN_PRINT?"🖨 Print: ON":"🚫 Print: OFF";b.classList.toggle("off",!TRAIN_PRINT)}
function setTrainPrint(on){TRAIN_PRINT=!!on;try{on?localStorage.removeItem("t57-train-noprint"):localStorage.setItem("t57-train-noprint","1")}catch(e){}showTrainPrint();
  toast(on?"🖨 Training printouts ON: tickets and bills print, marked TRAINING":"🚫 Printing OFF: nothing prints while you practise",4000)}
if(TRAIN){document.body.classList.add("training");$("trainBar").hidden=false;showTrainPrint();$("trainPrn").onclick=()=>setTrainPrint(!TRAIN_PRINT);$("trainOff").onclick=()=>ask("Back to live on this device?","Real orders and bookings will show again.",()=>setTraining(false))}

// ---------- training mode & going live ----------
const NS_COLLS=["tickets","plan23","printjobs","calls","shifts","stock","guests","claims"];   // kept separate in training
function nsDb(d){const m=n=>NS_COLLS.includes(n)?"train_"+n:n;
  return {collection:n=>d.collection(m(n)),doc:p=>{const i=p.indexOf("/");return d.doc(m(p.slice(0,i))+p.slice(i))},claim:d.claim?(c,i,x)=>d.claim(m(c),i,x):undefined,supa:d.supa,guest:d.guest,base:d}}
function setTraining(on){try{on?localStorage.setItem("t57-train","1"):localStorage.removeItem("t57-train")}catch(e){}location.reload()}
function wipeLocalData(prefix){try{const ks=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&["tk-","p23-","c-"].some(x=>k.startsWith(prefix+x)))ks.push(k)}ks.forEach(k=>localStorage.removeItem(k))}catch(e){}}
let liveSince=0;try{liveSince=+localStorage.getItem("t57-liveSeen")||0}catch(e){}
function subscribeLive(){
  const base=db&&db.base?db.base:db;if(!base)return;
  base.doc("settings/live").onSnapshot(sn=>{if(!sn.exists)return;const d=sn.data()||{};const s=+d.since||0;
    if(s>liveSince){wipeLocalData("t57-");try{localStorage.setItem("t57-liveSeen",String(s))}catch(e){}
      liveSince=s;if(!TRAIN){toast("🚀 Gone live — test data cleared");setTimeout(()=>location.reload(),900)}}},()=>{});
}
async function goLive(){
  if(TRAIN){toast("Switch this device back to live first");return}
  ask("Go live and delete ALL test data?","Deletes every order, bill, booking, takeaway, shift, print job and out-of-stock mark made so far — on every device. Staff, PINs and settings are kept.",()=>{
    setTimeout(()=>ask("Are you sure? This can't be undone.","After this, everything that happens is real and shows on the day reports.",async()=>{
      toast("Clearing test data…");let n=0;
      if(db){for(const c of NS_COLLS){try{const sn=await db.collection(c).get();const ids=sn.docs.map(d=>d.id);
          for(let i=0;i<ids.length;i+=20){await Promise.all(ids.slice(i,i+20).map(id=>db.collection(c).doc(id).delete().then(()=>{n++}).catch(()=>{})));toast(`Clearing test data… ${n}`)}}catch(_){}}
        try{await db.doc("settings/live").set({since:Date.now()})}catch(_){toast("Couldn't finish — check the connection and try again");return}}
      else{try{localStorage.setItem("t57-liveSeen",String(Date.now()))}catch(_){}}
      wipeLocalData("t57-");["t57-waiter"].forEach(k=>{try{localStorage.removeItem(k)}catch(_){}});
      try{localStorage.setItem("t57-liveSeen",String(Date.now()))}catch(_){}
      toast(`🚀 You're live! ${n} test items deleted`);setTimeout(()=>location.reload(),1200);
    }),250)});
}

