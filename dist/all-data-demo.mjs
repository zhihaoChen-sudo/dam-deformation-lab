import {makeEnvironmentDemo} from './environment-demo.mjs';
// All five sites and duplicate exports below are invented independently.
export function makeAllDataDemo(n=1600){
 const source=makeEnvironmentDemo(n).sheets[0].rows.slice(1),sheets=[];
 for(let k=0;k<5;k++){
  const name=`DEMO-${k+1}`,rows=[['测点名称','观测时间','电容比','相对位移(mm)','绝对位移(mm)']];
  source.forEach((r,i)=>{const y=r[1]===null?null:r[1]*(1+k*.1)+k+Math.sin(i/31+k)*.06;rows.push([name,r[0],4200+(y??0)*8,y===null?null:y-k,y===null?null:y+(i===n-12&&k===4?180:0)]);});
  sheets.push({name,rows});
 }
 const y={name:'模拟_五测点位移.xlsx',sheets},duplicate={name:'模拟_重复导出.xlsx',sheets:sheets.map(s=>({name:s.name,rows:structuredClone(s.rows.slice(0,Math.floor(n*.65)))}))};
 const water={name:'模拟_水位.xlsx',sheets:[{name:'水位',rows:[['测点名称','观测时间','最终成果1','质量标志'],...source.flatMap(r=>[['水位A',r[0],r[2],''],['水位B',r[0],r[3],'']])]}]};
 const temperature={name:'模拟_气温.xlsx',sheets:[{name:'气温',rows:[['测点名称','观测时间','气温(℃)','质量标志'],...source.filter((r,i)=>i!==300&&i!==301).map(r=>['气温站',r[0],r[4],''])]}]};
 const rain={name:'模拟_雨量.xlsx',sheets:[{name:'雨量',rows:[['测点名称','观测时间','雨量(mm)','质量标志'],...source.flatMap(r=>[['雨量站',r[0]+' 00:00',r[5]*.4,''],['雨量站',r[0]+' 08:00',r[5]*.6,'']])]}]};
 const independent={name:'模拟_无日期独立算例.xlsx',sheets:[{name:'独立模拟序列',rows:source.slice(60).map((r,i)=>[r[1]+.04*Math.sin(i/10)])}]};
 return [y,duplicate,water,temperature,rain,independent];
}
