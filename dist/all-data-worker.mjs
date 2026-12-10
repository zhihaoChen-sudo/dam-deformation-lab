import {buildInventory,analyzeAll} from './all-data-core.mjs';
self.onmessage=async({data})=>{
 try{
  const inventory=buildInventory(data.books,data.descriptors,data.config);
  const result=await analyzeAll(inventory,data.config,progress=>self.postMessage({id:data.id,progress}));
  self.postMessage({id:data.id,result});
 }catch(e){self.postMessage({id:data.id,error:e.message});}
};
