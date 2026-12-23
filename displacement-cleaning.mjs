import {parseDay,labelDay} from './environment-core.mjs';

export const CLEANING_DEFAULTS={mode:'historical',windowDays:7,sigma:6,minSpike:0.5,grossFactor:50,grossMinimum:50};
export const median=a=>{if(!a.length)return NaN;const b=a.slice().sort((x,y)=>x-y),m=Math.floor(b.length/2);return b.length%2?b[m]:(b[m-1]+b[m])/2;};
const quantile=(sorted,q)=>{const i=(sorted.length-1)*q,l=Math.floor(i);return sorted[l]+(sorted[Math.ceil(i)]-sorted[l])*(i-l);};
function number(v){if(typeof v==='number')return Number.isFinite(v)?v:null;if(typeof v!=='string'||!v.trim()||!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim()))return null;const n=Number(v);return Number.isFinite(n)?n:null;}
function orderOf(value,day){if(typeof value==='number')return day+value-Math.floor(value);const m=String(value).match(/[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);return day+(m?(+m[1]*3600+(+m[2])*60+(+m[3]||0))/86400:0);}
function scaleOf(values){const a=values.slice().sort((x,y)=>x-y),center=median(a),mad=median(a.map(v=>Math.abs(v-center)));return {center,mad,scale:Math.max(1.4826*mad,(quantile(a,.95)-quantile(a,.05))/3.2897072539,1e-6)};}
function configured(input={}){const c={...CLEANING_DEFAULTS,...input};if(!['historical','causal','rules'].includes(c.mode))throw Error('清洗方式无效。');for(const k of ['windowDays','sigma','minSpike','grossFactor','grossMinimum'])if(!Number.isFinite(c[k])||c[k]<=0)throw Error('清洗窗口和阈值须为正数。');if(c.windowDays>90||c.sigma<2||c.grossFactor<5)throw Error('清洗窗口至多90日，尖峰倍数至少2，极端值倍数至少5。');return c;}

/** Finite-value/flag filters precede statistics; daily means are formed only from retained raw observations. */
export function aggregateDisplacement(sheet,options={}){
 const {dateColumn=0,valueColumn=1,stationColumn=-1,station='',flagColumn=-1,dropFlagged=true,missingCodes=[99999,-99999],minimum=null,maximum=null,date1904=false}=options,c=configured(options.cleaning),records=[],audit=[],seen=new Set();
 const q={source:0,invalid:0,flagged:0,coded:0,outsideRange:0,duplicates:0,gross:0,spikes:0,review:0,combined:0,multipleDays:0,retained:0,removed:0,excludedExamples:[]};
 const log=(r,reason,disposition='excluded',extra={})=>{const entry={row:r.row,date:r.day===null?String(r.rawDate??''):dateColumn<0?String(r.row):labelDay(r.day),rawDate:r.rawDate,value:r.value,reason,disposition,...extra};audit.push(entry);if(disposition==='excluded'&&q.excludedExamples.length<20)q.excludedExamples.push(entry);};
 sheet.rows.forEach((row,i)=>{
  if(stationColumn>=0&&station!==''&&String(row[stationColumn]??'').trim()!==station)return;
  const value=number(row[valueColumn]),day=dateColumn<0?i:parseDay(row[dateColumn],date1904),r={row:i+1,day,rawDate:dateColumn<0?null:row[dateColumn],value:value===null?row[valueColumn]:value};
  if(i===0&&value===null&&(dateColumn<0||day===null))return;q.source++;
  if(day===null||value===null){q.invalid++;log(r,'日期或数值无法解析');return;}
  if(dropFlagged&&flagColumn>=0&&/超量程|粗差|未计算|无效|故障/.test(String(row[flagColumn]??''))){q.flagged++;log(r,'原始质量标记');return;}
  if(missingCodes.some(code=>code===value)){q.coded++;log(r,'配置的缺测码');return;}
  if((minimum!==null&&value<minimum)||(maximum!==null&&value>maximum)){q.outsideRange++;log(r,'用户指定范围');return;}
  const key=dateColumn<0?String(i):JSON.stringify(row);if(seen.has(key)){q.duplicates++;log(r,'完全相同的重复观测');return;}seen.add(key);
  records.push({...r,value,order:dateColumn<0?i:orderOf(row[dateColumn],day)});
 });
 records.sort((a,b)=>a.order-b.order||a.row-b.row);
 const accepted=[],history=[],rawGroups=new Map();
 for(const r of records){const v=rawGroups.get(r.day)||[];v.push(r.value);rawGroups.set(r.day,v);}
 // This gross-value stage uses earlier accepted observations only, including in predictive pages.
 let reference=null,lastRefresh=-1;
 for(const r of records){
  if(c.mode!=='rules'&&history.length>=20){if(!reference||lastRefresh<0||history.length-lastRefresh>=16){reference=scaleOf(history.slice(-401));lastRefresh=history.length;}const threshold=Math.max(c.grossMinimum,c.grossFactor*reference.scale);
   if(Math.abs(r.value-reference.center)>threshold){q.gross++;log(r,'历史基线数量级极端值','excluded',{center:reference.center,threshold});continue;}}
  accepted.push(r);history.push(r.value);
 }
 const candidates=new Map(),removed=new Set();
 if(c.mode==='historical'){
  // A two-sided window is deliberately restricted to retrospective spatial analysis.
  for(let i=0;i<accepted.length;i++){
   const r=accepted[i],window=[];for(let j=Math.max(0,i-60);j<=Math.min(accepted.length-1,i+60);j++)if(Math.abs(accepted[j].day-r.day)<=c.windowDays)window.push(accepted[j].value);
   if(window.length<7)continue;const center=median(window),mad=median(window.map(v=>Math.abs(v-center))),threshold=Math.max(c.minSpike,c.sigma*1.4826*mad);
   if(Math.abs(r.value-center)>threshold)candidates.set(i,{center,threshold});
  }
  const groups=[];for(const i of candidates.keys()){const prev=groups.at(-1);if(prev&&i===prev.at(-1)+1&&accepted[i].day-accepted[prev.at(-1)].day<=1)prev.push(i);else groups.push([i]);}
  for(const group of groups){const first=group[0],last=group.at(-1),before=accepted[first-1],after=accepted[last+1],radius=Math.max(...group.map(i=>candidates.get(i).threshold));
   const isolated=before&&after&&accepted[last].day-accepted[first].day<=2&&accepted[first].day-before.day<=3&&after.day-accepted[last].day<=3&&Math.abs(before.value-after.value)<=radius;
   for(const i of group){if(isolated){removed.add(i);q.spikes++;log(accepted[i],'局部MAD孤立尖峰（短时偏离后返回）','excluded',candidates.get(i));}else{q.review++;log(accepted[i],'局部统计可疑值：持续变化或缺少返回证据','retained',candidates.get(i));}}
  }
 }
 const groups=new Map();accepted.forEach((r,i)=>{if(removed.has(i))return;const a=groups.get(r.day)||[];a.push(r);groups.set(r.day,a);q.retained++;});
 const values=[...groups].sort((a,b)=>a[0]-b[0]).map(([day,a])=>{if(a.length>1){q.combined+=a.length-1;q.multipleDays++;}return {day,value:a.reduce((s,r)=>s+r.value,0)/a.length,count:a.length};});
 q.removed=q.source-q.retained;
 const rawDaily=[...rawGroups].sort((a,b)=>a[0]-b[0]).map(([day,a])=>({day,value:a.reduce((s,v)=>s+v,0)/a.length}));
 return {values,quality:q,aggregation:'mean',audit,rawDaily,cleaning:c};
}
