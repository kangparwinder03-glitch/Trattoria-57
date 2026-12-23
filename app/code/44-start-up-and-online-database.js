// ---------- boot ----------
setDate(todayKey());
fit();applyCam();startStaffStores();route();applyArea();
// ---------- shared database for the standalone website (Supabase) ----------
// Inside Claude the app uses Claude's database. Opened anywhere else (GitHub website, tablets),
// it uses this Supabase project, with the same doc/collection calls.
const SUPA_URL="https://uzrkewizkqdnqpovwune.supabase.co";
const SUPA_KEY="sb_publishable_Hix2EgA_xpjxMYFvmarVIQ_Hj0qx3YM";
const SUPA_LIB="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js";
function loadSupaLib(src){return new Promise((res,rej)=>{if(window.supabase&&window.supabase.createClient){res(window.supabase);return}
  const s=document.createElement("script");s.src=src||SUPA_LIB;s.async=true;s.onload=()=>window.supabase?res(window.supabase):rej(new Error("no lib"));s.onerror=()=>rej(new Error("lib failed"));document.head.appendChild(s)})}
function makeSupaDb(sb){
  const TB="t57_docs",subs=new Set(),inflight={},lastSent={};
  const err=e=>{const x=new Error((e&&e.message)||"db error");x.code=(e&&/fetch|network|Failed/i.test(e.message||""))?"unavailable":"unknown";return x};
  const snapDoc=(coll,id,row,pending)=>({id,exists:!!row,data:()=>row?clone(row.data):undefined,metadata:{fromCache:false,hasPendingWrites:!!pending,updatedAt:(row&&row.updated_at)||""}});
  const okWhere=(data,w)=>w.every(([f,op,v])=>{const a=data?data[f]:undefined;return op==="=="?a===v:op===">="?a>=v:op==="<="?a<=v:op===">"?a>v:op==="<"?a<v:true});
  const applyWhere=(q,w)=>{w.forEach(([f,op,v])=>{const col=typeof v==="number"?"data->"+f:"data->>"+f;const m={"==":"eq",">=":"gte","<=":"lte",">":"gt","<":"lt"}[op];if(m)q=q.filter(col,m,typeof v==="number"?v:String(v))});return q};
  async function fetchColl(coll,w){let q=sb.from(TB).select("id,data").eq("coll",coll);q=applyWhere(q,w);const {data,error}=await q.limit(5000);if(error)throw err(error);return (data||[]).filter(r=>okWhere(r.data,w))}
  async function fetchDoc(coll,id){const {data,error}=await sb.from(TB).select("id,data,updated_at").eq("coll",coll).eq("id",id).maybeSingle();if(error)throw err(error);return data}
  function refreshAll(coll){subs.forEach(s=>{if(!coll||s.coll===coll)s.kick()})}
  // Data use (Supabase free plan = 5 GB a month): a change arrives over the live connection WITH the changed item,
  // so we update our copy from that instead of downloading the whole list again on every tablet.
  let chan=null,live=false,newest=0;
  const seen=t=>{const v=Date.parse(t||"")||0;if(v>newest)newest=v};
  function onChange(p){const ev=p.eventType,nw=p.new||{},od=p.old||{},c=nw.coll||od.coll;seen(nw.updated_at);
    if(!c){refreshAll();return}
    const full=ev==="DELETE"?od.id!=null:(nw.id!=null&&nw.data&&typeof nw.data==="object"&&!(p.errors&&p.errors.length));
    subs.forEach(s=>{if(s.coll!==c)return;if(!full){s.kick();return}s.apply(ev==="DELETE"?null:{id:nw.id,data:nw.data,updated_at:nw.updated_at},od.id)})}
  function ensureChannel(){if(chan)return;chan=sb.channel("t57-all").on("postgres_changes",{event:"*",schema:"public",table:TB},onChange)
    .subscribe(st=>{if(st==="SUBSCRIBED"){live=true;refreshAll()}else if(st==="CHANNEL_ERROR"||st==="TIMED_OUT"||st==="CLOSED")live=false})}
  // safety net if live updates drop: once a minute ask only "when did anything last change?" (a few bytes),
  // and download again only if something changed that we didn't hear about. Used to re-download everything every 20s.
  async function check(){if(document.hidden||!subs.size)return;if(!live){refreshAll();return}
    try{const {data,error}=await sb.from(TB).select("updated_at").order("updated_at",{ascending:false}).limit(1);if(error||!data||!data[0])return;
      const v=Date.parse(data[0].updated_at)||0;if(!newest){newest=v;return}if(v>newest){newest=v;refreshAll()}}catch(_){}}
  setInterval(check,60000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)check()});
  function listen(coll,id,w,cb,ecb){
    ensureChannel();let alive=true,t=null,running=false,again=false,loaded=false,rows=null;
    const k=coll+"/"+id;
    const emitDoc=row=>{const same=row&&lastSent[k]&&JSON.stringify(row.data)===lastSent[k];cb(snapDoc(coll,id,row,same))};
    const emitColl=()=>{const arr=[...rows].map(([i,d])=>({id:i,data:d}));cb({docs:arr.map(r=>snapDoc(coll,r.id,r,false)),size:arr.length,empty:!arr.length})};
    const run=async()=>{if(!alive)return;if(running){again=true;return}running=true;
      try{if(id){if(inflight[k]){running=false;setTimeout(run,300);return}
          const row=await fetchDoc(coll,id);if(!alive)return;loaded=true;emitDoc(row)}
        else{const r=await fetchColl(coll,w);if(!alive)return;rows=new Map(r.map(x=>[x.id,x.data]));loaded=true;emitColl()}}
      catch(e){if(ecb)ecb(err(e))}
      running=false;if(again){again=false;run()}};
    const s={coll,kick:()=>{clearTimeout(t);t=setTimeout(run,120)},
      // one item changed (row) or was deleted (row=null, oldId): update our copy without downloading anything
      apply:(row,oldId)=>{if(!alive)return;if(!loaded||running){s.kick();return}
        const i=row?row.id:oldId;
        if(id){if(i!==id)return;if(inflight[k]){s.kick();return}emitDoc(row);return}
        if(row&&okWhere(row.data,w))rows.set(i,row.data);else if(rows.has(i))rows.delete(i);else return;
        emitColl()}};
    subs.add(s);run();
    return ()=>{alive=false;subs.delete(s);if(!subs.size)setTimeout(()=>{if(!subs.size&&chan){try{sb.removeChannel(chan)}catch(_){}chan=null;live=false}},8000)};
  }
  function docRef(coll,id){const k=coll+"/"+id;return {id,
    get:async()=>snapDoc(coll,id,await fetchDoc(coll,id),false),
    set:async data=>{inflight[k]=(inflight[k]||0)+1;lastSent[k]=JSON.stringify(data);
      try{const {error}=await sb.from(TB).upsert({coll,id,data,updated_at:new Date().toISOString()});if(error)throw err(error)}finally{inflight[k]--}},
    update:async fields=>{inflight[k]=(inflight[k]||0)+1;try{const {error}=await sb.rpc("t57_merge",{c:coll,i:id,patch:fields});if(error)throw err(error)}finally{inflight[k]--}},
    delete:async()=>{const {error}=await sb.from(TB).delete().eq("coll",coll).eq("id",id);if(error)throw err(error)},
    onSnapshot:(cb,ecb)=>listen(coll,id,null,cb,ecb)}}
  // true = this tablet got it; false = another tablet already has it
  async function claim(coll,id,data){const {error}=await sb.from(TB).insert({coll,id,data:data||{},updated_at:new Date().toISOString()});
    if(!error)return true;if(error.code==="23505"||/duplicate|conflict/i.test(error.message||""))return false;throw err(error)}
  function query(coll,w){return {where:(f,op,v)=>query(coll,w.concat([[f,op,v]])),doc:id=>docRef(coll,id),
    changedSince:async since=>{let q=sb.from(TB).select("id,data,updated_at").eq("coll",coll);if(since)q=q.gt("updated_at",since);
      const {data,error}=await q.limit(5000);if(error)throw err(error);return data||[]},
    get:async()=>{const rows=await fetchColl(coll,w);return {docs:rows.map(r=>snapDoc(coll,r.id,r,false)),size:rows.length,empty:!rows.length}},
    onSnapshot:(cb,ecb)=>listen(coll,null,w,cb,ecb)}}
  return {collection:name=>query(name,[]),doc:path=>{const [c,i]=path.split("/");return docRef(c,i)},claim,supa:true};
}

