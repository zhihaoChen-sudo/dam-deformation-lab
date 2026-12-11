// Independent synthetic workbook; no real coursework values or geometry are embedded.
export function makeSpatialDemo(n=730){
 const names=['DEMO-P01','DEMO-P02','DEMO-P03','DEMO-P04','DEMO-P05'],positions=[0,45,130,225,300];
 let seed=481216;const random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
 const sheets=names.map(name=>({name,rows:[['测点名称','观测时间','相对位移(mm)','绝对位移(mm)']]}));
 for(let i=0;i<n;i++)for(let j=0;j<names.length;j++){
  const s=positions[j]/300,day=new Date(Date.UTC(2022,0,1+i)).toISOString().slice(0,10),common=1.6*Math.sin(2*Math.PI*i/365.25)+.002*i;
  const bend=3.3*Math.sin(Math.PI*s)*(1-Math.exp(-i/160)),local=1.4*Math.exp(-(((s-.45)/.19)**2))*Math.exp(-(((i-470)/70)**2)),noise=(random()-.5)*.07;
  const relative=common+bend+local+.8*s*Math.sin(2*Math.PI*i/210)+noise;
  sheets[j].rows.push([names[j],day,relative,relative+.35*Math.sin(2*Math.PI*i/410)]);
 }
 return {name:'引张线多测点模拟演示.xlsx（非真实监测）',sheets,spatialDemo:true,demoPositions:positions};
}
