import {leastSquares,metrics} from './analysis.mjs';
export const TEMP_WINDOWS=[[0,1],[2,7],[8,30],[31,60]];
export const RAIN_WINDOWS=[[0,0],[1,7],[8,30]];
export const GROUPS={water:'水位项',temperature:'滞后气温项',season:'周期项',time:'相对时效项',rain:'雨量项'};
export const MODEL_NAMES={TS:'趋势＋年周期基准',HST:'水位＋周期＋时效 HST',HTT:'课件模型：水位＋滞后气温＋时效',HTTR:'课件模型＋雨量扩展'};
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const sd=a=>{const m=mean(a);return Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/a.length);};
export const labelDay=d=>new Date(d*86400000).toISOString().slice(0,10);
export function parseDay(value,date1904=false){
 if(typeof value==='number'&&Number.isFinite(value)){
  const serial=Math.floor(value);if(!date1904&&serial===60)return null;
  const day=(date1904?Date.UTC(1904,0,1)/86400000:Date.UTC(1899,11,30)/86400000)+serial+(!date1904&&serial<60?1:0);
  return day>=Date.UTC(1601,0,1)/86400000&&day<=Date.UTC(9999,11,31)/86400000?day:null;
 }
 const m=String(value??'').match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T].*)?$/);if(!m)return null;
 const [y,mo,d]=m.slice(1).map(Number),dt=new Date(Date.UTC(y,mo-1,d));
 return y>=1601&&y<=9999&&dt.getUTCFullYear()===y&&dt.getUTCMonth()===mo-1&&dt.getUTCDate()===d?Math.floor(dt.getTime()/86400000):null;
}
function finite(v){if(typeof v==='number')return Number.isFinite(v)?v:null;if(typeof v!=='string'||!v.trim()||!/^[+-]?(?:(?:\d+\.?\d*)|(?:\.\d+))(?:e[+-]?\d+)?$/i.test(v.trim()))return null;const n=Number(v);return Number.isFinite(n)?n:null;}
function timeOrder(value,day){if(typeof value==='number')return value;const m=String(value).match(/[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);return day+(m?(+m[1]*3600+(+m[2])*60+(+m[3]||0))/86400:0);}
export function aggregateSheet(sheet,config={}){
 const {dateColumn=0,valueColumn=1,stationColumn=-1,station='',flagColumn=-1,dropFlagged=true,aggregation='mean',missingCodes=[99999,-99999],minimum=null,maximum=null,date1904=false}=config;
 const groups=new Map(),quality={source:0,invalid:0,flagged:0,coded:0,outsideRange:0,combined:0,multipleDays:0,excludedExamples:[]};
 const reject=(i,reason,value)=>{if(quality.excludedExamples.length<20)quality.excludedExamples.push({row:i+1,reason,value});};
 sheet.rows.forEach((row,i)=>{
  if(stationColumn>=0&&station!==''&&String(row[stationColumn]??'')!==station)return;
  const day=parseDay(row[dateColumn],date1904),v=finite(row[valueColumn]);if(i===0&&day===null&&v===null)return;quality.source++;
  if(day===null||v===null){quality.invalid++;reject(i,'日期或数值无法解析',row[valueColumn]);return;}
  if(dropFlagged&&flagColumn>=0&&/超量程|粗差|未计算/.test(String(row[flagColumn]??''))){quality.flagged++;reject(i,'原始质量标记',row[valueColumn]);return;}
  if(missingCodes.some(x=>x===v)){quality.coded++;reject(i,'配置的缺测码',v);return;}
  if((minimum!==null&&v<minimum)||(maximum!==null&&v>maximum)){quality.outsideRange++;reject(i,'用户指定范围',v);return;}
  const a=groups.get(day)||[];a.push({v,order:timeOrder(row[dateColumn],day),i});groups.set(day,a);
 });
 const values=[...groups].sort((a,b)=>a[0]-b[0]).map(([day,a])=>{if(a.length>1){quality.combined+=a.length-1;quality.multipleDays++;}a.sort((a,b)=>a.order-b.order||a.i-b.i);const value=aggregation==='last'?a.at(-1).v:aggregation==='sum'?a.reduce((s,q)=>s+q.v,0):mean(a.map(q=>q.v));return {day,value,count:a.length};});
 return {values,quality,aggregation};
}
export function alignEnvironment(input,config={}){
 const {waterMode='difference',includeRain=false,temperatureGapDays=0,start=null,end=null,rainConfirmed=false,rainScenario=null}=config;
 if(includeRain&&!rainConfirmed&&!['sum','last','mean'].includes(rainScenario))throw Error('请先确认雨量记录含义和日汇总方式，再启用雨量回归。');
 if(!Number.isInteger(temperatureGapDays)||temperatureGapDays<0||temperatureGapDays>7)throw Error('气温向前保持上限须为 0—7 日。');
 const maps={};for(const name of ['y','waterA','waterB','temperature','rain'])maps[name]=new Map((input[name]?.values||[]).map(q=>[q.day,q.value]));
 if(!maps.y.size||!maps.waterA.size||!maps.temperature.size)throw Error('请先准备位移、水位 A 和气温数据。');
 if(waterMode!=='first'&&!maps.waterB.size)throw Error('此水位模式还需要水位 B。');
 const yDays=[...maps.y.keys()].sort((a,b)=>a-b),origin=yDays[0],rows=[],quality={candidateDates:0,missingWater:0,missingTemperature:0,missingRain:0,temperatureFilledDays:0,excludedRangeDates:0};const filledDays=new Set();
 const getTemp=day=>{if(maps.temperature.has(day))return maps.temperature.get(day);for(let k=1;k<=temperatureGapDays;k++)if(maps.temperature.has(day-k)){filledDays.add(day);return maps.temperature.get(day-k);}return null;};
 for(const day of yDays){
  if((start!==null&&day<start)||(end!==null&&day>end)){quality.excludedRangeDates++;continue;}quality.candidateDates++;
  const a=maps.waterA.get(day),b=maps.waterB.get(day);const H=waterMode==='first'?a:waterMode==='second'?b:(Number.isFinite(a)&&Number.isFinite(b)?a-b:undefined);
  if(!Number.isFinite(H)){quality.missingWater++;continue;}
  const temperature=TEMP_WINDOWS.map(([lo,hi])=>{const q=[];for(let k=lo;k<=hi;k++){const t=getTemp(day-k);if(t===null)return null;q.push(t);}return mean(q);});
  if(temperature.some(x=>x===null)){quality.missingTemperature++;continue;}
  const rain=includeRain?RAIN_WINDOWS.map(([lo,hi])=>{let sum=0;for(let k=lo;k<=hi;k++){const p=maps.rain.get(day-k);if(!Number.isFinite(p)||p<0)return null;sum+=p;}return sum;}):[];
  if(rain.some(x=>x===null)){quality.missingRain++;continue;}
  rows.push({day,label:labelDay(day),y:maps.y.get(day),H,waterA:a??null,waterB:b??null,temperature,rain,theta:(day-origin+1)/365.25});
 }
 quality.temperatureFilledDays=filledDays.size;if(rows.length<100)throw Error(`按日期和滞后窗口对齐后仅 ${rows.length} 条可用记录，至少需要 100 条。可检查字段、记录范围、缺测与气温补值设置。`);
 if(rows.length>10000)throw Error('本版最多分析 10,000 条对齐记录，请缩小日期区间。');
 return {rows,quality,origin,label:labelDay(origin),config:{waterMode,includeRain,temperatureGapDays,start,end,rainConfirmed,rainScenario}};
}
function definitions(kind){
 const a=[];if(kind!=='TS')for(let k=1;k<=4;k++)a.push({name:`标准化水位的 ${k} 次项`,group:'water',key:'water',power:k});
 if(kind==='TS'||kind==='HST')for(let k=1;k<=(kind==='TS'?1:2);k++){a.push({name:`${k} 倍年频正弦`,group:'season',key:'sin',power:k});a.push({name:`${k} 倍年频余弦`,group:'season',key:'cos',power:k});}
 if(kind==='HTT'||kind==='HTTR')TEMP_WINDOWS.forEach(([lo,hi],k)=>a.push({name:`前 ${lo}—${hi} 日平均气温`,group:'temperature',key:'temperature',index:k}));
 a.push({name:'相对时间 θ',group:'time',key:'theta'});if(kind!=='TS')a.push({name:'相对时间 lnθ',group:'time',key:'logTheta'});
 if(kind==='HTTR')RAIN_WINDOWS.forEach(([lo,hi],k)=>a.push({name:lo===hi?'当日雨量':`前 ${lo}—${hi} 日累计雨量`,group:'rain',key:'rain',index:k}));return a;
}
function rawFeature(row,d,base){switch(d.key){case'water':return ((row.H-base.waterMean)/base.waterSd)**d.power;case'sin':return Math.sin(2*Math.PI*row.day/365.25*d.power);case'cos':return Math.cos(2*Math.PI*row.day/365.25*d.power);case'temperature':return row.temperature[d.index];case'rain':return row.rain[d.index];case'theta':return row.theta;case'logTheta':return Math.log(row.theta);default:throw Error('未知因子');}}
export function fitRidge(rows,kind,alpha=1,dropGroup=null){
 if(!rows.length||!Number.isFinite(alpha)||alpha<0)throw Error('建模数据或正则参数无效。');
 const h=rows.map(r=>r.H),base={waterMean:mean(h),waterSd:sd(h)||1},all=definitions(kind).filter(d=>d.group!==dropGroup),features=[],dropped=[];
 for(const d of all){const v=rows.map(r=>rawFeature(r,d,base)),m=mean(v),s=sd(v);if(!Number.isFinite(s)||s<1e-12){dropped.push(d.name);continue;}features.push({...d,mean:m,sd:s});}
 const intercept=mean(rows.map(r=>r.y));if(!features.length)return {kind,alpha,dropGroup,base,features,coefficients:[],intercept,dropped};
 const X=rows.map(r=>features.map(d=>(rawFeature(r,d,base)-d.mean)/d.sd)),Y=rows.map(r=>r.y-intercept),p=features.length;
 if(alpha>0)for(let j=0;j<p;j++){X.push(Array.from({length:p},(_,k)=>j===k?Math.sqrt(alpha):0));Y.push(0);}
 let coefficients;try{coefficients=leastSquares(X,Y);}catch{throw Error('设计矩阵秩不足，可能有强共线性；请使用正的岭参数或调整数据。');}
 return {kind,alpha,dropGroup,base,features,coefficients,intercept,dropped};
}
export function applyModel(model,rows){
 const groups={};for(const d of model.features)groups[d.group]??=Array(rows.length).fill(0);
 const prediction=rows.map((r,i)=>{let y=model.intercept;model.features.forEach((d,j)=>{const v=model.coefficients[j]*(rawFeature(r,d,model.base)-d.mean)/d.sd;y+=v;groups[d.group][i]+=v;});return y;});return {prediction,groups};
}
function score(rows,pred){const y=rows.map(r=>r.y),m=metrics(y,pred),av=mean(y),sst=y.reduce((s,v)=>s+(v-av)**2,0);return {...m,r2:sst>1e-16?1-m.rmse*m.rmse*m.count/sst:null};}
export function chooseAlpha(rows,kind,dropGroup=null){
 const cuts=[.5,.67,.84,1].map(q=>Math.floor(rows.length*q)),folds=[];for(let i=0;i<3;i++)if(cuts[i]>=30&&cuts[i+1]>cuts[i])folds.push({train:cuts[i],end:cuts[i+1]});
 const candidates=[.01,.1,1,10,100],scores=[];
 for(const alpha of candidates){let sse=0,count=0;for(const f of folds){const model=fitRidge(rows.slice(0,f.train),kind,alpha,dropGroup),test=rows.slice(f.train,f.end),pred=applyModel(model,test).prediction;for(let i=0;i<pred.length;i++){sse+=(pred[i]-test[i].y)**2;count++;}}scores.push({alpha,rmse:Math.sqrt(sse/count),count});}
 scores.sort((a,b)=>a.rmse-b.rmse||a.alpha-b.alpha);return {alpha:scores[0].alpha,scores,folds};
}
function fitWithSelection(rows,kind,config,dropGroup=null){const cv=config.alpha==='auto'?chooseAlpha(rows,kind,dropGroup):null,alpha=cv?cv.alpha:Number(config.alpha);return {model:fitRidge(rows,kind,alpha,dropGroup),cv};}
export function modelCorrelations(model,rows){const values=model.features.map(d=>rows.map(r=>(rawFeature(r,d,model.base)-d.mean)/d.sd)),matrix=values.map(a=>values.map(b=>mean(a.map((v,i)=>v*b[i]))));return {names:model.features.map(d=>d.name),matrix};}
export function runEnvironment(aligned,config={}){
 const rows=aligned.rows,n=rows.length,train=config.train??Math.floor(n*.7),alpha=config.alpha??'auto';if(!Number.isInteger(train)||train<60||n-train<20)throw Error('建模至少 60 条，验证至少 20 条。');
 const trainRows=rows.slice(0,train),testRows=rows.slice(train),kinds=aligned.config.includeRain?['TS','HST','HTT','HTTR']:['TS','HST','HTT'],models=[];
 for(const kind of kinds){const fit=fitWithSelection(trainRows,kind,{alpha}),out=applyModel(fit.model,rows);models.push({kind,name:MODEL_NAMES[kind],...fit,...out,training:score(trainRows,out.prediction.slice(0,train)),validation:score(testRows,out.prediction.slice(train))});}
 const primary=models.at(-1),ablations=[];
 for(const group of [...new Set(primary.model.features.map(d=>d.group))]){const f=fitWithSelection(trainRows,primary.kind,{alpha},group),p=applyModel(f.model,testRows).prediction,validation=score(testRows,p);ablations.push({group,name:GROUPS[group],alpha:f.model.alpha,validation,deltaRMSE:validation.rmse-primary.validation.rmse});}
 const corr=modelCorrelations(primary.model,trainRows),pairs=[];for(let i=0;i<corr.matrix.length;i++)for(let j=0;j<i;j++)if(Math.abs(corr.matrix[i][j])>.95)pairs.push({a:corr.names[i],b:corr.names[j],correlation:corr.matrix[i][j]});
 const envRange={};for(const key of ['H','theta'])envRange[key]=[Math.min(...trainRows.map(r=>r[key])),Math.max(...trainRows.map(r=>r[key]))];envRange.temperature=TEMP_WINDOWS.map((_,i)=>[Math.min(...trainRows.map(r=>r.temperature[i])),Math.max(...trainRows.map(r=>r.temperature[i]))]);
 let extrapolated=0;for(const r of testRows)if(r.H<envRange.H[0]||r.H>envRange.H[1]||r.temperature.some((v,i)=>v<envRange.temperature[i][0]||v>envRange.temperature[i][1]))extrapolated++;
 const residual=primary.prediction.map((p,i)=>p-rows[i].y),sorted=trainRows.map(r=>r.y).sort((a,b)=>a-b),median=sorted[Math.floor(sorted.length/2)],dev=sorted.map(x=>Math.abs(x-median)).sort((a,b)=>a-b),threshold=Math.max(10*1.4826*dev[Math.floor(dev.length/2)],1e-6),suspicious=rows.map((r,i)=>({r,i})).filter(({r})=>Math.abs(r.y-median)>threshold).map(({r,i})=>({index:i,date:r.label,value:r.y}));
 return {rows,train,models,primaryKind:primary.kind,ablations,correlations:corr,correlatedPairs:pairs,envRange,extrapolated,residual,suspicious,alignment:aligned.quality,origin:aligned.origin,config:{...aligned.config,train,alpha},notes:['分量以建模期中心化基准表示，相加后加上截距等于模型估计值。','这是已观测环境条件下的留出检验，未提供未来天气与水位的业务预测。','因子相关、参数正则化与遗漏变量会影响分量，不能把分量直接当作独立因果贡献。']};
}
