// Faithful numeric port of native/Analysis.cpp. All estimates use training data only.
const PI=Math.PI,clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export function leastSquares(input,target){
 const a=input.map(r=>r.slice()),b=target.slice(),m=a.length,n=m?a[0].length:0;if(!n||m<n||b.length!==m)throw Error('Least-squares dimensions are invalid.');
 const scales=Array(n).fill(0);for(let j=0;j<n;j++){for(let i=0;i<m;i++)scales[j]=Math.hypot(scales[j],a[i][j]);if(scales[j]<1e-14)throw Error('Rank-deficient design matrix.');for(let i=0;i<m;i++)a[i][j]/=scales[j];}
 for(let k=0;k<n;k++){let norm=0;for(let i=k;i<m;i++)norm=Math.hypot(norm,a[i][k]);if(norm<1e-11)throw Error('Rank-deficient design matrix.');const alpha=-(a[k][k]<0||Object.is(a[k][k],-0)?-norm:norm),v=[];for(let i=k;i<m;i++)v.push(a[i][k]);v[0]-=alpha;let vv=0;for(const x of v)vv+=x*x;if(vv<1e-25)throw Error('Degenerate QR factorization.');
 for(let j=k;j<n;j++){let dot=0;for(let i=k;i<m;i++)dot+=v[i-k]*a[i][j];for(let i=k;i<m;i++)a[i][j]-=2*v[i-k]*dot/vv;}
 let dot=0;for(let i=k;i<m;i++)dot+=v[i-k]*b[i];for(let i=k;i<m;i++)b[i]-=2*v[i-k]*dot/vv;}
 const x=Array(n).fill(0);for(let j=n-1;j>=0;j--){let s=b[j];for(let k=j+1;k<n;k++)s-=a[j][k]*x[k];x[j]=s/a[j][j];}return x.map((v,j)=>v/scales[j]);
}
export function metrics(y,p){let sq=0,ab=0,b=0,mx=0,count=0;for(let i=0;i<Math.min(y.length,p.length);i++)if(Number.isFinite(y[i])&&Number.isFinite(p[i])){const e=p[i]-y[i];sq+=e*e;ab+=Math.abs(e);b+=e;mx=Math.max(mx,Math.abs(e));count++;}return {count,rmse:count?Math.sqrt(sq/count):NaN,mae:count?ab/count:NaN,bias:count?b/count:NaN,maximum:count?mx:NaN};}
export function acf(input,lags){const x=input.filter(Number.isFinite);if(!x.length)return [];lags=Math.min(lags,x.length-1);let mean=0;for(const v of x)mean+=v;mean/=x.length;for(let i=0;i<x.length;i++)x[i]-=mean;let den=0;for(const v of x)den+=v*v;const r=Array(lags+1).fill(0);r[0]=1;if(den<1e-24)return r;for(let k=1;k<=lags;k++){let s=0;for(let i=k;i<x.length;i++)s+=x[i]*x[i-k];r[k]=s/den;}return r;}
export function pacf(r){if(!r.length)return [];const out=Array(r.length).fill(0),phi=Array(r.length).fill(0);out[0]=1;let v=1;for(let k=1;k<r.length;k++){let sum=0;for(let j=1;j<k;j++)sum+=phi[j]*r[k-j];if(v<1e-12)break;const ref=clamp((r[k]-sum)/v,-.999999,.999999),old=phi.slice();for(let j=1;j<k;j++)phi[j]=old[j]-ref*old[k-j];phi[k]=out[k]=ref;v*=1-ref*ref;}return out;}
export function deterministicAt(b,t,p,seasonal){let v=b[0]+b[1]*t/p;if(seasonal)v+=b[2]*Math.sin(2*PI*t/p)+b[3]*Math.cos(2*PI*t/p);return v;}
function fitAR(x,end,p,holdback){if(!p)return [];const a=[],b=[];for(let t=holdback;t<end;t++){a.push(Array.from({length:p},(_,j)=>x[t-1-j]));b.push(x[t]);}return leastSquares(a,b);}
export function forecastResidual(history,phi,steps){const v=history.slice(-phi.length||history.length),out=[];for(let h=0;h<steps;h++){let f=0;for(let j=0;j<phi.length;j++)f+=phi[j]*v[v.length-1-j];v.push(f);out.push(f);}return out;}
// The chi-square degrees of freedom are integers, so gamma's argument is integer/half-integer.
function logGammaHalfInteger(a){let out=Number.isInteger(a)?0:.5*Math.log(PI);for(let x=Number.isInteger(a)?1:.5;x<a;x++)out+=Math.log(x);return out;}
function gammaQ(a,x){if(x<=0)return 1;const factor=Math.exp(-x+a*Math.log(x)-logGammaHalfInteger(a));if(x<a+1){let sum=1/a,term=sum,ap=a;for(let n=1;n<300;n++){ap++;term*=x/ap;sum+=term;if(Math.abs(term)<Math.abs(sum)*1e-14)break;}return clamp(1-sum*factor,0,1);}let b=x+1-a,c=1e300,d=1/b,h=d;for(let i=1;i<300;i++){const an=-i*(i-a);b+=2;d=an*d+b;if(Math.abs(d)<1e-300)d=1e-300;c=b+an/c;if(Math.abs(c)<1e-300)c=1e-300;d=1/d;const del=d*c;h*=del;if(Math.abs(del-1)<1e-14)break;}return clamp(factor*h,0,1);}
export function analyze(y,config){const cfg={...config},n=y.length;
 if(cfg.train<40||cfg.train>=n)throw Error('Training count must be at least 40 and smaller than the series length.');
 if(cfg.horizon<1||cfg.horizon>30||n-cfg.train<cfg.horizon)throw Error('Held-out observations must cover the maximum horizon (horizon 1..30).');
 if(!Number.isFinite(cfg.period)||cfg.period<2)throw Error('Period must be a finite number >= 2 observations.');
 if(cfg.maxOrder<1||cfg.maxOrder>100)throw Error('Maximum AR order must be 1..100.');
 if(y.some(v=>!Number.isFinite(v)))throw Error('Input contains non-finite values. Inspect data before modeling.');
 cfg.maxOrder=Math.min(cfg.maxOrder,Math.floor((cfg.train-12)/4));const dim=cfg.seasonal?4:2,a=Array.from({length:cfg.train},(_,t)=>{const row=[1,(t+1)/cfg.period];if(cfg.seasonal)row.push(Math.sin(2*PI*(t+1)/cfg.period),Math.cos(2*PI*(t+1)/cfg.period));return row;});
 const r={config:cfg,order:0,commonHoldback:cfg.maxOrder,commonOrigins:0,beta:leastSquares(a,y.slice(0,cfg.train)),phi:[],deterministic:[],trend:[],seasonal:[],remainder:[],candidates:[],notes:[],diagnostic:{q:NaN,pvalue:NaN,lags:0,degrees:0}};
 for(let t=0;t<n;t++){r.trend[t]=r.beta[0]+r.beta[1]*(t+1)/cfg.period;r.deterministic[t]=deterministicAt(r.beta,t+1,cfg.period,cfg.seasonal);r.seasonal[t]=r.deterministic[t]-r.trend[t];r.remainder[t]=y[t]-r.deterministic[t];}
 const trainR=r.remainder.slice(0,cfg.train);r.acf=acf(trainR,Math.min(40,Math.floor(cfg.train/4)));r.pacf=pacf(r.acf);let energy=0;for(const x of trainR)energy+=x*x;let best=Infinity;
 if(energy/cfg.train>1e-18)for(let p=1;p<=cfg.maxOrder;p++){try{const phi=fitAR(r.remainder,cfg.train,p,cfg.maxOrder);let sse=0;for(let t=cfg.maxOrder;t<cfg.train;t++){let f=0;for(let j=0;j<p;j++)f+=phi[j]*trainR[t-j-1];sse+=(trainR[t]-f)**2;}const count=cfg.train-cfg.maxOrder,likelihood=count*Math.log(Math.max(sse/count,1e-24));const c={order:p,aic:likelihood+2*p,bic:likelihood+p*Math.log(count)};r.candidates.push(c);if(c.bic<best){best=c.bic;r.order=p;}}catch{r.notes.push('Skipped a rank-deficient AR candidate.');}}
 if(!r.order)r.notes.push('Residual variance is negligible or AR is not estimable: deterministic model used (AR order 0).');
 r.phi=fitAR(r.remainder,cfg.train,r.order,r.order);r.fitted=Array(n).fill(NaN);r.innovations=Array(n).fill(NaN);let innovationSSE=0,innovationN=0;
 for(let t=r.order;t<cfg.train;t++){let f=0;for(let j=0;j<r.order;j++)f+=r.phi[j]*r.remainder[t-1-j];r.fitted[t]=r.deterministic[t]+f;r.innovations[t]=y[t]-r.fitted[t];innovationSSE+=r.innovations[t]*r.innovations[t];innovationN++;}
 r.fitMetrics=metrics(y,r.fitted);const innov=r.innovations.slice(r.order,cfg.train),diagLag=Math.min(Math.floor(innov.length/5),Math.max(20,r.order+5));r.innovationAcf=acf(innov,Math.min(40,Math.floor(innov.length/4)));
 if(diagLag>r.order&&innovationSSE>1e-18){const corr=acf(innov,diagLag);let q=0;for(let k=1;k<=diagLag;k++)q+=corr[k]*corr[k]/(innov.length-k);q*=innov.length*(innov.length+2);const df=diagLag-r.order;r.diagnostic={q,pvalue:gammaQ(df/2,q/2),lags:diagLag,degrees:df};}
 r.rolling=Array.from({length:cfg.horizon},()=>Array(n).fill(NaN));const naive=r.rolling.map(x=>x.slice()),trend=r.rolling.map(x=>x.slice());
 for(let origin=cfg.train;origin+cfg.horizon<=n;origin++){const f=forecastResidual(r.remainder.slice(Math.max(0,origin-r.order),origin),r.phi,cfg.horizon);for(let h=1;h<=cfg.horizon;h++){const t=origin+h-1;r.rolling[h-1][t]=r.deterministic[t]+f[h-1];naive[h-1][t]=y[origin-1];trend[h-1][t]=r.deterministic[t];}r.commonOrigins++;}
 r.scores=Array.from({length:cfg.horizon},(_,i)=>({horizon:i+1,naive:metrics(y,naive[i]),trend:metrics(y,trend[i]),ar:metrics(y,r.rolling[i])}));
 r.oneStepAll=Array(n).fill(NaN);for(let t=cfg.train;t<n;t++){let u=0;for(let j=0;j<r.order;j++)u+=r.phi[j]*r.remainder[t-1-j];r.oneStepAll[t]=r.deterministic[t]+u;}r.oneStepMetrics=metrics(y,r.oneStepAll);
 r.fixed=Array(n).fill(NaN);r.fixedLower=Array(n).fill(NaN);r.fixedUpper=Array(n).fill(NaN);const f=forecastResidual(trainR,r.phi,n-cfg.train),psi=Array(n-cfg.train).fill(0);psi[0]=1;let varianceSum=0;const sigma2=innovationSSE/Math.max(1,innovationN-r.order);
 for(let h=0;h<n-cfg.train;h++){if(h>0)for(let j=1;j<=r.order&&j<=h;j++)psi[h]+=r.phi[j-1]*psi[h-j];varianceSum+=psi[h]*psi[h];const width=1.95996398454*Math.sqrt(sigma2*varianceSum),t=cfg.train+h;r.fixed[t]=r.deterministic[t]+f[h];r.fixedLower[t]=r.fixed[t]-width;r.fixedUpper[t]=r.fixed[t]+width;if(!Number.isFinite(r.fixed[t])||Math.abs(r.fixed[t])>1e12)throw Error('Recursive forecast diverged. Reduce AR order or inspect the series.');}
 r.fixedMetrics=metrics(y,r.fixed);if(cfg.seasonal&&cfg.train<2*cfg.period)r.notes.push('Training interval covers fewer than two seasonal cycles; seasonal estimates may be uncertain.');return r;
}
