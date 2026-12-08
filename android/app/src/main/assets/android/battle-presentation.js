/* Android presentation adapters: no decisions, battle state or animation timing changes. */
(()=>{
 const anchors=new WeakMap();
 const moemonAnchors=new WeakMap();
 const normalArt=new WeakMap();
 const gap=6;

 function rect(element,allowHidden=false){
  if(!element?.getClientRects().length||(!allowHidden&&getComputedStyle(element).visibility!=='visible'))return null;
  const box=element.getBoundingClientRect();
  return box.width&&box.height?box:null;
 }

 function overlaps(a,b,padding=gap){
  return a.left<b.right+padding&&a.right>b.left-padding&&a.top<b.bottom+padding&&a.bottom>b.top-padding;
 }

 function* fieldPositions(width,height,desired,field,obstacles){
  // A free rectangle can be moved toward its preferred point until it meets an obstacle edge.
  const xs=new Set([desired.left,field.left,field.right-width]);
  const ys=new Set([desired.top,field.top,field.bottom-height]);
  for(const box of obstacles){
   xs.add(box.left-width-gap);xs.add(box.right+gap);
   ys.add(box.top-height-gap);ys.add(box.bottom+gap);
  }
  const leftEdges=new Set([...xs].map(x=>Math.max(field.left,Math.min(x,field.right-width))));
  const topEdges=new Set([...ys].map(y=>Math.max(field.top,Math.min(y,field.bottom-height))));
  for(const left of leftEdges){
   for(const top of topEdges){
    const box={left,top,right:left+width,bottom:top+height};
    if(box.right<=field.right&&box.bottom<=field.bottom&&!obstacles.some(obstacle=>overlaps(box,obstacle)))yield box;
   }
  }
 }

 const distance=(box,desired)=>(box.left-desired.left)**2+(box.top-desired.top)**2;
 function placeOnField(width,height,desired,field,obstacles){
  let nearest,score=Infinity;
  for(const box of fieldPositions(width,height,desired,field,obstacles)){
   const cost=distance(box,desired);
   if(cost<score){nearest=box;score=cost;}
  }
  return nearest;
 }

 function spriteWidth(size,sprite){
  return sprite.sp?.okayuStatic?size.width:0;
 }

 function enemyCardGeometry(panel,scale,property='--okayu-moemon-enemy-x'){
  const raw=rect(panel,true);
  if(!raw)return null;
  const previousX=(parseFloat(panel.style.getPropertyValue(property))||0)*scale;
  const halfPanel=raw.width/2;
  const track=panel.shadowRoot?.querySelector('rect[data-fill]')?.previousElementSibling;
  const bar=rect(track,true);
  const offset=bar?bar.left-raw.left+bar.width/2-halfPanel:0;
  const boxAt=center=>({left:center-halfPanel-offset,right:center+halfPanel-offset,top:raw.top,bottom:raw.bottom});
  const translate=left=>(left-raw.left+previousX)/scale;
  return {raw,halfPanel,offset,boxAt,translate,center:raw.left-previousX+halfPanel+offset};
 }

 function alignPlusRivals(root,battle,geometry){
  const property='--okayu-plus-enemy-x';
  const stage=rect(root.querySelector('.innerbattle'),true);
  if(!stage)return;
  const {scale}=geometry;
  const cards=battle.farSide.active.flatMap(pokemon=>{
   const sprite=pokemon?.sprite,panel=sprite?.__phdPanel;
   if(!panel||pokemon.fainted)return [];
   const plus=!sprite.sp?.okayuStatic&&window.__phdPlacementOf?.(sprite.sp);
   if(!plus)panel.style.removeProperty(property);
   const card=enemyCardGeometry(panel,scale,property);
   if(!card)return [];
   if(!plus)return [{card,center:card.center}];
   const box=battle.scene.pos({x:sprite.x,y:sprite.y,z:sprite.z},sprite.sp);
   const hit=window.__okayuPlusHitbox?.(sprite);
   const center=stage.left+(box.left+box.width*(hit?hit.x+hit.w/2:.5))*scale;
   return [{panel,card,center}];
  }).sort((a,b)=>a.center-b.center);
  let left=0;
  for(const [index,{panel,card,center}] of cards.entries()){
   const next=cards[index+1];
   if(!panel){left=card.raw.right+gap;continue;}
   const right=next&&!next.panel?next.card.raw.left-gap:innerWidth;
   const remaining=next?.panel?next.card.raw.width+gap:0;
   const start=Math.max(left,Math.min(card.boxAt(center).left,right-remaining-card.raw.width));
   panel.style.setProperty(property,card.translate(start)+'px');
   left=start+card.raw.width+gap;
  }
 }

 function rivalPlacements(sprite,panel,size,desired,field,obstacles,scale){
  const geometry=enemyCardGeometry(panel,scale);
  if(!geometry)return [];
  const {raw,halfPanel,offset,boxAt,translate}=geometry;
  const preferred=desired.left+size.width/2;
  const min=field.left+Math.max(halfPanel+offset,size.width/2);
  const max=field.right-Math.max(halfPanel-offset,size.width/2);
  const centers=new Set([Math.max(min,Math.min(preferred,max)),min,max]);
  for(let center=Math.ceil(min);center<=max;center+=2)centers.add(center);
  const results=[];
  for(const center of centers){
   if(center<min||center>max)continue;
   const card=boxAt(center);
   if(obstacles.some(box=>overlaps(card,box,1)))continue;
   const left=center-size.width/2;
   const lane={...field,left,right:left+size.width,top:raw.bottom+gap};
   const art=placeOnField(size.width,size.height,{...desired,left},lane,obstacles);
   if(art)results.push({sprite,art,card,panel,shift:translate(card.left),cost:distance(art,desired)});
  }
  return results.sort((a,b)=>a.cost-b.cost);
 }

 function chooseRivals(options){
  if(options.length<2)return options[0]?.slice(0,1)||[];
  let best=[],cost=Infinity;
  for(const right of options[0]){
   if(right.cost>=cost)break;
   for(const left of options[1]){
    if(right.cost+left.cost>=cost)break;
    if(left.card.right+gap>right.card.left||overlaps(left.art,right.art)||
     overlaps(left.art,right.card)||overlaps(right.art,left.card))continue;
    best=[right,left];
    cost=right.cost+left.cost;
    break;
   }
  }
  return best;
 }

 function dockMechanics(root){
  if(document.documentElement.dataset.okayuMenu!=='moves')return;
  const menu=root.querySelector('.movemenu');
  const rail=menu?.querySelector('.megaevo-box');
  const moves=[...(menu?.querySelectorAll('button.movebutton')||[])].map(button=>rect(button)).filter(Boolean);
  const labels=rail?.querySelectorAll(':scope > label');
  if(!moves.length||!labels?.length)return;
  const first=moves[0],last=moves.at(-1);
  const height=last.bottom-first.top;
  const compact=innerWidth<=720&&root.hasAttribute('data-okayu-moemon-field');
  const size=Math.min(compact?23:innerWidth<=720?36:Math.max(48,Math.min(innerHeight*.07,68)),
   Math.max(28,Math.floor((height-gap*(labels.length-1))/labels.length)));
  rail.style.setProperty('--okayu-mechanic-size',size+'px');
  rail.style.setProperty('--okayu-mechanics-right',innerWidth-first.left+gap+'px');
  const top=compact?last.bottom-rail.offsetHeight:(first.top+last.bottom-rail.offsetHeight)/2;
  rail.style.setProperty('--okayu-mechanics-top',Math.max(first.top,top)+'px');
 }

 function layoutMoemon(root,room,geometry,choiceStrip,positionOnly=false){
  const battle=room.battle,scene=battle.scene;
  const previous=moemonAnchors.get(scene);
  const activeSprites=side=>side.active.filter(pokemon=>pokemon&&!pokemon.fainted).map(pokemon=>pokemon.sprite).filter(Boolean);
  const near=activeSprites(battle.nearSide);
  const far=activeSprites(battle.farSide);
  const sprites=[...near,...far];
  const members=[...battle.nearSide.active,...battle.farSide.active];
  for(const pokemon of members){
   const sprite=pokemon?.sprite;
   if(!sprite?.sp)continue;
   const dynamax=pokemon.volatiles?.dynamax;
   if(!dynamax&&!sprite.sp.okayuStaticEnlarged)normalArt.set(sprite,sprite.sp);
   else if(!normalArt.has(sprite)&&dynamax){
    // A replay can first render a slot after it has already grown.
    const undynamaxed=Object.create(pokemon);
    undynamaxed.volatiles={...pokemon.volatiles};
    delete undynamaxed.volatiles.dynamax;
    normalArt.set(sprite,Dex.getSpriteData(undynamaxed,sprite.isFrontSprite,{gen:scene.gen,mod:scene.mod}));
   }
  }
  const hasMoemon=sprites.some(sprite=>sprite.sp?.okayuStatic);
  root.toggleAttribute('data-okayu-moemon-field',hasMoemon);
  dockMechanics(root);
  const row=root.querySelector('.phd-row.player');
  if(!hasMoemon){
   choiceStrip?.removeAttribute('data-okayu-moemon-compact');
   if(previous){moemonAnchors.delete(scene);scene.rebuildTooltips?.();}
   return;
  }
  const stageNode=root.querySelector('.innerbattle');
  const stage=rect(stageNode,true);
  if(!stage)return;
  const scale=geometry.scale;
  const height=parseFloat(document.documentElement.style.getPropertyValue('--okayu-view-height'))||innerHeight;
  const actionWidth=parseFloat(getComputedStyle(stageNode,'::before').width)||0;
  const enemyHud=rect(root.querySelector('.phd-row.enemy'),true);
  const actionLane={left:innerWidth-actionWidth,right:innerWidth,
   top:Math.max((enemyHud?.bottom||0)+2,height-(innerWidth>=1000?500:330)),bottom:height};
  const railWidth=parseFloat(getComputedStyle(stageNode,'::after').width)||0;
  const railLane={left:innerWidth-railWidth,right:innerWidth,top:height-166,bottom:height};
  const hud=rect(row,true);
  // Bring the singles matchup inward while preserving the HUD's vertical lanes.
  const singlesInset=battle.gameType==='singles'?Math.min(96,innerWidth*.08):0;
  const units=sprite=>{
   const art=normalArt.get(sprite)||sprite.sp;
   const box=scene.pos({x:sprite.x,y:sprite.y,z:sprite.z},art);
   return {width:box.width*scale,height:box.height*scale};
  };
  const allies=near.flatMap(sprite=>{
   const panel=sprite.__phdPanel;
   const displayed=rect(panel,true);
   if(!displayed)return [];
   const x=(parseFloat(panel.style.getPropertyValue('--okayu-moemon-card-x'))||0)*scale;
   const width=displayed.width;
   const card={left:displayed.left-x,top:displayed.top,bottom:displayed.bottom,width};
   return [{sprite,panel,card,size:units(sprite)}];
  }).sort((a,b)=>a.card.left-b.card.left);
  const laneRight=(top,bottom)=>actionLane.top<bottom+gap&&actionLane.bottom>top-gap?
   actionLane.left-gap:innerWidth-gap;
  if(allies.length){
   const right=laneRight(hud?.top??height,hud?.bottom??height);
   const naturalWidth=allies.reduce((total,{card})=>total+card.width,0);
   const laneGap=Math.min(gap,Math.max(0,(right-gap-naturalWidth)/Math.max(1,allies.length-1)));
   let left=0;
   for(const [index,{sprite,panel,card,size}] of allies.entries()){
    const minimum=Math.max(0,(spriteWidth(size,sprite)-card.width)/2);
    const remaining=allies.slice(index+1).reduce((total,ally)=>total+ally.card.width+laneGap,0);
    const preferred=card.left+(sprite.sp?.okayuStatic?singlesInset:0);
    const start=Math.max(left,minimum,Math.min(preferred,right-remaining-card.width));
    const offset=(start-card.left)/scale+'px';
    if(panel.style.getPropertyValue('--okayu-moemon-card-x')!==offset)panel.style.setProperty('--okayu-moemon-card-x',offset);
    left=start+card.width+laneGap;
   }
  }
  const enemyPanels=new Set(far.filter(sprite=>sprite.sp?.okayuStatic).map(sprite=>sprite.__phdPanel).filter(Boolean));
  const obstacles=[
   actionLane,...(railWidth?[railLane]:[]),rect(root.querySelector('.phd-team.enemy'),true),
   ...sprites.map(sprite=>sprite.__phdPanel||sprite.$statbar?.[0])
    .filter(panel=>!enemyPanels.has(panel)).map(panel=>rect(panel,true)),
   ...sprites.filter(sprite=>sprite.sp&&!sprite.sp.okayuStatic).map(sprite=>{
    const {left,top,width,height}=scene.pos({x:sprite.x,y:sprite.y,z:sprite.z},normalArt.get(sprite)||sprite.sp);
    return {left:stage.left+left*scale,top:stage.top+top*scale,
     right:stage.left+(left+width)*scale,bottom:stage.top+(top+height)*scale};
   }),
  ].filter(Boolean);
  const next=new Map();
  const mark=(sprite,box)=>{
   const anchor={cx:(box.left+(box.right-box.left)/2-stage.left)/scale,
   bottom:(box.bottom-stage.top)/scale,x:sprite.x,y:sprite.y,z:sprite.z};
   next.set(sprite.sp,anchor);
   next.set(sprite,anchor);
  };
  for(const sprite of near){
   if(!sprite.sp?.okayuStatic)continue;
   const card=rect(sprite.__phdPanel||sprite.$statbar?.[0],true);
   if(!card)continue;
   const size=units(sprite);
   const cx=(card.left+card.right)/2;
   const half=size.width/2;
   const box={left:cx-half,right:cx+half,top:card.top-size.height,bottom:card.top};
   mark(sprite,box);
   obstacles.push(box);
  }
  const field={left:gap,top:gap,right:innerWidth-gap,bottom:Math.min(height-gap,hud?.top||height-gap)};
  const rivals=far.flatMap(sprite=>{
   if(!sprite.sp?.okayuStatic)return [];
   const size=units(sprite);
   const card=sprite.__phdPanel&&enemyCardGeometry(sprite.__phdPanel,scale);
   const slot=battle.farSide.active.findIndex(p=>p?.sprite===sprite);
   const center=battle.gameType==='doubles'?innerWidth*(slot===0?.62:.34):(card?.center??innerWidth*.6)-singlesInset;
   const desired={left:center-size.width/2,
    top:card?card.raw.bottom+gap:height*.24};
   return [{sprite,size,desired}];
  });
  const rivalLayout=chooseRivals(rivals.map(({sprite,size,desired})=>
   rivalPlacements(sprite,sprite.__phdPanel,size,desired,field,obstacles,scale)));
  if(rivalLayout.length){
   for(const {sprite,art,panel,shift} of rivalLayout){
    panel.style.setProperty('--okayu-moemon-enemy-x',shift+'px');
    mark(sprite,art);
   }
  }else{
   // Reserve the original cards while placing the artwork. Then align both
   // cards to those positions if they fit without obscuring any controls.
   const occupied=[...obstacles];
   for(const panel of enemyPanels){
    panel.style.removeProperty('--okayu-moemon-enemy-x');
    const box=rect(panel,true);
    if(box)occupied.push(box);
   }
   const fallback=[];
   for(const {sprite,size,desired} of rivals){
    const box=placeOnField(size.width,size.height,desired,field,occupied);
    if(!box)continue;
    occupied.push(box);
    mark(sprite,box);
    const panel=sprite.__phdPanel,geometry=enemyCardGeometry(panel,scale);
    if(!geometry)continue;
    const card=geometry.boxAt((box.left+box.right)/2);
    fallback.push({panel,card,box,shift:geometry.translate(card.left)});
   }
   const blocked=[...obstacles,...fallback.map(({box})=>box)];
   if(fallback.length===rivals.length&&fallback.every(({card},index)=>
    card.left>=field.left&&card.right<=field.right&&
    ![...blocked,...fallback.slice(index+1).map(entry=>entry.card)].some(box=>overlaps(card,box,1)))){
    for(const {panel,shift} of fallback)panel.style.setProperty('--okayu-moemon-enemy-x',shift+'px');
   }
  }
  if(choiceStrip&&!choiceStrip.hidden){
   choiceStrip.dataset.okayuMoemonCompact='';
   const partyRight=rect(root.querySelector('.phd-team.player'))?.right||0;
   const width=Math.min(Math.max(396,innerWidth*.46),innerWidth-partyRight-2*gap);
   if(width>0){
    choiceStrip.style.left=innerWidth-width-gap+'px';
    choiceStrip.style.width=width+'px';
    choiceStrip.style.bottom='2px';
   }
  }
  moemonAnchors.set(scene,next);
  if(positionOnly||!battle.atQueueEnd)return;
  // Sprites added by Showdown+ after an asset load can arrive with the native position.
  for(const sprite of sprites){
   if(!next.has(sprite.sp)||!sprite.$el?.length||sprite.$el.is(':animated'))continue;
   const {left,top,width,height}=scene.pos({x:sprite.x,y:sprite.y,z:sprite.z},sprite.sp);
   const bounds={left,top,width,height};
   sprite.$el.css(bounds);
   const side=near.includes(sprite)?near:far;
   const slot=(side===near?battle.nearSide:battle.farSide).active.findIndex(p=>p?.sprite===sprite);
   const prefix=side===near?'p1':'p2';
   const tip=scene.$tooltips?.[0]?.querySelector('[data-id="'+prefix+'abc'[slot]+'"]');
   if(tip)for(const key of ['left','top','width','height'])tip.style[key]=bounds[key]+'px';
  }
 }

 window.okayuBattlePerspective={
  prepareSprite(sprite){
   const scene=sprite.scene,battle=scene?.battle;
   if(!battle||battle.gameType!=='doubles')return;
   const root=document.getElementById('room-'+battle.id);
   if(!root?.classList.contains('okayu-active-battle'))return;
   const side=sprite.isFrontSprite?battle.farSide:battle.nearSide;
   const pokemon=side.active.find(p=>p?.sprite===sprite);
   if(!pokemon||!window.__okayuPrepareHealthPanel)return;
   if(sprite.__phdPanel?.__phdSprite!==sprite)window.__okayuPrepareHealthPanel(sprite,pokemon);
   const stage=rect(root.querySelector('.innerbattle'),true);
   if(!stage)return;
   const scale=parseFloat(document.documentElement.style.getPropertyValue('--okayu-scale'));
   if(!scale)return;
   const geometry={left:stage.left,top:stage.top,scale};
   root.dataset.okayuDoubles='true';
   alignPlusRivals(root,battle,geometry);
   layoutMoemon(root,{battle},geometry,null,true);
   updateAllyAnchors(root,battle,geometry);
  },
  plusDock(scene,sp){return anchors.get(scene)?.get(sp);},
  anchor(scene,sp,original){if(scene.battle?.gameType!=='doubles'||sp.__phdFront!==false)return original;const a=anchors.get(scene)?.get(sp);return a?{...original,...a}:original;},
  moemonPosition(scene,loc,sp,css,nativePos){
   const positions=sp?.okayuStatic&&moemonAnchors.get(scene);
   if(!positions)return null;
   let anchor=positions.get(sp);
   if(!anchor){
    // Transformations replace the SpriteData object before the next layout pass.
    const member=[...scene.battle.nearSide.active,...scene.battle.farSide.active]
     .find(pokemon=>pokemon?.sprite?.sp===sp);
    anchor=positions.get(member?.sprite);
   }
   if(!anchor)return null;
   const rest=nativePos.call(scene,{x:anchor.x,y:anchor.y,z:anchor.z},sp);
   const {width,height}=css;
   const dx=css.left+css.width/2-rest.left-rest.width/2;
   const dy=css.top+css.height/2-rest.top-rest.height/2;
   return {...css,width,height,left:anchor.cx+dx-width/2,
    top:anchor.bottom+dy-(height+rest.height)/2};
  },
  refresh(root,room,geometry,choiceStrip){
   root.dataset.okayuDoubles=String(room.battle.gameType==='doubles');
   alignPlusRivals(root,room.battle,geometry);
   layoutMoemon(root,room,geometry,choiceStrip);
   window.okayuBattleOcclusion?.sync(room.battle);
   // Place active status chips against the measured HP cards, not desktop offsets.
   if(innerWidth>=1000){const layer=root.querySelector('.phd-layer');if(layer){const frame=layer.getBoundingClientRect(),active=new Set();for(const side of [room.battle.nearSide,room.battle.farSide])for(const pokemon of side.active||[]){const sprite=pokemon?.sprite,card=sprite?.__phdPanel,chip=sprite?.__phdChips;if(!card||!chip)continue;active.add(chip);if(!chip.hasAttribute('data-okayu-active-hud'))chip.setAttribute('data-okayu-active-hud','');const box=card.getBoundingClientRect(),left=(box.left+box.width/2-frame.left)/geometry.scale-chip.offsetWidth/2,top=side===room.battle.farSide?(box.bottom-frame.top+6)/geometry.scale:(box.top-frame.top-6)/geometry.scale-chip.offsetHeight;for(const [key,value] of [['--okayu-chip-left',left+'px'],['--okayu-chip-top',top+'px']])if(chip.style.getPropertyValue(key)!==value)chip.style.setProperty(key,value);}for(const chip of root.querySelectorAll('.phd-chips[data-okayu-active-hud]'))if(!active.has(chip))chip.removeAttribute('data-okayu-active-hud');}}
   if(room.battle.gameType!=='doubles')return;
   const scene=room.battle.scene;
   updateAllyAnchors(root,room.battle,geometry);
   if(scene.__okayuPerspectiveDirty&&room.battle.atQueueEnd){scene.__okayuPerspectiveDirty=false;for(const p of room.battle.nearSide.active||[])p?.sprite?.animReset();scene.rebuildTooltips?.();}
  }
 };
 function updateAllyAnchors(root,battle,geometry){
  const scene=battle.scene,old=anchors.get(scene),next=new Map();
  for(const panel of root.querySelectorAll('.phd-row.player pokemon-hp')){
   const sprite=panel.__phdSprite,box=rect(panel,true);
   if(!sprite?.sp||!box)continue;
   const anchor={cx:Math.max(50,(box.left+box.width/2-geometry.left)/geometry.scale),
    bottom:(box.top-geometry.top)/geometry.scale-8};
   next.set(sprite.sp,anchor);
   const previous=old?.get(sprite.sp);
   if(!previous||Math.abs(previous.cx-anchor.cx)>.5||Math.abs(previous.bottom-anchor.bottom)>.5)scene.__okayuPerspectiveDirty=true;
  }
  anchors.set(scene,next);
 }
 // Translate at display time, including banners queued before a language change.
 customElements.whenDefined('pokemon-ability-panel').then(()=>{
  const proto=customElements.get('pokemon-ability-panel').prototype;if(proto.__okayuLocalized)return;proto.__okayuLocalized=true;
  const translate=value=>{const raw=String(value||''),ability=window.Dex?.abilities.get(raw);return ability?.exists&&window.TL?TL(ability):raw;};
  const show=proto.show;proto.show=function(data={}){if(!this.shadowRoot.querySelector('[data-okayu-tablet-banner]')){const style=document.createElement('style');style.dataset.okayuTabletBanner='';style.textContent='@media(min-width:1000px){.panel{width:36%;height:16%}span{font-size:clamp(calc(24px / var(--okayu-scale)),10cqw,calc(40px / var(--okayu-scale)))}}';this.shadowRoot.append(style);}const result=show.call(this,{...data,ability:translate(data.ability)});const panel=this.panel(data.side||'left');panel.querySelector('.text').children[0].textContent=String(data.name||'');return result;};
  const change=proto.change;proto.change=function(side,ability){return change.call(this,side,translate(ability));};
 });
})();
