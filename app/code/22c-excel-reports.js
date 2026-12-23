// ---------- Excel (.xlsx) export of the day / weekly / monthly reports ----------
// A tiny .xlsx writer: real numbers (£ format), real dates, bold headers, one sheet per table. No libraries.
const XL=(()=>{
  const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
  const crc32=b=>{let c=0xFFFFFFFF;for(let i=0;i<b.length;i++)c=CRC[(c^b[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0};
  const enc=s=>new TextEncoder().encode(s);
  function zip(files){ // stored (no compression) zip — every spreadsheet app opens it
    const parts=[],cen=[];let off=0;
    const u16=v=>[v&255,(v>>8)&255],u32=v=>[v&255,(v>>8)&255,(v>>16)&255,(v>>>24)&255];
    files.forEach(([name,str])=>{const nb=enc(name),data=enc(str),c=crc32(data);
      const head=new Uint8Array([0x50,0x4b,3,4,...u16(20),...u16(0x0800),...u16(0),...u16(0),...u16(0x21),...u32(c),...u32(data.length),...u32(data.length),...u16(nb.length),...u16(0)]);
      parts.push(head,nb,data);
      cen.push(new Uint8Array([0x50,0x4b,1,2,...u16(20),...u16(20),...u16(0x0800),...u16(0),...u16(0),...u16(0x21),...u32(c),...u32(data.length),...u32(data.length),...u16(nb.length),...u16(0),...u16(0),...u16(0),...u16(0),...u32(0),...u32(off)]),nb);
      off+=head.length+nb.length+data.length});
    const cl=cen.reduce((a,x)=>a+x.length,0);
    const end=new Uint8Array([0x50,0x4b,5,6,...u16(0),...u16(0),...u16(files.length),...u16(files.length),...u32(cl),...u32(off),...u16(0)]);
    const all=[...parts,...cen,end],out=new Uint8Array(all.reduce((a,x)=>a+x.length,0));let p=0;all.forEach(x=>{out.set(x,p);p+=x.length});return out}
  const x=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"");
  const col=i=>{let s="";i++;while(i){const m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26)}return s};
  // styles: 0 plain · 1 bold · 2 £ · 3 date · 4 bold £ · 5 title · 6 hours 0.00 · 7 % · 8 header (bold, shaded) · 9 whole number
  const ST={b:1,money:2,date:3,bmoney:4,title:5,hrs:6,pct:7,head:8,int:9};
  const styles=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="&quot;£&quot;#,##0.00"/><numFmt numFmtId="165" formatCode="ddd dd/mm/yyyy"/><numFmt numFmtId="166" formatCode="0.00"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFE6CF"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="10"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  // a cell is a plain value, or {v, s:"money"|"date"|…}. Dates are "YYYY-MM-DD" strings with s:"date".
  function cell(ref,c){if(c==null||c==="")return "";const o=typeof c==="object"?c:{v:c};let v=o.v,s=ST[o.s]||0;
    if(v==null||v===""){return s?`<c r="${ref}" s="${s}"/>`:""}
    if(o.s==="date"&&typeof v==="string"){const [y,m,d]=v.split("-").map(Number);v=(Date.UTC(y,m-1,d)-Date.UTC(1899,11,30))/864e5}
    if(typeof v==="number"&&isFinite(v))return `<c r="${ref}"${s?` s="${s}"`:""}><v>${Math.round(v*10000)/10000}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${s?` s="${s}"`:""}><is><t xml:space="preserve">${x(v)}</t></is></c>`}
  function sheet(sh){const rows=sh.rows,freeze=sh.freeze;
    const w=sh.widths||[];const cols=w.length?`<cols>${w.map((v,i)=>`<col min="${i+1}" max="${i+1}" width="${v}" customWidth="1"/>`).join("")}</cols>`:"";
    const pane=freeze?`<sheetViews><sheetView workbookViewId="0"><pane ySplit="${freeze}" topLeftCell="A${freeze+1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`:`<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;
    const body=rows.map((r,ri)=>`<row r="${ri+1}">${(r||[]).map((c,ci)=>cell(col(ci)+(ri+1),c)).join("")}</row>`).join("");
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>${pane}${cols}<sheetData>${body}</sheetData><pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`}
  function book(sheets){const names=[];
    sheets.forEach(s=>{let n=String(s.name).replace(/[\[\]:*?\/\\]/g," ").slice(0,31)||"Sheet";while(names.includes(n))n=n.slice(0,28)+" "+names.length;names.push(n)});
    const files=[["[Content_Types].xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
      ["_rels/.rels",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ["xl/workbook.xml",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n,i)=>`<sheet name="${x(n)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join("")}</sheets></workbook>`],
      ["xl/_rels/workbook.xml.rels",`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ["xl/styles.xml",styles]];
    sheets.forEach((s,i)=>files.push([`xl/worksheets/sheet${i+1}.xml`,sheet(s)]));
    return zip(files)}
  return {book};
})();
const XLSX_MIME="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const r2=v=>Math.round(v*100)/100,hrsOf=ms=>r2(ms/3600e3);
const xm=v=>({v:r2(v),s:"money"}),xd=k=>({v:k,s:"date"}),xh=t=>({v:t,s:"head"});
// one row per day — the same columns in every export, so rows can be pasted under each other in your own sheet
const XL_DAYCOLS=["Date","Takings (paid)","Card","Cash","Tips","Card tips","Cash tips","Discounts","Voids","Still open","Covers","Orders","Spend / head","Staff hours","Bookings","No-shows","Walk-outs"];
function xlDayRow(k,R){return [xd(k),xm(R.paidAmt),xm(R.card),xm(R.cash),xm(R.tips),xm(R.tipCard),xm(R.tipCash),xm(R.discTotal),xm(R.voidTotal),xm(R.openAmt),R.covers,R.all.length,R.covers?xm((R.sales-R.discTotal)/R.covers):"",{v:hrsOf(R.labour),s:"hrs"},R.bk.length,R.noShows,R.walkouts]}
function xlCommon(R,bar){ // sheets shared by day / week / month
  const sec=Object.entries(R.cats).sort((a,b)=>b[1]-a[1]);
  const its=Object.entries(R.items).sort((a,b)=>b[1].q-a[1].q||b[1].v-a[1].v);
  const out=[
    {name:"Items sold",freeze:1,widths:[34,20,10,10,12],rows:[["Item","Section","Food/Drink","Qty","Sales"].map(xh),...its.map(([n,x])=>[n,catOf(n),BAR_CATS.has(catOf(n))?"Drink":"Food",x.q,xm(x.v)]),[],[{v:"Total",s:"b"},"","",{v:R.itemsSold,s:"b"},{v:r2(its.reduce((a,[,x])=>a+x.v,0)),s:"bmoney"}]]},
    {name:"Sections",freeze:1,widths:[24,12],rows:[["Section","Sales"].map(xh),...sec.map(([c,v])=>[c,xm(v)])]},
    {name:"Waiters",freeze:1,widths:[24,12],rows:[["Waiter","Sales"].map(xh),...Object.entries(R.byW).sort((a,b)=>b[1]-a[1]).map(([k,v])=>[k,xm(v)])]},
    {name:"Staff hours",freeze:1,widths:[24,10,12],rows:[["Name","Hours","Hours (h m)"].map(xh),...Object.entries(R.staffH).sort((a,b)=>b[1]-a[1]).map(([id,ms])=>[R.names[id]||"Unknown",{v:hrsOf(ms),s:"hrs"},hm(ms)]),[],[{v:"Total",s:"b"},{v:hrsOf(R.labour),s:"hrs"},hm(R.labour)]]},
    {name:"Voids",freeze:1,widths:[30,8,12,14,30,16],rows:[["Item","Qty","Value","Table","Reason","By"].map(xh),...R.voids.map(v=>[v.n,v.q,xm(v.v),v.label||"",v.r||"",v.by||""])]}];
  return out;
}
function xlBills(R,withDate){ // every order, so the money can be traced
  const payOf=t=>!t.closed?"Open":t.paid==="card"?"Card":t.paid==="cash"?"Cash":t.paid==="split"||(t.pays||[]).length?"Split":t.paid?String(t.paid):"Closed";
  const sub=t=>t.items.reduce((a,y)=>a+lv(y),0);
  const list=R.all.slice().sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));
  const h=[...(withDate?["Date"]:[]),"Time","Table / order","Waiter","Covers","Items","Food & drink","Discount","Total","Tip","Paid by"];
  return {name:"Orders",freeze:1,widths:[...(withDate?[16]:[]),8,22,18,8,8,13,11,12,10,10],rows:[h.map(xh),...list.map(t=>[...(withDate?[xd(t.date||dateKey)]:[]),timeOf(t.createdAt),t.label||"",t.byName||(t.pickup?"Takeaway":""),t.covers||"",t.items.filter(y=>!y.v).reduce((a,y)=>a+y.q,0),xm(sub(t)),t.discAmt?xm(t.discAmt):"",xm(sub(t)-(t.discAmt||0)),tipOf(t)?xm(tipOf(t)):"",payOf(t)])]};
}
function dayXlsx(){
  const R=buildReport();
  const kv=(k,v)=>[{v:k,s:"b"},v];
  const sum={name:"Summary",widths:[30,16],rows:[[{v:"Trattoria 57 — Day report",s:"title"}],[longDate(dateKey)],[],
    kv("Takings (paid)",{v:r2(R.paidAmt),s:"bmoney"}),kv("Card",xm(R.card)),kv("Cash",xm(R.cash)),...(R.dep?[kv("Deposits (paid before)",xm(R.dep))]:[]),kv("Still open",xm(R.openAmt)),[],
    kv("Tips (not in takings)",xm(R.tips)),kv("Card tips",xm(R.tipCard)),kv("Cash tips",xm(R.tipCash)),[],
    kv("Discounts",xm(R.discTotal)),...Object.entries(R.discBy).map(([k,v])=>["   "+k,xm(v)]),kv("Voids",xm(R.voidTotal)),[],
    kv("Covers",R.covers),kv("Spend per head",R.covers?xm((R.sales-R.discTotal)/R.covers):"—"),kv("Orders",R.all.length),kv("Dishes / drinks",R.itemsSold),
    kv("Takeaway orders",new Set(R.all.filter(t=>t.pickup&&!t.walk).map(t=>t.pno)).size),kv("Avg kitchen time (min)",R.served.length?Math.round(R.avgKitchen/60000):"—"),[],
    kv("Staff hours",{v:hrsOf(R.labour),s:"hrs"}),kv("Bookings",R.bk.length),kv("Guests booked",R.bGuests),kv("No-shows",R.noShows),kv("Cancelled",R.cancels),kv("Walk-outs",R.walkouts),[],...onlineXl(R,kv),
    ["Made "+new Date().toLocaleString("en-GB")]]};
  const row={name:"Day row",widths:XL_DAYCOLS.map(()=>13),freeze:1,rows:[XL_DAYCOLS.map(xh),xlDayRow(dateKey,R),[],["Copy row 2 and paste it under the last day in your own spreadsheet."]]};
  const hs=Object.keys(R.hours).map(Number).sort((a,b)=>a-b);
  const hours={name:"By hour",freeze:1,widths:[14,12],rows:[["Hour","Sales"].map(xh),...hs.map(h=>[`${String(h).padStart(2,"0")}:00 – ${String(h+1).padStart(2,"0")}:00`,xm(R.hours[h])])]};
  return XL.book([sum,row,xlBills(R),...xlCommon(R),hours]);
}
function periodXlsx(Pd){
  const R=Pd.R,T=Pd.kind==="week"?"Weekly":"Monthly";
  const kv=(k,v)=>[{v:k,s:"b"},v];
  const sum={name:"Summary",widths:[30,16],rows:[[{v:`Trattoria 57 — ${T} report`,s:"title"}],[Pd.label],[],
    kv("Takings (paid)",{v:r2(R.paidAmt),s:"bmoney"}),kv(`Previous ${Pd.kind}`,xm(Pd.Rp.paidAmt)),kv("Change",Pd.change==null?"—":{v:Pd.change,s:"pct"}),kv("Card",xm(R.card)),kv("Cash",xm(R.cash)),[],
    kv("Tips (not in takings)",xm(R.tips)),kv("Card tips",xm(R.tipCard)),kv("Cash tips",xm(R.tipCash)),kv("Discounts",xm(R.discTotal)),kv("Voids",xm(R.voidTotal)),[],
    kv("Covers",R.covers),kv("Spend per head",R.covers?xm((R.sales-R.discTotal)/R.covers):"—"),kv("Orders",R.all.length),kv("Days with sales",Pd.openDays),kv("Average per day open",Pd.openDays?xm(R.paidAmt/Pd.openDays):"—"),
    kv("Food sales",xm(Pd.foodV)),kv("Drink sales",xm(Pd.drinkV)),[],
    kv("Most sold",Pd.byQ[0]?`${Pd.byQ[0].n} (${Pd.byQ[0].q})`:"—"),kv("Best dish",Pd.food[0]?`${Pd.food[0].n} (${Pd.food[0].q})`:"—"),kv("Best drink",Pd.drink[0]?`${Pd.drink[0].n} (${Pd.drink[0].q})`:"—"),
    kv("Best day",Pd.best?{v:Pd.best.d,s:"date"}:"—"),kv("Busiest hour",Pd.busyHour==null?"—":`${Pd.busyHour}:00 – ${Pd.busyHour+1}:00`),[],
    kv("Staff hours",{v:hrsOf(R.labour),s:"hrs"}),kv("Bookings",R.bk.length),kv("No-shows",R.noShows),kv("Walk-outs",R.walkouts),[],...onlineXl(R,kv),
    ["Made "+new Date().toLocaleString("en-GB")]]};
  // the same day-row columns as the day export, worked out day by day
  const dayRows=Pd.days.filter(d=>d<=todayKey()).map(d=>{const ds=new Date(d+"T00:00:00").getTime();const Rd=buildReport({tk:R.all.filter(t=>t.date===d),ds,de:ds+864e5,bk:Pd.bkByDay?Pd.bkByDay[d]||[]:[]});return xlDayRow(d,Rd)});
  const tot=(i,s)=>({v:r2(dayRows.reduce((a,r)=>a+((r[i]&&typeof r[i]==="object"?r[i].v:r[i])||0),0)),s});
  const days={name:"By day",widths:XL_DAYCOLS.map((_,i)=>i?13:16),freeze:1,rows:[XL_DAYCOLS.map(xh),...dayRows,[],
    [{v:"Total",s:"b"},tot(1,"bmoney"),tot(2,"bmoney"),tot(3,"bmoney"),tot(4,"bmoney"),tot(5,"bmoney"),tot(6,"bmoney"),tot(7,"bmoney"),tot(8,"bmoney"),tot(9,"bmoney"),tot(10,"b"),tot(11,"b"),"",tot(13,"hrs"),tot(14,"b"),tot(15,"b"),tot(16,"b")]]};
  const sheets=[sum,days];
  if(Pd.kind==="month")sheets.push({name:"By weekday",freeze:1,widths:[12,12,14],rows:[["Weekday","Sales","Days with sales"].map(xh),...Pd.wk.map(w=>[w.n,xm(w.v),w.c])]});
  sheets.push(xlBills(R,true),...xlCommon(R));
  if(Pd.notSold.length)sheets.push({name:"Not sold",widths:[34],rows:[[xh("Dishes not sold at all")],...Pd.notSold.map(z=>[z.n])]});
  return XL.book(sheets);
}
$("report").addEventListener("click",e=>{
  {const m=e.target.closest("[data-rm]");if(m){repMode=m.dataset.rm;try{localStorage.setItem("t57-repmode",repMode)}catch(_){}renderReport();return}}
  if(e.target.closest("[data-rback]")){repUnlockUntil=0;location.hash="#"+MODES[devMode].views[0];return}
  {const m=e.target.closest("[data-pmove]");if(m){movePeriod(+m.dataset.pmove);return}}
  if(e.target.id==="perPdf"){withPeriod(Pd=>offerPdf(periodPdf(Pd),`Trattoria57_${Pd.kind==="week"?"Weekly":"Monthly"}_Report_${Pd.s}.pdf`));return}
  if(e.target.id==="perXlsx"){withPeriod(Pd=>{try{offerFile(periodXlsx(Pd),`Trattoria57_${Pd.kind==="week"?"Weekly":"Monthly"}_Report_${Pd.s}.xlsx`,XLSX_MIME,"Excel file")}catch(_){toast("Couldn't make the Excel file")}});return}
  if(e.target.id==="perThermal"){withPeriod(Pd=>pickPrinter(to=>printJob(to,"report",(Pd.kind==="week"?"Weekly":"Monthly")+" report "+Pd.s,periodLines(Pd),"full")));return}
  if(e.target.id==="perCopy"){withPeriod(Pd=>copyText(periodText(Pd),"Report copied"));return}
  if(e.target.id==="perMail"){withPeriod(Pd=>mailPeriod(Pd));return}
  if(e.target.id==="repUnlock"){managerGate(()=>{repUnlockUntil=Date.now()+15*60000;renderReport()});return}
  if(e.target.id==="repPdf"){offerPdf(reportPdf(),`Trattoria57_Day_Report_${dateKey}.pdf`);return}
  if(e.target.id==="repXlsx"){try{offerFile(dayXlsx(),`Trattoria57_Day_Report_${dateKey}.xlsx`,XLSX_MIME,"Excel file")}catch(_){toast("Couldn't make the Excel file")}return}
  if(e.target.id==="repThermal"){pickPrinter(to=>printJob(to,"report","Day report "+dateKey,reportLines(),"full"));return}
  if(e.target.id==="repOrders"){openAllOrders();return}
  if(e.target.id==="repCopy"){const txt=reportText();
    (navigator.clipboard?navigator.clipboard.writeText(txt):Promise.reject()).then(()=>toast("Report copied")).catch(()=>{
      const ta=document.createElement("textarea");ta.value=txt;document.body.appendChild(ta);ta.select();try{document.execCommand("copy");toast("Report copied")}catch(_){toast("Couldn't copy")}ta.remove()});return}
  if(e.target.id==="repMail"){
    if(!settings.ownerEmail){toast("Add the owner's email in Settings (⚙ on the floor)");return}
    const a=document.createElement("a");a.href="mailto:"+encodeURIComponent(settings.ownerEmail)+"?subject="+encodeURIComponent("Trattoria 57 day report — "+longDate(dateKey))+"&body="+encodeURIComponent(reportText());
    a.target="_blank";a.rel="noopener";document.body.appendChild(a);a.click();a.remove();toast("Opening your mail app… (or use Copy report)");}
});

