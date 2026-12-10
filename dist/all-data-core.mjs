import {numeric} from './data.mjs';
import {parseDay,labelDay,alignEnvironment,runEnvironment,fitRidge,applyModel,chooseAlpha,TEMP_WINDOWS} from './environment-core.mjs';
import {metrics,analyze} from './analysis.mjs';
import {selectSeriesWindow} from './series-window.mjs';

export const ROLE_NAMES={y:'位移',water:'水位',temperature:'气温',rain:'雨量',unlinked:'独立算例 / 未识别'};
export const RAIN_LABELS={sum:'假设各条为时段增量：同日求和',last:'假设为当日累计：取末次',mean:'假设为重复日量：取均值'};
const average=a=>a.reduce((s,x)=>s+x,0)/a.length;
const stationName=s=>String(s??'').trim();
const inRange=(d,c)=>(c.start==null||d>=c.start)&&(c.end==null||d<=c.end);
function timestamp(v,day){
 if(typeof v==='number')return Math.round(day*86400+(v-Math.floor(v))*86400);
 const m=String(v).match(/[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
 return day*86400+(m?+m[1]*3600+(+m[2])*60+(+m[3]||0):0);
}
export function discoverSheets(books){
 const result=[];
 books.forEach((b,bookIndex)=>b.sheets.forEach((s,sheetIndex)=>{
  const headerRows=s.rows[0]?.some(v=>typeof v==='string'&&v.trim()&&numeric(v)===null&&parseDay(v)===null)?1:0;
  const headers=Array.from({length:Math.max(0,...s.rows.slice(0,20).map(r=>r.length))},(_,i)=>headerRows?String(s.rows[0]?.[i]??`第${i+1}列`):`第${i+1}列`);
  const find=re=>headers.findIndex(h=>re.test(h));
  let role='unlinked',valueColumn=-1;
  const absoluteColumn=find(/绝对位移/i),relativeColumn=find(/相对位移/i),ratioColumn=find(/电容比/i);
  if(absoluteColumn>=0||find(/位移|displacement|observed/i)>=0){role='y';valueColumn=absoluteColumn>=0?absoluteColumn:find(/位移|displacement|observed/i);}
  else if(find(/气温|air.?temp/i)>=0){role='temperature';valueColumn=find(/气温|air.?temp/i);}
  else if(find(/雨量|rain|降水/i)>=0){role='rain';valueColumn=find(/雨量|rain|降水/i);}
  else if(/水位|water/i.test(b.name)||find(/水位/i)>=0){role='water';valueColumn=find(/最终成果|水位|value/i);}
  const dateColumn=find(/观测时间|日期|date|time/i),stationColumn=find(/测点名称|站点|station|point/i),flagColumn=find(/评估|质量|flag/i);
  if(valueColumn<0)valueColumn=Math.max(0,find(/最终成果|数值|value/i));
  result.push({id:`${bookIndex}:${sheetIndex}`,bookIndex,sheetIndex,file:b.name,sheet:s.name,headers,headerRows,role,dateColumn,valueColumn,stationColumn,flagColumn,absoluteColumn,relativeColumn,ratioColumn,sourceRows:Math.max(0,s.rows.length-headerRows)});
 }));return result;
}

// Canonical rows are deduplicated across exports at the original timestamp,
// before daily aggregation. Conflicting values at one timestamp are retained
// in the audit and excluded from modeling; no file silently wins.
export function buildInventory(books,descriptors=discoverSheets(books),config={}){
 const records=[],audit=[],sheets=[],buckets=new Map();let duplicateRows=0;
 for(const d of descriptors){
  const book=books[d.bookIndex],sheet=book?.sheets[d.sheetIndex];if(!sheet)continue;
  const summary={...d,rows:0,canonical:0,duplicates:0,conflicts:0,invalidDates:0};sheets.push(summary);
  sheet.rows.slice(d.headerRows??1).forEach((row,index)=>{
   if(row.every(v=>v===null||v===undefined||v===''))return;
   summary.rows++;
   const day=d.dateColumn>=0?parseDay(row[d.dateColumn],!!book.date1904):null;
   const station=stationName(d.stationColumn>=0?row[d.stationColumn]:d.sheet)||d.sheet;
   const target=config.target==='relative'&&d.relativeColumn>=0?d.relativeColumn:d.valueColumn;
   const values={value:numeric(row[target]),absolute:d.absoluteColumn>=0?numeric(row[d.absoluteColumn]):null,relative:d.relativeColumn>=0?numeric(row[d.relativeColumn]):null,ratio:d.ratioColumn>=0?numeric(row[d.ratioColumn]):null};
   const raw={file:d.file,sheet:d.sheet,row:index+(d.headerRows??1)+1,role:d.role,station,date:row[d.dateColumn]??null,day,values,flag:d.flagColumn>=0?String(row[d.flagColumn]??''):'',disposition:'保留原始记录',descriptor:d.id};
   audit.push(raw);
   if(d.role==='unlinked'){raw.disposition='独立算例/未识别：未关联环境模型';return;}
   if(day===null){summary.invalidDates++;raw.disposition='日期缺失或无效：不参与日尺度模型';return;}
   const time=timestamp(row[d.dateColumn],day),key=JSON.stringify([d.role,station,time]),fingerprint=JSON.stringify([values,raw.flag]),bucket=buckets.get(key)||[];
   const match=bucket.find(r=>r.fingerprint===fingerprint);
   if(match){match.references.push(raw);duplicateRows++;summary.duplicates++;raw.disposition='重复导出：模型仅计一次';return;}
   const r={role:d.role,station,day,time,values,flag:raw.flag,source:d.id,references:[raw],fingerprint,conflict:false};
   if(bucket.length){for(const prev of bucket)prev.conflict=true;r.conflict=true;}
   bucket.push(r);buckets.set(key,bucket);records.push(r);summary.canonical++;
  });
 }
 for(const r of records){
  if(r.conflict){for(const a of r.references){a.disposition='同测点同时间存在冲突：保留复核、不建模';sheets.find(s=>s.id===a.descriptor).conflicts++;}continue;}
  let reason=null;
  if(!Number.isFinite(r.values.value))reason='所选数值无效：保留复核、不建模';
  else if(config.dropFlagged!==false&&/超量程|粗差|未计算/.test(r.flag))reason='原始质量标记：保留复核、不建模';
  else if((config.missingCodes??[99999,-99999]).includes(r.values.value))reason='配置缺测码：保留复核、不建模';
  else if(r.role==='rain'&&r.values.value<0)reason='负雨量：保留复核、不建模';
  else if(r.role==='y'&&((config.minimum!=null&&r.values.value<config.minimum)||(config.maximum!=null&&r.values.value>config.maximum)))reason='设置范围外：保留复核、不建模';
  if(reason)r.references[0].disposition=reason;
 }
 const stations={};for(const role of ['y','water','temperature','rain'])stations[role]=[...new Set(records.filter(r=>r.role===role).map(r=>r.station))].sort((a,b)=>a.localeCompare(b,'zh-CN',{numeric:true}));
 return {records,audit,sheets,stations,duplicateRows,conflictRecords:records.filter(r=>r.conflict).length,rawRows:audit.length,canonicalRows:records.length};
}

export function dailySeries(inventory,role,station,config={},aggregation='mean',field='value'){
 const quality={source:0,conflict:0,invalid:0,flagged:0,coded:0,outsideRange:0,combined:0,multipleDays:0,negative:0},days=new Map();
 for(const r of inventory.records){
  if(r.role!==role||r.station!==station)continue;quality.source++;
  if(r.conflict){quality.conflict++;continue;}
  const v=r.values[field];if(!Number.isFinite(v)){quality.invalid++;continue;}
  if(config.dropFlagged!==false&&/超量程|粗差|未计算/.test(r.flag)){quality.flagged++;continue;}
  if((config.missingCodes??[99999,-99999]).includes(v)){quality.coded++;continue;}
  if(role==='rain'&&v<0){quality.negative++;continue;}
  if(role==='y'&&((config.minimum!=null&&v<config.minimum)||(config.maximum!=null&&v>config.maximum))){quality.outsideRange++;continue;}
  const a=days.get(r.day)||[];a.push(r);days.set(r.day,a);
 }
 const values=[...days].sort((a,b)=>a[0]-b[0]).map(([day,rows])=>{
  rows.sort((a,b)=>a.time-b.time);if(rows.length>1){quality.combined+=rows.length-1;quality.multipleDays++;}
  const a=rows.map(r=>r.values[field]),value=aggregation==='sum'?a.reduce((s,v)=>s+v,0):aggregation==='last'?a.at(-1):average(a);
  return {day,value,count:a.length};
 });
 return {values,quality,aggregation};
}
function scoreRows(rows,pred){const y=rows.map(r=>r.y),m=metrics(y,pred),av=average(y),ss=y.reduce((s,v)=>s+(v-av)**2,0);return {...m,r2:ss>1e-16?1-m.rmse**2*m.count/ss:null};}
function compare(rows,kinds,config){
 if(rows.length<100)return {error:`仅 ${rows.length} 个有效日，至少需要100日`,rows,models:[]};
 const train=Math.floor(rows.length*(config.trainPercent??70)/100);if(train<60||rows.length-train<20)return {error:'建模需至少60日，验证需至少20日',rows,models:[]};
 const a=rows.slice(0,train),b=rows.slice(train),models=[];
 for(const kind of kinds){
  const cv=config.alpha==='auto'?chooseAlpha(a,kind):null,model=fitRidge(a,kind,cv?.alpha??Number(config.alpha??1)),out=applyModel(model,rows);
  models.push({kind,model,cv,...out,training:scoreRows(a,out.prediction.slice(0,train)),validation:scoreRows(b,out.prediction.slice(train))});
 }
 return {rows,train,models};
}
function baseRows(y,waterA,waterB,mode,config){
 const a=new Map(waterA.values.map(r=>[r.day,r.value])),b=new Map(waterB.values.map(r=>[r.day,r.value])),origin=y.values[0]?.day;
 return y.values.filter(r=>inRange(r.day,config)).map(r=>{const A=a.get(r.day),B=b.get(r.day),H=mode==='first'?A:mode==='second'?B:(Number.isFinite(A)&&Number.isFinite(B)?A-B:null);return {day:r.day,label:labelDay(r.day),y:r.value,H:H??null,waterA:A??null,waterB:B??null,temperature:[0,0,0,0],rain:[],theta:(r.day-origin+1)/365.25};});
}
export function calendarResidualCorrelation(rows,residual,maxLag=30){
 const byDay=new Map(rows.map((r,i)=>[r.day,residual[i]])),result=[];
 for(let lag=1;lag<=maxLag;lag++){
  const pairs=rows.flatMap((r,i)=>byDay.has(r.day-lag)?[[residual[i],byDay.get(r.day-lag)]]:[]),n=pairs.length;
  if(n<3){result.push({lag,pairs:n,correlation:null});continue;}
  const a=average(pairs.map(p=>p[0])),b=average(pairs.map(p=>p[1]));let xy=0,xx=0,yy=0;
  for(const [x,y]of pairs){xy+=(x-a)*(y-b);xx+=(x-a)**2;yy+=(y-b)**2;}
  result.push({lag,pairs:n,correlation:xx*yy>1e-20?xy/Math.sqrt(xx*yy):null});
 }return result;
}
function coverageLedger(input,config){
 const a=new Map(input.waterA.values.map(r=>[r.day,r.value])),b=new Map(input.waterB.values.map(r=>[r.day,r.value])),t=new Map(input.temperature.values.map(r=>[r.day,r.value])),p=new Map(input.rain.values.map(r=>[r.day,r.value]));
 const getT=d=>{if(t.has(d))return t.get(d);for(let k=1;k<=(config.temperatureGapDays??0);k++)if(t.has(d-k))return t.get(d-k);return null;};
 return input.y.values.map(r=>{
  const water=config.waterMode==='first'?a.has(r.day):config.waterMode==='second'?b.has(r.day):a.has(r.day)&&b.has(r.day),temperature=TEMP_WINDOWS.every(([lo,hi])=>{for(let k=lo;k<=hi;k++)if(getT(r.day-k)===null)return false;return true;}),rain=Array.from({length:31},(_,k)=>p.get(r.day-k)).every(Number.isFinite);
  return {day:r.day,date:labelDay(r.day),value:r.value,inRange:inRange(r.day,config),water,temperature,rain,reason:!inRange(r.day,config)?'日期范围外':!water?'当日水位不全':!temperature?'气温历史窗口不全':'可用于课件环境模型'};
 });
}
function candidateWarnings(rows,train){
 if(!train)return [];const sorted=rows.slice(0,train).map(r=>r.y).sort((a,b)=>a-b),median=sorted[Math.floor(sorted.length/2)],deviations=sorted.map(v=>Math.abs(v-median)).sort((a,b)=>a-b),cut=Math.max(10*1.4826*deviations[Math.floor(deviations.length/2)],1e-6);
 return rows.filter(r=>Math.abs(r.y-median)>cut).map(r=>({date:r.label,value:r.y,reason:'偏离建模段中位数的宽松MAD候选，未删除'}));
}
export function analyzePoint(inventory,station,config){
 const y=dailySeries(inventory,'y',station,config),waterA=dailySeries(inventory,'water',config.waterA,config),waterB=dailySeries(inventory,'water',config.waterB,config),temperature=dailySeries(inventory,'temperature',config.temperature,config),rain=dailySeries(inventory,'rain',config.rain,config,'mean');
 const inputs={y,waterA,waterB,temperature,rain},rows=baseRows(y,waterA,waterB,config.waterMode,config),baseline=compare(rows.map(r=>({...r,H:r.H??0})),['TS'],config),waterRows=rows.filter(r=>Number.isFinite(r.H)),water=compare(waterRows,['TS','HST'],config),ledger=coverageLedger(inputs,config);
 let environment=null,environmentError=null;
 try{const aligned=alignEnvironment(inputs,config);environment=runEnvironment(aligned,{train:Math.floor(aligned.rows.length*config.trainPercent/100),alpha:config.alpha});}catch(e){environmentError=e.message;}
 const rainScenarios=[];
 if(config.rainMode!=='off'&&rain.values.length){
  const scenarios=config.rainMode==='scenarios'?['sum','last','mean']:[config.rainMode];
  for(const aggregation of scenarios){
   try{
    const rainInput=dailySeries(inventory,'rain',config.rain,config,aggregation),scenarioConfig={...config,includeRain:true,rainConfirmed:config.rainMode!=='scenarios',rainScenario:config.rainMode==='scenarios'?aggregation:null},aligned=alignEnvironment({...inputs,rain:rainInput},scenarioConfig),result=compare(aligned.rows,['TS','HST','HTT','HTTR'],config);
    rainScenarios.push({aggregation,assumption:RAIN_LABELS[aggregation],confirmed:scenarioConfig.rainConfirmed,...result});
   }catch(e){rainScenarios.push({aggregation,assumption:RAIN_LABELS[aggregation],confirmed:config.rainMode!=='scenarios',error:e.message,rows:[],models:[]});}
  }
 }
 const main=environment?.models.find(m=>m.kind==='HTT'),mainRows=environment?.rows??[],mainTrain=environment?.train??0;
 const residualCorrelation=main?calendarResidualCorrelation(mainRows.slice(0,mainTrain),mainRows.slice(0,mainTrain).map((r,i)=>main.prediction[i]-r.y)):[];
 const quality={};for(const [k,v]of Object.entries(inputs))quality[k]=v.quality;
 const auxiliary={};for(const field of ['absolute','relative','ratio'])auxiliary[field]=dailySeries(inventory,'y',station,config,'mean',field).values.filter(r=>inRange(r.day,config));
 return {station,baseline,water,environment,environmentError,rainScenarios,ledger,quality,auxiliary,residualCorrelation,suspicious:candidateWarnings(baseline.rows,baseline.train),coverage:{validDates:y.values.length,selectedDates:rows.length,waterDates:waterRows.length,environmentDates:mainRows.length,rainDates:rainScenarios.find(s=>s.rows.length)?.rows.length??0},start:rows[0]?.label??null,end:rows.at(-1)?.label??null};
}
export function analyzeIndependent(inventory,config={}){
 const result=[];
 for(const s of inventory.sheets.filter(s=>s.role==='unlinked'&&s.dateColumn<0)){
  const records=inventory.audit.filter(r=>r.descriptor===s.id),values=records.map(r=>r.values.value);
  if(values.filter(Number.isFinite).length<60)continue;
  const item={file:s.file,sheet:s.sheet,values,count:values.length,scope:'无日期，按原观测期顺序；等间隔与周期均为待核实假设，不关联外部环境。'};
  try{
   if(values.length>10000)throw Error('独立算例超过10,000期，请缩小输入。');
   const period=Number(config.independentPeriod??365),train=config.independentTrain==null?Math.floor(values.length*(config.trainPercent??70)/100):Number(config.independentTrain),maxOrder=Number(config.independentMaxOrder??30),horizon=Number(config.independentHorizon??5);
   if(!Number.isInteger(maxOrder)||!Number.isInteger(horizon))throw Error('AR阶数与滚动最大步长须为整数。');
   const window=selectSeriesWindow(values,{train,validationCount:config.independentValidation??null});
   if(horizon<1||horizon>30||horizon>window.validationCount)throw Error('滚动最大步长H须为1—30，且不能大于预测验证期数M。');
   if(window.values.some(v=>!Number.isFinite(v)||(config.missingCodes??[99999,-99999]).includes(v)))throw Error('所选AR范围有无效值/缺测码，不能删除后冒充等间隔；请先核实。');
   Object.assign(item,{usedCount:window.usedCount,trainingCount:train,validationCount:window.validationCount,unusedCount:window.unusedCount});
   item.result=analyze(window.values,{train,period,maxOrder,horizon,seasonal:true});
   const r=item.result;item.oneStepAll=Array(window.usedCount).fill(NaN);
   for(let t=train;t<window.usedCount;t++){let value=r.deterministic[t];for(let j=0;j<r.phi.length;j++)value+=r.phi[j]*r.remainder[t-1-j];item.oneStepAll[t]=value;}
   item.oneStepMetrics=metrics(window.values,item.oneStepAll);
  }catch(e){item.error=e.message;}
  result.push(item);
 }return result;
}
export async function analyzeAll(inventory,config={},progress=()=>{}){
 const c={waterMode:'difference',trainPercent:70,alpha:1,rainMode:'scenarios',temperatureGapDays:0,includeRain:false,start:null,end:null,...config};
 if(c.waterMode==='difference'&&c.waterA&&c.waterB&&c.waterA===c.waterB)throw Error('水位差模式需要两个不同的测点。');
 if(!Number.isInteger(c.trainPercent)||c.trainPercent<30||c.trainPercent>90)throw Error('建模比例须为30—90的整数。');
 const independentCases=analyzeIndependent(inventory,c);
 if(!inventory.stations.y.length&&!independentCases.length)throw Error('未识别到位移测点或可用独立序列，请检查工作表字段和类别。');
 if(inventory.stations.y.length>50)throw Error('一次最多分析50个位移测点，请减少工作表。');
 const points=[];
 for(const station of inventory.stations.y){progress({done:points.length,total:inventory.stations.y.length,station});await new Promise(resolve=>setTimeout(resolve,0));try{points.push(analyzePoint(inventory,station,c));}catch(e){points.push({station,error:e.message});}}
 return {config:c,points,independentCases,inventorySummary:{rawRows:inventory.rawRows,canonicalRows:inventory.canonicalRows,duplicateRows:inventory.duplicateRows,conflictRecords:inventory.conflictRecords,sheets:inventory.sheets},notes:['原始记录全量入账，重复记录只计一次，冲突与无效记录保留复核。','各测点独立建模；全时段基准、水位子集、完整环境子集的指标不得直接跨日期比较。','雨量未知口径的三种结果均为假设情景，不能以误差最小反推仪器含义。','不自动删除其余极值；全时段模型可能明显受异常成果或基准变化影响。','残差相关按真实日历日配对，训练期计算；这是缺测下的成对相关诊断，不是标准等间隔ACF显著性检验。']};
}
