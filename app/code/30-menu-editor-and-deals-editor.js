// ---- menu editor (Staff → 🍽 Menu, manager PIN) ----
let meCat=null,meDraft=null,meDirty=false;
function openMenuEd(){meCat=meCat||CATS[0];meDraft=JSON.parse(JSON.stringify(menuOv));meDirty=false;
  openX("menued","Edit menu","Change prices, add dishes and drinks, or take items off. Saves to every tablet.",e=>{
    const c=e.target.closest("[data-mec]");if(c){meCat=c.dataset.mec;renderMenuEd();return}
    if(e.target.closest("[data-mesecnew]")){meSecNew();return}
    const so=e.target.closest("[data-mesecdel]");if(so){meSecDel();return}
    if(e.target.closest("[data-mesecdeals]")){if(meDirty){toast("Save the menu first");return}closeX();openDealsEd();return}
    const h=e.target.closest("[data-mehide]");if(h){const n=meRows()[+h.dataset.mehide].n,i=meDraft.hide.indexOf(n);if(i>=0)meDraft.hide.splice(i,1);else meDraft.hide.push(n);meDirty=true;renderMenuEd();return}
    const del=e.target.closest("[data-medel]");if(del){const n=meRows()[+del.dataset.medel].n;meDraft.add=meDraft.add.filter(a=>a.n!==n);delete meDraft.price[n];delete meDraft.desc[n];meDraft.hide=meDraft.hide.filter(x=>x!==n);meDirty=true;renderMenuEd();return}
    if(e.target.closest("[data-meadd]")){meAdd();return}
    if(e.target.closest("[data-mesave]")){meSave();return}
    if(e.target.closest("[data-meprint]")){pickPrinter(to=>{printJob(to,"menu","Menu & prices",menuLines(),"full");openMenuEd()},"Print the menu with prices");return}
    if(e.target.closest("[data-mecancel]")){if(!meDirty){closeX();return}ask("Throw away your menu changes?","Nothing has been saved yet.",()=>closeX());return}});
  renderMenuEd()}
// ---- the manager's own sections: ＋ New section, rename, set-menu only, hide, delete ----
const meSec=k=>(meDraft.secs||[]).find(x=>x.n===k);
function meFoodCats(){const base=BASE_MENU.map(c=>c[0]).filter(k=>!BAR_CATS.has(k)&&k!=="Deals"),own=(meDraft.secs||[]).map(x=>x.n),at=base.indexOf("Specials")+1;
  return [...base.slice(0,at),...own,...base.slice(at)]}
function meSecNew(){meDraft.secs=meDraft.secs||[];if(meDraft.secs.length>=12){toast("12 sections is the most");return}
  let n="New section",i=2;while(meDraft.secs.some(x=>x.n===n)||BASE_MENU.some(c=>c[0]===n))n="New section "+i++;
  meDraft.secs.push({n,set:false,off:false});meCat=n;meDirty=true;renderMenuEd();
  requestAnimationFrame(()=>{const i=$("xBody").querySelector("[data-mesecname]");if(i){try{i.focus();i.select()}catch(_){}}})}
function meSecRename(v){const S=meSec(meCat);if(!S)return;const n=String(v||"").replace(/\s+/g," ").trim().slice(0,24);if(n===S.n)return;
  const clash=n&&(BASE_MENU.some(c=>c[0].toLowerCase()===n.toLowerCase())||meDraft.secs.some(x=>x!==S&&x.n.toLowerCase()===n.toLowerCase()));
  if(!n||clash){toast(n?`There's already a section called ${n}`:"Type a name for the section");renderMenuEd();return}
  const o=S.n;S.n=n;meDraft.add.forEach(a=>{if(a.cat===o)a.cat=n});
  (meDraft.deals||[]).forEach(D=>{if(D.sec===o)D.sec=n;D.slots.forEach(sl=>{sl.from=sl.from.map(f=>f.startsWith("cat:")&&f.slice(4).split("#")[0]===o?"cat:"+n+f.slice(4+o.length):f)})});
  meCat=n;meDirty=true;renderMenuEd()}
