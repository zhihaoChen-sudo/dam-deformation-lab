export const PRECISION_HEADERS=['任务','步长/期','样本数','RMSE / mm','MAE / mm','偏差 / mm','最大绝对误差 / mm'];
export const DETAIL_HEADERS=['观测期','日期或期数','任务','步长/期','实测位移 / mm','拟合或预测 / mm','误差 / mm'];
const scoreRow=(name,h,m)=>[name,h,m.count,m.rmse,m.mae,m.bias,m.maximum];
export function precisionRows(r,page,mode='oneStep'){
 if(page===3)return [scoreRow('建模拟合',0,r.fitMetrics)];
 if(mode==='fixed')return [scoreRow('固定起点递推',0,r.fixedMetrics)];
 if(mode==='oneStep')return [scoreRow(r.config.protocol==='legacy'?'旧程序预测复核':'滚动一步（全部M期）',1,r.oneStepMetrics)];
 return r.scores.map(s=>scoreRow('多步滚动（共同起点）',s.horizon,s.ar));
}
export function detailRows(d,r,page,mode='oneStep'){
 const groups=page===3?[['建模拟合',0,r.fitted]]:mode==='fixed'?[['固定起点递推',0,r.fixed]]:mode==='oneStep'?[[r.config.protocol==='legacy'?'旧程序预测复核':'滚动一步',1,r.oneStepAll]]:r.rolling.map((p,i)=>['多步滚动',i+1,p]),begin=page===3?r.order:r.config.train,end=page===3?r.config.train:d.values.length,rows=[];
 for(const [name,h,predicted]of groups)for(let i=begin;i<end;i++)if(Number.isFinite(predicted[i]))rows.push([i+1,d.labels[i],name,h,d.values[i],predicted[i],predicted[i]-d.values[i]]);
 return rows;
}
