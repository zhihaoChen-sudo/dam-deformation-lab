import {profileAt,heightWeight,validateGeometry} from './spatial-core.mjs';

export const signedColor=(value,limit=1)=>{
 const q=Math.min(1,Math.abs(value)/Math.max(limit,1e-12)),a=value>=0?[221,119,82]:[56,133,183],base=[229,235,238];
 return `rgb(${base.map((v,i)=>Math.round(v*(1-q)+a[i]*q)).join(',')})`;
};
export function projectPoint(p,camera){
 const {yaw,elevation,scale,cx,cy,center}=camera,x=p[0]-center[0],y=p[1]-center[1],z=p[2]-center[2],c=Math.cos(yaw),s=Math.sin(yaw),ce=Math.cos(elevation),se=Math.sin(elevation);
 return {x:cx+scale*(c*x-s*y),y:cy-scale*(-s*se*x-c*se*y+ce*z),depth:s*ce*x+c*ce*y+se*z};
}
export function createDamMesh(g,positions,values,{gain=1,rule='linear',body=true,nx=32,nz=9}={}){
 validateGeometry(g);
 const xs=[...new Set([0,g.length,...positions,...Array.from({length:nx+1},(_,i)=>g.length*i/nx)])].sort((a,b)=>a-b),zs=[...new Set([0,g.height,g.lineHeight,...Array.from({length:nz+1},(_,i)=>g.height*i/nz)])].sort((a,b)=>a-b),faces=[];
 const point=(x,z,front)=>{const width=g.base+(g.crest-g.base)*z/g.height,baseY=front?width-g.base/2:-g.base/2,d=profileAt(positions,values,x);return [x,baseY+(body&&d!==null?d*heightWeight(z,g,rule)*gain/1000:0),z];};
 const add=(vertices,x,z,kind)=>faces.push({vertices,value:profileAt(positions,values,x),weight:heightWeight(z,g,rule),kind});
 for(let i=0;i<xs.length-1;i++)for(let j=0;j<zs.length-1;j++){
  const [a,b]=[xs[i],xs[i+1]],[l,h]=[zs[j],zs[j+1]],xm=(a+b)/2,zm=(l+h)/2;
  add([point(a,l,true),point(b,l,true),point(b,h,true),point(a,h,true)],xm,zm,'front');
  add([point(b,l,false),point(a,l,false),point(a,h,false),point(b,h,false)],xm,zm,'back');
 }
 for(let i=0;i<xs.length-1;i++){const a=xs[i],b=xs[i+1];add([point(a,g.height,false),point(a,g.height,true),point(b,g.height,true),point(b,g.height,false)],(a+b)/2,g.height,'top');}
 for(const x of [0,g.length])for(let j=0;j<zs.length-1;j++){const a=zs[j],b=zs[j+1];add([point(x,a,false),point(x,a,true),point(x,b,true),point(x,b,false)],x,(a+b)/2,'end');}
 return {faces,point};
}