function meSecDel(){const S=meSec(meCat);if(!S)return;const k=S.n,dishes=meDraft.add.filter(a=>a.cat===k).length,sets=(meDraft.deals||[]).filter(D=>D.sec===k).length;
  ask(`Delete the ${k} section?`,`${dishes} dish${dishes===1?"":"es"}${sets?` and ${sets} set menu${sets===1?"":"s"}`:""} come off every tablet when you save. Orders already sent keep them.`,()=>{
    meDraft.secs=meDraft.secs.filter(x=>x!==S);const gone=new Set(meDraft.add.filter(a=>a.cat===k).map(a=>a.n));
    meDraft.add=meDraft.add.filter(a=>a.cat!==k);gone.forEach(n=>{delete meDraft.price[n];delete meDraft.desc[n];if(meDraft.xl)delete meDraft.xl[n]});meDraft.hide=meDraft.hide.filter(n=>!gone.has(n));
    if(meDraft.deals)meDraft.deals=meDraft.deals.filter(D=>D.sec!==k);meCat="Starters";meDirty=true;renderMenuEd()})}
const CRS_NAME={s:"Starter",m:"Main",d:"Dessert"};
const crsSel=(attr,v)=>`<select class="mecrs" ${attr}>${["s","m","d"].map(c=>`<option value="${c}"${(v||"m")===c?" selected":""}>${CRS_NAME[c]}</option>`).join("")}</select>`;
function meSecPanel(){const S=meSec(meCat);if(!S)return "";const sets=(meDraft.deals||[]).filter(D=>D.sec===S.n);
  return `<div class="mesec"><div class="mesrow"><b>Your section</b><input data-mesecname maxlength="24" value="${esc(S.n)}" placeholder="Section name, e.g. Christmas"><button class="btn dng meh" data-mesecdel>🗑 Delete section</button></div>
    <div class="mesrow"><label><input type="checkbox" data-mesecset${S.set?" checked":""}> Set menu only</label><small>Dishes aren't sold on their own: staff pick them inside a set menu price (e.g. 3 courses £74.95)</small></div>
    <div class="mesrow"><label><input type="checkbox" data-mesecoff${S.off?" checked":""}> Hide from the tablets for now</label><small>Keeps everything for next time</small></div>
    ${S.set?`<div class="meset"><b>Set menus in this tab</b>${sets.length?sets.map(D=>`<span>🎄 ${esc(D.n)} · ${money(+D.p||0)} <small>${D.slots.map(sl=>esc(sl.l||"Choice")).join(" · ")}</small></span>`).join(""):`<small>None yet.</small>`}
      <small>Prices and choices are in 🏷 Deals &amp; offers — set “Show in” to ${esc(S.n)}. Choices can be “All ${esc(S.n)} starters / mains / desserts”.</small><button class="btn sec meh" data-mesecdeals>🏷 Open Deals &amp; offers</button></div>`:""}</div>`}
function meRows(){const base=(BASE_MENU.find(c=>c[0]===meCat)||[0,[]])[1].map(([n,p,d])=>({n,p0:p,d0:d,custom:false}));
  return base.concat(meDraft.add.filter(a=>a.cat===meCat).map(a=>({n:a.n,p0:a.p,d0:a.d,custom:true,c:a.c,en:a.en})))}
