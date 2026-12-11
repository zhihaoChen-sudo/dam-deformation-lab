import fs from 'node:fs';
import {createRequire} from 'node:module';
import {analyze} from '../dist/analysis.mjs';
import {chartDefs,optionFor} from '../dist/charts.mjs';
import {aggregateSheet,alignEnvironment,runEnvironment} from '../dist/environment-core.mjs';
import {makeEnvironmentDemo} from '../dist/environment-demo.mjs';
import {environmentCharts} from '../dist/environment-charts.mjs';
const require=createRequire(import.meta.url),echarts=require('../dist/vendor/echarts.min.js');
fs.mkdirSync('tests/generated/manual',{recursive:true});
const y=fs.readFileSync('dist/data/DEMO_SYNTHETIC.csv','utf8').trim().split(/\r?\n/).map(Number).slice(0,1150);
const d={values:y,labels:y.map((_,i)=>String(i+1))},single=analyze(y,{train:1000,validationCount:150,maxOrder:30,period:365,horizon:5,seasonal:true});
const book=makeEnvironmentDemo(2200),input={};
for(const [key,col]of [['y',1],['waterA',2],['waterB',3],['temperature',4],['rain',5]])input[key]=aggregateSheet(book.sheets[0],{valueColumn:col});
const environment=runEnvironment(alignEnvironment(input,{includeRain:true,rainConfirmed:true}),{alpha:'auto'});
const envDefs=environmentCharts(environment,'HTTR');
const tasks=[['single-overview',chartDefs(0,d,single)[0]],['single-pcf',chartDefs(2,d,single)[0]],['single-pacf',chartDefs(2,d,single)[1]],['single-bic',chartDefs(2,d,single)[2]],['single-prediction',chartDefs(4,d,single,false,true)[0]],['environment-fit',envDefs.fit[0]]];
for(const [name,def]of tasks){const option=name==='environment-fit'?def.option:optionFor(def);
 option.textStyle={...(option.textStyle||{}),fontFamily:'WenQuanYi Micro Hei, sans-serif'};
 option.legend={...option.legend,top:10,textStyle:{fontSize:18}};
 option.grid={left:85,right:28,top:57,bottom:65};
 option.xAxis.axisLabel={...option.xAxis.axisLabel,fontSize:17};option.yAxis.axisLabel={...option.yAxis.axisLabel,fontSize:17};
 if(def.zoom){option.xAxis.min=def.zoom[0];option.xAxis.max=def.zoom[1];}option.dataZoom=[];
 const chart=echarts.init(null,null,{renderer:'svg',ssr:true,width:1280,height:400});
 try{chart.setOption(option);fs.writeFileSync('tests/generated/manual/'+name+'.svg',chart.renderToSVGString());}finally{chart.dispose();}
}
const plain={date:'2026-12-11',single:{config:single.config,order:single.order,fit:single.fitMetrics,oneStep:single.oneStepMetrics,fixed:single.fixedMetrics,scores:single.scores},environment:{count:environment.rows.length,train:environment.train,models:environment.models.map(m=>({kind:m.kind,alpha:m.model.alpha,training:m.training,validation:m.validation}))}};
fs.writeFileSync('tests/generated/manual/results.json',JSON.stringify(plain,null,2)+'\n');
console.log('Manual figures and synthetic results generated.');
