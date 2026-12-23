// ---------- tiny PDF writer (A4, standard fonts, no libraries) ----------
function makePdf(){
  const W=595.28,H=841.89,pages=[];let cur=null;
  const FONTS={H:"F1",HB:"F2",TB:"F3",TR:"F4"};
  const WIN={"—":"\x97","–":"\x96","•":"\x95","’":"\x92","‘":"\x91","“":"\x93","”":"\x94","€":"\x80","−":"-","…":"\x85","·":"\xb7","×":"\xd7"};
  const enc=t=>String(t).split("").map(ch=>WIN[ch]!==undefined?WIN[ch]:(ch.charCodeAt(0)<256?ch:"")).join("").replace(/[\\()]/g,m=>"\\"+m);
  const cw=(ch,bold)=>{const c=ch.charCodeAt(0);if("0123456789£$€".includes(ch))return 556;if(" .,:;'".includes(ch))return 278;if(ch==="-")return 333;
    if(ch>="A"&&ch<="Z")return bold?722:667;if(ch==="i"||ch==="l"||ch==="j"||ch==="f"||ch==="t"||ch==="r")return 300;if(ch==="m"||ch==="w")return 833;return 556};
  const width=(t,size,f)=>String(t).split("").reduce((a,ch)=>a+cw(ch,f==="HB"||f==="TB"),0)*size/1000;
  const col=c=>c.map(v=>(v/255).toFixed(3)).join(" ");
  const api={W,H,
    page(){cur=[];pages.push(cur);return api},
    text(x,y,t,o={}){const size=o.size||10,f=o.font||"H";let tx=x;const w=width(t,size,f);
      if(o.align==="right")tx=x-w;else if(o.align==="center")tx=x-w/2;
      cur.push(`BT ${col(o.color||[46,43,31])} rg /${FONTS[f]} ${size} Tf ${tx.toFixed(2)} ${(H-y).toFixed(2)} Td (${enc(t)}) Tj ET`);return api},
    line(x1,y1,x2,y2,w=0.6,c=[180,170,150],dash){cur.push(`${dash?"[3 3] 0 d ":""}${col(c)} RG ${w} w ${x1.toFixed(2)} ${(H-y1).toFixed(2)} m ${x2.toFixed(2)} ${(H-y2).toFixed(2)} l S${dash?" [] 0 d":""}`);return api},
    rect(x,y,w,h,fill){cur.push(`${col(fill)} rg ${x.toFixed(2)} ${(H-y-h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);return api},
    width,
    bytes(){
      const objs=[];const add=s=>{objs.push(s);return objs.length};
      const cat=add(""),pg=add("");
      const f=[add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"),add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"),
               add("<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>"),add("<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>")];
      const kids=pages.map(ops=>{const st=ops.join("\n");const c=add(`<< /Length ${st.length} >>\nstream\n${st}\nendstream`);
        return add(`<< /Type /Page /Parent ${pg} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f[0]} 0 R /F2 ${f[1]} 0 R /F3 ${f[2]} 0 R /F4 ${f[3]} 0 R >> >> /Contents ${c} 0 R >>`)});
      objs[cat-1]=`<< /Type /Catalog /Pages ${pg} 0 R >>`;objs[pg-1]=`<< /Type /Pages /Kids [${kids.map(k=>k+" 0 R").join(" ")}] /Count ${kids.length} >>`;
      let out="%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";const offs=[];
      objs.forEach((o,i)=>{offs.push(out.length);out+=`${i+1} 0 obj\n${o}\nendobj\n`});
      const x=out.length;out+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`+offs.map(o=>String(o).padStart(10,"0")+" 00000 n \n").join("");
      out+=`trailer\n<< /Size ${objs.length+1} /Root ${cat} 0 R >>\nstartxref\n${x}\n%%EOF`;
      const b=new Uint8Array(out.length);for(let i=0;i<out.length;i++)b[i]=out.charCodeAt(i)&255;return b;
    }};
  return api;
}
const PDFC={ink:[46,43,31],wine:[166,69,43],olive:[62,74,34],muted:[109,100,72],line:[217,205,179],parch:[246,238,221]};
function pdfHeader(P,title,sub){
  P.text(P.W/2,52,"T R A T T O R I A",{font:"TB",size:12,align:"center"});
  P.text(P.W/2,84,"57",{font:"TB",size:30,align:"center",color:PDFC.wine});
  P.text(P.W/2,98,"I T A L I A N   K I T C H E N   &   B A R",{size:7,align:"center"});
  P.text(P.W/2,111,"55/57 Gisburn Road, Barnoldswick, Lancashire, BB18 5HB · 01282 816554",{size:7.5,align:"center",color:PDFC.muted});
  P.line(40,120,P.W-40,120,1.4,PDFC.wine);P.line(40,123,P.W-40,123,0.8,PDFC.olive);
  P.text(40,148,title,{font:"TB",size:17});if(sub)P.text(P.W-40,148,sub,{size:9,align:"right",color:PDFC.muted});
  return 170;
}
async function offerPdf(P,filename){const bytes=P.bytes();window.__t57lastPdf={filename,bytes};return offerFile(bytes,filename,"application/pdf","PDF")}
async function offerFile(bytes,filename,type,word){
  let dl=null;try{dl=window.claude&&typeof window.claude.use==="function"?await window.claude.use("downloads"):null}catch(_){}
  if(!dl){
    try{const f=new File([bytes],filename,{type});
      if(navigator.canShare&&navigator.canShare({files:[f]})){await navigator.share({files:[f],title:filename.replace(/_/g," ").replace(/\.\w+$/,""),text:"Trattoria 57"});toast(word+" shared");return}}
    catch(e){if(e&&e.name==="AbortError")return}
    try{const u=URL.createObjectURL(new Blob([bytes],{type}));const a=document.createElement("a");a.href=u;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);toast(word+" downloaded — open it from Downloads"+(word==="PDF"?" to email or print":""))}
    catch(_){toast("Couldn't make the "+word+" here")}
    return}
  try{const r=await dl.save({filename,data:bytes});toast(r&&r.status==="delivered"?word+" sent":word==="PDF"?"PDF saved — open it and tap Share → Print":word+" saved")}
  catch(e){const c=e&&e.code;toast(c==="declined"?"Not saved":c==="rate_limited"?"One moment — try again":"Couldn't save the "+word+" here")}
}
function reportPdf(){
  const R=buildReport(),P=makePdf().page();const W=P.W;let y=pdfHeader(P,"End of Day Report",longDate(dateKey));
  const now=new Date();P.text(W-40,162,"Printed "+now.toLocaleDateString("en-GB")+" "+timeOf(now.getTime()),{size:7.5,align:"right",color:PDFC.muted});
  // takings box
  P.rect(40,y,W-80,88,PDFC.parch);
  const box=(x,label,val,sub2,big)=>{P.text(x,y+20,label.toUpperCase(),{size:7.5,font:"HB",color:PDFC.muted});P.text(x,y+(big?52:48),val,{font:"TB",size:big?28:18});if(sub2)P.text(x,y+70,sub2,{size:7.5,color:PDFC.muted})};
  box(52,"Takings (paid)",money(R.paidAmt),R.openAmt?`+ ${money(R.openAmt)} still open`:"All bills closed",true);
  box(222,"Card",money(R.card));box(322,"Cash",money(R.cash),"for the till count");box(432,"Discounts",money(R.discTotal),`${R.discN} bills`);
  y+=108;
  const kv=[["Covers",String(R.covers)],["Spend per head",R.covers?money((R.sales-R.discTotal)/R.covers):"—"],["Orders",`${R.all.length} (${R.itemsSold} dishes)`],
    ["Takeaway orders",String(new Set(R.all.filter(t=>t.pickup&&!t.walk).map(t=>t.pno)).size)],["Avg kitchen time",R.served.length?mins(R.avgKitchen):"—"],["Bookings",`${R.bk.length} (${R.noShows} no-show${R.noShows===1?"":"s"})`],
    ["Tips (not in takings)",money(R.tips)],["Card tips",money(R.tipCard)],["Cash tips",money(R.tipCash)]];
  kv.forEach(([k,v],i)=>{const cx=40+(i%3)*172,cy=y+Math.floor(i/3)*30;P.text(cx,cy,k,{size:8,color:PDFC.muted});P.text(cx,cy+14,v,{font:"HB",size:11})});
  y+=100;
  const section=(t)=>{P.text(40,y,t,{font:"TB",size:12,color:PDFC.olive});P.line(40,y+5,W-40,y+5,0.6,PDFC.line);y+=20};
  const twoCol=(rows,xR)=>rows.forEach(([a,b])=>{if(y>790){P.page();y=50}P.text(48,y,a,{size:9.5});P.text(xR,y,b,{size:9.5,align:"right",font:"HB"});y+=15});
  section("Best sellers");
  const top=Object.entries(R.items).sort((a,b)=>b[1].q-a[1].q||b[1].v-a[1].v).slice(0,12);
  twoCol(top.length?top.map(([n,x],i)=>[`${i+1}. ${n}  ×${x.q}`,money(x.v)]):[["No sales yet",""]],W-40);y+=6;
  section("Sales by section");twoCol(Object.entries(R.cats).sort((a,b)=>b[1]-a[1]).map(([c,v])=>[c,money(v)]),W-40);y+=6;
  if(Object.keys(R.discBy).length){section("Discounts by reason");twoCol(Object.entries(R.discBy).map(([k,v])=>[k,money(v)]),W-40);y+=6}
  if(Object.keys(R.byW).length){section("Sales by waiter");twoCol(Object.entries(R.byW).sort((a,b)=>b[1]-a[1]).map(([k,v])=>[k,money(v)]),W-40);y+=6}
  if(R.voids.length){section("Voids  ("+money(R.voidTotal)+")");twoCol(R.voids.map(x=>[`${x.q}x ${x.n} · ${x.label} · ${x.r||""}${x.by?" · "+x.by:""}`,money(x.v)]),W-40);y+=6}
  section("Staff hours");
  const sr=Object.entries(R.staffH).sort((a,b)=>b[1]-a[1]);
  twoCol(sr.length?sr.map(([id,ms])=>[R.names[id]||"Unknown",hm(ms)]).concat([["Total labour",hm(R.labour)],["Sales per staff hour",R.labour>=30*60000?money(R.sales/(R.labour/3600e3)):"—"]]):[["Nobody clocked in",""]],W-40);
  y+=14;if(y>640){P.page();y=60}
  section("Cash-up (fill in)");
  [["Cash takings",money(R.cash)],["+ Cash tips",money(R.tipCash)],["Cash expected",money(R.cash+R.tipCash)],["Cash counted","£ ____________"],["Difference","£ ____________"],["Card machine should show",money(R.card+R.tipCard)],["Card machine total","£ ____________"],["Counted by","______________________"],["Signature","______________________"]]
    .forEach(([a,b])=>{P.text(48,y,a,{size:10});P.text(W-40,y,b,{size:10,align:"right",font:a==="Cash expected"||a==="Card machine should show"?"HB":"H"});y+=20});
  P.text(W/2,820,"Trattoria 57 · End of day report · "+longDate(dateKey),{size:7,align:"center",color:PDFC.muted});
  return P;
}
function hoursPdf(){
  const {s,e,names,rows}=weekData(),P=makePdf().page(),W=P.W;let y=pdfHeader(P,"Staff Hours",`${dDay(s)} – ${dDay(e-864e5)}`);
  let grand=0;const ids=Object.keys(rows).sort((a,b)=>(names[a]||"").localeCompare(names[b]||""));
  if(!ids.length){P.text(40,y,"No shifts this week.",{size:11});return P}
  ids.forEach(id=>{const list=rows[id],tot=list.reduce((a,x)=>a+worked(x),0);grand+=tot;
    if(y>740){P.page();y=50}
    P.rect(40,y-12,W-80,20,PDFC.parch);P.text(48,y+2,names[id]||"Unknown",{font:"HB",size:11});P.text(W-48,y+2,`${hm(tot)}  (${(tot/3600e3).toFixed(2)} hrs)`,{font:"HB",size:11,align:"right"});y+=24;
    list.forEach(x=>{if(y>800){P.page();y=50}const br=x.breaks.reduce((a,b)=>a+Math.max(0,(b.e||x.out||Date.now())-b.s),0);
      P.text(56,y,dDay(x.in),{size:9.5});P.text(190,y,`${hhmm(x.in)} – ${x.out?hhmm(x.out):"still in"}`,{size:9.5});
      if(br)P.text(320,y,"break "+hm(br),{size:9,color:PDFC.muted});if(x.early)P.text(400,y,`clocked in ${x.early} min earlier`,{size:9,color:PDFC.olive});P.text(W-48,y,hm(worked(x)),{size:9.5,align:"right"});y+=15});y+=8});
  P.line(40,y,W-40,y,1.2,PDFC.ink);y+=18;P.text(48,y,"Total",{font:"TB",size:13});P.text(W-48,y,`${hm(grand)}  (${(grand/3600e3).toFixed(2)} hrs)`,{font:"TB",size:13,align:"right"});
  y+=40;P.text(48,y,"Checked by ______________________      Date ____________",{size:10});
  return P;
}
function receiptPdf(B,cx){cx=cx||{};const at=cx.at||Date.now();
  const P=makePdf().page(),W=P.W;let y=pdfHeader(P,"Receipt",new Date(at).toLocaleDateString("en-GB")+" "+timeOf(at));
  const who=cx.who||(ord&&ord.pickup?`Takeaway #${ord.pno}${ord.pname?" · "+ord.pname:""}`:gnameLong(curGroup()));
  P.text(40,y,who,{font:"HB",size:12});y+=24;
  B.lines.forEach(l=>{if(y>760){P.page();y=50}P.text(48,y,`${l.q} × ${l.n}`,{size:10.5});P.text(W-48,y,money(l.q*l.p),{size:10.5,align:"right"});y+=17;
    (cx.notes&&cx.notes[l.k]||[]).forEach(n=>{if(y>760){P.page();y=50}P.text(60,y,n,{size:9.5,color:PDFC.muted});y+=15});
    if(l.d){P.text(60,y,"> "+idiscLabel(l.d),{size:9.5,color:PDFC.olive});P.text(W-48,y,"-"+money(l.dAmt),{size:9.5,align:"right",color:PDFC.olive});y+=15}});
  y+=4;P.line(40,y,W-40,y,0.6,PDFC.line,true);y+=18;
  P.text(48,y,"Subtotal",{size:11});P.text(W-48,y,money(B.sub),{size:11,align:"right"});y+=18;
  if(B.itemDisc){P.text(48,y,"Item discounts",{size:11,color:PDFC.olive,font:"HB"});P.text(W-48,y,"-"+money(B.itemDisc),{size:11,align:"right",color:PDFC.olive,font:"HB"});y+=18}
  if(B.autoDisc){P.text(48,y,tkLabel(B),{size:11,color:PDFC.olive,font:"HB"});P.text(W-48,y,"-"+money(B.autoDisc),{size:11,align:"right",color:PDFC.olive,font:"HB"});y+=14;P.text(48,y,"(food only · not sides, sauces or deals)",{size:9,color:PDFC.muted});y+=16}
  if(B.disc){P.text(48,y,`Discount (${discLabel(B.disc)})`,{size:11,color:PDFC.olive,font:"HB"});P.text(W-48,y,"-"+money(B.orderDiscAmt),{size:11,align:"right",color:PDFC.olive,font:"HB"});y+=18}
  P.line(40,y,W-40,y,1.4,PDFC.ink);y+=26;P.text(48,y,"TOTAL",{font:"TB",size:20});P.text(W-48,y,money(B.total),{font:"TB",size:20,align:"right"});
  (cx.tnotes||[]).forEach(n=>{y+=20;P.text(48,y,"Note: "+n,{size:10,color:PDFC.muted})});
  if(cx.pays){y+=10;cx.pays.forEach(p=>{y+=18;P.text(48,y,p.l,{size:11,font:"HB",color:PDFC.olive});P.text(W-48,y,money(p.a),{size:11,align:"right",font:"HB",color:PDFC.olive})})}
  y+=40;P.text(W/2,y,"Grazie! Thank you for dining with us.",{size:10,align:"center",color:PDFC.muted});
  return P;
}