function renderMenuEd(){
  if(xKind!=="menued")return;if(!BASE_MENU.some(c=>c[0]===meCat)&&!meSec(meCat))meCat="Starters";
  const rows=meRows(),hide=new Set(meDraft.hide),own=meSec(meCat),setOnly=!!(own&&own.set);
  const tabs=`<div class="mecats">${[["Drinks",BASE_MENU.map(c=>c[0]).filter(k=>BAR_CATS.has(k))],["Food",meFoodCats()]].map(([t,ks])=>`<div><small>${t}</small>${ks.map(k=>`<button data-mec="${esc(k)}" class="${k===meCat?"on":""}${meSec(k)?" own":""}">${esc(k)}</button>`).join("")}${t==="Food"?`<button data-mesecnew class="mesnew">＋ New section</button>`:""}</div>`).join("")}</div>`;
  $("xBody").innerHTML=tabs+meSecPanel()+`<div class="melist">${rows.map((r,i)=>{const p=meDraft.price[r.n]!=null?meDraft.price[r.n]:r.p0,off=hide.has(r.n),chg=meDraft.price[r.n]!=null&&meDraft.price[r.n]!==r.p0;
    return `<div class="merow${off?" off":""}"><span class="men"><b>${esc(r.n)}</b>${r.custom&&!own?`<i class="mnew">new</i>`:""}${off?`<i class="moff">off the menu</i>`:""}<input class="med" data-med="${i}" maxlength="80" value="${esc(meDraft.desc[r.n]!=null?meDraft.desc[r.n]:r.d0||"")}" placeholder="Description (optional)">${r.custom&&!BAR_CATS.has(meCat)?`<input class="meen" data-meen="${i}" maxlength="40" value="${esc(r.en||"")}" placeholder="English name for the kitchen ticket (optional)">`:""}</span>
      ${own?crsSel(`data-mecrs="${i}"`,r.c):""}${setOnly?"":`<label class="mep${chg?" chg":""}">£<input type="number" step="0.05" min="0" max="999" inputmode="decimal" data-mep="${i}" value="${p.toFixed(2)}"></label>`}
      ${BAR_CATS.has(meCat)||setOnly?"":`<label class="mexl${meDraft.xl&&meDraft.xl[r.n]?" on":""}" title="Extra large: type 2 for +£2, or 15% for +15%">XL +<input data-mexl="${i}" maxlength="6" inputmode="decimal" placeholder="—" value="${esc(meDraft.xl&&meDraft.xl[r.n]?(/%$/.test(meDraft.xl[r.n])?meDraft.xl[r.n]:"£"+meDraft.xl[r.n]):"")}"></label>`}
      <button class="btn sec meh" data-mehide="${i}">${off?"↩ Put back":"Remove"}</button>${r.custom?`<button class="btn dng meh" data-medel="${i}" title="Delete for good">🗑</button>`:""}</div>`}).join("")}</div>
    ${meCat==="Specials"?`<div class="mehint" style="background:#fff6dc;border:1px solid #c79a2b;border-radius:10px;padding:8px 10px;margin:6px 0;font-size:14px">⭐ Add today's or this week's specials here. They show on the tablets and the QR menu straight away and go to the kitchen with the mains. When a special is finished, tap <b>Remove</b> on it. The Specials tab hides itself when it's empty.</div>`:""}
    ${own&&!rows.length?`<p class="trial">No dishes in ${esc(meCat)} yet — add the first one below.</p>`:""}
    <div class="meadd"><b>+ Add to ${esc(meCat)}</b><div class="meaddrow"><input id="meN" maxlength="60" placeholder="${own?"Name, e.g. Tacchino Arrosto":"Name, e.g. Pizza Tartufo"}">${own?crsSel(`id="meC"`,"m"):""}${setOnly?"":`<label class="mep">£<input id="meP" type="number" step="0.05" min="0" max="999" inputmode="decimal" placeholder="0.00"></label>`}</div>
      <input id="meD" maxlength="80" placeholder="Description (optional)">${BAR_CATS.has(meCat)?"":`<input id="meE" maxlength="40" placeholder="English name for the kitchen ticket (optional), e.g. Roast Turkey" style="margin-top:6px">`}<button class="btn sec" data-meadd style="max-width:none;width:100%;margin-top:6px">Add item</button></div>`;
  $("xFoot").innerHTML=`<button class="btn sec" data-mecancel>Cancel</button>${canThermal()&&!meDirty?`<button class="btn sec" data-meprint>🖨 Print menu</button>`:""}<button class="btn pri" data-mesave>${meDirty?"💾 Save menu":"Save menu"}</button>`}
function menuLines(){const L=[PL.t("FULL MENU & PRICES","c",1),PL.t(new Date().toLocaleDateString("en-GB"),"c"),PL.rule()];let n=0;
  MENU.forEach(([cat,list])=>{if(!list.length)return;L.push(PL.t(""),PL.t(cat.toUpperCase(),"l",1),PL.rule());list.forEach(([nm,pr])=>{n++;L.push(PL.lr(nm,setDish(nm)?"":money(pr)))})});
  L.push(PL.t(""),PL.rule(),PL.lr(n+" items on the menu","",1));return L}
function meAdd(){const set=isSetSecDraft(meCat),n=($("meN").value||"").replace(/\s+/g," ").trim(),pv=set?"0":$("meP").value,p=Math.round(+pv*100)/100,d=($("meD").value||"").trim(),en=$("meE")?$("meE").value.replace(/\s+/g," ").trim():"";
  if(!n){toast("Type a name");return}if(!isFinite(p)||p<0||pv===""){toast("Type a price");return}
  if((ITEMS[n]&&!ITEMS[n].hidden&&MENU.some(m=>m[1].some(x=>x[0]===n)))||meDraft.add.some(a=>a.n===n)||BASE_MENU.some(c=>c[1].some(x=>x[0]===n))){toast(`"${n}" is already on the menu`);return}
  meDraft.add.push(Object.assign({n,cat:meCat,p,d},meSec(meCat)?{c:$("meC").value}:{},en?{en}:{}));meDirty=true;renderMenuEd();toast(`Added ${n} — tap Save menu`)}
const isSetSecDraft=k=>!!(meSec(k)||{}).set;
async function meSave(){if((meDraft.secs||[]).some(x=>/^New section( \d+)?$/.test(x.n))){toast("Give your new section a name first");return}const ov=cleanMenuOv(meDraft);menuOv=ov;applyMenu();
  try{localStorage.setItem("t57-menu",JSON.stringify(ov))}catch(e){}
  if(db&&!readOnly){try{await db.doc("settings/menu").set(ov)}catch(e){toast("Saved here, but couldn't sync — try again");return}}
  meDirty=false;closeX();toast("Menu saved — every tablet updates now")}
$("xBody").addEventListener("input",e=>{if(xKind!=="menued")return;const rows=meRows();
  const pi=e.target.dataset.mep;if(pi!==undefined){const r=rows[+pi],v=Math.round(+e.target.value*100)/100;if(e.target.value!==""&&isFinite(v)&&v>=0){if(v===r.p0)delete meDraft.price[r.n];else meDraft.price[r.n]=v;e.target.parentElement.classList.toggle("chg",v!==r.p0);meDirty=true;$("xFoot").querySelector("[data-mesave]").textContent="💾 Save menu"}}
  const xi=e.target.dataset.mexl;if(xi!==undefined){const r=rows[+xi],v=xlRule(e.target.value);meDraft.xl=meDraft.xl||{};if(v)meDraft.xl[r.n]=v;else delete meDraft.xl[r.n];
    e.target.parentElement.classList.toggle("on",!!v);e.target.parentElement.classList.toggle("bad",!!e.target.value.trim()&&!v);meDirty=true;$("xFoot").querySelector("[data-mesave]").textContent="💾 Save menu"}
  const ei=e.target.dataset.meen;if(ei!==undefined){const a=meDraft.add.find(x=>x.n===rows[+ei].n);if(a){const v=e.target.value.replace(/\s+/g," ").trim();if(v)a.en=v;else delete a.en;meDirty=true;$("xFoot").querySelector("[data-mesave]").textContent="💾 Save menu"}}
  const di=e.target.dataset.med;if(di!==undefined){const r=rows[+di],v=e.target.value.trim();if(v===(r.d0||""))delete meDraft.desc[r.n];else meDraft.desc[r.n]=v;meDirty=true;$("xFoot").querySelector("[data-mesave]").textContent="💾 Save menu"}});

$("xBody").addEventListener("change",e=>{if(xKind!=="menued")return;const t=e.target,S=meSec(meCat);
  if(t.matches("[data-mesecname]")){meSecRename(t.value);return}
  if(t.matches("[data-mesecset]")&&S){S.set=t.checked;meDirty=true;renderMenuEd();return}
  if(t.matches("[data-mesecoff]")&&S){S.off=t.checked;meDirty=true;renderMenuEd();return}
  const ci=t.dataset.mecrs;if(ci!==undefined){const a=meDraft.add.find(x=>x.n===meRows()[+ci].n);if(a){a.c=t.value;meDirty=true;$("xFoot").querySelector("[data-mesave]").textContent="💾 Save menu"}}});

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

