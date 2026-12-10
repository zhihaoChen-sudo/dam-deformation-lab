import {environmentCharts} from './environment-charts.mjs';
import {chartDefs,optionFor} from './charts.mjs';
const colors=['#377da8','#31a594','#d79a4e','#8e87be','#c96b7c'];
const base=()=>({animation:false,backgroundColor:'#fff',textStyle:{fontFamily:'Microsoft YaHei UI,PingFang SC,Arial,sans-serif',fontSize:14},tooltip:{trigger:'axis',confine:true},legend:{top:12,left:18},grid:{left:70,right:30,top:70,bottom:70}});
function bars(labels,traces,unit){const o=base();o.xAxis={type:'category',data:labels,axisLabel:{interval:0,hideOverlap:true}};o.yAxis={type:'value',name:unit,splitLine:{lineStyle:{color:'#e8eef3'}}};o.series=traces.map((t,i)=>({name:t.name,type:'bar',data:t.values,barMaxWidth:35,itemStyle:{color:colors[i%colors.length]}}));return o;}
function series(rows,traces,unit){const o=base();o.xAxis={type:'time',axisLabel:{formatter:v=>new Date(v).toISOString().slice(0,10),hideOverlap:true}};o.yAxis={type:'value',name:unit,scale:true,splitLine:{lineStyle:{color:'#e8eef3'}}};o.dataZoom=[{type:'inside',filterMode:'none'},{type:'slider',bottom:10,height:15}];o.series=traces.map((t,i)=>({name:t.name,type:'line',showSymbol:false,connectNulls:false,data:t.values.map((v,j)=>[rows[j].day*86400000,Number.isFinite(v)?v:null]),lineStyle:{width:1.4},itemStyle:{color:colors[i%colors.length]}}));return o;}
export function allDataOverviewCharts(result){
 const p=result.points.filter(p=>!p.error),labels=p.map(p=>p.station);
 return [{title:'各测点的全时段数据覆盖',subtitle:'缺测日未补零；完整环境日期较少时，仍保留其余日期的位移基准分析。',full:true,option:bars(labels,[{name:'所选范围位移日',values:p.map(p=>p.coverage.selectedDates)},{name:'水位齐全日',values:p.map(p=>p.coverage.waterDates)},{name:'气温窗口齐全日',values:p.map(p=>p.coverage.environmentDates)},{name:'雨量情景可分析日',values:p.map(p=>p.coverage.rainDates)}],'日数')}];
}
export function allDataPointCharts(point){
 if(point.error)return [];
 const out=[],b=point.baseline;
 out.push({title:'全时段位移与时间基准',subtitle:'不只取最长连续段，不自动删除其余极值；异常成果和基准变化可能主导拟合。',full:true,option:series(b.rows,[{name:'观测位移',values:b.rows.map(r=>r.y)},...(b.models.length?[{name:'时间基准估计',values:b.models[0].prediction}]:[])],'位移 / mm')});
 const years=[...new Set(point.ledger.filter(r=>r.inRange).map(r=>r.date.slice(0,4)))],counts=(filter)=>years.map(y=>point.ledger.filter(r=>r.inRange&&r.date.startsWith(y)&&filter(r)).length);
 out.push({title:'按年份查看数据覆盖',subtitle:'同一测点逐年统计；帮助解释某些年份为何没有进入完整环境模型。',full:true,option:bars(years,[{name:'有效位移日',values:counts(()=>true)},{name:'水位完整日',values:counts(r=>r.water)},{name:'水位＋气温完整日',values:counts(r=>r.water&&r.temperature)},{name:'再加雨量完整日',values:counts(r=>r.water&&r.temperature&&r.rain)}],'日数')});
 for(const [key,title,unit]of [['relative','相对位移原始成果','位移 / mm'],['ratio','电容比原始记录','电容比（原表单位）']]){
  const rows=point.auxiliary[key];if(rows.length)out.push({title,subtitle:'作为测量过程和成果一致性的复核材料，不把它作为独立环境原因。',option:series(rows,[{name:title,values:rows.map(r=>r.value)}],unit)});
 }
 if(point.environment){const d=environmentCharts(point.environment);out.push(...d.fit,...d.components,...d.evidence);}
 if(point.residualCorrelation.length){const r=point.residualCorrelation,o=base();o.xAxis={type:'category',name:'真实日历滞后 / 天',nameLocation:'middle',nameGap:30,data:r.map(x=>x.lag)};o.yAxis={type:'value',name:'成对相关系数',min:-1,max:1};o.series=[{name:'建模残差相关',type:'bar',data:r.map(x=>x.correlation),itemStyle:{color:colors[0]}}];o.tooltip={trigger:'axis',formatter:p=>{const i=p[0].dataIndex,q=r[i];return `滞后 ${q.lag} 日<br>实际配对 ${q.pairs} 对<br>相关 ${q.correlation===null?'不可计算':q.correlation.toFixed(4)}`;}};out.push({title:'建模残差的日历滞后相关',subtitle:'参考第8章时间序列部分；按真实日期配对并报告样本数，未套用等间隔ACF显著性界限。',full:true,option:o});}
 const rain=point.rainScenarios.filter(r=>r.models.length);
 if(rain.length)out.push({title:'雨量口径情景的同日模型比较',subtitle:'每种口径内部使用相同日期。未知口径时仅作假设敏感性分析，不能以最小误差确认仪器含义。',full:true,option:bars(rain.map(r=>({sum:'同日求和',last:'同日末次',mean:'同日均值'})[r.aggregation]),['TS','HST','HTT','HTTR'].map(kind=>({name:{TS:'时间基准',HST:'HST',HTT:'课件模型',HTTR:'加雨量'}[kind],values:rain.map(r=>r.models.find(m=>m.kind===kind)?.validation.rmse??null)})),'验证 RMSE / mm')});
 return out;
}
export function allDataIndependentCharts(cases=[],{page=2,fixed=false,oneStep=false}={}){
 return cases.filter(c=>c.result).flatMap(c=>{
  const r=c.result,values=c.values.slice(0,c.usedCount??c.values.length),d={values,labels:values.map((_,i)=>String(i+1)),dated:false};
  const defs=chartDefs(page,d,r,fixed);
  if(page===4&&oneStep&&c.oneStepAll){defs[0].title='全部M期的滚动一步预测';defs[0].subtitle='每期使用此前已观测值更新历史，系数保持不变；与固定起点递推属于不同预测任务。';defs[0].traces=[{name:'观测位移',y:values,color:colors[0]},{name:'滚动一步预测',y:c.oneStepAll,color:colors[1]}];defs[1].title='全部M期的一步预测误差';defs[1].subtitle='预测减观测；覆盖第N+1至N+M期。';defs[1].traces=[{name:'一步误差',y:values.map((y,i)=>Number.isFinite(c.oneStepAll[i])?c.oneStepAll[i]-y:null),color:colors[4]}];}
  return defs.map(def=>({title:c.sheet+'：'+(def.title==='剩余序列自相关 ACF'?'自相关 ACF（原说明PCF）':def.title),subtitle:def.subtitle,full:def.full,option:optionFor(def,false)}));
 });
}
