import {median} from './displacement-cleaning.mjs';

export const SINGLE_CLEANING={enabled:true,window:31,sigma:8,minimum:1,maxSpan:30,regimeCount:7};
const finite=Number.isFinite;
function settings(input={}){const c={...SINGLE_CLEANING,...input};for(const k of ['window','sigma','minimum','maxSpan','regimeCount'])if(!finite(c[k])||c[k]<=0)throw Error('单序列清洗参数须为正数。');if(!Number.isInteger(c.window)||!Number.isInteger(c.maxSpan)||!Number.isInteger(c.regimeCount)||c.window<7||c.window>101||c.maxSpan>90||c.sigma<3)throw Error('清洗窗口须为7—101的整数，异常段最长不超过90期，MAD倍数至少3。');return c;}
function jumpScale(y,index,c,end){const diffs=[];for(let t=Math.max(1,index-c.window);t<Math.min(end,index+c.window+1);t++)if(finite(y[t])&&finite(y[t-1]))diffs.push(y[t]-y[t-1]);const center=median(diffs),mad=median(diffs.map(v=>Math.abs(v-center)));return {drift:finite(center)?center:0,threshold:Math.max(c.minimum,c.sigma*1.4826*(finite(mad)?mad:0))};}

/** Preserve the sampling grid. Two-sided checks stop strictly at N; validation is online only. */
export function cleanSingleSeries(dataset,train,options={}){
 const c=settings(options),raw=dataset.values.slice(),y=raw.slice(),audit=[...(dataset.cleaningAudit||[])],q={...(dataset.cleaningQuality||{}),transients:0,online:0,review:0},n=raw.length;
 if(!Number.isInteger(train)||train<1||train>=n)throw Error('清洗需要有效的建模/验证分界。');
 const sourceRows=dataset.rowNumbers||raw.map((_,i)=>[i+1]),labels=dataset.labels;
 const log=(i,reason,disposition,extra={})=>{for(const [k,row]of(sourceRows[i]||[]).entries())audit.push({row,period:i+1,date:labels[i],value:dataset.recordValues?.[i]?.[k]??raw[i],reason,disposition,...extra});};
 if(c.enabled){
  // A short excursion has a large entry and opposite exit; use stable endpoints.
  // A flat dropout may return to a different (but clearly separated) valid level.
  for(let i=1;i<train;i++){
   if(!finite(y[i])||!finite(y[i-1]))continue;const local=jumpScale(y,i,c,train),threshold=local.threshold,entry=y[i]-y[i-1];if(Math.abs(entry)<=threshold)continue;
   if(i>1&&finite(y[i-2])&&Math.abs(y[i-1]-y[i-2])>threshold)continue;
   for(let j=i+1;j<Math.min(train,i+c.maxSpan+1);j++){
    if(!finite(y[j])||!finite(y[j-1])||entry*(y[j]-y[j-1])>=0||Math.abs(y[j]-y[j-1])<=threshold)continue;
    if(j+1>=train||!finite(y[j+1])||Math.abs(y[j+1]-y[j])>threshold)continue;
    const block=y.slice(i,j);if(block.some(v=>!finite(v)))continue;
    const before=y[i-1],after=y[j],center=median(block),spread=Math.max(...block)-Math.min(...block),duration=j-i;
    const returned=Math.abs(after-before-local.drift*(duration+1))<=2*threshold;
    const flat=duration>=2&&spread<=threshold&&center<Math.min(before,after)-threshold;
    if(!returned&&!flat)continue;
    const deviation=block.map((v,k)=>Math.abs(v-(before+(after-before)*(k+1)/(duration+1))));
    if(deviation.some(v=>v<=threshold))continue;
    for(let k=i;k<j;k++){y[k]=null;q.transients++;log(k,flat?'短时失真平段（两侧突跳且段内近似恒定）':'突跳回返段（含交替尖峰）','excluded',{center,threshold,start:i+1,end:j,scope:'training_only'});}
    i=j;break;
   }
  }
  // Validation decisions use already-arrived observations only. Quarantine a
  // departure immediately, then adopt a persistent stable new regime prospectively.
  let history=y.slice(0,train).map((value,index)=>({value,index})).filter(r=>finite(r.value)),pending=[];
  for(let t=train;t<n;t++){
   if(!finite(y[t])){pending=[];continue;}const recent=history.slice(-c.window);if(recent.length<7){history.push({value:y[t],index:t});continue;}
   const differences=recent.slice(1).map((r,k)=>(r.value-recent[k].value)/(r.index-recent[k].index)),drift=median(differences),mad=median(differences.map(v=>Math.abs(v-drift))),last=recent.at(-1),threshold=Math.max(c.minimum,c.sigma*1.4826*mad),center=last.value+drift*(t-last.index);
   if(Math.abs(y[t]-center)>threshold){
    if(pending.length&&Math.abs(y[t]-pending.at(-1).value)>threshold)pending=[];pending.push({value:y[t],index:t});
    if(pending.length>=c.regimeCount){history=pending.slice();pending=[];q.review++;log(t,'持续新水平，从本期恢复接受；此前隔离记录不回写','retained',{center,threshold,scope:'causal_validation'});continue;}
    y[t]=null;q.online++;log(t,'仅用历史预测基线识别的突跳，暂时隔离待核查','excluded',{center,threshold,scope:'causal_validation'});
   }else{history.push({value:y[t],index:t});pending=[];}
  }
 }
 const added=q.transients+q.online,removedRecords=y.reduce((s,v,i)=>s+(v===null&&finite(raw[i])?(sourceRows[i]?.length||0):0),0),validCount=y.filter(finite).length;
 q.baseRemoved=dataset.cleaningQuality?.removed||0;q.removed=q.baseRemoved+removedRecords;q.retained=(dataset.cleaningQuality?.retained||raw.filter(finite).length)-removedRecords;q.gridRejected=added;q.singleRemovedRecords=removedRecords;q.validPeriods=validCount;
 return {...dataset,values:y,rawValues:raw,validCount,cleaning:{...dataset.cleaning,single:c,trainingBoundary:train,validationPolicy:'past_only'},cleaningQuality:q,cleaningAudit:audit,rejectedRows:dataset.rejectedRows+removedRecords,suspicious:q.review,processing:dataset.processing+` 单序列突跳/失真段剔除${q.transients}期，验证段历史判别隔离${q.online}期；原期号保留、剔除处留空。训练清洗止于N，验证逐期判别；错误值不进入拟合或精度统计。`};
}
