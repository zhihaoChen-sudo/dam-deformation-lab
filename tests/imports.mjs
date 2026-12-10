import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {loadFile,prepare} from '../dist/data.mjs';
const require=createRequire(import.meta.url);globalThis.XLSX=require('../dist/vendor/xlsx.full.min.js');
const rows=[['日期','绝对位移'],...Array.from({length:70},(_,i)=>[new Date(Date.UTC(2020,0,i+1)).toISOString().slice(0,10),i/10])];
const text=rows.map(r=>r.join(',')).join('\r\n');
const le=new Uint8Array(2+text.length*2);le.set([255,254]);for(let i=0;i<text.length;i++){le[2+i*2]=text.charCodeAt(i)&255;le[3+i*2]=text.charCodeAt(i)>>8;}
const be=new Uint8Array(le.length);be.set([254,255]);for(let i=2;i<le.length;i+=2){be[i]=le[i+1];be[i+1]=le[i];}
let count=0;
for(const [ext,bytes]of [['csv',new TextEncoder().encode(text)],['csv',le],['csv',be],...['xlsx','biff8'].map(bookType=>{const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),'EX');return [bookType==='biff8'?'xls':'xlsx',XLSX.write(wb,{type:'array',bookType})];})]){
 const blob=new Blob([bytes]);const book=await loadFile({name:'test.'+ext,size:blob.size,arrayBuffer:()=>blob.arrayBuffer()});const d=prepare(book,0,1,0);assert.equal(d.values.length,70);assert.equal(d.labels[0],'2020-01-01');assert.equal(d.values[69],6.9);count++;console.log(`PASS import ${ext} ${count}`);
}
console.log(`ALL ${count} IMPORT CHECKS PASSED`);
