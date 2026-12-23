// ---- background redraws never happen under a finger ----
let touching=false;const deferred=new Set();
document.addEventListener("pointerdown",()=>{touching=true},true);
const touchEnd=()=>{touching=false;setTimeout(()=>{if(touching||!deferred.size)return;const d=[...deferred];deferred.clear();d.forEach(f=>{try{f()}catch(e){}})},180)};
document.addEventListener("pointerup",touchEnd,true);document.addEventListener("pointercancel",touchEnd,true);
function whenFree(f){if(touching){deferred.add(f);return}f()}
// what this order screen shows from the cloud; if none of it changed, there's nothing to redraw
function ordSig(){if(!ord)return "";try{return ordTickets().map(t=>t.id+":"+t.status+":"+(t.updatedAt||0)+":"+(t.closed?1:0)+":"+(t.wait?1:0)+":"+(t.printed?1:0)).join("|")+"#"+outbox.length}catch(e){return Math.random()+""}}
function refreshOrderIfChanged(){if(ord&&$("ordOv").classList.contains("show")&&ordSig()!==ord._sig)renderOrder()}
const strayFirst={};
function strayOrders(){const now=Date.now();
  groupsOf(state.tables).forEach(g=>{const L=leadOf(g);if(state.bookings[L]){delete strayFirst[L];return}
    // only orders nobody has touched for a while (a table move or payment in progress on another tablet updates them)
    const open=activeFor(g).filter(t=>!t.pickup&&t.date===dateKey&&now-Math.max(t.createdAt||0,t.updatedAt||0)>30000&&!tkBusy.has(t.id)&&!outbox.some(q=>q.id===t.id));
    if(!open.length){delete strayFirst[L];return}
    if(!strayFirst[L]){strayFirst[L]=now;setTimeout(()=>{try{strayOrders()}catch(e){}},21000);return}   // …and still like that 20s later
    if(now-strayFirst[L]<20000)return;delete strayFirst[L];
    const what=open.flatMap(t=>t.items.filter(x=>!x.v).map(x=>x.q+"× "+x.n)).slice(0,4).join(", ");
    state.bookings[L]={time:new Date().toTimeString().slice(0,5),walkin:true,guests:[{name:"⚠ Unpaid order",phone:""}],size:1,status:"confirmed",notes:"Found unpaid after the Wi-Fi came back: "+what,email:""};
    save();toast("⚠ "+gname(g)+" still has an unpaid order ("+what+") — it was added while the Wi-Fi was down",8000)})}
function ticketsChanged(){
  checkStatusChanges();
  if(typeof view!=="undefined"&&view==="report")renderReport();
  try{strayOrders()}catch(e){}
  if(!dragging)whenFree(render);
  whenFree(renderKitchen);
  whenFree(refreshOrderIfChanged);
  if(xKind==="closed"&&!coOpen&&coDay===dateKey)renderClosedRows();
  if(view==="guest")renderGuest();
  const newOnes=tickets.filter(t=>t.status==="new"&&!t.closed);
  updStationBadges();
  const ids=new Set(newOnes.map(t=>t.id));
  if(lastNewIds&&(view==="kitchen"||view==="bar")&&newOnes.some(t=>stOf(t)===view&&!lastNewIds.has(t.id)))toast(view==="bar"?"🍸 New drinks order":"🔔 New order in");
  lastNewIds=ids;
}

