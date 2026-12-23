import {parseDay,labelDay} from './environment-core.mjs';
import {aggregateDisplacement} from './displacement-cleaning.mjs';

const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const median=a=>{const b=a.slice().sort((x,y)=>x-y),n=b.length;return n?n%2?b[(n-1)/2]:(b[n/2-1]+b[n/2])/2:NaN;};
const finite=x=>Number.isFinite(x);
export const SPATIAL_VERSION='1.1';

/** Read a single workbook; each worksheet/station is one point. No geometry is inferred from IDs. */
export function readSpatialBook(book,options={}){
 const metric=options.metric||'relative',points=[],skipped=[];
 if(!['relative','absolute'].includes(metric))throw Error('请选择相对位移或绝对位移成果列。');
 for(const [sheetIndex,sheet]of book.sheets.entries()){
  let headerIndex=-1,dateColumn=-1,valueColumn=-1,stationColumn=-1,flagColumn=-1;
  const pattern=metric==='relative'?/相对位移|relative(?:[_\s-]*displacement)?/i:/绝对位移|absolute(?:[_\s-]*displacement)?/i;
  for(let i=0;i<Math.min(20,sheet.rows.length);i++){
   const row=sheet.rows[i].map(x=>String(x??'').trim()),dc=row.findIndex(x=>/日期|观测时间|date|timestamp|^time$/i.test(x)),vc=row.findIndex(x=>pattern.test(x));
   if(dc>=0&&vc>=0){headerIndex=i;dateColumn=dc;valueColumn=vc;stationColumn=row.findIndex(x=>/测点名称|测点编号|站点|station|^point(?:_id)?$/i.test(x));flagColumn=row.findIndex(x=>/质量|评估|flag/i.test(x));break;}
  }
  if(headerIndex<0){skipped.push({sheet:sheet.name,reason:'没有找到日期和所选位移成果列'});continue;}
  const rows=sheet.rows.slice(headerIndex),names=stationColumn<0?[sheet.name]:[...new Set(rows.slice(1).map(row=>String(row[stationColumn]??'').trim()).filter(Boolean))];
  for(const name of names){
   const daily=aggregateDisplacement({rows},{dateColumn,valueColumn,stationColumn,station:stationColumn<0?'':name,flagColumn,date1904:!!book.date1904,missingCodes:options.missingCodes??[99999,-99999],minimum:options.minimum??null,maximum:options.maximum??null,dropFlagged:options.dropFlagged!==false,cleaning:options.cleaning});
   daily.audit.forEach(r=>{r.row+=headerIndex;});
   if(!daily.values.length){skipped.push({sheet:sheet.name,point:name,reason:'所选规则下没有有效日期'});continue;}
   const values=daily.values.map(r=>r.value),center=median(values),mad=median(values.map(v=>Math.abs(v-center))),threshold=Math.max(10*1.4826*mad,1e-6);
   const suspicious=daily.values.filter(r=>Math.abs(r.value-center)>threshold).map(r=>({date:labelDay(r.day),value:r.value}));
   points.push({id:`sheet${sheetIndex}:${name}`,name,sheet:sheet.name,sheetIndex,dateColumn,valueColumn,metric,daily:daily.values,rawDaily:daily.rawDaily,audit:daily.audit,cleaning:daily.cleaning,quality:{...daily.quality,suspicious:suspicious.length,suspiciousExamples:suspicious.slice(0,5)},range:[labelDay(daily.values[0].day),labelDay(daily.values.at(-1).day)]});
  }
 }
 if(points.length<2)throw Error('空间分析至少需要两个有日期的测点。请检查工作表和相对/绝对位移列。');
 if(points.length>30)throw Error('本页最多分析30个测点，请先缩小输入范围。');
 return {source:book.name,metric,points,skipped};
}

/** Intersect complete calendar dates. Missing observations are never interpolated in time. */
export function alignSpatial(parsed,ids=parsed.points.map(p=>p.id),options={}){
 if(new Set(ids).size!==ids.length)throw Error('测点选择有重复。');
 const points=ids.map(id=>parsed.points.find(p=>p.id===id));
 if(points.length<2||points.some(p=>!p))throw Error('请选择至少两个有效测点。');
 const maps=points.map(p=>new Map(p.daily.map(r=>[r.day,r.value]))),start=options.start??null,end=options.end??null;
 const days=[...maps[0].keys()].filter(day=>(start===null||day>=start)&&(end===null||day<=end)&&maps.every(m=>m.has(day))).sort((a,b)=>a-b);
 if(!days.length)throw Error('所选测点没有共同有效日期。可调整日期范围或取消缺测较多的测点。');
 if(days.length>10000)throw Error('最多显示10000个共同日期，请缩小日期范围。');
 let gapDays=0;for(let i=1;i<days.length;i++)gapDays+=days[i]-days[i-1]-1;
 return {source:parsed.source,metric:parsed.metric,points,days,labels:days.map(labelDay),values:maps.map(m=>days.map(day=>m.get(day))),gapDays,excludedByPoint:points.map(p=>p.daily.filter(r=>(start===null||r.day>=start)&&(end===null||r.day<=end)).length-days.length)};
}

export function validatePositions(positions,count){
 if(positions.length!==count||positions.some(x=>!finite(x)||x<0))throw Error('每个测点需要一个非负、有限的位置。');
 for(let i=1;i<count;i++)if(positions[i]<=positions[i-1])throw Error('测点位置必须按显示顺序严格递增；可调整位置或测点顺序。');
 return positions;
}

