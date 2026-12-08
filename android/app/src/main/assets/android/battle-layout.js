(()=>{
 if(window.okayuAndroid)return;
 let menu="main",requestSeen=null,choiceIndex=0,menuNode,backNode,utilityBack,utilityHeader,utilityFooter,utilityTitle,calcLinks,roomSubscription;
 let active=null,panel=null,queued=false,bar,custom,timerTick=0,patched=false,stableHeight=innerHeight,stableWidth=innerWidth;
 let choiceStrip,choiceText,choiceBack,lastPrompt,canUndoChoice=false;
 const html=document.documentElement;
 const text=id=>window.okayuI18n.t(id);
 const dynamaxRestricted=new Set(['zacian','zaciancrowned','zamazenta','zamazentacrowned','eternatus','eternatuseternamax']);
 function close(nativeClose=true){const calc=panel==='calc';panel=null;if(utilityHeader){utilityHeader.hidden=true;utilityFooter.hidden=true;utilityBack.hidden=true;}if(calc&&nativeClose){const root=document.getElementById('room-'+active),host=document.querySelector('[data-okayu-calc-host]');(root?.querySelector('[data-pro-calc="overlay-close"]')||host?.querySelector('[data-pro-calc="overlay-close"]'))?.click();}bar?.removeAttribute("data-attention");schedule();delete html.dataset.okayuPanel;custom?.remove();custom=null;}
 function open(name){if(panel===name){close();return;}close();panel=name;html.dataset.okayuPanel=name;if(name!=='options')showUtilityHeader(name);
  if(name==='calc'){const room=PS.rooms[active];if(!room)return;const root=document.getElementById('room-'+active);const calcId=room.battle?.calcdexRoomId,calcRoot=calcId&&document.getElementById('room-'+calcId);const existing=root?.querySelector('[data-showdex-module="calcdex"]')||calcRoot?.querySelector('[data-showdex-module="calcdex"]');if(window.__showdownProCalcdex)window.__showdownProCalcdex.open(active);else if(!existing||getComputedStyle(existing.parentElement).display==='none')root?.querySelector('button[name="toggleCalcdexOverlay"]')?.click();schedule();return;}
  if(name==='log')return;
  custom=document.createElement('section');custom.id='okayu-panel';custom.className='okayu-paper-surface';custom.setAttribute('role','dialog');custom.setAttribute('aria-label',name);custom.dataset.page=name;
  if(name==='options'&&window.okayuAndroidOptions){okayuAndroidOptions.mount(custom,close);document.body.append(custom);return;}
  const add=(label,action)=>{const b=document.createElement('button');b.textContent=label;b.onclick=event=>{event.preventDefault();event.stopPropagation();action(event);};custom.append(b);};
  if(name==='rooms')for(const room of Object.values(PS.rooms)){if(room.id)add((room.notifications?.length?'● ':'')+(room.title||room.id),()=>{PS.focusRoom(room.id);close();schedule();});}
  else if(name==='credits'){const host=custom,pre=document.createElement('pre');pre.style.whiteSpace='pre-wrap';pre.style.fontFamily='inherit';host.append(pre);Promise.all(['/notices/FAN_PROJECT_NOTICE.md','/notices/THIRD_PARTY_NOTICES.md'].map(url=>fetch(url).then(r=>{if(!r.ok)throw Error('Notice missing');return r.text();}))).then(parts=>{pre.textContent=parts.join('\n\n');}).catch(()=>{pre.textContent=text('Local credits could not be loaded.');});}
  else if(name==='hub'){add(text('Teams'),()=>{PS.join('teambuilder');close();});add(text('Battles'),()=>{PS.join('battles');close();});add(text('Home'),()=>{PS.focusRoom('');close();schedule();});}
  else {add(text('Preferences'),()=>{PS.join('options');close();});add(text('Updates'),()=>window.open('https://github.com/kurialighieri-stack/pokemon-showdown-okayu-update/releases'));add(text('Credits and licenses'),async()=>{const text=await fetch('/notices/THIRD_PARTY_NOTICES.md').then(r=>r.text());const pre=document.createElement('pre');pre.style.whiteSpace='pre-wrap';pre.textContent=text;custom?.append(pre);});add(text('Battle messages'),()=>window.__showdownProBattleMessages?.setHidden(!window.__showdownProBattleMessages.hidden));add(text('Bars and banners'),()=>{const api=window.__okayuShowdownPlusPanels;api?.setPanelTheme(api.panelTheme==='light'?'dark':'light');});}
  document.body.append(custom);
 }
 function schedule(){if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;sync();});}}
 function updateTimer(){if(!active||!bar)return;const room=PS.rooms[active],root=document.getElementById('room-'+active),button=bar.querySelector('[data-okayu-timer]');if(!room||!button)return;const local=!!window.okayuOffline?.active(active);button.hidden=local;if(local)return;const running=!!room.battle.kickingInactive,native=root?.querySelector('[data-href="battletimer"]');let text='—';if(running){const remaining=room.battle.kickingInactive;text=typeof remaining==='number'?Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0'):'ON';const raw=native?.textContent.trim().split('|')[0].trim();if(raw&&/\d/.test(raw))text=raw;}const label=button.querySelector('span');if(label.textContent!==text)label.textContent=text;button.setAttribute('aria-pressed',String(running));button.disabled=!room.side||room.battle.ended;button.setAttribute('aria-label',(running?'Detener':'Activar')+' temporizador'+(running?': '+text:''));button.title=button.getAttribute('aria-label');}
 function sync(){if(!window.PS?.rooms)return;html.toggleAttribute('data-okayu-modal',!!PS.popups.length);window.okayuMoveEffectiveness?.install();window.okayuBackgrounds?.install();
  if(!patched&&window.BattlePanel?.prototype){
   const proto=BattlePanel.prototype,renderUIText=proto.renderUIText;
   proto.chooseLayout=function(){return {layout:'side-by-side',battleHeight:360,battleWidth:640,overlayControls:false};};
   proto.renderUIText=function(id,values){
    if((id==='moveTarget'||id==='willUseMove')&&values?.MOVE){
     const dex=this.props.room.battle.dex;
     const move=dex.moves.get(values.MOVE);
     const zMove=!move.exists&&values.MOVE.startsWith('Z-')&&dex.moves.get(values.MOVE.slice(2));
     if(move.exists||zMove?.exists)values={...values,MOVE:move.exists?TL(move):'Z-'+TL(zMove)};
    }
    return renderUIText.call(this,id,values);
   };
   patched=true;
  }
  const selected=[PS.room,PS.panel,PS.leftPanel].map(r=>r?.id).find(id=>id?.startsWith('battle-'));
  const next=selected&&PS.rooms[selected]?.battle?selected:null;
  if(next!==active){document.querySelector('.okayu-active-battle')?.classList.remove('okayu-active-battle');window.okayuNarration?.clear();roomSubscription?.unsubscribe();active=next;roomSubscription=active?PS.rooms[active]?.subscribe(schedule):null;menu="main";requestSeen=null;close();}
  window.okayuActivations?.focus(active);
  html.classList.toggle('okayu-battle',!!active);bar.hidden=!active;
  if(!active){delete html.dataset.okayuLeads;window.okayuBattleExtras?.sync(null);clearInterval(timerTick);timerTick=0;delete html.dataset.okayuViewing;window.okayuTeamPanel?.clear();menuNode.hidden=true;backNode.hidden=true;syncChoiceStrip();window.okayuMoemon?.sync(null);window.okayuBattleOcclusion?.sync(null);return;}const root=document.getElementById('room-'+active);root?.classList.add('okayu-active-battle');document.querySelector('[data-okayu-calc-host]')?.removeAttribute('data-okayu-calc-host');const calcId=PS.rooms[active]?.battle?.calcdexRoomId;if(calcId)document.getElementById('room-'+calcId)?.setAttribute('data-okayu-calc-host','true');

  const editing=document.activeElement?.matches('textarea,input,[contenteditable=true]');if(!editing||innerWidth!==stableWidth){stableHeight=innerHeight;stableWidth=innerWidth;}const r=okayuAndroidLayout(innerWidth,editing?Math.max(stableHeight,innerHeight):innerHeight,0);for(const [key,value] of Object.entries({'--okayu-actions':r.actions+'px','--okayu-battle-width':r.battleWidth+'px','--okayu-battle-top':r.top+'px','--okayu-scale':r.scale,'--okayu-stage-left':r.left+'px','--okayu-stage-height':r.battleHeight+'px','--okayu-view-width':innerWidth+'px','--okayu-view-height':(editing?Math.max(stableHeight,innerHeight):innerHeight)+'px'}))if(html.style.getPropertyValue(key)!==String(value))html.style.setProperty(key,value);
  window.__showdownProBattleMessages?.attach(root);window.__okayuShowdownPlusPanels?.attach(root);
  const room=PS.rooms[active],request=room.request;
  window.okayuBattleExtras?.sync(room);
  window.okayuMoemon?.sync(room);
  const logLabel=menuNode.querySelector('button:nth-child(4) span');
  const logTitle=window.okayuOffline?.active(active)?phrase('Battle log','Registro'):'Chat';
  if(logLabel.textContent!==logTitle)logLabel.textContent=logTitle;
  html.dataset.okayuViewing=String(!room.side||(!room.battle.ended&&!!root.querySelector('[data-cmd="/ffto -1"]')));if(!timerTick)timerTick=setInterval(updateTimer,1000);updateTimer();window.okayuBackgrounds?.apply(room.battle.scene);
  // Preact reuses native buttons across menus. Remove presentation belonging to
  // the previous role before styling the current one; never change commands.
  for(const button of root.querySelectorAll('.battle-controls button')){
   if(!button.dataset.cmd?.startsWith('/switch ')){
    if(button.hasAttribute('data-okayu-team-state')){delete button.dataset.okayuTeamState;button.removeAttribute('aria-description');button.removeAttribute('aria-pressed');}
    button.classList.remove('okayu-team-selected');button.querySelector('.okayu-team-health')?.remove();
   }
   if(!button.dataset.cmd?.startsWith('/target '))delete button.dataset.okayuOwner;
  }
  if(request!==requestSeen){requestSeen=request;menu='main';if(panel)bar.dataset.attention='true';}
  for(const card of root.querySelectorAll('.switchmenu [data-cmd^="/switch "]')){const index=Number(card.dataset.cmd.split(' ')[1])-1,pokemon=request?.side?.pokemon?.[index];if(!pokemon)continue;const state=pokemon.fainted?'fainted':pokemon.active?'active':'bench';if(card.dataset.okayuTeamState!==state){card.dataset.okayuTeamState=state;card.setAttribute('aria-description',state==='fainted'?text('Fainted Pokémon'):state==='active'?text('Active Pokémon'):'');}}
  const index=room.choices?.index()??0;
  if(room.battle.gameType==='doubles'&&index!==choiceIndex)menu='main';
  choiceIndex=index;
  let phase=menu;
  if(!room.side)phase='spectator';else if(room.battle.ended)phase='ended';
  else if(!room.battle.atQueueEnd&&!room.battle.paused)phase='animation';
  else if(!request||request.requestType==='wait'||room.choices?.isDone())phase='wait';
  else if(request.requestType==='switch'||request.forceSwitch)phase='forced';
  else if(request.requestType==='team')phase='team';
  else if(room.choices?.current?.move)phase='target';
  if(['moves','pokemon','target','forced','team'].includes(phase))window.okayuNarration?.clear();html.dataset.okayuMenu=phase;html.toggleAttribute('data-okayu-leads',phase==='team'&&room.battle.gameType==='doubles');window.okayuTeamPanel?.sync(root,room,phase);
  syncDynamaxExplanation(root,phase==='moves'?room:null);
  if(phase==='moves')labelMechanics(root,room);
  if(phase==='target')for(const button of root.querySelectorAll('.switchmenu button')){const args=(button.dataset.tooltip||'').split('|');const side=args[1]==='1'?room.battle.farSide:room.battle.nearSide;button.dataset.okayuOwner=side.name||'';}
  syncChoiceStrip(root,room,phase);
  menuNode.hidden=phase!=='main'||!!panel;
  backNode.hidden=!choiceStrip.hidden||!['moves','pokemon','target'].includes(phase)||!!panel;
  window.okayuBattlePerspective?.refresh(root,room,r,choiceStrip);

 }
 function dynamaxExplanation(room){
  const request=room?.request,choices=room?.choices,battle=room?.battle;
  const move=choices?.currentMoveRequest();
  if(!move||move.canDynamax||battle.rules?.['Dynamax Clause'])return;
  const formatAllowsDynamax=battle.gen===8||window.okayuOffline?.dynamaxSandbox(room.id)||
   request.active?.some(slot=>slot?.canDynamax||slot?.maxMoves);
  if(!formatAllowsDynamax)return;
  const slot=choices.index();
  const member=battle.nearSide.active[slot];
  const species=member?.getSpecies(request.side.pokemon[slot]);
  if(!dynamaxRestricted.has(species?.id))return;
  return window.okayuI18n.t('battle.dynamax.restriction',{species:window.okayuI18n.name(species)});
 }
 function syncDynamaxExplanation(root,room){
  const previous=root.querySelector('[data-okayu-dynamax-info]');
  const message=dynamaxExplanation(room);
  const rail=root.querySelector('.movemenu .megaevo-box');
  if(!message||!rail){
   previous?.remove();
   return;
  }
  if(previous?.parentElement===rail&&previous.title===message)return;
  previous?.remove();
  const capsule=document.createElement('label');
  capsule.className='megaevo';
  capsule.dataset.okayuMechanic='max';
  capsule.dataset.okayuDynamaxInfo='';
  capsule.title=message;
  const button=document.createElement('button');
  button.type='button';
  button.dataset.okayuDynamaxExplain='';
  button.setAttribute('aria-label',message);
  button.setAttribute('aria-haspopup','dialog');
  button.addEventListener('click',event=>{
   event.stopPropagation();
   if(active!==room.id||html.dataset.okayuMenu!=='moves'||PS.popups.length)return;
   const current=dynamaxExplanation(room);
   if(current)PS.alert(current,{parentElem:button});
  });
  button.addEventListener('keydown',event=>{
   if(event.key!=='Enter'&&event.key!==' ')return;
   event.preventDefault();
   event.stopPropagation();
   if(!event.repeat)button.click();
  });
  capsule.append(button);
  rail.prepend(capsule);
 }
 function labelMechanics(root,room){
  const inputs=root.querySelectorAll('.megaevo-box input:is([name=max],[name=mega],[name=megax],[name=megay],[name=z],[name=tera])');
  for(const input of inputs){
   const label=input.closest('label');
   if(!label)continue;
   const type=input.name==='tera'&&room.choices?.currentMoveRequest()?.canTerastallize;
   const name=label.textContent.trim();
   const typeName=type&&window.okayuI18n.name(room.battle.dex.types.get(type));
   const accessibleName=typeName&&!name.endsWith(typeName)?name+' '+typeName:name;
   const variant=input.name.slice(4).toUpperCase();
   if(label.dataset.okayuMechanic!==input.name)label.dataset.okayuMechanic=input.name;
   if(label.dataset.okayuMegaVariant!==variant)label.dataset.okayuMegaVariant=variant;
   if(label.title!==accessibleName)label.title=accessibleName;
   if(input.getAttribute('aria-label')!==accessibleName)input.setAttribute('aria-label',accessibleName);
  }
 }
 function syncChoiceStrip(root,room,phase){
  const doubles=room?.battle.gameType==='doubles';
  const hasChoice=doubles&&room.choices?.choices.some(choice=>choice&&choice!=='pass');
  const moemon=doubles&&[room.battle.nearSide,room.battle.farSide]
   .some(side=>side.active.some(pokemon=>pokemon?.sprite?.sp?.okayuStatic));
  const prompt=!panel&&!PS.popups.length&&
   ((hasChoice&&['main','moves','target'].includes(phase))||(moemon&&phase==='moves'))&&
   root.querySelector('.battle-controls .whatdo');
  const undo=prompt&&prompt.querySelector('[data-cmd="/cancelone"]');
  canUndoChoice=!!undo;
  choiceStrip.hidden=!prompt||(!undo&&!moemon);
  html.toggleAttribute('data-okayu-choice-strip',!choiceStrip.hidden);
  if(choiceStrip.hidden){lastPrompt=null;return;}
  if(prompt.innerHTML!==lastPrompt){
   lastPrompt=prompt.innerHTML;
   choiceText.replaceChildren(...[...prompt.childNodes]
    .filter(node=>node.nodeName!=='BUTTON').map(node=>node.cloneNode(true)));
   choiceBack.querySelector('span').textContent=undo?undo.textContent.trim():phrase('Back','Volver');
  }
  const panels=[...root.querySelectorAll('.phd-row.player pokemon-hp,.innerbattle:not(.phd-on) .statbar.lstatbar')]
   .map(node=>node.getBoundingClientRect()).filter(box=>box.width&&box.height);
  const left=Math.max(8,Math.min(...panels.map(box=>box.left)));
  const moves=phase==='moves'&&root.querySelector('.movemenu')?.getBoundingClientRect();
  const right=Math.min(innerWidth-8,moves?.width?moves.left-8:innerWidth,Math.max(...panels.map(box=>box.right)));
  const top=Math.min(...panels.map(box=>box.top));
  choiceStrip.style.left=(panels.length?left:8)+'px';
  choiceStrip.style.width=(panels.length&&right>left?right-left:Math.min(270,innerWidth-16))+'px';
  choiceStrip.style.bottom=(panels.length?Math.max(8,innerHeight-top+6):92)+'px';
 }
 function undoDoublesChoice(){
  if(!canUndoChoice)return false;
  const room=PS.rooms[active];
  if(!room?.choices||room.choices.isDone())return false;
  room.send('/cancelone');
  menu='main';
  schedule();
  return true;
 }
 function goBackMenu(){if(html.dataset.okayuMenu==='target'){const root=document.getElementById('room-'+active);root?.querySelector('[data-cmd="/cancelone"],[data-cmd="/back"]')?.click();}menu='main';schedule();}
 const phrase=(en,es)=>window.okayuRoomSurfaces.phrase(en,es);
 function showUtilityHeader(name){
  const headings={
   calc:['Calcdex','Calcdex','calc'],log:['Battle log','Registro de combate','chat'],
   rooms:['Rooms','Salas','rooms'],hub:['Battle Hub','Battle Hub','home'],
   credits:['Credits and licenses','Créditos y licencias','book'],
  };
  const [en,es,icon]=headings[name]||['Battle','Combate','team'];
  const title=window.okayuRoomSurfaces.makeTitle(phrase(en,es),'',icon);
  utilityTitle.replaceWith(title);
  utilityTitle=title;
  calcLinks.hidden=name!=='calc';
  utilityBack.hidden=false;
  utilityHeader.hidden=false;
  utilityFooter.hidden=false;
 }
 function jumpInCalc(section){
  const calc=document.querySelector('.okayu-active-battle [data-showdex-module="calcdex"],[data-okayu-calc-host] [data-showdex-module="calcdex"]');
  const players=calc?.querySelectorAll('[data-pro-calc="player"]');
  const target=section==='field'?calc?.querySelector('[data-pro-calc="field"]'):players?.[section];
  target?.scrollIntoView({block:'start',inline:'nearest'});
 }
 function start(){
  // Use the native horizontal room tabs on the phone home screen, as on a
  // tablet. Keep one full-width home panel; never change the user's preference.
  if(!PS.__okayuHomeLayout){PS.__okayuHomeLayout=true;const original=PS.calculateLeftPanelWidth;PS.calculateLeftPanelWidth=function(){if(this.panel===this.mainmenu||window.okayuRoomSurfaces?.fullWidth(this.panel))return 0;return original.apply(this,arguments);};PS.updateLayout();PS.update();}
  bar=document.createElement('nav');bar.id='okayu-toolbar';bar.setAttribute('aria-label',phrase('Battle tools','Utilidades de combate'));
  for(const [name,icon,en,es] of [
   ['calc','calc','Calcdex','Calcdex'],['log','chat','Battle log','Registro de combate'],
   ['hub','home','Battle Hub','Battle Hub'],['rooms','rooms','Rooms','Salas'],
   ['options','settings','Battle settings','Opciones de combate'],['timer','clock','Timer','Temporizador'],
   ['moemon','team','Moemon designs','Diseños de Moemon'],
  ]){
   const label=phrase(en,es);
   const button=document.createElement('button');button.type='button';button.dataset.battleTool=name;
   button.append(window.okayuMenuIcon(icon));button.title=label;button.setAttribute('aria-label',label);
   button.dataset.okayuLocaleLabel=en;
   button.onclick=event=>{
    event.stopPropagation();
    if(name==='moemon'){window.okayuMoemon?.open();return;}
    if(name!=='timer'){open(name);return;}
    const room=PS.rooms[active];
    if(room?.side&&!room.battle.ended)room.send(room.battle.kickingInactive?'/timer stop':'/timer start');
   };
   if(name==='timer'){
    button.dataset.okayuTimer='true';
    const value=document.createElement('span');value.textContent='—';button.append(value);
   }
   if(name==='moemon'){button.hidden=true;window.okayuMoemon?.mount(button);}
   bar.append(button);
  }
  document.body.append(bar);bar.hidden=true;
  menuNode=document.createElement('nav');menuNode.id='okayu-combat-menu';menuNode.setAttribute('aria-label',text('Battle actions'));
  for(const [label,icon,action] of [['Fight','moves',()=>{menu='moves';schedule();}],['Pokémon','team',()=>{menu='pokemon';schedule();}],['Calcdex','calc',()=>open('calc')],['Chat','chat',()=>open('log')],['Run','leave',event=>PS.rooms[active]?.interruptClose(true,event.currentTarget)]]){const b=document.createElement('button');b.type='button';const i=window.okayuMenuIcon(icon);const caption=document.createElement('span');caption.textContent=text(label);b.dataset.okayuLocaleLabel=label;b.append(i,caption);b.onclick=event=>{event.preventDefault();event.stopPropagation();action(event);};menuNode.append(b);}document.body.append(menuNode);menuNode.hidden=true;
  backNode=document.createElement('button');backNode.id='okayu-context-back';backNode.textContent='← '+text('Back');backNode.setAttribute('aria-label',text('Back'));backNode.title=text('Back');backNode.onclick=()=>goBackMenu();document.body.append(backNode);backNode.hidden=true;
  choiceStrip=document.createElement('div');choiceStrip.id='okayu-choice-strip';choiceStrip.hidden=true;
  choiceText=document.createElement('div');choiceText.className='okayu-choice-text';choiceText.setAttribute('role','status');
  choiceBack=document.createElement('button');choiceBack.type='button';choiceBack.id='okayu-choice-back';
  choiceBack.append(document.createElement('span'));choiceBack.onclick=()=>{if(!undoDoublesChoice())goBackMenu();};
  choiceStrip.append(choiceText,choiceBack);document.body.append(choiceStrip);

  document.addEventListener('click',event=>{if(panel==='calc'&&event.target.closest?.('[data-pro-calc="overlay-close"]')){queueMicrotask(()=>close(false));}},true);
  utilityHeader=document.createElement('header');utilityHeader.id='okayu-battle-window';utilityHeader.className='okayu-room-head';utilityHeader.hidden=true;
  utilityTitle=document.createElement('div');
  calcLinks=document.createElement('nav');calcLinks.className='okayu-calc-links';calcLinks.setAttribute('aria-label',phrase('Calculator sections','Secciones del calculador'));
  for(const [section,icon,en,es] of [[0,'team','Ally','Aliado'],['field','flag','Field','Campo'],[1,'team','Opponent','Rival']]){
   calcLinks.append(window.okayuRoomSurfaces.button(icon,phrase(en,es),()=>jumpInCalc(section)));
  }
  utilityBack=window.okayuRoomSurfaces.button('back',phrase('Back','Volver'),()=>{if(panel==='credits')open('options');else close();});
  utilityBack.id='okayu-utility-back';utilityBack.hidden=true;
  utilityHeader.append(utilityTitle,calcLinks);
  utilityFooter=window.okayuRoomSurfaces.footer(utilityBack);
  utilityFooter.id='okayu-battle-footer';utilityFooter.hidden=true;
  document.body.append(utilityHeader,utilityFooter);
  addEventListener('okayu:locale',()=>{
   for(const button of bar.querySelectorAll('[data-okayu-locale-label]')){
    const label=text(button.dataset.okayuLocaleLabel);
    button.title=label;button.setAttribute('aria-label',label);
   }
   menuNode.setAttribute('aria-label',text('Battle actions'));
   for(const button of menuNode.querySelectorAll('[data-okayu-locale-label]')){
    button.querySelector('span').textContent=text(button.dataset.okayuLocaleLabel);
   }
   backNode.textContent='← '+text('Back');backNode.setAttribute('aria-label',text('Back'));backNode.title=text('Back');
   schedule();
  });
  new MutationObserver(schedule).observe(document.getElementById('ps-frame')||document.body,{subtree:true,childList:true});addEventListener('resize',schedule);PS?.subscribe?.(schedule);schedule();
 }
 window.okayuAndroid={back(){if(window.okayuMoveInfo?.close())return true;if(window.BattleTooltips?.elem){BattleTooltips.hideTooltip();return true;}const dialog=window.okayuGamepad?.activeDialog()||Array.from(document.querySelectorAll('dialog[open]:not(.okayu-training)')).at(-1);if(dialog){if(dialog.id==='okayu-moemon-menu')return window.okayuMoemon?.back();if(dialog.matches('.okayu-offline')){dialog.dispatchEvent(new Event('cancel',{cancelable:true}));return true;}if(dialog.matches('.okayu-training')&&window.okayuTeambuilder?.closeTraining())return true;dialog.close();return true;}if(window.PS?.popups?.length){PS.closePopup();return true;}if(window.okayuBattleExtras?.closeInspect())return true;if(window.okayuHome?.back())return true;if(window.okayuTeamManager?.back())return true;if(window.okayuLiveTeam?.back())return true;if(window.okayuTeambuilder?.back())return true;if(panel){if(panel==='credits')open('options');else close();return true;}if(["moves","pokemon","target"].includes(html.dataset.okayuMenu)){goBackMenu();return true;}if(undoDoublesChoice())return true;if(html.hasAttribute('data-okayu-leads')){document.getElementById('room-'+active)?.querySelector('[data-cmd="/cancelone"]')?.click();return true;}if(html.dataset.okayuMenu==="forced"||html.dataset.okayuMenu==="team")return true;if(active){PS.focusRoom('');schedule();return true;}return false;},open,sync};
 if(window.PS)start();else addEventListener('load',start,{once:true});
})();
