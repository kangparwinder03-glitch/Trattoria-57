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
      ${BAR_CATS.has(meCat)||setOnly||!XL_ON?"":`<label class="mexl${meDraft.xl&&meDraft.xl[r.n]?" on":""}" title="Extra large: type 2 for +£2, or 15% for +15%">XL +<input data-mexl="${i}" maxlength="6" inputmode="decimal" placeholder="—" value="${esc(meDraft.xl&&meDraft.xl[r.n]?(/%$/.test(meDraft.xl[r.n])?meDraft.xl[r.n]:"£"+meDraft.xl[r.n]):"")}"></label>`}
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

