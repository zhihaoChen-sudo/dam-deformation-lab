// N: training count, M: held-out evaluation range, H: rolling horizon.
// Choosing M never changes the original source array or invents later data.
export function selectSeriesWindow(values,{train,validationCount=null}={}){
 const totalCount=values.length;
 if(!Number.isInteger(train)||train<40||train>=totalCount)throw Error('建模期数须为至少40的整数，并小于可用总期数。');
 const remaining=totalCount-train;
 const m=validationCount===null||validationCount===undefined||validationCount===''?remaining:Number(validationCount);
 if(!Number.isInteger(m)||m<1||m>remaining)throw Error(`预测期数（留出验证）须为1—${remaining}的整数；留空使用全部剩余期数。`);
 return {values:values.slice(0,train+m),train,validationCount:m,totalCount,usedCount:train+m,unusedCount:remaining-m};
}
