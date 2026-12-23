import assert from 'node:assert/strict';
import {aggregateDisplacement} from '../dist/displacement-cleaning.mjs';
import {readSpatialBook,exportCleaning,exportCleanedDaily} from '../dist/spatial-core.mjs';
import {makeSpatialDemo} from '../dist/spatial-demo.mjs';
let checks=0;const check=(name,fn)=>{fn();checks++;console.log('PASS '+name);};
const date=i=>new Date(Date.UTC(2020,0,i+1)).toISOString().slice(0,10),base=(n=100)=>[['日期','相对位移','质量'],...Array.from({length:n},(_,i)=>[date(i),.1*Math.sin(i/8),''])];
const run=(rows,cleaning={},rest={})=>aggregateDisplacement({rows},{dateColumn:0,valueColumn:1,flagColumn:2,cleaning,...rest});
check('Hard filters and exact-row dedup have mutually exclusive audit accounting',()=>{
 const rows=base();rows.push([date(30),99999,''],[date(31),-99999,''],['bad',2,''],[date(32),'bad',''],[date(33),2,'测量粗差'],[date(34),3,''],rows[40].slice());const r=run(rows,{}, {maximum:2});
 assert.equal(r.quality.coded,2);assert.equal(r.quality.invalid,2);assert.equal(r.quality.flagged,1);assert.equal(r.quality.outsideRange,1);assert.equal(r.quality.duplicates,1);assert.equal(r.quality.retained,100);assert.equal(r.quality.source,107);assert.equal(r.audit.length,7);
 assert.equal(r.quality.source,r.quality.retained+['invalid','coded','flagged','outsideRange','duplicates','gross','spikes'].reduce((s,k)=>s+r.quality[k],0));
});
check('Extreme blocks and a same-day corrupt reading are removed before daily means',()=>{
 const rows=base();for(let i=40;i<44;i++)rows[i+1][1]=30000+i;rows.push([date(60)+' 12:00:00',50000,'']);const r=run(rows);
 assert.equal(r.quality.gross,5);assert.equal(r.values.length,96);assert.equal(r.values.find(x=>x.day===r.values[0].day+60).value,rows[61][1]);assert.ok(Math.max(...r.values.map(x=>x.value))<1);assert.ok(r.rawDaily.some(x=>x.value>10000));
});
check('Isolated short excursions are excluded with original row and threshold provenance',()=>{
 const rows=base();rows[51][1]=4;const r=run(rows);assert.equal(r.quality.spikes,1);assert.equal(r.audit[0].row,52);assert.equal(r.audit[0].value,4);assert.equal(r.audit[0].disposition,'excluded');assert.equal(r.audit[0].threshold,.5);assert.equal(r.values.length,99);assert.ok(!r.values.some(x=>x.day===r.values[0].day+50));
});
check('Persistent level changes and smooth seasonal extrema are retained',()=>{
 const rows=base(180);for(let i=91;i<rows.length;i++)rows[i][1]+=10;const r=run(rows);assert.equal(r.quality.gross+r.quality.spikes,0);assert.equal(r.values.length,180);
 const trend=base(365);for(let i=1;i<trend.length;i++)trend[i][1]=.004*i+2*Math.sin(i*2*Math.PI/365);assert.equal(run(trend).quality.removed,0);
});
check('An edge candidate without return evidence is retained for review',()=>{
 const rows=base();rows.at(-1)[1]=4;const r=run(rows);assert.equal(r.quality.spikes,0);assert.equal(r.quality.review,1);assert.equal(r.audit[0].disposition,'retained');assert.equal(r.values.at(-1).value,4);
});
check('No observations or calendar gaps are interpolated or replaced',()=>{
 const rows=base();rows.splice(31,3);const r=run(rows);assert.equal(r.values.length,97);assert.equal(r.values[30].day-r.values[29].day,4);r.values.forEach(x=>assert.ok(rows.slice(1).some(row=>row[1]===x.value)));
});
check('Causal cleaning is invariant to arbitrary future displacement changes',()=>{
 const rows=base(150);rows[51][1]=90000;const a=run(rows.slice(0,101),{mode:'causal'}),modified=structuredClone(rows);for(let i=101;i<modified.length;i++)modified[i][1]=1e9;const b=run(modified,{mode:'causal'});assert.deepEqual(b.values.filter(x=>x.day<=a.values.at(-1).day),a.values);assert.deepEqual(b.audit.filter(x=>x.row<=101),a.audit);assert.equal(a.quality.gross,1);assert.equal(a.quality.spikes,0);
});
check('Rules-only review can restore statistical exclusions but still rejects missing codes',()=>{
 const rows=base();rows[51][1]=90000;rows[52][1]=99999;const r=run(rows,{mode:'rules'});assert.equal(r.quality.coded,1);assert.equal(r.quality.gross+r.quality.spikes,0);assert.ok(r.values.some(x=>x.value===90000));
});
check('Each station is cleaned independently and audit covers non-common dates',()=>{
 const book=makeSpatialDemo(100);book.sheets[0].rows[51][2]=90000;book.sheets[1].rows[51][2]+=5;const parsed=readSpatialBook(book);assert.equal(parsed.points[0].quality.gross,1);assert.equal(parsed.points[2].quality.removed,0);assert.ok(parsed.points[1].quality.spikes>=1);assert.ok(exportCleaning(parsed.points).length>2);assert.equal(exportCleanedDaily(parsed.points).length,1+parsed.points.reduce((s,p)=>s+p.daily.length,0));
 // Leading metadata must not shift the published source row numbers.
 book.sheets[0].rows.unshift(['metadata']);const p=readSpatialBook(book).points[0];assert.equal(p.audit.find(x=>x.value===90000).row,53);
});
check('Invalid cleaning thresholds fail explicitly',()=>{for(const cleaning of [{sigma:0},{minSpike:0},{windowDays:91},{grossFactor:1},{mode:'future'}])assert.throws(()=>run(base(),cleaning));});
console.log(`ALL ${checks} DISPLACEMENT CLEANING CHECKS PASSED`);
