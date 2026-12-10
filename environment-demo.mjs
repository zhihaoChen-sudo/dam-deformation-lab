// Independent synthetic data. No coursework observation values are embedded.
export function makeEnvironmentDemo(n=2200){
 let seed=271828182,weather=0,residual=0;const random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;},temp=[],rain=[],rows=[['日期','位移(mm)','水位A(m)','水位B(m)','气温(℃)','日雨量(mm)']];
 const start=Math.floor(Date.UTC(2012,0,1)/86400000),avg=(a,i,lo,hi)=>{let s=0;for(let k=lo;k<=hi;k++)s+=a[i-k];return s/(hi-lo+1);},sum=(a,i,lo,hi)=>{let s=0;for(let k=lo;k<=hi;k++)s+=a[i-k];return s;};
 for(let i=0;i<n;i++){
  weather=.65*weather+(random()-.5)*3.6;temp[i]=18+10*Math.sin(2*Math.PI*(i-50)/365.25)+weather;
  rain[i]=random()>.78?Math.round(random()*240)/10:0;
  const A=100+6*Math.sin(2*Math.PI*i/280)+2*Math.sin(2*Math.PI*i/730)+(random()-.5)*.15,B=48+1.2*Math.sin(2*Math.PI*i/200)+(random()-.5)*.1,H=A-B,x=(H-52)/8;
  residual=.35*residual+(random()-.5)*.32;
  const y=i>=60?2+1.6*x+.4*x*x-.15*x**3+.08*x**4+.07*avg(temp,i,0,1)+.1*avg(temp,i,2,7)+.06*avg(temp,i,8,30)+.04*avg(temp,i,31,60)+.0007*i+.13*Math.log1p(i/365.25)+.01*rain[i]+.008*sum(rain,i,1,7)+.003*sum(rain,i,8,30)+residual:null;
  rows.push([new Date((start+i)*86400000).toISOString().slice(0,10),y,A,B,temp[i],rain[i]]);
 }
 return {name:'环境因子模拟演示（非真实监测）',sheets:[{name:'模拟数据',rows}]};
}
