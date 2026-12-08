(() => {
 'use strict';
 const html=document.documentElement;
 const tr=(en,es)=>window.okayuRoomSurfaces.phrase(en,es);
 const make=(tag,cls='',text='')=>Object.assign(document.createElement(tag),{className:cls,textContent:text});
 const icon=(name)=>window.okayuMenuIcon(name);
 let current,layer,replay,toggle,openSides=new Set(),hidden=false,showing=false,finished=false;
 const snapshots=new Map();
 addEventListener('okayu:locale',()=>{snapshots.clear();if(current){syncInspect();syncReplay();}});
 const focused=()=>window.PS?.room===current||window.PS?.panel===current||window.PS?.leftPanel===current;

 function action(label,glyph,fn) {
  const control=make('button','okayu-battle-extra-button');
  control.type='button';control.title=label;control.setAttribute('aria-label',label);
  control.append(icon(glyph));control.onclick=fn;
  return control;
 }
 function pill(card,label,value,glyph) {
  if(!value)return;
  const row=make('div','okayu-inspect-pill');
  if(glyph)row.append(glyph);
  if(label)row.append(make('span','okayu-inspect-label',label));
  row.append(make('strong','',value));card.append(row);
 }
 function sprite(style,cls) {
  const span=make('span',cls);
  span.setAttribute('aria-hidden','true');
  span.style.cssText=style.replace(/(?:https?:)?\/\/[^/]+\/sprites\//g,'/sprites/');
  return span;
 }
 function elementTypes(pokemon,server,card) {
  const row=make('div','okayu-inspect-types');
  const [types,added]=pokemon.getTypes(server);
  for(const type of [...types,...(added?[added]:[])]){
   const chip=make('span','okayu-inspect-pill type-'+type);
   const path=window.okayuMoveEffectiveness?.iconPath(type);
   if(path){const image=make('img');image.alt='';image.src=path;chip.append(image);}
   chip.append(TL(current.battle.dex.types.get(type)));row.append(chip);
  }
  card.append(row);
 }
 function serverInfo(side,index) {
  const battle=current.battle;
  if(!current.side)return null;
  if(side===battle.mySide)return battle.myPokemon?.[index];
  if(side===battle.mySide?.ally)return battle.myAllyPokemon?.[index];
  return null;
 }
 function pokemonCard(pokemon,server){
  const dex=current.battle.dex;
  const card=make('article','okayu-inspect-card');
  const heading=make('header','okayu-inspect-heading');
  heading.append(sprite(Dex.getPokemonIcon(pokemon),'okayu-inspect-sprite'),
   make('h3','',pokemon.name||pokemon.speciesForme),
   make('small','',tr('Lv.','Nv.')+' '+(pokemon.level||100)));
  card.append(heading);
  elementTypes(pokemon,server,card);
  const hp=server?.maxhp?server.hp+' / '+server.maxhp:pokemon.getHPText();
  pill(card,tr('HP','PS'),hp,icon('heart'));
  const ability=dex.abilities.get(server?.ability||pokemon.ability||server?.baseAbility||'');
  if(ability.exists)pill(card,tr('Ability','Habilidad'),TL(ability),icon('ability'));
  const item=dex.items.get(server?.item||pokemon.item||'');
  if(item.exists)pill(card,tr('Item','Objeto'),TL(item),sprite(Dex.getItemIcon(item),'okayu-inspect-item'));
  if(pokemon.status)pill(card,tr('Status','Estado'),tr(
   {brn:'Burn',par:'Paralysis',slp:'Sleep',frz:'Freeze',psn:'Poison',tox:'Bad poison'}[pokemon.status]||pokemon.status,
   {brn:'Quemadura',par:'Parálisis',slp:'Sueño',frz:'Congelación',psn:'Envenenamiento',tox:'Envenenamiento grave'}[pokemon.status]||pokemon.status
  ),icon('details'));
  for(const [stat,amount] of Object.entries(pokemon.boosts))if(amount){
   const label=({atk:tr('Attack','Ataque'),def:tr('Defense','Defensa'),spa:tr('Sp. Atk','At. Esp.'),
    spd:tr('Sp. Def','Def. Esp.'),spe:tr('Speed','Velocidad'),accuracy:tr('Accuracy','Precisión'),
    evasion:tr('Evasion','Evasión')})[stat];
   if(label)pill(card,label,(amount>0?'+':'')+amount);
  }
  const moves=server?.moves||pokemon.moveTrack.map(move=>move[0].replace(/^\*/,''));
  if(moves.length){
   const list=make('div','okayu-inspect-moves');
   for(const id of moves){
    const move=dex.moves.get(id);
    if(move.exists)pill(list,'',TL(move));
   }
   card.append(list);
  }
  return card;
 }
 function sideFor(key) {
  const battle=current.battle;
  const ally=current.side?battle.mySide:battle.nearSide;
  return key==='ally'?ally:ally.foe;
 }
 function showSide(key) {
  const side=sideFor(key);if(!side)return;
  const pokemon=side.active.map((member,index)=>[member,serverInfo(side,index)]).filter(([member])=>member);
  const snapshot=JSON.stringify([window.okayuI18n.language(),side.name,pokemon.map(([p,s])=>[
   p.name,p.speciesForme,p.level,p.hp,p.maxhp,p.status,p.getTypes(s),p.boosts,p.ability,p.item,p.moveTrack,s?.hp,s?.item,s?.ability,s?.baseAbility,s?.moves
  ])]);
  if(snapshots.get(key)===snapshot)return;
  snapshots.set(key,snapshot);
  const sheet=layer.querySelector('[data-inspect-side="'+key+'"]');
  const title=key==='ally'?tr('Your Pokémon','Tus Pokémon'):tr('Opponent Pokémon','Pokémon rivales');
  const heading=make('header','okayu-inspect-title');
  const close=action(tr('Close','Cerrar'),'back',()=>inspect(key));
  heading.append(make('h2','',title),close);
  const list=make('div','okayu-inspect-cards');
  for(const [member,server] of pokemon)list.append(pokemonCard(member,server));
  if(!pokemon.length)list.append(make('p','',tr('No active Pokémon','No hay Pokémon activos')));
  sheet.setAttribute('aria-label',title);
  sheet.replaceChildren(heading,list);
 }
 function inspect(key) {
  if(!focused())return false;
  if(openSides.has(key)){openSides.delete(key);snapshots.delete(key);}
  else openSides.add(key);
  syncInspect();
  return true;
 }
 function syncInspect() {
  if(!layer)return;
  for(const sheet of layer.children){
   const visible=openSides.has(sheet.dataset.inspectSide);
   sheet.hidden=!visible;
   if(visible)showSide(sheet.dataset.inspectSide);
  }
 }
 function closeInspect() {
  if(!openSides.size)return false;
  openSides.clear();snapshots.clear();syncInspect();return true;
 }

 const commands=[
  ['/ffto 0','first','First turn','Inicio'],
  ['/ffto -1','previous','Previous turn','Anterior'],
  ['/play','play','Play','Reproducir'],
  ['/ffto +1','next','Next turn','Siguiente'],
  ['/ffto end','last','Last turn','Final'],
  ['/switchsides','swap','Switch viewpoint','Cambiar lado'],
  ['/ffto','search','Go to turn','Ir al turno'],
 ];
 function syncReplay() {
  if(!replay)return;
  const battle=current?.battle;
  if(battle?.ended)finished=true;
  const playerId=window.PS?.user?.userid;
  const participant=!!current?.side||window.okayuOffline?.active(current?.id)||
   (!!playerId&&battle?.sides.some(side=>side?.id===playerId));
  const spectating=!!battle&&(battle.isReplay||(!participant&&battle.turn>=0));
  showing=finished||spectating;
  replay.toggleAttribute('data-replay-player',!!current?.side);
  toggle.hidden=!showing;
  replay.hidden=!showing||hidden;
  toggle.setAttribute('aria-expanded',String(showing&&!hidden));
  const label=hidden?tr('Show replay controls','Mostrar reproducción'):tr('Hide replay controls','Ocultar reproducción');
  toggle.title=label;toggle.setAttribute('aria-label',label);
  const caption=toggle.querySelector('.okayu-replay-toggle-label');
  if(caption.textContent!==label)caption.textContent=label;
  if(!showing)return;
  for(const button of replay.querySelectorAll('button')){
   const cmd=button.dataset.replayCommand;
   button.hidden=!!battle.hardcoreMode&&cmd.startsWith('/ffto');
   button.disabled=cmd.startsWith('/ffto')&&((cmd==='/ffto 0'||cmd==='/ffto -1')?!battle.started:
    (cmd==='/ffto +1'||cmd==='/ffto end')?battle.atQueueEnd:false);
   if(cmd==='/play'){
    const playing=!battle.paused&&!battle.ended&&!battle.atQueueEnd;
    const label=playing?tr('Pause','Pausar'):tr('Play','Reproducir');
    if(button.title!==label){
     button.title=label;button.setAttribute('aria-label',label);
     button.replaceChildren(icon(playing?'pause':'play'),make('span','',label));
    }
   }
  }
 }
 function toggleReplay() {
  if(!showing)return false;
  hidden=!hidden;
  syncReplay();
  return true;
 }
 function mount() {
  layer=make('div');layer.id='okayu-pokemon-inspect';
  for(const key of ['ally','opponent']){
   const panel=make('section','okayu-inspect-sheet');panel.dataset.inspectSide=key;panel.hidden=true;layer.append(panel);
  }
  replay=make('nav');replay.id='okayu-replay-dock';replay.setAttribute('aria-label',tr('Replay controls','Controles de reproducción'));
  for(const [cmd,glyph,en,es] of commands){
   const label=tr(en,es);
   const button=action(label,glyph,event=>{
    const battle=current?.battle;if(!battle)return;
    const command=cmd==='/play'&&!battle.paused&&!battle.ended&&!battle.atQueueEnd?'/pause':cmd;
    current.send(command,event.currentTarget);
    syncReplay();
   });
   button.append(make('span','',label));button.dataset.replayCommand=cmd;replay.append(button);
  }
  toggle=action('', 'play',toggleReplay);toggle.id='okayu-replay-toggle';toggle.setAttribute('aria-controls',replay.id);
  toggle.append(make('span','okayu-replay-toggle-label'));
  replay.hidden=toggle.hidden=true;
  document.body.append(layer,replay,toggle);
  document.addEventListener('click',event=>{
   const trigger=event.target.closest?.('.okayu-active-battle .battle [data-tooltip^="activepokemon|"]');
   if(!trigger||!focused())return;
   const [,index]=trigger.dataset.tooltip.split('|');
   const battle=current.battle;
   const side=battle.sides[Number(index)^Number(!!battle.viewpointSwitched)];
   if(!side)return;
   event.preventDefault();event.stopImmediatePropagation();
   window.BattleTooltips?.hideTooltip();
   inspect(side===sideFor('ally')?'ally':'opponent');
  },true);
 }
 window.okayuBattleExtras={
  sync(room){
   if(!layer)mount();
   if(current!==room){current=room;hidden=showing=finished=false;closeInspect();}
   syncReplay();syncInspect();
   html.toggleAttribute('data-okayu-replay-available',showing);
  },
  inspect,closeInspect,toggleReplay,
 };
})();
