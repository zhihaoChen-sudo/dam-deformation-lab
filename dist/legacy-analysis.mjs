import {leastSquares,metrics,acf,deterministicAt} from './analysis.mjs';

// Numeric compatibility with the supplied reference EXE. This is a replay
// protocol, not independent holdout validation. The original EXE is not bundled.
export function analyzeLegacy(source,config){
 const n=source.length,N=config.train,M=config.validationCount??n-N,used=N+M;
 if(!Number.isInteger(N)||N<81||N>=n)throw Error('原程序40阶候选复核至少需要81期建模数据，并保留预测期。');
 if(!Number.isInteger(M)||M<1||used>n)throw Error('原程序复核的预测期数须在已观测数据范围内。');
 if(source.some(v=>!Number.isFinite(v)))throw Error('原程序复核需要完整数值序列。');
 const X=source.map((_,i)=>[1,(i+1)/365,Math.sin(2*Math.PI*(i+1)/365),Math.cos(2*Math.PI*(i+1)/365)]),beta=leastSquares(X,source);
 const allDet=source.map((_,i)=>deterministicAt(beta,i+1,365,true)),allResidual=source.map((y,i)=>y-allDet[i]),trainR=allResidual.slice(0,N),den=trainR.reduce((s,v)=>s+v*v,0)/N;
 if(den<1e-20)throw Error('该序列的旧口径剩余方差接近零，无法复核旧版PCF/PACF。');
 const correlation=[1];for(let k=1;k<=40;k++){let sum=0;for(let i=0;i<N-k;i++)sum+=trainR[i]*trainR[i+k];correlation.push(sum/(N-k)/den);}
 const partial=[1];for(let p=1;p<=40;p++){const R=Array.from({length:p},(_,i)=>Array.from({length:p},(_,j)=>correlation[Math.abs(i-j)]));partial.push(leastSquares(R,correlation.slice(1,p+1)).at(-1));}
 const fit=p=>{const rows=[],target=[];for(let t=p;t<N;t++){rows.push(Array.from({length:p},(_,j)=>trainR[t-1-j]));target.push(trainR[t]);}return leastSquares(rows,target);};
 const candidates=[];let order=0,best=Infinity,selectedPhi;
 for(let p=1;p<=40;p++){
  const phi=fit(p);let sse=0;for(let t=p;t<N;t++){let predicted=0;for(let j=0;j<p;j++)predicted+=phi[j]*trainR[t-1-j];sse+=(predicted-trainR[t])**2;}
  const likelihood=Math.log(Math.max(sse/(N-p),1e-300)),bic=likelihood+p*Math.log(N)/N;
  candidates.push({order:p,aic:likelihood+Math.trunc(2*p/N),bic,count:N-p});
  if(bic<best){best=bic;order=p;selectedPhi=phi;}
 }
 const y=source.slice(0,used),deterministic=allDet.slice(0,used),remainder=allResidual.slice(0,used),fitted=Array(used).fill(NaN),innovations=Array(used).fill(NaN),oneStepAll=Array(used).fill(NaN);
 for(let t=order;t<N;t++){let u=0;for(let j=0;j<order;j++)u+=selectedPhi[j]*allResidual[t-1-j];fitted[t]=deterministic[t]+u;innovations[t]=y[t]-fitted[t];}
 // Preserve the original prediction operand order exactly. Its ascending
 // history is opposite to the most-recent-first regression column order.
 for(let t=N;t<used;t++){let u=0;for(let j=0;j<order;j++)u+=selectedPhi[j]*allResidual[t-order+j];oneStepAll[t]=deterministic[t]+u;}
 const fitMetrics=metrics(y,fitted),oneStepMetrics=metrics(y,oneStepAll),naive=Array(used).fill(NaN),trendOnly=Array(used).fill(NaN);for(let t=N;t<used;t++){naive[t]=y[t-1];trendOnly[t]=deterministic[t];}
 return {config:{...config,train:N,validationCount:M,horizon:1,maxOrder:40,period:365,seasonal:true,protocol:'legacy',estimationScope:'entire_input',sourceCount:n},order,commonHoldback:order,commonOrigins:M,beta,phi:selectedPhi,deterministic,trend:y.map((_,i)=>beta[0]+beta[1]*(i+1)/365),seasonal:deterministic.map((v,i)=>v-beta[0]-beta[1]*(i+1)/365),remainder,candidates,acf:correlation,pacf:partial,fitted,innovations,fitMetrics,oneStepAll,oneStepMetrics,rolling:[oneStepAll],scores:[{horizon:1,naive:metrics(y,naive),trend:metrics(y,trendOnly),ar:oneStepMetrics}],fixed:Array(used).fill(NaN),fixedLower:Array(used).fill(NaN),fixedUpper:Array(used).fill(NaN),fixedMetrics:metrics([],[]),innovationAcf:acf(innovations.slice(order,N),40),diagnostic:{q:NaN,pvalue:NaN,lags:0,degrees:0},notes:['原程序复核：趋势周期用全部输入估计，包含预测期及更后记录，不属于独立留出验证。','PCF按旧版未中心化且用N−k归一化，原图横轴把零滞后画在1；本模式保留该显示规则。','保留旧版预测历史排列顺序，供复核使用；默认改进模式使用一致的滞后顺序。','旧版AIC惩罚项含整数除法，本模式保留实际规则；界面只展示旧版BIC。']};
}
