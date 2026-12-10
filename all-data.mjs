import {loadFile} from './data.mjs';
import {parseDay,labelDay} from './environment-core.mjs';
import {discoverSheets,buildInventory,ROLE_NAMES} from './all-data-core.mjs';
import {makeAllDataDemo} from './all-data-demo.mjs';
import {allDataOverviewCharts,allDataPointCharts,allDataIndependentCharts} from './all-data-charts.mjs';
const $=id=>document.getElementById(id),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),fmt=(x,n=4)=>Number.isFinite(x)?x.toFixed(n):'—';
const S={books:[],descriptors:[],inventory:null,result:null,synthetic:false,busy:false,exporting:false,loading:false,plots:[],defs:[],id:0,arPage:2};let worker,timer;
const fields=['target','waterA','waterB','waterMode','temperature','rain','rainMode','gap','start','end','minimum','maximum','missingCodes','dropFlagged','trainPercent','alpha','independentPeriod','independentTrain','independentValidation','independentHorizon','independentMaxOrder'];
function error(message=''){$('error').textContent=message;$('error').hidden=!message;}
function dispose(){S.plots.forEach(c=>c.dispose());S.plots=[];S.defs=[];}
function enabled(){for(const el of document.querySelectorAll('aside input,aside select,#demo,#mapping select'))el.disabled=S.busy||S.exporting||S.loading;const available=S.inventory?.stations.y.length||S.inventory?.audit.some(a=>a.role==='unlinked'&&Number.isFinite(a.values.value));$('run').disabled=(!available&&!S.busy)||S.exporting||S.loading;$('run').textContent=S.busy?'取消分析':'分析全部测点';$('export').disabled=!S.result||S.busy||S.exporting;$('point').disabled=S.busy||S.exporting;}
function invalidate(){S.result=null;dispose();$('batchResults').hidden=true;$('warnings').replaceChildren();$('status').textContent='数据或设置已改变，等待重新分析。';error();enabled();}
function table(headers,rows){return '<table><thead><tr>'+headers.map(h=>`<th>${esc(h)}</th>`).join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>`<td>${esc(v)}</td>`).join('')+'</tr>').join('')+'</tbody></table>';}
function selectOptions(options,value){return options.map(([v,name])=>`<option value="${esc(v)}"${String(v)===String(value)?' selected':''}>${esc(name)}</option>`).join('');}
function mapping(){
 $('mapping').innerHTML='<table><thead><tr>'+['文件 / 工作表','类别','日期列','数值列','测点列','质量列','原始行'].map(v=>`<th>${v}</th>`).join('')+'</tr></thead><tbody>'+S.descriptors.map(d=>{
  const options=d.headers.map((h,i)=>[i,`${i+1}·${h}`]),pick=(field,none=false)=>`<select data-id="${d.id}" data-field="${field}" aria-label="${esc(d.file+' '+d.sheet+' '+field)}">${selectOptions(none?[[-1,'无'],...options]:options,d[field])}</select>`;
  return `<tr><td class="file-label">${esc(d.file)}<br>${esc(d.sheet)}</td><td><select data-id="${d.id}" data-field="role" aria-label="${esc(d.sheet)}类别">${selectOptions(Object.entries(ROLE_NAMES),d.role)}</select></td><td>${pick('dateColumn',true)}</td><td>${pick('valueColumn')}</td><td>${pick('stationColumn',true)}</td><td>${pick('flagColumn',true)}</td><td>${d.sourceRows}</td></tr>`;
 }).join('')+'</tbody></table>';
 for(const el of $('mapping').querySelectorAll('select'))el.onchange=()=>{const d=S.descriptors.find(d=>d.id===el.dataset.id);d[el.dataset.field]=el.dataset.field==='role'?el.value:Number(el.value);refreshInventory();invalidate();};
}
function number(id){const s=$(id).value.trim();if(!s)return null;const x=Number(s);if(!Number.isFinite(x))throw Error('数值范围设置无效');return x;}
function config(){
 const minimum=number('minimum'),maximum=number('maximum'),missingCodes=$('missingCodes').value.split(/[,，;；\s]+/).filter(Boolean).map(Number),start=$('start').value?parseDay($('start').value):null,end=$('end').value?parseDay($('end').value):null;
 if(missingCodes.some(x=>!Number.isFinite(x)))throw Error('缺测码须为数字，用逗号分隔。');
 if(minimum!==null&&maximum!==null&&minimum>maximum)throw Error('位移下限不能大于上限。');
 if(start!==null&&end!==null&&start>end)throw Error('开始日期不能晚于结束日期。');
 return {target:$('target').value,waterA:$('waterA').value,waterB:$('waterB').value,waterMode:$('waterMode').value,temperature:$('temperature').value,rain:$('rain').value,rainMode:$('rainMode').value,temperatureGapDays:Number($('gap').value),start,end,minimum,maximum,missingCodes,dropFlagged:$('dropFlagged').checked,trainPercent:Number($('trainPercent').value),alpha:$('alpha').value==='auto'?'auto':Number($('alpha').value),independentPeriod:Number($('independentPeriod').value),independentTrain:number('independentTrain'),independentValidation:number('independentValidation'),independentHorizon:Number($('independentHorizon').value),independentMaxOrder:Number($('independentMaxOrder').value)};
}
function refreshInventory(){
 try{
  S.inventory=buildInventory(S.books,S.descriptors,config());
  for(const [id,role,index]of [['waterA','water',0],['waterB','water',1],['temperature','temperature',0],['rain','rain',0]]){const el=$(id),old=el.value,values=S.inventory.stations[role];el.innerHTML=selectOptions(values.map(v=>[v,v]),values.includes(old)?old:(values[index]??values[0]??''));}
  $('rawN').textContent=S.inventory.rawRows.toLocaleString();$('pointN').textContent=S.inventory.stations.y.length;$('duplicateN').textContent=S.inventory.duplicateRows.toLocaleString();$('conflictN').textContent=S.inventory.conflictRecords.toLocaleString();
 }catch(e){error(e.message);}enabled();
}
async function importFiles(files){
 if(!files?.length||S.busy)return;S.loading=true;enabled();error();
 try{
  const books=[];for(const f of files)books.push(await loadFile(f));
  const next=S.synthetic?books:[...S.books,...books];if(next.length>20)throw Error('一次最多20个文件；请刷新后重新选择。');
  const count=next.reduce((n,b)=>n+b.sheets.reduce((m,s)=>m+s.rows.length,0),0);if(count>200000)throw Error('原始行超过200,000行，请分批选择文件。');
  S.synthetic=false;S.books=next;S.descriptors=discoverSheets(S.books);mapping();$('fileNames').textContent=S.books.map(b=>b.name).join('、');refreshInventory();invalidate();
 }catch(e){error(e.message);}finally{S.loading=false;$('files').value='';enabled();}
}
function demo(){if(S.busy)return;S.synthetic=true;S.books=makeAllDataDemo();S.descriptors=discoverSheets(S.books);mapping();for(const id of ['start','end','minimum','maximum','independentTrain','independentValidation'])$(id).value='';$('independentHorizon').value='5';$('independentMaxOrder').value='30';$('independentPeriod').value='365';$('target').value='absolute';$('rainMode').value='scenarios';$('alpha').value='1';$('waterMode').value='difference';$('gap').value='0';$('fileNames').textContent='五测点模拟位移、重复导出、水位、气温与双记录雨量；全部为模拟数据。';refreshInventory();invalidate();}
function run(){
 if(S.busy){worker?.terminate();clearTimeout(timer);S.id++;S.busy=false;$('status').textContent='分析已取消，可以调整后重算。';enabled();return;}
 try{
  const c=config();refreshInventory();S.result=null;dispose();$('batchResults').hidden=true;S.busy=true;S.id++;error();enabled();worker=new Worker('./all-data-worker.mjs',{type:'module'});const id=S.id;
  const timeout=()=>{clearTimeout(timer);timer=setTimeout(()=>{worker.terminate();S.busy=false;error('单个测点超过120秒未返回进度，已停止。可改用固定岭参数或减少测点。');enabled();},120000);};
  worker.onmessage=({data})=>{
   if(data.id!==S.id)return;
   if(data.progress){$('status').textContent=`分析 ${data.progress.station}：${data.progress.done+1}/${data.progress.total} 个测点…`;timeout();return;}
   clearTimeout(timer);S.busy=false;worker.terminate();if(data.error){error(data.error);enabled();return;}
   S.result=data.result;$('point').innerHTML=selectOptions(S.result.points.map(p=>[p.station,p.station]),S.result.points[0]?.station);$('status').textContent=`全部测点分析完成。${S.synthetic?'当前为模拟数据。':'原始文件仅在本浏览器内处理。'}`;render();enabled();
  };
  worker.onerror=()=>{clearTimeout(timer);worker.terminate();S.busy=false;error('计算模块运行失败，请重新打开页面。');enabled();};
  $('status').textContent='正在清查全部记录并启动各测点分析…';timeout();worker.postMessage({id,books:S.books,descriptors:S.descriptors,config:c});
 }catch(e){S.busy=false;error(e.message);enabled();}
}
function plots(target,defs){
 for(const d of defs){const el=document.createElement('article');el.className='card'+(d.full?' full':'')+(d.heatmap?' heatmap':'');el.innerHTML=`<div class="card-heading"><div><h3>${esc(d.title)}</h3><p>${esc(d.subtitle)}</p></div><div class="chart-tools"><button>SVG</button></div></div><div class="plot" role="img" aria-label="${esc(d.title)}"></div>`;$(target).append(el);const chart=echarts.init(el.querySelector('.plot'),null,{renderer:'svg'});chart.setOption(d.option);el.querySelector('button').onclick=()=>download(svg(chart),d.title+'.svg','image/svg+xml');S.plots.push(chart);S.defs.push(d);}
}
function metricRows(point){
 const out=[],add=(label,r)=>{if(r?.models?.length)for(const m of r.models)out.push([label,m.kind,r.rows.length,r.rows[0].label,r.rows.at(-1).label,r.train,r.rows.length-r.train,m.model.alpha,fmt(m.validation.rmse),fmt(m.validation.mae),fmt(m.validation.r2,3)]);else if(r?.error)out.push([label,r.error,...Array(9).fill('—')]);};
 add('全时段：有效位移',point.baseline);add('水位完整的同日对照',point.water);if(point.environment)add('水位＋气温完整的同日对照',point.environment);else out.push(['课件环境模型',point.environmentError,...Array(9).fill('—')]);
 for(const r of point.rainScenarios)add(`${r.confirmed?'已确认':'假设'}雨量：${{sum:'求和',last:'末次',mean:'均值'}[r.aggregation]}`,r);return out;
}
function render(){
 const r=S.result;if(!r)return;dispose();$('overviewPlots').replaceChildren();$('pointPlots').replaceChildren();$('independentPlots').replaceChildren();$('batchResults').hidden=false;
 const independent=r.independentCases??[];$('independentResults').hidden=!independent.length;
 $('independentTable').innerHTML=table(['文件 / 序列','源总期数','建模N','预测验证M','范围外未使用','AR阶数','拟合RMSE','全部M期一步RMSE','说明'],independent.map(c=>[c.file+' / '+c.sheet,c.count,c.trainingCount??'—',c.validationCount??'—',c.unusedCount??'—',c.result?.order??'—',fmt(c.result?.fitMetrics.rmse),fmt(c.oneStepMetrics?.rmse),c.error??c.scope]));
 const oldCase=$('independentCase').value;$('independentCase').innerHTML=selectOptions(independent.map((c,i)=>[i,c.file+' / '+c.sheet]),oldCase||'0');
 const current=independent[Number($('independentCase').value)]??independent[0],mode=$('independentMode').value;
 $('independentModeWrap').hidden=S.arPage!==4;for(const el of document.querySelectorAll('[data-ar-page]'))el.setAttribute('aria-selected',String(Number(el.dataset.arPage)===S.arPage));
 if(current?.result){
  const ar=current.result,headers=['任务','步长/期','样本数','RMSE/mm','MAE/mm','偏差/mm','最大绝对误差/mm'],row=(name,h,m)=>[name,h,m.count,fmt(m.rmse,6),fmt(m.mae,6),fmt(m.bias,6),fmt(m.maximum,6)];
  $('independentNote').textContent=`源${current.count}期，本次前${current.trainingCount}期建模、随后${current.validationCount}期预测检验（第${current.trainingCount+1}—${current.usedCount}期），范围外${current.unusedCount}期仍保留；最大步长H=${ar.config.horizon}。`;
  if(S.arPage===2)$('independentMetrics').innerHTML=table(['候选AR阶数','AIC','BIC','选择'],ar.candidates.map(c=>[c.order,fmt(c.aic,6),fmt(c.bic,6),c.order===ar.order?'BIC最小，已选中':'']));
  else if(S.arPage===3){$('independentMetrics').innerHTML=table(headers,[row('建模段拟合',0,ar.fitMetrics)]);$('independentNote').textContent+=` 最前${ar.order}期用于形成滞后历史，未计入拟合精度；拟合样本${ar.fitMetrics.count}期。`;}
  else if(mode==='oneStep'){$('independentMetrics').innerHTML=table(headers,[row('滚动一步，全部M期',1,current.oneStepMetrics)]);}
  else if(mode==='fixed'){$('independentMetrics').innerHTML=table(headers,[row('固定起点，全M期递推',0,ar.fixedMetrics)]);}
  else{$('independentMetrics').innerHTML=table(headers,ar.scores.map(s=>row('多步滚动，共同预测起点',s.horizon,s.ar)));$('independentNote').textContent+=` 各步长共享M−H+1=${ar.commonOrigins}个预测起点；这与全部M期一步精度的评价样本不同。`;}
  plots('independentPlots',allDataIndependentCharts([current],{page:S.arPage,fixed:mode==='fixed',oneStep:mode==='oneStep'}));
 }else{for(const id of ['independentMetrics','independentNote'])$(id).replaceChildren();}
 $('coverageTable').innerHTML=table(['测点','范围','有效位移日','水位齐全日','完整环境日','雨量情景日','课件模型同日基准RMSE','课件模型RMSE'],r.points.map(p=>p.error?[p.station,p.error,...Array(6).fill('—')]:[p.station,`${p.start??'—'}—${p.end??'—'}`,p.coverage.selectedDates,p.coverage.waterDates,p.coverage.environmentDates,p.coverage.rainDates,fmt(p.environment?.models.find(m=>m.kind==='TS')?.validation.rmse),fmt(p.environment?.models.find(m=>m.kind==='HTT')?.validation.rmse)]));
 plots('overviewPlots',allDataOverviewCharts(r));const p=r.points.find(p=>p.station===$('point').value)||r.points[0];if(!p)return;
 const warnings=[S.synthetic?'当前全部为模拟数据，不是真实监测结果。':'当前为本地导入数据，水位标签与单位仍需结合原资料核实。',...r.notes];
 if(p.error){warnings.push(p.error);$('warnings').innerHTML=warnings.map(w=>`<p>${esc(w)}</p>`).join('');for(const id of ['comparisonTable','qualityTable','ledger'])$(id).replaceChildren();return;}
 if(p.suspicious.length)warnings.push(`全时段基准检出 ${p.suspicious.length} 个宽松MAD异常候选，均保留。示例：${p.suspicious.slice(0,4).map(x=>x.date+' '+fmt(x.value,2)+'mm').join('；')}。请复核基准、量程和成果。`);
 if(p.environmentError)warnings.push('完整环境模型未完成：'+p.environmentError);
 if(p.environment?.models.find(m=>m.kind==='HTT')?.validation.r2<0)warnings.push('课件模型在该测点完整环境子集上的验证R²为负。请先复核成果、基准变化、环境覆盖和模型适用性，不把“全部数据已纳入”当作模型已可靠。');
 if(p.environment?.extrapolated)warnings.push(`完整环境模型验证段有 ${p.environment.extrapolated} 日水位/气温超出建模范围。`);
 $('warnings').innerHTML=warnings.map(w=>`<p>${esc(w)}</p>`).join('');$('range').textContent=`${p.station} · ${p.start??'—'}—${p.end??'—'}`;
 $('comparisonTable').innerHTML=table(['数据子集 / 情景','模型','共同日期','起始','结束','建模','验证','α','验证RMSE/mm','MAE/mm','R²'],metricRows(p));
 $('qualityTable').innerHTML=table(['来源','去重后原始记录','冲突','无效值','原质量排除','缺测码','范围外','负雨量','同日合并'],Object.entries(p.quality).map(([k,q])=>[({y:'位移',waterA:'水位A',waterB:'水位B',temperature:'气温',rain:'雨量'})[k],q.source,q.conflict,q.invalid,q.flagged,q.coded,q.outsideRange,q.negative,q.combined]));
 $('ledger').innerHTML=table(['日期','位移/mm','范围内','水位完整','气温窗口完整','雨量31日完整','课件模型去向'],p.ledger.slice(0,300).map(x=>[x.date,fmt(x.value),x.inRange?'是':'否',x.water?'是':'否',x.temperature?'是':'否',x.rain?'是':'否',x.reason]));plots('pointPlots',allDataPointCharts(p));
}
function download(data,name,type='text/plain;charset=utf-8'){const url=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
const csv=rows=>'\uFEFF'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
function svg(c){const u=c.getDataURL({type:'svg'});return decodeURIComponent(u.slice(u.indexOf(',')+1));}
const safe=s=>String(s).replace(/[\\/:*?"<>|]/g,'_').slice(0,100);
async function exportAll(){
 if(!S.result||S.exporting)return;S.exporting=true;enabled();const zip=new JSZip(),r=S.result;
 try{
  const audit=S.inventory.audit;zip.file('原始记录清查.csv',csv([['file','sheet','source_row','role','station','raw_date','calendar_date','selected_value','absolute','relative','ratio','source_flag','disposition'],...audit.map(a=>[a.file,a.sheet,a.row,a.role,a.station,a.date,a.day===null?'':labelDay(a.day),a.values.value,a.values.absolute,a.values.relative,a.values.ratio,a.flag,a.disposition])]));
  zip.file('复现配置.json',JSON.stringify({application:'DamMonitor all-data 1.0',synthetic:S.synthetic,config:r.config,inventory:r.inventorySummary,notes:r.notes},null,2));
  for(const c of r.independentCases??[]){
   const prefix=`独立算例/${safe(c.sheet)}`,finite=v=>Number.isFinite(v)?v:'';
   zip.file(prefix+'_模型.json',JSON.stringify({sourceCount:c.count,usedCount:c.usedCount,trainingCount:c.trainingCount,validationCount:c.validationCount,unusedCount:c.unusedCount,oneStepMetrics:c.oneStepMetrics,result:c.result,error:c.error,scope:c.scope},null,2));
   if(!c.result)continue;
   zip.file(prefix+'_逐期.csv',csv([['epoch','observed','segment','deterministic','fitted','one_step_all_M',...c.result.rolling.map((_,i)=>'common_origin_h'+(i+1)),'fixed'],...c.values.map((v,i)=>[i+1,v,i<c.trainingCount?'training':i<c.usedCount?'validation':'outside_requested_window',...([c.result.deterministic[i],c.result.fitted[i],c.oneStepAll[i],...c.result.rolling.map(series=>series[i]),c.result.fixed[i]].map(finite))])]));
   zip.file(prefix+'_选阶.csv',csv([['AR_order','AIC','BIC','selected'],...c.result.candidates.map(a=>[a.order,a.aic,a.bic,a.order===c.result.order])]));
   const scoreRow=(name,h,m)=>[name,h,m.count,m.rmse,m.mae,m.bias,m.maximum];
   zip.file(prefix+'_精度.csv',csv([['task','horizon','count','RMSE','MAE','bias','maximum'],scoreRow('training_fit',0,c.result.fitMetrics),scoreRow('one_step_all_M',1,c.oneStepMetrics),scoreRow('fixed_origin_all_M',0,c.result.fixedMetrics),...c.result.scores.map(s=>scoreRow('rolling_common_origins',s.horizon,s.ar))]));
  }
  zip.file('所有模型.json',JSON.stringify(r.points.map(p=>p.error?p:{station:p.station,baseline:p.baseline.models.map(m=>({kind:m.kind,model:m.model,cv:m.cv})),water:p.water.models.map(m=>({kind:m.kind,model:m.model,cv:m.cv})),environment:p.environment?.models.map(m=>({kind:m.kind,model:m.model,cv:m.cv})),rainScenarios:p.rainScenarios.map(s=>({aggregation:s.aggregation,confirmed:s.confirmed,assumption:s.assumption,models:s.models.map(m=>({kind:m.kind,model:m.model,cv:m.cv}))}))}),null,2));
  for(const p of r.points){
   if(p.error)continue;const folder=zip.folder(safe(p.station));
   folder.file('逐日覆盖.csv',csv([['date','value','selected_range','water_complete','temperature_windows_complete','rain_31days_complete','status'],...p.ledger.map(a=>[a.date,a.value,a.inRange,a.water,a.temperature,a.rain,a.reason])]));
   folder.file('模型比较.csv',csv([['subset_scenario','model','dates','start','end','training','validation','alpha','validation_RMSE_mm','MAE_mm','R2'],...metricRows(p)]));
   const groups=[['全时段',p.baseline],['水位子集',p.water],['完整环境',p.environment],...p.rainScenarios.map(s=>['雨量_'+s.aggregation,s])];
   for(const [name,g]of groups){if(!g?.models?.length)continue;folder.file(name+'_估计.csv',csv([['date','observed_mm','segment',...g.models.map(m=>m.kind+'_estimate_mm')],...g.rows.map((row,i)=>[row.label,row.y,i<g.train?'training':'validation',...g.models.map(m=>m.prediction[i])])]));}
   folder.file('残差日历相关.csv',csv([['lag_calendar_days','pair_count','correlation'],...p.residualCorrelation.map(a=>[a.lag,a.pairs,a.correlation])]));
  }
  for(let i=0;i<S.plots.length;i++)zip.file(`当前测点图表/${i+1}_${safe(S.defs[i].title)}.svg`,svg(S.plots[i]));
  zip.file('说明.md',`# 全数据分析\n\n${S.synthetic?'全部为模拟数据。':'来自浏览器本地导入。'}\n\n${r.notes.join('\n\n')}\n\n所有测点均有逐日覆盖、模型比较和估计；SVG为导出时当前测点视图。源文件原表中未作为数值使用的字段通过下列原表CSV保留。\n`);
  S.books.forEach((b,i)=>b.sheets.forEach((s,j)=>zip.file(`原始表/${i+1}_${safe(b.name)}/${j+1}_${safe(s.name)}.csv`,csv(s.rows))));
  download(await zip.generateAsync({type:'blob',compression:'DEFLATE'}),'全数据分析.zip');$('status').textContent='已生成全部测点结果、原始表、清查和配置ZIP。';
 }catch(e){error('导出未完成：'+e.message);}finally{S.exporting=false;enabled();}
}
for(const id of fields)$(id).onchange=()=>{refreshInventory();invalidate();};for(const id of ['independentTrain','independentValidation','independentHorizon','independentMaxOrder','independentPeriod'])$(id).addEventListener('input',()=>invalidate());for(const el of document.querySelectorAll('[data-ar-page]'))el.onclick=()=>{S.arPage=Number(el.dataset.arPage);render();};$('independentCase').onchange=render;$('independentMode').onchange=render;$('files').onchange=e=>importFiles(e.target.files);$('demo').onclick=demo;$('run').onclick=run;$('export').onclick=exportAll;$('point').onchange=render;$('help').onclick=()=>$('helpDialog').showModal();$('closeHelp').onclick=()=>$('helpDialog').close();let resize;window.addEventListener('resize',()=>{clearTimeout(resize);resize=setTimeout(()=>S.plots.forEach(c=>c.resize()),100);});demo();
