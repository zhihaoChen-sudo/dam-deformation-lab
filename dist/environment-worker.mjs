import {runEnvironment} from './environment-core.mjs';
self.onmessage=({data})=>{try{self.postMessage({id:data.id,result:runEnvironment(data.aligned,data.config)});}catch(e){self.postMessage({id:data.id,error:e.message});}};
self.postMessage({ready:true});
