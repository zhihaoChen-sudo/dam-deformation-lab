import {analyze} from './analysis.mjs';
postMessage({ready:true});
self.onmessage=({data:{id,values,config}})=>{try{postMessage({id,result:analyze(values,config)});}catch(e){postMessage({id,error:e.message||String(e)});}};
