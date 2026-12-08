(async()=>{
 const assert=(condition,message)=>{if(!condition)throw Error(message);};
 const near=(a,b,tolerance=.6)=>Math.abs(a-b)<=tolerance;
 const until=async(read,message)=>{
  for(let i=0;i<430;i++){
   const value=read();
   if(value)return value;
   await new Promise(resolve=>setTimeout(resolve,35));
  }
  throw Error(message);
 };
 const stage=document.createElement('div');
 stage.className='okayu-active-battle';
 Object.assign(stage.style,{position:'fixed',width:'160px',height:'90px',left:'20px',top:'100px',zIndex:1200});
 const layer=stage.appendChild(document.createElement('div'));
 const draw=async(left,position)=>{
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=40;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';
  ctx.fillRect(position,6,25,28);
  const img=layer.appendChild(new Image());
  Object.assign(img.style,{position:'absolute',left:left+'px',top:'10px',width:'40px',height:'40px'});
  img.src=canvas.toDataURL();
  await img.decode();
  return {sprite:{sp:{okayuStatic:true},$el:[img]}};
 };
 const mask=async(style)=>{
  const image=new Image();
  image.src=style.match(/^url\("(.*)"\)$/)[1];
  await image.decode();
  const canvas=document.createElement('canvas');
  canvas.width=image.width;
  canvas.height=image.height;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(image,0,0);
  return (x,y)=>ctx.getImageData(x,y,1,1).data[3];
 };
 const oldTheme=PS.prefs.theme, sync=okayuBattleOcclusion.sync;
 const id='battle-gen8customgame-992850',send=PS.connection.send;
 try{
  document.body.append(stage);
  const foe=await draw(15,6);
  const ally=await draw(25,0);
  const front=ally.sprite.$el[0],rear=foe.sprite.$el[0];
  const demo={farSide:{active:[foe]},nearSide:{active:[ally]},scene:{$sprite:[layer],$battle:[stage]}};
  // The home layout also runs on DOM mutations. Keep the fixture active until the pixel samples finish.
  okayuBattleOcclusion.sync=()=>sync(demo);
  sync(demo);
  assert(!front.style.maskImage,'A normal-sized sprite received an occlusion mask');
  ally.sprite.sp.okayuStaticEnlarged=true;
  okayuBattleOcclusion.sync(demo);
  const edge=layer.querySelector('.okayu-occlusion-edge');
  assert(!!edge,'Intersections of opaque pixels did not produce a contour');
  const shade=await mask(front.style.maskImage),outline=await mask(edge.style.maskImage);
  assert(shade(2,20)===166&&shade(24,20)===255&&shade(2,1)===255,'Mask touched pixels outside the shared silhouette');
  assert(outline(20,20)===255&&outline(19,20)===0&&outline(21,20)===0&&outline(20,1)===0,
   'Contour was not limited to a one-pixel hidden silhouette');
  assert(Number(front.style.zIndex)>Number(rear.style.zIndex),'An enemy was drawn in front of its ally');
  PS.prefs.set('theme','okayu');okayuThemes.sync();
  const purple=getComputedStyle(edge).backgroundColor;
  PS.prefs.set('theme','baelz');okayuThemes.sync();
  const red=getComputedStyle(edge).backgroundColor;
  assert(purple==='rgb(220, 116, 244)'&&red==='rgb(255, 93, 75)'&&edge.isConnected,'Theme did not recolor the existing contour');
  rear.style.left='120px';
  okayuBattleOcclusion.sync(demo);
  assert(!front.style.maskImage&&!layer.querySelector('.okayu-occlusion-edge'),'Moving apart left a mask or contour');
  okayuBattleOcclusion.sync=sync;
  sync(null);
  stage.remove();

  PS.connection.send=()=>{};
  okayuMoemon.setPreference('moemonScope','both');
  await okayuMoemon.setPreference('moemonEnabled',true);
  await okayuMoemon.setPreference('moemonBeta',true);
  okayuBalls.setEnabled(false);
  okayuActivations.setEnabled(false);
  PS.receive('>'+id+'\n'+[
   '|init|battle','|title|Dynamax QA','|gametype|doubles','|player|p1|Test|1','|player|p2|Other|2','|gen|8',
   '|tier|[Gen 8] Custom Game','|start',
   '|switch|p1a: Feathers|Corviknight|100/100','|switch|p1b: Dragon|Charizard|100/100',
   '|switch|p2a: Beetle|Orbeetle|100/100','|switch|p2b: Hatter|Hatterene|100/100','|turn|1',
  ].join('\n'));
  PS.focusRoom(id);
  const battle=await until(()=>PS.rooms[id]?.battle,'Battle did not open');
  battle.seekTurn(Infinity);battle.play();
  const members=await until(()=>{
   const monsters=[...battle.nearSide.active,...battle.farSide.active];
   return battle.atQueueEnd&&monsters.length===4&&monsters.every(mon=>mon?.sprite?.$el?.[0]?.isConnected&&mon.sprite.sp.okayuStatic)&&monsters;
  },'The four battle sprites did not load');
  const snapshot=()=>members.map(mon=>{
   const {sprite}=mon,element=sprite.$el[0];
   const box=element.getBoundingClientRect();
   return {x:box.left+box.width/2,bottom:box.bottom,width:box.width,height:box.height,
    rank:Number(element.style.zIndex)};
  });
  const pause=()=>new Promise(resolve=>setTimeout(resolve,150));
  await pause();
  const before=snapshot();
  PS.receive('>'+id+'\n|-start|p1b: Dragon|Dynamax\n|-start|p2a: Beetle|Dynamax|Gmax');
  await until(()=>battle.atQueueEnd&&members[1].sprite.sp.okayuStaticEnlarged&&members[2].sprite.sp.okayuStaticEnlarged,
   'Both enlargement events did not render');
  await pause();
  const during=snapshot();
  const liveMasks=battle.scene.$sprite[0].querySelectorAll('.okayu-occlusion-edge').length;
  assert(liveMasks>0,'The opposing giants overlapped without a visible-silhouette mask');
  for(const index of [1,2])assert(during[index].width>before[index].width*1.5,'Dynamax / Gigantamax art was shrunk');
  PS.receive('>'+id+'\n|-end|p1b: Dragon|Dynamax\n|-end|p2a: Beetle|Dynamax');
  await until(()=>battle.atQueueEnd&&!members[1].sprite.sp.okayuStaticEnlarged&&!members[2].sprite.sp.okayuStaticEnlarged,
   'Both removal events did not render');
  await pause();
  const after=snapshot();
  assert(!battle.scene.$sprite[0].querySelector('.okayu-occlusion-edge'),'The contour remained after Dynamax');
  for(const [name,state] of [['during',during],['after',after]]){
   for(let i=0;i<4;i++)assert(near(state[i].x,before[i].x)&&near(state[i].bottom,before[i].bottom),
    'Anchor moved '+JSON.stringify({name,i,before:before[i],actual:state[i]}));
   assert(Math.min(state[0].rank,state[1].rank)>Math.max(state[2].rank,state[3].rank),'Cross-side order changed');
   assert(state.every((position,index)=>position.rank===before[index].rank),'Slot order changed');
  }
  assert(after.every(({width,height},i)=>near(width,before[i].width)&&near(height,before[i].height)),
   'Normal size did not return');
  return {theme:{okayu:purple,bae:red},maskAlpha:[166,255],outlineWidth:1,noOverlap:true,liveMasks,before,during,after};
 }finally{
  stage.remove();
  okayuBattleOcclusion.sync=sync;
  sync(null);
  PS.prefs.set('theme',oldTheme);okayuThemes.sync();
  if(PS.rooms[id])PS.removeRoom(PS.rooms[id]);
  PS.connection.send=send;
  PS.focusRoom('');
 }
})()