export class DamScene{
 constructor(canvas,onSelect=()=>{}){
  this.canvas=canvas;this.ctx=canvas.getContext('2d');if(!this.ctx)throw Error('当前浏览器未能提供Canvas绘图，请使用下方沿线分析。');
  this.onSelect=onSelect;this.yaw=-.42;this.elevation=.43;this.zoom=1;this.hits=[];this.abort=new AbortController();const opts={signal:this.abort.signal};
  canvas.addEventListener('pointerdown',e=>{this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,yaw:this.yaw,elevation:this.elevation};canvas.setPointerCapture(e.pointerId);},opts);
  canvas.addEventListener('pointermove',e=>{if(!this.drag)return;this.yaw=this.drag.yaw+(e.clientX-this.drag.startX)*.007;this.elevation=Math.max(.08,Math.min(1.4,this.drag.elevation+(e.clientY-this.drag.startY)*.006));this.draw();},opts);
  canvas.addEventListener('pointerup',e=>{if(!this.drag)return;const moved=Math.hypot(e.clientX-this.drag.startX,e.clientY-this.drag.startY);this.drag=null;if(moved<6){const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,hit=this.hits.find(h=>Math.hypot(x-h.x,y-h.y)<20);if(hit)this.onSelect(hit.index);}},opts);
  canvas.addEventListener('pointercancel',()=>{this.drag=null;},opts);
  canvas.addEventListener('wheel',e=>{e.preventDefault();this.zoom=Math.max(.55,Math.min(2.8,this.zoom*Math.exp(-e.deltaY*.001)));this.draw();},{...opts,passive:false});
  canvas.addEventListener('keydown',e=>{const map={ArrowLeft:()=>this.yaw-=.12,ArrowRight:()=>this.yaw+=.12,ArrowUp:()=>this.elevation=Math.min(1.4,this.elevation+.1),ArrowDown:()=>this.elevation=Math.max(.08,this.elevation-.1),'+':()=>this.zoom=Math.min(2.8,this.zoom*1.1),'-':()=>this.zoom=Math.max(.55,this.zoom/1.1)};if(map[e.key]){e.preventDefault();map[e.key]();this.draw();}},opts);
  this.resize=new ResizeObserver(()=>this.draw());this.resize.observe(canvas);
 }
 set(data){this.data=data;this.draw();}
 reset(view='oblique'){this.yaw=view==='front'?0:-.42;this.elevation=view==='plan'?1.38:view==='front'?.08:.43;this.zoom=1;this.draw();}
 dispose(){this.abort.abort();this.resize.disconnect();}
 draw(){
  if(!this.data)return;const {g,positions,values,names,gain,rule,body,selected,limit,date,assumed}=this.data,canvas=this.canvas,ctx=this.ctx;
  const rect=canvas.getBoundingClientRect(),w=rect.width,h=rect.height;if(w<20||h<20)return;const ratio=Math.min(2,globalThis.devicePixelRatio||1);
  if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);}ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
  const bg=ctx.createLinearGradient(0,0,0,h);bg.addColorStop(0,'#f8fbfd');bg.addColorStop(1,'#edf3f5');ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
  const unit={yaw:this.yaw,elevation:this.elevation,scale:1,cx:0,cy:0,center:[g.length/2,0,g.height*.43]},corners=[];
  for(const x of [0,g.length])for(const z of [0,g.height])for(const y of [-g.base/2,g.base/2])corners.push(projectPoint([x,y,z],unit));
  const minX=Math.min(...corners.map(p=>p.x)),maxX=Math.max(...corners.map(p=>p.x)),minY=Math.min(...corners.map(p=>p.y)),maxY=Math.max(...corners.map(p=>p.y));
  const scale=Math.min((w-80)/Math.max(1,maxX-minX),(h-150)/Math.max(1,maxY-minY))*this.zoom;
  const camera={...unit,scale,cx:w*.5-scale*(minX+maxX)/2,cy:h*.56-scale*(minY+maxY)/2},project=p=>projectPoint(p,camera);
  const path=(points,color,width=1,dash=[])=>{ctx.beginPath();points.map(project).forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.strokeStyle=color;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);};
  for(let i=0;i<=10;i++){const x=g.length*i/10;path([[x,-g.base*.8,0],[x,g.base*.95,0]],'#dbe5e9');}
  for(let j=0;j<=5;j++){const y=-g.base*.8+j*g.base*1.75/5;path([[0,y,0],[g.length,y,0]],'#dbe5e9');}
  const mesh=createDamMesh(g,positions,values,{gain,rule,body});
  const projected=mesh.faces.map(f=>({...f,p:f.vertices.map(project)})).sort((a,b)=>a.p.reduce((s,p)=>s+p.depth,0)-b.p.reduce((s,p)=>s+p.depth,0));
  for(const f of projected){ctx.beginPath();f.p.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.fillStyle=body&&f.value!==null?signedColor(f.value*f.weight,limit):f.kind==='top'?'#dce7eb':f.kind==='end'?'#bfcfd8':'#d0dee5';ctx.fill();ctx.strokeStyle='#859da52b';ctx.lineWidth=.55;ctx.stroke();}
  const base=createDamMesh(g,positions,values,{gain:0,body:false,nx:1,nz:1});
  for(const x of [0,g.length])path([base.point(x,0,false),base.point(x,0,true),base.point(x,g.height,true),base.point(x,g.height,false),base.point(x,0,false)],'#7b91a177',1,[4,4]);
  path([base.point(0,g.height,true),base.point(g.length,g.height,true)],'#6c849288',1,[5,4]);
  const samples=Array.from({length:81},(_,i)=>positions[0]+(positions.at(-1)-positions[0])*i/80),baseline=samples.map(x=>base.point(x,g.lineHeight,true));
  path(baseline,'#8b9aa8',1.6,[5,4]);
  const changed=samples.map(x=>{const p=base.point(x,g.lineHeight,true);p[1]+=(profileAt(positions,values,x)??0)*gain/1000;return p;});path(changed,'#237f91',2.5);
  this.hits=[];const labels=[];
  positions.forEach((x,i)=>{const origin=base.point(x,g.lineHeight,true),target=origin.slice();target[1]+=values[i]*gain/1000;const a=project(origin),p=project(target);this.hits.push({...p,index:i});
   ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(p.x,p.y);ctx.lineWidth=1.6;ctx.strokeStyle=values[i]>=0?'#b96845':'#347ca3';ctx.stroke();
   if(Math.hypot(p.x-a.x,p.y-a.y)>8){const angle=Math.atan2(p.y-a.y,p.x-a.x);ctx.beginPath();ctx.moveTo(p.x-7*Math.cos(angle-.45),p.y-7*Math.sin(angle-.45));ctx.lineTo(p.x,p.y);ctx.lineTo(p.x-7*Math.cos(angle+.45),p.y-7*Math.sin(angle+.45));ctx.stroke();}
   ctx.beginPath();ctx.arc(p.x,p.y,i===selected?7:5,0,Math.PI*2);ctx.fillStyle=i===selected?'#144e67':'#fff';ctx.fill();ctx.lineWidth=2;ctx.strokeStyle='#257c91';ctx.stroke();
   ctx.font='12px "Microsoft YaHei",sans-serif';const text=names[i]+'  '+values[i].toFixed(2)+' mm',tw=ctx.measureText(text).width,tx=Math.max(8,Math.min(w-tw-12,p.x-tw/2));let ty=Math.max(65,Math.min(h-35,p.y-22));
   for(let row=0;row<8;row++){const box={x:tx-5,y:ty-14,w:tw+10,h:21};if(!labels.some(l=>box.x<l.x+l.w+5&&box.x+box.w+5>l.x&&box.y<l.y+l.h+3&&box.y+box.h+3>l.y))break;ty=Math.max(65,ty-25);}
   labels.push({x:tx-5,y:ty-14,w:tw+10,h:21,tx,ty,text,anchor:p});
  });
  for(const l of labels){ctx.beginPath();ctx.moveTo(l.anchor.x,l.anchor.y-6);ctx.lineTo(l.tx+l.w/2-5,l.ty+5);ctx.strokeStyle='#7e9ba88a';ctx.lineWidth=.8;ctx.stroke();ctx.fillStyle='#fffffff5';ctx.fillRect(l.x,l.y,l.w,l.h);ctx.fillStyle='#284e63';ctx.font='12px "Microsoft YaHei",sans-serif';ctx.fillText(l.text,l.tx,l.ty);}
  ctx.font='12px "Microsoft YaHei",sans-serif';ctx.fillStyle='#69808f';ctx.fillText('拖动旋转 · 滚轮缩放 · 点击测点',16,h-18);ctx.textAlign='right';ctx.fillText(date,w-16,h-18);ctx.textAlign='left';
  ctx.fillStyle='#31596e';ctx.font='13px "Microsoft YaHei",sans-serif';ctx.fillText(body?'整坝变形示意 · 测线以外按假设扩展':'测点与沿线变形 · 坝体仅作空间背景',16,25);
  ctx.font='11px "Microsoft YaHei",sans-serif';ctx.fillStyle='#80919b';ctx.fillText(assumed?'测点位置与坝体尺寸为示意配置':'按当前确认的位置配置展示',16,43);
 }
}
