// A cycle or a second incoming edge must never duplicate a node in the layout.
export function treeLevels(nodes,edges){
 const outgoing=new Map(nodes.map(n=>[n.id,[]])),inbound=new Set();
 for(const edge of edges)if(outgoing.has(edge.from)&&outgoing.has(edge.to)){outgoing.get(edge.from).push(edge.to);inbound.add(edge.to);}
 const levels=new Map(),layers=[],children=new Map();
 function visit(id,depth){
  if(levels.has(id))return;
  levels.set(id,depth);(layers[depth]??=[]).push(id);children.set(id,[]);
 }
 for(const n of nodes)if(!inbound.has(n.id))visit(n.id,0);
 let index=0;
 while(levels.size<nodes.length||index<layers.length){
  if(index===layers.length){visit(nodes.find(n=>!levels.has(n.id)).id,0);index=0;}
  for(const id of layers[index])for(const next of outgoing.get(id)){
   if(!levels.has(next)){visit(next,index+1);children.get(id).push(next);}
  }
  index++;
 }
 return {levels,layers,children};
}
export function arrangeTree(nodes,edges,heights=new Map()){
 const {layers,children}=treeLevels(nodes,edges);
 const widths=new Map(),x=new Map(),byId=new Map(nodes.map(n=>[n.id,n]));
 for(const level of [...layers].reverse())for(const id of level){
  widths.set(id,Math.max(1,children.get(id).reduce((n,next)=>n+widths.get(next),0)));
 }
 let col=0,y=40;
 for(const id of layers[0]||[]){x.set(id,col);col+=widths.get(id);}
 for(const level of layers){
  let h=110;
  for(const id of level){
   const n=byId.get(id);
   n.x=Math.round((x.get(id)+(widths.get(id)-1)/2)*270)+40;n.y=y;
   h=Math.max(h,heights.get(id)||110);
   let pos=x.get(id);
   for(const child of children.get(id)){x.set(child,pos);pos+=widths.get(child);}
  }
  y+=h+105;
 }
}
export function vacantSpot(nodes,x,y){
 const occupied=nodes.filter(n=>Math.abs(n.y-y)<155);
 while(occupied.some(n=>Math.abs(n.x-x)<226))x+=260;
 return {x,y};
}
