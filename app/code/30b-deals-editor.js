// ---- deals & offers editor (⭐ Manager → 🏷 Deals & offers, manager PIN) ----
// name + price + when it's on, then 1–5 choices (each: whole menu sections and/or single dishes), plus priced add-ons
let dlDraft=null,dlDirty=false;
const DL_MAX_SLOTS=5;
const CRS_PL={s:"starters",m:"mains",d:"desserts"};
function dlSrcLabel(f){if(!f.startsWith("cat:"))return f.slice(5);const [k,c]=f.slice(4).split("#");return "All "+k+(c?" "+(CRS_PL[c]||""):"")}
function openDealsEd(){dlDraft=JSON.parse(JSON.stringify(dealsNow()));dlDirty=false;
  openX("dealsed","🏷 Deals & offers","Make a deal: its name and price, when it's on, then the choices staff pick from underneath. Saves to every tablet.",e=>{
    const b=e.target.closest("button");if(!b)return;const d=b.dataset,D=d.di!=null?dlDraft[+d.di]:null;
    if(d.dlnew!=null){dlDraft.push({id:"d"+Date.now().toString(36),n:"",p:0,d:"",on:true,days:[],from:"",to:"",slots:[{l:"",from:[],later:false}],addons:[]});dlDirty=true;renderDealsEd();
      requestAnimationFrame(()=>{const i=[...$("xBody").querySelectorAll('[data-dlf="n"]')].pop();if(i){i.scrollIntoView({block:"center"});try{i.focus()}catch(_){}}});return}
    if(d.dlsave!=null){dlSave();return}
    if(d.dlcancel!=null){if(!dlDirty){closeX();return}ask("Throw away your deal changes?","Nothing has been saved yet.",()=>closeX());return}
    if(!D)return;
    if(d.dlday!=null){const v=+d.dlday,i=D.days.indexOf(v);if(i>=0)D.days.splice(i,1);else D.days.push(v)}
    else if(d.dlallday!=null){D.from="";D.to=""}
    else if(d.dlsadd!=null){if(D.slots.length<DL_MAX_SLOTS)D.slots.push({l:"",from:[],later:false})}
    else if(d.dlsdel!=null){D.slots.splice(+d.dlsdel,1)}
    else if(d.dlrm!=null){const [k,j]=d.dlrm.split("|").map(Number);D.slots[k].from.splice(j,1)}
    else if(d.dllater!=null){const S=D.slots[+d.dllater];S.later=!S.later}
    else if(d.dlaadd!=null){if(D.addons.length<6)D.addons.push({n:"",p:0})}
    else if(d.dladel!=null){D.addons.splice(+d.dladel,1)}
    else if(d.dlon!=null){D.on=!D.on}
    else if(d.dldel!=null){ask(`Delete ${D.n||"this deal"}?`,"It comes off every tablet when you save. Orders already sent keep it.",()=>{dlDraft.splice(+d.di,1);dlDirty=true;renderDealsEd()});return}
    else return;
    dlDirty=true;renderDealsEd()});
  renderDealsEd()}
function dlAddOptions(){const cats=CATS.filter(k=>k!=="Deals"&&k!=="Mixers"&&catHas(k));
  const own=cats.filter(isOwnSec);
  return `<option value="">＋ Add a menu section or a dish…</option><optgroup label="A whole section (new dishes join automatically)">${cats.map(k=>`<option value="cat:${esc(k)}">All ${esc(k)}</option>`).join("")}</optgroup>`+
    own.map(k=>`<optgroup label="${esc(k)} by course (new dishes join automatically)">${["s","m","d"].map(c=>`<option value="cat:${esc(k)}#${c}">All ${esc(k)} ${CRS_PL[c]}</option>`).join("")}</optgroup>`).join("")+
    cats.map(k=>`<optgroup label="${esc(k)}">${MENU.find(m=>m[0]===k)[1].filter(([n])=>!isPizzaAddon(n)).map(([n])=>`<option value="item:${esc(n)}">${esc(n)}</option>`).join("")}</optgroup>`).join("")}
