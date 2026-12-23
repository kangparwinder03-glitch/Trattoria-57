// ---- bar staff take drinks orders from the bar screen ----
function barTake(){
  const gs=groupsOf(state.tables).slice().sort((a,b)=>(isBar(Math.min(...b))-isBar(Math.min(...a)))||Math.min(...a)-Math.min(...b));
  openX("bartake","Drinks order for…","Pick the table, or Walk-up for someone paying at the bar",e=>{
    const b=e.target.closest("[data-bt]");if(!b)return;closeX();
    if(b.dataset.bt==="walk"){if(dateKey!==todayKey())setDate(todayKey());openPickup(0,"menu");ord.walk=true}else openOrder(+b.dataset.bt,"menu");
    ord.barMode=true;ord.cat=CATS.find(k=>BAR_CATS.has(k));renderOrder()});
  $("xBody").typingHTML=`<button class="btpick walk" data-bt="walk">🚶 Walk-up · pay now</button><div class="btgrid">${gs.map(g=>{const busy=activeFor(g).length;
    return `<button class="btpick${busy?" busy":""}${isBar(Math.min(...g))?" isbar":""}" data-bt="${leadOf(g)}">${esc(gname(g))}${busy?"<small>open</small>":""}</button>`}).join("")}</div>`;
  $("xFoot").innerHTML=`<button class="btn sec" data-xdone style="max-width:none">Cancel</button>`}
$("barTake").onclick=()=>{if(!waiter&&staffList().length){toast("Who's on the bar? Pick your name");pickWaiter(barTake);return}barTake()};

