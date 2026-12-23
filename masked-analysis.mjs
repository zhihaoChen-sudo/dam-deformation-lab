import {analyze,leastSquares,metrics,deterministicAt,forecastResidual,pacf} from './analysis.mjs';
const finite=Number.isFinite;
const complete=(y,t,p)=>{for(let j=0;j<=p;j++)if(!finite(y[t-j]))return false;return true;};
function maskedAcf(y,lags){const observed=y.filter(finite),mean=observed.reduce((s,v)=>s+v,0)/observed.length,x=y.map(v=>finite(v)?v-mean:0),den=x.reduce((s,v)=>s+v*v,0),r=[1];for(let k=1;k<=Math.min(lags,y.length-1);k++){let sum=0;for(let t=k;t<x.length;t++)sum+=x[t]*x[t-k];r.push(den>1e-24?sum/den:0);}return r;}

/** Missing observations stay on their original grid and never become fitted/scored targets. */
export function analyzeMasked(y,config){
 if(y.every(finite))return analyze(y,config);
 const cfg={...config},n=y.length,N=cfg.train;
 if(!Number.isInteger(N)||N<40||N>=n)throw Error('Training count must be at least 40 and smaller than the series length.');
 if(!Number.isInteger(cfg.horizon)||cfg.horizon<1||cfg.horizon>30||n-N<cfg.horizon)throw Error('Held-out observations must cover the maximum horizon (horizon 1..30).');
 if(!finite(cfg.period)||cfg.period<2)throw Error('Period must be a finite number >= 2 observations.');
 if(!Number.isInteger(cfg.maxOrder)||cfg.maxOrder<1||cfg.maxOrder>100)throw Error('Maximum AR order must be 1..100.');
 const good=Array.from({length:N},(_,t)=>t).filter(t=>finite(y[t]));if(good.length<30)throw Error('清洗后建模段有效观测不足30条，请检查数据或调整清洗参数。');
 cfg.maxOrder=Math.min(cfg.maxOrder,Math.floor((good.length-12)/4));
 let common=[];for(;cfg.maxOrder>=1;cfg.maxOrder--){common=Array.from({length:N-cfg.maxOrder},(_,i)=>i+cfg.maxOrder).filter(t=>complete(y,t,cfg.maxOrder));if(common.length>=Math.max(20,cfg.maxOrder+5))break;}
 const design=t=>{const a=[1,(t+1)/cfg.period];if(cfg.seasonal)a.push(Math.sin(2*Math.PI*(t+1)/cfg.period),Math.cos(2*Math.PI*(t+1)/cfg.period));return a;};
 const r={config:cfg,order:0,commonHoldback:cfg.maxOrder,commonOrigins:0,beta:leastSquares(good.map(design),good.map(t=>y[t])),phi:[],deterministic:[],trend:[],seasonal:[],remainder:[],candidates:[],notes:['Excluded observations retain their original sampling positions and are omitted from fitting and accuracy targets.','AR fitting uses complete observed lag windows only. Missing history advances by conditional AR expectation; it is not an observation or an interpolation.','Ljung–Box significance is not reported for gapped residuals.'],diagnostic:{q:NaN,pvalue:NaN,lags:0,degrees:0},missingCount:y.filter(v=>!finite(v)).length};
 for(let t=0;t<n;t++){r.trend[t]=r.beta[0]+r.beta[1]*(t+1)/cfg.period;r.deterministic[t]=deterministicAt(r.beta,t+1,cfg.period,cfg.seasonal);r.seasonal[t]=r.deterministic[t]-r.trend[t];r.remainder[t]=finite(y[t])?y[t]-r.deterministic[t]:NaN;}
 const trainR=r.remainder.slice(0,N),fit=(p,indices)=>p?leastSquares(indices.map(t=>Array.from({length:p},(_,j)=>trainR[t-j-1])),indices.map(t=>trainR[t])):[];
 r.acf=maskedAcf(trainR,Math.min(40,Math.floor(N/4)));r.pacf=pacf(r.acf);let best=Infinity;
 if(good.reduce((s,t)=>s+trainR[t]**2,0)/good.length>1e-18)for(let p=1;p<=cfg.maxOrder;p++){try{const phi=fit(p,common),sse=common.reduce((s,t)=>s+(trainR[t]-phi.reduce((v,b,j)=>v+b*trainR[t-j-1],0))**2,0),count=common.length,L=count*Math.log(Math.max(sse/count,1e-24)),candidate={order:p,aic:L+2*p,bic:L+p*Math.log(count),count};r.candidates.push(candidate);if(candidate.bic<best){best=candidate.bic;r.order=p;}}catch{r.notes.push('Skipped a rank-deficient complete-window AR candidate.');}}
 const fitIndices=Array.from({length:N-r.order},(_,i)=>i+r.order).filter(t=>complete(y,t,r.order));r.phi=fit(r.order,fitIndices);r.fitted=Array(n).fill(NaN);r.innovations=Array(n).fill(NaN);
 for(const t of fitIndices){r.fitted[t]=r.deterministic[t]+r.phi.reduce((s,b,j)=>s+b*trainR[t-j-1],0);r.innovations[t]=y[t]-r.fitted[t];}
 r.fitMetrics=metrics(y,r.fitted);r.innovationAcf=maskedAcf(r.innovations.slice(r.order,N),Math.min(40,Math.floor(N/4)));
 // Recursion supplies a latent history state only where an observation was rejected.
 const state=[];for(let t=0;t<n;t++)state.push(finite(r.remainder[t])?r.remainder[t]:r.phi.reduce((s,b,j)=>s+b*(state[t-j-1]??0),0));
 r.rolling=Array.from({length:cfg.horizon},()=>Array(n).fill(NaN));const naive=r.rolling.map(v=>v.slice()),trend=r.rolling.map(v=>v.slice());
 for(let origin=N;origin+cfg.horizon<=n;origin++){
  if(!finite(y[origin-1])||y.slice(origin,origin+cfg.horizon).some(v=>!finite(v)))continue;
  const f=forecastResidual(state.slice(Math.max(0,origin-r.order),origin),r.phi,cfg.horizon);
  for(let h=1;h<=cfg.horizon;h++){const t=origin+h-1;r.rolling[h-1][t]=r.deterministic[t]+f[h-1];naive[h-1][t]=y[origin-1];trend[h-1][t]=r.deterministic[t];}r.commonOrigins++;
 }
 r.scores=r.rolling.map((v,i)=>({horizon:i+1,naive:metrics(y,naive[i]),trend:metrics(y,trend[i]),ar:metrics(y,v)}));
 r.oneStepAll=Array(n).fill(NaN);for(let t=N;t<n;t++)r.oneStepAll[t]=r.deterministic[t]+r.phi.reduce((s,b,j)=>s+b*(state[t-j-1]??0),0);r.oneStepMetrics=metrics(y,r.oneStepAll);
 r.fixed=Array(n).fill(NaN);r.fixedLower=Array(n).fill(NaN);r.fixedUpper=Array(n).fill(NaN);const f=forecastResidual(state.slice(0,N),r.phi,n-N),psi=Array(n-N).fill(0);psi[0]=1;let varianceSum=0;const innovationSSE=r.innovations.slice(0,N).filter(finite).reduce((s,v)=>s+v*v,0),sigma2=innovationSSE/Math.max(1,r.fitMetrics.count-r.order);
 for(let h=0;h<n-N;h++){if(h>0)for(let j=1;j<=r.order&&j<=h;j++)psi[h]+=r.phi[j-1]*psi[h-j];varianceSum+=psi[h]**2;const t=N+h,width=1.95996398454*Math.sqrt(sigma2*varianceSum);r.fixed[t]=r.deterministic[t]+f[h];r.fixedLower[t]=r.fixed[t]-width;r.fixedUpper[t]=r.fixed[t]+width;if(!finite(r.fixed[t])||Math.abs(r.fixed[t])>1e12)throw Error('Recursive forecast diverged. Reduce AR order or inspect the series.');}
 r.fixedMetrics=metrics(y,r.fixed);return r;
}
