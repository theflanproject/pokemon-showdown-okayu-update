/* Masks are presentation only. Hit testing and the battle renderer keep their original elements. */
(()=>{
 let current, frame=0;
 const ranked=new Map();
 const masks=new Map();
 const signatures=new WeakMap();
 const scratch=document.createElement('canvas');
 const context=scratch.getContext('2d',{willReadFrequently:true});
 const output=document.createElement('canvas');
 const writer=output.getContext('2d');
 const alphaThreshold=24;
 const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;

 function clearMask(image){
  signatures.delete(image);
  const saved=masks.get(image);
  if(!saved)return;
  image.style.maskImage=saved.previous;
  image.removeAttribute('data-okayu-occluded');
  saved.edge.remove();
  masks.delete(image);
 }
 function clear(){
  for(const image of masks.keys())clearMask(image);
  for(const [image,z] of ranked)image.style.zIndex=z;
  ranked.clear();
  if(current){current.layer.style.isolation=current.isolation;current=null;}
  cancelAnimationFrame(frame);
  frame=0;
 }
 function alpha(image,box,tile){
  if(!context||!image.complete||!image.naturalWidth)return;
  const {width,height,x,y}=tile;
  scratch.width=width;
  scratch.height=height;
  context.imageSmoothingEnabled=false;
  context.drawImage(image,(box.left-x)*tile.sx,(box.top-y)*tile.sy,box.width*tile.sx,box.height*tile.sy);
  try{return context.getImageData(0,0,width,height).data;}
  catch{return;}
 }
 function encode(width,height,fill){
  output.width=width;
  output.height=height;
  const pixels=writer.createImageData(width,height);
  fill(pixels.data);
  writer.putImageData(pixels,0,0);
  return 'url("'+output.toDataURL()+'")';
 }
 function applyMask(front,behind,stage){
  const {image,box,rank}=front;
  const signature=[image.currentSrc,box.x,box.y,box.width,box.height,stage.x,stage.y,
   ...behind.flatMap(({image,box})=>[image.currentSrc,box.x,box.y,box.width,box.height])].join('|');
  if(signatures.get(image)===signature)return;
  clearMask(image);
  const width=Math.min(512,Math.ceil(box.width)),height=Math.min(512,Math.ceil(box.height));
  const tile={width,height,x:box.left,y:box.top,sx:width/box.width,sy:height/box.height};
  const near=alpha(image,box,tile);
  if(!near||!writer)return;
  const shared=new Uint8Array(width*height);
  const edge=new Uint8Array(width*height);
  let clipped=0,read=0;
  // Pad the readback so a tile edge cannot create a false silhouette.
  const padded={...tile,width:width+2,height:height+2,x:tile.x-1/tile.sx,y:tile.y-1/tile.sy};
  for(const other of behind){
   const far=alpha(other.image,other.box,padded);
   if(!far)continue;
   read++;
   const stride=width+2;
   for(let y=0,i=0;y<height;y++){
    for(let x=0;x<width;x++,i++){
     const point=(y+1)*stride+x+1;
     if(near[i*4+3]<=alphaThreshold||far[point*4+3]<=alphaThreshold)continue;
     if(!shared[i])clipped++;
     shared[i]=1;
     if(far[(point-1)*4+3]<=alphaThreshold||far[(point+1)*4+3]<=alphaThreshold||
      far[(point-stride)*4+3]<=alphaThreshold||far[(point+stride)*4+3]<=alphaThreshold)edge[i]=1;
    }
   }
  }
  if(read===behind.length)signatures.set(image,signature);
  if(!clipped)return;
  const previous=image.style.maskImage;
  image.setAttribute('data-okayu-occluded','');
  image.style.maskImage=encode(width,height,data=>{
   for(let i=0;i<shared.length;i++)data[i*4+3]=shared[i]?166:255;
  });
  const line=document.createElement('div');
  line.className='okayu-occlusion-edge';
  line.setAttribute('aria-hidden','true');
  const scaleX=stage.width/current.stage.offsetWidth,scaleY=stage.height/current.stage.offsetHeight;
  Object.assign(line.style,{
   position:'absolute',pointerEvents:'none',zIndex:String(rank+1),
   left:(box.left-stage.left)/scaleX+'px',top:(box.top-stage.top)/scaleY+'px',
   width:box.width/scaleX+'px',height:box.height/scaleY+'px',
   maskImage:encode(width,height,data=>{
    for(let i=0;i<edge.length;i++)data[i*4+3]=edge[i]?255:0;
   }),
  });
  current.layer.append(line);
  masks.set(image,{edge:line,previous});
 }
 function sync(battle){
  const scene=battle?.scene,layer=scene?.$sprite?.[0],stage=scene?.$battle?.[0];
  if(current?.battle!==battle||current?.stage!==stage||current?.layer!==layer)clear();
  if(!layer||!stage||!stage.isConnected)return;
  if(!current){
   current={battle,stage,layer,isolation:layer.style.isolation};
   layer.style.isolation='isolate';
  }
  const all=[battle.farSide,battle.nearSide].flatMap((side,team)=>
   side.active.flatMap((mon,slot)=>{
    const sprite=mon?.sprite,image=sprite?.$el?.[0];
    if(!image?.isConnected||mon.fainted)return [];
    const rank=2*(1+team*4+slot);
    if(!ranked.has(image))ranked.set(image,image.style.zIndex);
    if(image.style.zIndex!==String(rank))image.style.zIndex=String(rank);
    return [{image,rank,sprite}];
   }));
  const visible=new Set(all.map(({image})=>image));
  for(const [image,z] of ranked)if(!visible.has(image)){
   clearMask(image);image.style.zIndex=z;ranked.delete(image);
  }
  const dynamax=all.some(({sprite})=>sprite.sp?.okayuStaticEnlarged);
  if(!dynamax){
   for(const {image} of all)clearMask(image);
   cancelAnimationFrame(frame);frame=0;
   return;
  }
  const stageBox=stage.getBoundingClientRect();
  const staticImages=all.flatMap(entry=>{
   if(!entry.sprite.sp?.okayuStatic)return [];
   const box=entry.image.getBoundingClientRect();
   const {display,visibility,opacity}=getComputedStyle(entry.image);
   return box.width&&box.height&&display!=='none'&&visibility==='visible'&&Number(opacity)>.05?
    [{...entry,box}]:[];
  });
  for(const entry of all){
   const front=staticImages.find(({image})=>image===entry.image);
   const behind=front?staticImages.filter(other=>other.rank<front.rank&&overlap(front.box,other.box)&&
    (front.sprite.sp.okayuStaticEnlarged||other.sprite.sp.okayuStaticEnlarged)):[];
   if(behind.length)applyMask(front,behind,stageBox);
   else clearMask(entry.image);
  }
  // Follow animated transforms while a giant is on the field, without re-sampling unchanged intersections.
  if(!frame&&(!battle.atQueueEnd||all.some(({image})=>image.getAnimations().length))){
   frame=requestAnimationFrame(()=>{frame=0;sync(battle);});
  }
 }
 window.okayuBattleOcclusion={sync};
})();
