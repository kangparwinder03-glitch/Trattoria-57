// ---------- sheet ----------
const TIMES=[];for(let h=12;h<=22;h++)for(const m of ["00","30"])TIMES.push(String(h).padStart(2,"0")+":"+m);
$("fTime").innerHTML=`<option value="">—</option>`+TIMES.map(t=>`<option>${t}</option>`).join("");
function groupFor(id){return groupsOf(state.tables).find(g=>g.includes(id))}
// ---- table turns: one table can hold several bookings in a day (e.g. 17:00 then 19:00) ----
// state.bookings[lead] is the party on (or due at) the table now; the rest wait in state.later and move up when the table frees.
const tMin=t=>{const m=/^(\d\d):(\d\d)$/.exec(t||"");return m?+m[1]*60+ +m[2]:null};
const turnMins=()=>settings.turn||90;   // 1h30 per booking unless changed in Settings (owner, 9 Dec)
const turnTxt=m=>Math.floor(m/60)+"h"+(m%60?String(m%60).padStart(2,"0"):"");
// ---- 22 Dec 2026: joined by the time, not for the whole day. Each later booking knows its own tables (tb), so 11+12 can be one party at
// 17:00 and two separate bookings at 19:00. state.groups is how the room stands for the bookings on the tables now (or due first).
// Later bookings saved before this have no tb: they take the one table they're on, or the whole join when the party needs it.
const sameSet=(a,b)=>a.length===b.length&&a.every(i=>b.includes(i));
function tablesOf(st,b){if(b.tb&&b.tb.length)return b.tb;const g=unitsOf(st.groups).find(u=>u.includes(b.table))||[b.table];if(g.length<2)return g;
  const p=PAIRS.find(p=>p.ids.includes(b.table)&&p.ids.every(i=>g.includes(i))),own=p?p.ids.slice():[b.table];return partyOf(b)>seatsOf(own)?g:own}
// tables joined for a party (Table 4, 10 and 11 on their own are just one table each)
const joinedUp=g=>g.length>1&&!pairName(g);
// a joined group as separate tables again: whole pairs (e.g. 10) stay together
const piecesOf=g=>{const keep=PAIRS.filter(p=>p.ids.every(i=>g.includes(i))).map(p=>p.ids.slice());return keep.concat(g.filter(i=>!keep.some(k=>k.includes(i))).map(i=>[i]))};
function laterFor(st,g){return Object.values(st.later||{}).filter(b=>tablesOf(st,b).some(i=>g.includes(i))).sort((a,c)=>(a.time||"").localeCompare(c.time||""))}
const newLaterId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const bareBk=b=>{const x=Object.assign({},b);delete x.table;delete x.id;delete x.tb;return cleanBooking(x)};
function tableDay(st,g){const L=leadOf(g),b=st.bookings[L],out=[];if(b)out.push({ref:"b:"+L,b,now:true});laterFor(st,g).forEach(x=>out.push({ref:"q:"+x.id,b:x}));return out}
function bkRef(st,ref){ref=String(ref||"");const id=ref.slice(2);return ref.startsWith("b:")?st.bookings[id]||null:ref.startsWith("q:")?(st.later||{})[id]||null:null}
function allBk(st){const units=unitsOf(st.groups),out=[];
  for(const L in st.bookings){const g=units.find(u=>u.includes(+L))||[+L];out.push({ref:"b:"+L,L:+L,b:st.bookings[L],g})}
  for(const id in st.later||{}){const b=st.later[id],g=tablesOf(st,b);out.push({ref:"q:"+id,L:leadOf(g),b,g,later:true})}
  return out.sort((a,c)=>(a.b.time||"").localeCompare(c.b.time||"")||(a.later?1:0)-(c.later?1:0))}
// other bookings on the same table less than one sitting (Settings: 2 hours unless changed) away from `time`
function clashesAt(st,g,time,skipRef){const t=tMin(time);if(t==null)return [];
  return allBk(st).filter(x=>x.g.some(i=>g.includes(i))&&x.ref!==skipRef&&x.b.status!=="noshow"&&x.b.status!=="cancelled").filter(x=>{const u=tMin(x.b.time);return u!=null&&Math.abs(u-t)<turnMins()})}
