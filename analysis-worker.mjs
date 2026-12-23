import {analyzeMasked as analyze} from './masked-analysis.mjs';
postMessage({ready:true});
onmessage=({data})=>{try{postMessage({id:data.id,result:analyze(data.values,data.config)});}catch(e){postMessage({id:data.id,error:e.message});}};