function renderDealsEd(){if(xKind!=="dealsed")return;const opts=dlAddOptions();
  const days=[1,2,3,4,5,6,0];
  $("xBody").innerHTML=(dlDraft.length?"":`<p class="trial">No deals yet. Tap <b>＋ New deal</b>.</p>`)+dlDraft.map((D,i)=>`<div class="dlcard${D.on?"":" off"}">
    <div class="dlhead"><input data-di="${i}" data-dlf="n" maxlength="40" placeholder="Deal name, e.g. Monday Special" value="${esc(D.n)}"><label class="mep">£<input data-di="${i}" data-dlf="p" type="number" step="0.05" min="0" max="999" inputmode="decimal" value="${(+D.p||0).toFixed(2)}"></label></div>
    <input class="dldesc" data-di="${i}" data-dlf="d" maxlength="80" placeholder="What's included (shows on the tablets), e.g. Any starter, pizza or pasta and a coffee" value="${esc(D.d)}">
    ${(menuOv.secs||[]).length?`<div class="dlwhen"><span>Show in</span><select data-di="${i}" data-dlf="sec"><option value="">🏷 Deals tab</option>${menuOv.secs.map(x=>`<option value="${esc(x.n)}"${D.sec===x.n?" selected":""}>${esc(x.n)} tab</option>`).join("")}</select></div>`:""}
    <div class="dlwhen"><span>When?</span>${days.map(v=>`<button data-di="${i}" data-dlday="${v}" class="${D.days.includes(v)?"on":""}">${DAY_NAMES[v]}</button>`).join("")}
      <label>from <input data-di="${i}" data-dlf="from" type="time" value="${esc(D.from)}"></label><label>to <input data-di="${i}" data-dlf="to" type="time" value="${esc(D.to)}"></label>${D.from||D.to?`<button data-di="${i}" data-dlallday class="lnk">All day</button>`:""}
      <small>${D.days.length?"":"No days ticked = every day. "}Staff are warned if they ring it in outside these times.</small></div>
    ${D.slots.map((S,k)=>`<div class="dlslot"><div class="dlslh"><b>Choice ${k+1}</b><input data-di="${i}" data-dls="${k}" maxlength="30" placeholder="e.g. Starter" value="${esc(S.l)}">
${D.slots.length>1?`<button data-di="${i}" data-dlsdel="${k}" class="lnk dng" title="Remove this choice">🗑</button>`:""}</div>
      <div class="dlsrc">${S.from.map((f,j)=>`<button data-di="${i}" data-dlrm="${k}|${j}" class="${f.startsWith("cat:")?"cat":""}">${esc(dlSrcLabel(f))} ✕</button>`).join("")||`<em>Nothing yet — add a section or dishes</em>`}</div>
      <select data-di="${i}" data-dladd="${k}">${opts}</select></div>`).join("")}
    ${D.slots.length<DL_MAX_SLOTS?`<button data-di="${i}" data-dlsadd class="btn sec dlbtn">＋ Add a choice (${D.slots.length}/${DL_MAX_SLOTS})</button>`:""}
    <div class="dladdons"><b>Add-ons with a price</b> <small>e.g. Gluten free +£2.00 — charged on top of the deal</small>
      ${D.addons.map((a,k)=>`<div class="dlad"><input data-di="${i}" data-dlan="${k}" maxlength="40" placeholder="e.g. Gluten free pizza or pasta" value="${esc(a.n)}"><label class="mep">+£<input data-di="${i}" data-dlap="${k}" type="number" step="0.05" min="0" max="99" inputmode="decimal" value="${(+a.p||0).toFixed(2)}"></label><button data-di="${i}" data-dladel="${k}" class="lnk dng">🗑</button></div>`).join("")}
      ${D.addons.length<6?`<button data-di="${i}" data-dlaadd class="lnk">＋ Add-on</button>`:""}</div>
    <div class="dlfoot"><button data-di="${i}" data-dlon class="btn sec">${D.on?"⏸ Pause (hide from tablets)":"▶ Turn back on"}</button><button data-di="${i}" data-dldel class="btn dng">🗑 Delete deal</button></div>
  </div>`).join("")+`<button data-dlnew class="btn sec dlbtn" style="width:100%">＋ New deal</button>`;
  $("xFoot").innerHTML=`<button class="btn sec" data-dlcancel>Cancel</button><button class="btn pri" data-dlsave>${dlDirty?"💾 Save deals":"Save deals"}</button>`}
$("xBody").addEventListener("input",e=>{if(xKind!=="dealsed")return;const t=e.target,d=t.dataset;if(d.di==null)return;const D=dlDraft[+d.di];if(!D)return;
  if(d.dlf){D[d.dlf]=d.dlf==="p"?(+t.value||0):t.value}
  else if(d.dls!=null)D.slots[+d.dls].l=t.value;
  else if(d.dlan!=null)D.addons[+d.dlan].n=t.value;
  else if(d.dlap!=null)D.addons[+d.dlap].p=+t.value||0;
  else if(d.dladd!=null){const v=t.value;if(!v)return;const S=D.slots[+d.dladd];if(!S.from.includes(v))S.from.push(v);dlDirty=true;renderDealsEd();return}
  else return;
  dlDirty=true;const sv=$("xFoot").querySelector("[data-dlsave]");if(sv)sv.textContent="💾 Save deals"});
async function dlSave(){
  for(const D of dlDraft){const nm=(D.n||"").replace(/\s+/g," ").trim();
    if(!nm){toast("Every deal needs a name");return}
    if(dlDraft.filter(x=>(x.n||"").trim().toLowerCase()===nm.toLowerCase()).length>1){toast(`Two deals are called “${nm}”`);return}
    if(ITEMS[nm]&&!ITEMS[nm].deal){toast(`“${nm}” is already a dish on the menu — pick another name`);return}
    if(!(+D.p>0)){toast(`${nm}: type the price`);return}
    if((D.from&&!D.to)||(!D.from&&D.to)){toast(`${nm}: fill in both times, or neither`);return}
    const e=D.slots.findIndex(S=>!S.from.length);if(e>=0){toast(`${nm}: choice ${e+1} has nothing to pick from`);return}
    if(D.addons.some(a=>!(a.n||"").trim())){toast(`${nm}: an add-on has no name`);return}}
  const ov=cleanMenuOv(Object.assign({},menuOv,{deals:dlDraft}));menuOv=ov;applyMenu();
  try{localStorage.setItem("t57-menu",JSON.stringify(ov))}catch(e){}
  if(db&&!readOnly){try{await db.doc("settings/menu").set(ov)}catch(e){toast("Saved here, but couldn't sync — try again");return}}
  dlDirty=false;closeX();toast("Deals saved — every tablet updates now")}