const clashTxt=list=>list.map(x=>`${x.b.time} ${(x.b.guests[0]&&x.b.guests[0].name)||"booking"} (${partyOf(x.b)})`).join(", ");
const seatedNow=(st,g)=>{const b=st.bookings[leadOf(g)];return !!(b&&b.walkin)||(st===state&&activeFor(g).length>0)};
// put a booking on a table: straight on if it's empty; ahead of the party there if they haven't sat down and the new one is earlier; otherwise next in line
// w = the tables it's for (not given: the whole table or join that L is part of)
function placeBooking(st,L,b,w){st.later=st.later||{};const g=unitsOf(st.groups).find(u=>u.includes(L))||[L];w=w&&w.length?w.slice():g.slice();const lead=leadOf(w);
  if(sameSet(w,g)&&!st.bookings[lead])st.bookings[lead]=b;
  else{const id=newLaterId();st.later[id]=Object.assign({},b,{table:lead,tb:w,id})}
  turnTables(st);return refOf(st,b)||"b:"+lead}
// bookings and walk-ins this tablet just put on a table, checked against every cloud copy for 15 seconds: if another tablet wrote
// the same table in the same second and ours was overwritten, it goes back on (walk-in in front of a booking not yet seated, else next in line)
const bkPend=[];
const pendBk=(L,b,w)=>bkPend.push({L:+L,w:w?w.slice():null,b:JSON.parse(JSON.stringify(b)),at:Date.now(),k:dateKey});
const dropPend=L=>{for(let i=bkPend.length-1;i>=0;i--)if(bkPend[i].L===+L)bkPend.splice(i,1)};
const sameBk=(x,y)=>!!(x&&y)&&x.time===y.time&&!!x.walkin===!!y.walkin&&(+x.size||0)===(+y.size||0)&&((x.guests[0]||{}).name||"")===((y.guests[0]||{}).name||"");
function checkBkPend(){const now=Date.now();let fixed=0;
  for(let i=bkPend.length-1;i>=0;i--){const p=bkPend[i];if(p.k!==dateKey||now-p.at>15000){bkPend.splice(i,1);continue}
    const g=groupFor(p.L);if(!g)continue;const L=leadOf(g);
    if(allBk(state).some(x=>sameBk(x.b,p.b))||(state.done||[]).some(d=>sameBk(d,p.b)&&(+d.paidAt||0)>=p.at&&d.label===gname(g)))continue;   // still there (or moved / finished since, on this table)
    const cur=state.bookings[L],b=JSON.parse(JSON.stringify(p.b));
    if(p.b.walkin&&cur&&!seatedNow(state,g)){const id=newLaterId();state.later=state.later||{};state.later[id]=Object.assign({},cur,{table:L,tb:g.slice(),id});state.bookings[L]=b}
    else placeBooking(state,L,b,p.w);
    fixed++;toast(`⚠ ${gname(g)} was changed on another device at the same moment — both are kept, check the table`,6000)}
  return fixed}
// when a table frees (paid, no-show, cancelled, moved) its next booking moves up; an earlier booking goes ahead of one not yet seated.
// Same answer on every tablet (it reuses the later booking's id), so two tablets doing it at once don't make copies.
// The earliest booking goes on first and the room is joined or split to suit it. One that needs two tables waits until both are free,
// and nothing booked after it can take those tables in front of it.
function turnTables(st){if(!st.later)st.later={};if(!Object.keys(st.later).length)return false;
  const taken=new Set(),P=[],up=[];let ch=false;
  for(const g of unitsOf(st.groups)){const L=leadOf(g),b=st.bookings[L];
    if(seatedNow(st,g)||(st===state&&activeFor(g).length)){g.forEach(i=>taken.add(i));continue}
    if(b)P.push({cur:true,L,b,w:g,t:tMin(b.time)==null?-1:tMin(b.time),id:""})}
  for(const id in st.later){const b=st.later[id];P.push({id,b,w:tablesOf(st,b),t:tMin(b.time)==null?9999:tMin(b.time)})}
  P.sort((a,c)=>a.t-c.t||(a.cur?0:1)-(c.cur?0:1)||(a.id<c.id?-1:a.id>c.id?1:0));
  for(const p of P){if(!p.w.some(i=>taken.has(i))&&!p.cur)up.push(p);p.w.forEach(i=>taken.add(i))}
  for(const p of up){const w=p.w;let gs=st.groups;
    if(!(w.length>1?gs.some(x=>sameSet(x,w)):!gs.some(x=>x.includes(w[0])))){
      const hit=gs.filter(x=>x.some(i=>w.includes(i))),left=hit.flat().filter(i=>!w.includes(i));
      gs=gs.filter(x=>!hit.includes(x)).concat(PAIRS.filter(q=>q.ids.every(i=>left.includes(i))).map(q=>q.ids.slice()));if(w.length>1)gs.push(w.slice())}
    const L=layoutFrom(gs);if(!L.ok)continue;
    delete st.later[p.id];let n=0;
    for(const c of P)if(c.cur&&c.w.some(i=>w.includes(i))&&st.bookings[c.L]===c.b){const id=n?p.id.slice(0,20)+"b"+n:p.id;n++;
      st.later[id]=Object.assign(clone(c.b),{table:c.L,tb:c.w.slice(),id});delete st.bookings[c.L]}
    st.groups=gs;st.tables=L.tables;st.bookings[leadOf(w)]=bareBk(p.b);ch=true}
  return ch}
