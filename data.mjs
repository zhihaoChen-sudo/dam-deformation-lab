import {aggregateDisplacement} from './displacement-cleaning.mjs';
import {labelDay} from './environment-core.mjs';
export function numeric(value){
 if(typeof value==='number')return Number.isFinite(value)?value:null;
 if(typeof value!=='string'||!value.trim())return null;
 const t=value.trim();if(!/^[+-]?(?:(?:\d+\.?\d*)|(?:\.\d+))(?:e[+-]?\d+)?$/i.test(t))return null;
 const n=Number(t);return Number.isFinite(n)?n:null;
}
export function csvRows(text){
 text=text.replace(/^\uFEFF/,'');const first=text.split('\n')[0];let sep=',';
 const count=c=>first.split(c).length-1;if(count('\t')>count(','))sep='\t';else if(count(';')>count(','))sep=';';
 let rows=[],row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
 else if(c===sep&&!quoted){row.push(cell);cell='';}
 else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);cell='';if(row.length>1||row[0]!=='')rows.push(row);row=[];}
 else cell+=c;}
 if(cell!==''||row.length){row.push(cell);rows.push(row);}if(quoted)throw Error('CSV 中存在未闭合的引号，请检查文件格式。');return rows;
}
function dateValue(value,date1904=false){
 let y,m,d;
 if(typeof value==='number'&&globalThis.XLSX){const q=XLSX.SSF.parse_date_code(value,{date1904});if(!q)return null;({y,m,d}=q);}
 else {const q=String(value??'').match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);if(!q)return null;[,y,m,d]=q.map(Number);}
 if(y<1601||y>9999||m<1||m>12||d<1||d>31)return null;
 const dt=new Date(Date.UTC(y,m-1,d));if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d)return null;
 return {stamp:Math.floor(dt.getTime()/86400000),label:`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`};
}
export function columnsFor(sheet){
 const count=Math.max(0,...sheet.rows.slice(0,20).map(r=>r.length));let value=0,date=-1;
 const columns=Array.from({length:count},(_,i)=>{let head=String(sheet.rows[0]?.[i]??'');if(!head||numeric(head)!==null)head=`数值列 ${i+1}`;if(head.includes('绝对位移'))value=i;if(head.includes('时间')||head.includes('日期'))date=i;return {index:i,name:`${i+1} · ${head}`};});return {columns,value,date};
}
export function prepare(book,sheetIndex,valueColumn,dateColumn){
 const sheet=book.sheets[sheetIndex];if(!sheet||valueColumn<0)throw Error('请选择工作表和有效的位移列。');
 const heads=(sheet.rows[0]||[]).map(x=>String(x??'')),flagColumn=heads.findIndex(x=>/质量|评估|flag/i.test(x));
 const cleaned=aggregateDisplacement(sheet,{dateColumn,valueColumn,flagColumn,date1904:!!book.date1904,cleaning:{mode:'causal'}}),q=cleaned.quality;
 const d={name:sheet.name,source:book.name,dated:dateColumn>=0,values:[],labels:[],sourceRows:q.source,rejectedRows:q.removed,sameDayCombined:q.combined,excludedDaily:0,suspicious:0,missingDays:0,valueColumn,dateColumn,cleaning:cleaned.cleaning,cleaningQuality:q,cleaningAudit:cleaned.audit};
 if(dateColumn>=0&&cleaned.values.length){const days=cleaned.values.map(r=>r.day);let start=0,bestStart=0,best=0;
 for(let i=0;i<days.length;i++){if(i&&days[i]!==days[i-1]+1){d.missingDays+=days[i]-days[i-1]-1;start=i;}const len=i-start+1;if(len>best){best=len;bestStart=start;}}
 for(const r of cleaned.values.slice(bestStart,bestStart+best)){d.values.push(r.value);d.labels.push(labelDay(r.day));}d.excludedDaily=days.length-best;
 }else{d.values=cleaned.values.map(r=>r.value);d.labels=cleaned.values.map(r=>String(r.day+1-(numeric(sheet.rows[0]?.[valueColumn])===null?1:0)));}
 if(d.values.length<60)throw Error('可用序列少于 60 期。请检查位移列、日期格式和连续日期段。');
 if(d.values.length>10000)throw Error('首版最多分析 10,000 个有效观测，请先选择合适的研究区间。');
 const sorted=[...d.values].sort((a,b)=>a-b),median=sorted[Math.floor(sorted.length/2)];const deviations=d.values.map(x=>Math.abs(x-median)).sort((a,b)=>a-b);const threshold=Math.max(10*1.4826*deviations[Math.floor(deviations.length/2)],1e-6);
 d.suspicious=d.values.filter(x=>Math.abs(x-median)>threshold).length;
 d.processing='日汇总前清除无效值、±99999缺测码、原质量标记、完全重复记录及仅依赖过去观测的数量级极端值。'+(d.dated?'日期排序；同日均值；最长连续日段；不插值。':'按观测期建模；未提供日期，剔除后须自行确认等间隔。');
 if(d.suspicious)d.processing+=` ${d.suspicious} 个统计离群候选保留，需核查。`;
 let hash=2166136261;const identity=JSON.stringify([d.values,d.labels]);for(let i=0;i<identity.length;i++){hash^=identity.charCodeAt(i);hash=Math.imul(hash,16777619);}d.identity=(hash>>>0).toString(16);return d;
}
export async function loadFile(file){
 if(file.size>20*1024*1024)throw Error('文件超过 20 MB，请先提取需要的测点与区间。');const ext=file.name.split('.').pop().toLowerCase();
 if(ext==='csv'||ext==='tsv'){const ab=await file.arrayBuffer(),bytes=new Uint8Array(ab);let text;if(bytes[0]===255&&bytes[1]===254)text=new TextDecoder('utf-16le').decode(ab);else if(bytes[0]===254&&bytes[1]===255)text=new TextDecoder('utf-16be').decode(ab);else try{text=new TextDecoder('utf-8',{fatal:true}).decode(ab);}catch{text=new TextDecoder('gb18030').decode(ab);}return {name:file.name,sheets:[{name:file.name.replace(/\.[^.]+$/,''),rows:csvRows(text)}]};}
 if(!['xls','xlsx'].includes(ext))throw Error('请选择 xls、xlsx、csv 或 tsv 文件。');
 if(!globalThis.XLSX)throw Error('Excel 解析组件未载入，请重新打开页面。');const wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:false});return {name:file.name,date1904:!!wb.Workbook?.WBProps?.date1904,sheets:wb.SheetNames.map(name=>({name,rows:XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,raw:true,defval:null,blankrows:true})}))};
}
export function pairedMetrics(y,a,b){const indices=y.map((_,i)=>i).filter(i=>Number.isFinite(a[i])&&Number.isFinite(b[i]));
 const score=p=>{const e=indices.map(i=>p[i]-y[i]);return {count:e.length,rmse:Math.sqrt(e.reduce((s,x)=>s+x*x,0)/e.length),mae:e.reduce((s,x)=>s+Math.abs(x),0)/e.length,bias:e.reduce((s,x)=>s+x,0)/e.length};};return {a:score(a),b:score(b),indices};
}
