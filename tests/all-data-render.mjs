import assert from 'node:assert/strict';import {createRequire} from 'node:module';
import {makeAllDataDemo} from '../dist/all-data-demo.mjs';
import {buildInventory,analyzeAll} from '../dist/all-data-core.mjs';
import {allDataOverviewCharts,allDataPointCharts,allDataIndependentCharts} from '../dist/all-data-charts.mjs';
const require=createRequire(import.meta.url),echarts=require('../dist/vendor/echarts.min.js'),config={waterA:'水位A',waterB:'水位B',temperature:'气温站',rain:'雨量站',alpha:1},inventory=buildInventory(makeAllDataDemo(500)),result=await analyzeAll(inventory,config);let count=0;
const arViews=[{page:2},{page:3},{page:4},{page:4,fixed:true},{page:4,oneStep:true}];
for(const d of [...allDataOverviewCharts(result),...result.points.flatMap(allDataPointCharts),...arViews.flatMap(options=>allDataIndependentCharts(result.independentCases,options))]){const c=echarts.init(null,null,{renderer:'svg',ssr:true,width:1600,height:760});try{c.setOption(d.option);const svg=c.renderToSVGString();assert.ok(svg.length>1000);assert.ok(!/\b(NaN|Infinity)\b/.test(svg),d.title);count++;}finally{c.dispose();}}
console.log(`PASS ${count} all-data SVG views across all five sites.`);