// the tables you can book at a time of day: the ones booked around then as they'll stand, the rest apart again.
// A join nobody is booked on yet was made by hand, so it stays.
function unitsAt(st,t){const near=allBk(st).filter(x=>tMin(x.b.time)!=null&&Math.abs(tMin(x.b.time)-t)<turnMins()).sort((a,c)=>Math.abs(tMin(a.b.time)-t)-Math.abs(tMin(c.b.time)-t)||(a.ref<c.ref?-1:1));
  const used=new Set(),out=[];
  for(const x of near)if(!x.g.some(i=>used.has(i))){x.g.forEach(i=>used.add(i));out.push({g:x.g.slice(),x})}
  for(const u of unitsOf(st.groups)){const rest=u.filter(i=>!used.has(i)&&!isSpare(i));if(!rest.length)continue;
    if(rest.length===u.length&&(!joinedUp(u)||!st.bookings[leadOf(u)]))out.push({g:u});else (pairName(rest)&&pairName(u)?[rest]:piecesOf(rest)).forEach(g=>out.push({g}))}
  return out}
const GAP2=()=>Math.max(120,turnMins());   // the next sitting offered on a table is 2 hours later (owner, 22 Dec 2026): 17:30 → 19:30
const hm2=m=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
// ---- the floor plan by time: tap 17:00 or 19:00 above the plan to see how the room stands then ----
let layerT="";
function layerTimes(st){const s=new Set();let any=Object.keys(st.later||{}).length>0;
  for(const x of allBk(st)){const t=tMin(x.b.time);if(t==null)continue;if(!x.b.walkin)s.add(t);if(joinedUp(x.g)){any=true;const n=Math.ceil((t+GAP2())/30)*30;if(n<=22*60)s.add(n)}}
  if(!any)return [];
  const d=new Date(),now=dateKey===todayKey()?(d.getHours()<5?1440:0)+d.getHours()*60+d.getMinutes():-1;
  return [...s].filter(t=>t>now).sort((a,b)=>a-b).map(hm2)}
function layerState(st,tm){const t=tMin(tm),v={groups:[],tables:{},bookings:{},later:{},done:[],refs:{}};
  for(const {g,x} of unitsAt(st,t)){if(g.length>1)v.groups.push(g);if(x){v.bookings[leadOf(g)]=x.b;v.refs[leadOf(g)]=x.ref}}
  const on=new Set(Object.values(v.refs));
  for(const x of allBk(st))if(!on.has(x.ref)&&tMin(x.b.time)!=null&&tMin(x.b.time)>t)v.later[x.ref]=Object.assign(bareBk(x.b),{table:leadOf(x.g),tb:x.g.slice(),id:x.ref});
  v.tables=layoutFrom(v.groups).tables;return v}
function renderLayers(){const el=$("layerBar");if(!el)return;const ts=layerTimes(state);if(layerT&&!ts.includes(layerT))layerT="";
  const h=ts.length?`<span>🕐</span><button data-lt="" class="${layerT?"":"on"}">${dateKey===todayKey()?"Now":"First bookings"}</button>`+ts.map(t=>`<button data-lt="${t}" class="${t===layerT?"on":""}">${t}</button>`).join(""):"";
  if(el._h!==h){el.innerHTML=h;el._h=h;const was=document.body.classList.contains("haslayers");document.body.classList.toggle("haslayers",!!h);
    if(was!==!!h)setTimeout(()=>{if(!dragging){fit();animCam()}},0)}}   // make room for the row of times above the plan
function layerTap(id){const v=layerState(state,layerT),g=unitsOf(v.groups).find(u=>u.includes(id))||[id],ref=v.refs[leadOf(g)];
  if(!ref)openSheet(g[0],"add",{w:g,t:layerT});
  else if(ref.startsWith("q:"))openSheet(state.later[ref.slice(2)].table,ref);else openSheet(+ref.slice(2))}
