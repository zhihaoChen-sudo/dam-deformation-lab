import {analyze} from './analysis.mjs';
import {analyzeLegacy} from './legacy-analysis.mjs';
postMessage({ready:true});
self.onmessage=({data:{id,values,config}})=>{try{postMessage({id,result:config.protocol==='legacy'?analyzeLegacy(values,config):analyze(values,config)});}catch(e){postMessage({id,error:e.message||String(e)});}};