export function spatialFrame(aligned,index,reference,positions,options={}){
 validatePositions(positions,aligned.points.length);
 if(!Number.isInteger(index)||index<0||index>=aligned.days.length||!Number.isInteger(reference)||reference<0||reference>=aligned.days.length)throw Error('当前日期或参考日期无效。');
 const changes=aligned.values.map(v=>v[index]-v[reference]),values=options.display==='file'?aligned.values.map(v=>v[index]):changes;
 const centerX=mean(positions),centerY=mean(values),den=positions.reduce((s,x)=>s+(x-centerX)**2,0),slope=positions.reduce((s,x,i)=>s+(x-centerX)*(values[i]-centerY),0)/den;
 const common=positions.map(x=>centerY+slope*(x-centerX)),residual=values.map((v,i)=>v-common[i]);
 const neighbors=values.slice(1).map((v,i)=>({a:aligned.points[i].name,b:aligned.points[i+1].name,difference:v-values[i],distance:options.positionsConfirmed?positions[i+1]-positions[i]:null,gradient:options.positionsConfirmed?(v-values[i])/(positions[i+1]-positions[i]):null}));
 const maxIndex=values.reduce((best,v,i)=>Math.abs(v)>Math.abs(values[best])?i:best,0),localIndex=residual.reduce((best,v,i)=>Math.abs(v)>Math.abs(residual[best])?i:best,0),pair=neighbors.reduce((best,n)=>Math.abs(n.difference)>Math.abs(best.difference)?n:best,neighbors[0]);
 return {index,reference,date:aligned.labels[index],referenceDate:aligned.labels[reference],values,changes,mean:centerY,minimum:Math.min(...values),maximum:Math.max(...values),span:Math.max(...values)-Math.min(...values),maxIndex,maxAbs:Math.abs(values[maxIndex]),maxNeighbor:pair,common,residual,localIndex,slope:options.positionsConfirmed?slope:null,neighbors};
}

/** Piecewise linear interpolation within monitored extent; never extrapolate outside it. */
export function profileAt(positions,values,x){
 if(x<positions[0]||x>positions.at(-1))return null;
 if(x===positions.at(-1))return values.at(-1);
 for(let i=0;i<positions.length-1;i++)if(x>=positions[i]&&x<=positions[i+1]){const q=(x-positions[i])/(positions[i+1]-positions[i]);return values[i]*(1-q)+values[i+1]*q;}
 return null;
}

export function validateGeometry(g){
 for(const key of ['length','height','base','crest','lineHeight'])if(!finite(g[key])||g[key]<=0)throw Error('示意尺寸和测线高程必须大于零。');
 if(g.crest>g.base||g.lineHeight>g.height)throw Error('坝顶宽度不能大于底宽，测线高程不能高于坝顶。');
 return g;
}
export function heightWeight(z,g,rule='linear'){
 const q=Math.max(0,Math.min(1,z/g.lineHeight));return rule==='quadratic'?q*q:q;
}
export function warpAt(x,z,positions,values,g,rule='linear'){
 const v=profileAt(positions,values,x);return v===null?null:v*heightWeight(z,g,rule);
}

/** Single fixed display gain across all dates; analytical values are never clipped. */
export function displayGain(aligned,reference,requested,g,display='change'){
 if(!finite(requested)||requested<=0)throw Error('变形放大倍数必须大于零。');
 let maximum=0;aligned.values.forEach(v=>v.forEach(y=>maximum=Math.max(maximum,Math.abs(y-(display==='file'?0:v[reference])))));
 const limit=maximum>0?g.height*.45*1000/maximum:requested;
 return {requested,effective:Math.min(requested,limit),maximum,limited:requested>limit};
}

export function nearestDateIndex(days,day){let best=0;for(let i=1;i<days.length;i++)if(Math.abs(days[i]-day)<Math.abs(days[best]-day))best=i;return best;}

export function exportSpatial(aligned,positions,reference,options={}){
 validatePositions(positions,aligned.points.length);
 const rows=[['日期','测点','所选文件位移/mm','相对参考日变化/mm','显示值/mm','沿线位置','位置单位','参考日','位移成果列']];
 aligned.days.forEach((_,i)=>aligned.points.forEach((p,j)=>{const v=aligned.values[j][i],change=v-aligned.values[j][reference];rows.push([aligned.labels[i],p.name,v,change,options.display==='file'?v:change,positions[j],options.positionsConfirmed?'m':'示意位置',aligned.labels[reference],aligned.metric]);}));
 return rows;
}

/** Full audit, including days omitted from the intersection. Row numbers refer to the source worksheet. */
export function exportCleaning(points){
 return [['工作表','测点','原表行号','日期','原始日期单元格','原始位移/mm','处理','原因','统计中心/mm','判别阈值/mm'],...points.flatMap(p=>(p.audit||[]).map(r=>[p.sheet,p.name,r.row,r.date,r.rawDate,r.value,r.disposition==='excluded'?'剔除':'保留待核查',r.reason,r.center??'',r.threshold??'']))];
}
export function exportCleanedDaily(points){
 return [['工作表','测点','日期','清洗后日均位移/mm','保留原始观测条数'],...points.flatMap(p=>p.daily.map(r=>[p.sheet,p.name,labelDay(r.day),r.value,r.count]))];
}
