(() => {
 'use strict';
 const layouts = {
  switch:['A','B','L','R','ZL','ZR','Y','X','L3','R3','−'],
  xbox:['A','B','LB','RB','LT','RT','Y','X','LS','RS','▣'],
  playstation:['×','○','L1','R1','L2','R2','△','□','L3','R3','SH'],
  generic:['✓','↶','‹','›','«','»','↑','ⓘ','L3','R3','−'],
 };
 let swapButtons=false;
 const directions={left:[-1,0],right:[1,0],up:[0,-1],down:[0,1]};
 const selector='button,a[href],input:not([type=hidden]),select,textarea,summary,[data-okayu-summary-card],[data-okayu-validation-issue],[contenteditable]:not([contenteditable=false]),[role=button],[role=option],[role=tab],[role=switch]';
 const writing='textarea,input:not([type]),input:is([type=text],[type=search],[type=email],[type=password],[type=url],[type=tel],[type=number]),[contenteditable]:not([contenteditable=false])';
 const query=(selector,root=document)=>root.querySelector(selector);
 const all=(selector,root=document)=>[...root.querySelectorAll(selector)];
 const html=document.documentElement;
 const roomNode=id=>document.getElementById('room-'+id);
 let family,marked,frame,picker,previousScope,activeRange,keyboardPreview;
 let saved=new WeakMap();
 const badges=new Map();
 const muted=new Set();
 const exclusive=[
  '.okayu-home-current','.manager-team[data-selected]','.manager-filters .folder[aria-pressed=true]',
  '.manager-navigation .current','.pill[aria-pressed=true]','.tab[aria-pressed=true]',
  '.roomtab[aria-selected=true]','button.option.cur','.blocklink.cur',
  '#okayu-pad-select [aria-selected=true]','.okayu-team-selected',
 ].join(',');
 function syncHighlight(scope){
  const next=new Set(marked?scope.flatMap(root=>all(exclusive,root)).filter(control=>control!==marked):[]);
  for(const control of muted)if(!next.has(control)){delete control.dataset.okayuPadMuted;muted.delete(control);}
  for(const control of next)if(!muted.has(control)){control.dataset.okayuPadMuted='';muted.add(control);}
 }
 const maskCache=new Map();

 const switchControl='input[type=checkbox],[role=switch]';
 function focusSurface(control) {
  const label=control.closest('label');
  if(!label)return control;
  if(control.matches(switchControl)||label.querySelectorAll('input,select,textarea,button').length===1)return label;
  return control;
 }
 function visible(control) {
  if(!control?.isConnected||!control.getClientRects().length||control.matches(':disabled,[aria-disabled=true],.disabled')||control.matches('input[type=checkbox][readonly]'))return false;
  const rect=focusSurface(control).getBoundingClientRect();
  if(rect.width<1||rect.height<1)return false;
  for(let node=control;node;node=node.parentElement||node.getRootNode().host){
   if(node.hidden||node.inert||node.getAttribute('aria-hidden')==='true')return false;
   if(getComputedStyle(node).visibility!=='visible')return false;
  }
  return true;
 }
 function editorSurface(){
  return window.okayuLiveTeam?.surface()||query('[data-okayu-team-manager]')?.shadowRoot;
 }
 function activeDialog(){
  const editor=editorSurface();
  return all('dialog[open]').at(-1)||(editor&&all('dialog[open]',editor).at(-1));
 }
 function currentScope() {
  const dialog=activeDialog();
  if(dialog)return [dialog];
  const popup=window.PS?.popups?.at(-1);
  const popupNode=popup&&roomNode(popup);
  if(popupNode)return [popupNode];
  const tooltip=window.BattleTooltips?.isLocked&&query('#tooltipwrapper [data-okayu-move-info]');
  if(tooltip)return [tooltip];
  const utility=html.dataset.okayuPanel;
  if(utility==='calc'){
   const calc=query('.okayu-active-battle [data-showdex-module=calcdex], [data-okayu-calc-host] [data-showdex-module=calcdex]');
   return [query('#okayu-battle-window'),calc,query('#okayu-battle-footer')].filter(Boolean);
  }
  if(utility==='log'){
   return [query('#okayu-battle-window'),query('#okayu-battle-footer'),...all('.okayu-active-battle :is(.battle-log,.chat-log-add)')].filter(Boolean);
  }
  if(utility&&query('#okayu-panel')){
   return [query('#okayu-panel'),query('#okayu-battle-window'),query('#okayu-battle-footer')].filter(Boolean);
  }
  const editor=editorSurface();
  if(editor)return [editor];
  const battle=query('.okayu-active-battle');
  if(html.classList.contains('okayu-battle')&&battle){
   // Main actions are the first focus target. The remaining controls keep their
   // native handlers and are only reachable when their stage makes them visible.
   const menu=query('#okayu-combat-menu');
   const battleControls=query('.battle-controls',battle);
   const main=html.dataset.okayuMenu==='main';
   return [main?menu:battleControls,query('#okayu-context-back'),
    query('#okayu-team-confirm'),query('#okayu-team-back'),query('#okayu-offline-results'),
    query('#okayu-replay-dock'),query('#okayu-replay-toggle'),query('#okayu-toolbar')].filter(Boolean);
  }
  const room=window.PS?.panel||window.PS?.room;
  const panel=room&&roomNode(room.id);
  return [panel,query('#header')].filter(Boolean);
 }
 function controls(scope) {
  return [...new Set(scope.flatMap(root=>[
   ...(root.matches?.(selector)?[root]:[]),
   ...all(selector,root),
  ]))].filter(control=>(control.tabIndex>=0||control.matches('[role=tab],[role=option],[role=switch]'))&&visible(control));
 }
 function deepFocus() {
  let element=document.activeElement;
  while(element?.shadowRoot?.activeElement)element=element.shadowRoot.activeElement;
  return element;
 }
 function releaseRange(){
  if(!activeRange)return;
  delete activeRange.dataset.okayuRangeActive;
  activeRange=null;
 }
 function mark(element, focus=false) {
  if(activeRange&&activeRange!==element)releaseRange();
  if(marked!==element){
   if(marked)delete marked.dataset.okayuPadFocus;
   marked=element;
   if(marked){
    marked.dataset.okayuPadFocus='';
    marked.dispatchEvent(new Event('okayu:preview',{bubbles:true}));
   }
  }
  if(focus&&element){
   if(element.matches('[role=switch]:not(input,button,[tabindex])'))element.tabIndex=-1;
   element.focus({preventScroll:true,focusVisible:true});
   focusSurface(element).scrollIntoView({block:'nearest',inline:'nearest'});
  }
 }
 function editorTab(scope) {
  const preview=scope[0]&&query('#preview',scope[0]);
  return preview&&query('.tabs .tab[aria-pressed=true]',preview);
 }
 function defaultControl(scope,targets) {
  if(scope[0]?.id==='okayu-pad-select')return targets.find(x=>x.getAttribute('aria-selected')==='true')||targets[0];
  if(scope[0]?.id==='okayu-battle-window')return targets.find(x=>x.matches('.okayu-calc-links button'))||targets[0];
  const tab=editorTab(scope);
  if(targets.includes(tab))return tab;
  return targets.find(x=>x.matches('.okayu-home-current,.roster[aria-pressed=true],.tab[aria-pressed=true]'))||
   targets.find(x=>!x.matches('.okayu-room-action'))||targets[0];
 }
 function sameScope(left,right) {
  return left?.length===right.length&&left.every((root,i)=>root===right[i]);
 }
 function reconcile() {
  const scope=currentScope();
  const targets=controls(scope);
  const changed=!sameScope(previousScope,scope);
  const active=deepFocus();
  if(changed&&previousScope?.length&&visible(marked)&&previousScope.some(r=>r===marked||r.contains(marked))){
   saved.set(previousScope[0],marked);
  }
  const restore=changed&&scope[0]&&saved.get(scope[0]);
  const next=targets.includes(restore)?restore:targets.includes(active)?active:
   targets.includes(marked)?marked:defaultControl(scope,targets);
  previousScope=scope;
  mark(next,!!next&&active!==next);
  if(scope[0]&&next)saved.set(scope[0],next);
  return {scope,targets};
 }
 function spatial(action,targets) {
  const [dx,dy]=directions[action];
  const current=marked;
  if(!current)return;
  if(dy&&current.matches('#preview .roster')){
   const rows=targets.filter(target=>target.matches('#preview .roster'));
   const next=rows[rows.indexOf(current)+dy];
   if(next){mark(next,true);return;}
  }
  if(current.matches('[role=combobox][aria-expanded=true]')){
   if(dy)sendKey(current,dy<0?'ArrowUp':'ArrowDown');
   return;
  }
  const a=focusSurface(current).getBoundingClientRect();
  let best,score=Infinity;
  for(const target of targets){
   if(target===current)continue;
   const b=focusSurface(target).getBoundingClientRect();
   const x=(b.left+b.right-a.left-a.right)/2;
   const y=(b.top+b.bottom-a.top-a.bottom)/2;
   const to=x*dx+y*dy, across=Math.abs(x*dy-y*dx);
   if(to<=4)continue;
   const rank=to+3*across;
   if(rank<score){best=target;score=rank;}
  }
  if(best)mark(best,true);
 }
 function sendKey(control,key) {
  const codes={ArrowDown:40,ArrowUp:38,Enter:13,Escape:27};
  control.dispatchEvent(new KeyboardEvent('keydown',{key,keyCode:codes[key],which:codes[key],bubbles:true,cancelable:true}));
 }
 function sectionControls(scope) {
  const root=scope[0];
  if(!root||root.matches?.('dialog,.ps-popup,#okayu-panel,#tooltipwrapper'))return [];
  if(root.id==='okayu-battle-window')return all('.okayu-calc-links button',root).filter(visible);
  if(html.classList.contains('okayu-battle'))return all('#okayu-toolbar button').filter(visible);
  return all('.tabs .tab,.okayu-editor-actions [data-okayu-tab]',root).filter(visible);
 }
 function roomTabs(scope) {
  return scope.includes(query('#header'))?all('#header .roomtab').filter(visible):[];
 }
 function battleStage(scope){return scope.some(root=>root.id==='okayu-toolbar');}
 function mechanic(name) {
  const root=query('.okayu-active-battle .megaevo-box');
  if(!root)return null;
  const candidates=all('input[type=checkbox]',root).filter(visible);
  const matches=names=>candidates.filter(input=>names.includes(input.name));
  if(name==='tera')return matches(['tera'])[0];
  if(name==='mega'){
   const mega=matches(['mega','megax','megay']);
   return mega.find(input=>input.closest('label')?.contains(marked)) || mega[0];
  }
  if(name==='item')return matches(['z'])[0]||mechanic('mega');
  if(name==='max')return matches(['max'])[0]||all('button[data-okayu-dynamax-explain]',root).find(visible);
 }
 function combatDirection(direction,dpad,scope,targets){
  if(dpad){
   const delta=direction==='left'||direction==='up'?-1:1;
   step(sectionControls(scope),delta,button=>button===marked,false);
  }else{
   const choices=targets.filter(control=>!control.closest('#okayu-toolbar,.megaevo-box'));
   if(!choices.includes(marked))mark(choices[0],true);
   else spatial(direction,choices);
  }
 }
 function pokemonControls(scope) {
  const root=scope[0];
  if(!root||root.matches?.('dialog,.ps-popup'))return [];
  return all('.neighbors button',root);
 }
 function step(list,delta,selected,activate) {
  const index=list.findIndex(selected);
  const next=index<0?list[delta>0?0:list.length-1]:list[index+delta];
  if(!visible(next))return;
  mark(next,true);
  if(activate)next.click();
 }
 function shortcuts(action,scope) {
  const delta=action.startsWith('previous')?-1:1;
  if(action.endsWith('Pokemon')){
   const next=pokemonControls(scope)[delta>0?1:0];
   if(visible(next))next.click();
   return;
  }
  const sections=sectionControls(scope);
  if(sections.length){
   const toolbar=sections[0].closest('#okayu-toolbar');
   step(sections,delta,b=>b.getAttribute('aria-pressed')==='true'||b.classList.contains('cur')||
    (toolbar||b.closest('.okayu-calc-links'))&&b===marked,!toolbar);
   return;
  }
  step(roomTabs(scope),delta,b=>b.getAttribute('aria-selected')==='true',true);
 }
 function openSelect(control) {
  if(control.multiple)return;
  const dialog=document.createElement('dialog');
  dialog.id='okayu-pad-select';
  dialog.setAttribute('aria-label',control.getAttribute('aria-label')||control.labels?.[0]?.textContent.trim()||control.name);
  const list=document.createElement('div');
  list.setAttribute('role','listbox');
  for(const option of control.options){
   if(option.hidden||option.parentElement.hidden)continue;
   const button=document.createElement('button');
   button.type='button';
   button.textContent=option.label;
   button.disabled=option.disabled||option.parentElement.matches('optgroup:disabled');
   button.setAttribute('role','option');
   button.setAttribute('aria-selected',String(option.selected));
   button.onclick=()=>{
    const changed=control.selectedIndex!==option.index;
    control.selectedIndex=option.index;
    dialog.close();
    if(changed){
     control.dispatchEvent(new Event('input',{bubbles:true}));
     control.dispatchEvent(new Event('change',{bubbles:true}));
    }
   };
   list.append(button);
  }
  const ui=window.okayuRoomSurfaces;
  dialog.append(list,ui.footer(ui.button('back',ui.phrase('Back','Volver'),()=>dialog.close())));
  dialog.addEventListener('close',()=>{dialog.remove();if(picker===dialog)picker=null;schedule();},{once:true});
  const surface=currentScope()[0];
  if(surface){
   saved.set(surface,control);
   if(query('#preview',surface))dialog.dataset.editor='';
  }
  document.body.append(dialog);
  picker=dialog;
  dialog.showModal();
 }
 function keyboardInset(pixels) {
  if(!keyboardPreview)return;
  const {panel,control,update}=keyboardPreview;
  if(pixels>0){
   panel.style.bottom=(pixels/window.devicePixelRatio)+'px';
   update();
   if(panel.showPopover&&!panel.matches(':popover-open'))panel.showPopover();
   else panel.hidden=false;
   return;
  }
  control.removeEventListener('input',update);
  panel.remove();
  keyboardPreview=null;
 }
 function openKeyboard(control){
  keyboardInset(0);
  const panel=document.createElement('aside');
  panel.className='okayu-keyboard-preview';
  panel.setAttribute('aria-label',window.okayuRoomSurfaces.phrase('Text preview','Vista previa del texto'));
  if(panel.showPopover)panel.popover='manual';else panel.hidden=true;
  const title=document.createElement('strong');
  title.textContent=control.getAttribute('aria-label')||control.placeholder||panel.getAttribute('aria-label');
  const value=document.createElement('div');
  value.setAttribute('aria-hidden','true');
  const update=()=>{
   const text=control.value??control.textContent;
   value.textContent=control.type==='password'?'•'.repeat(text.length):text;
   value.scrollTop=value.scrollHeight;
  };
  panel.append(title,value);
  document.body.append(panel);
  keyboardPreview={panel,control,update};
  control.addEventListener('input',update);
  control.focus({preventScroll:true});
  window.okayuBridge?.request('controller.keyboard').catch(()=>keyboardInset(0));
 }
 function confirm() {
  const control=marked;
  if(!visible(control))return;
  if(control.matches('input[type=range]')){
   if(activeRange===control)releaseRange();
   else{activeRange=control;control.dataset.okayuRangeActive='';}
   return;
  }
  if(control.matches('select')){openSelect(control);return;}
  if(control.matches('[role=combobox]')){
   sendKey(control,control.getAttribute('aria-expanded')==='true'?'Enter':'ArrowDown');
   return;
  }
  if(control.matches(writing)){
   openKeyboard(control);
   return;
  }
  control.click();
 }

 function iconMask(symbol) {
  if(!maskCache.has(symbol)){
   const shoulder=symbol.length>1||/^[LR]$/.test(symbol);
   const base=shoulder?'<rect x="0" y="1" width="32" height="21" rx="6"/>':'<circle cx="16" cy="12" r="11"/>';
   const knockout=symbol==='○'?'<circle cx="16" cy="12" r="4.7" fill="none" stroke="black" stroke-width="2"/>':
    symbol==='×'?'<path d="m12 8 8 8m0-8-8 8" stroke="black" stroke-width="2.4" stroke-linecap="round"/>':
     '<text x="16" y="12" text-anchor="middle" dy=".35em" font-family="sans-serif" font-weight="900" font-size="'+(shoulder?'13':'15')+'" fill="black">'+symbol.replaceAll('<','&lt;')+'</text>';
   const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 24"><mask id="cut" maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="24"><g fill="white">'+base+'</g>'+knockout+'</mask><rect width="32" height="24" fill="white" mask="url(#cut)"/></svg>';
   maskCache.set(symbol,'url("data:image/svg+xml,'+encodeURIComponent(svg)+'")');
  }
  return maskCache.get(symbol);
 }
 function syncBadges(scope) {
  const layout=layouts[family];
  const labels=swapButtons?[layout[1],layout[0],...layout.slice(2)]:layout;
  const wanted=new Map();
  const add=(element,index)=>{if(visible(element)&&element.matches('button,a,label'))wanted.set(element,labels[index]);};
  const roots=scope.filter(Boolean);
  const find=selector=>roots.map(root=>root.matches?.(selector)?root:query(selector,root)).find(visible);
  const back=find('#okayu-utility-back,#okayu-context-back,#okayu-team-back,.okayu-window-footer .okayu-room-action,#okayu-panel footer button,#preview footer > button,[data-okayu-offline-back]');
  add(back,1);
  const sections=sectionControls(scope);
  const tabs=sections.length?sections:roomTabs(scope);
  if(tabs.length>1){add(tabs[0],2);add(tabs.at(-1),3);}
  const nearby=pokemonControls(scope);
  add(nearby[0],4);add(nearby[1],5);
  const validate=find('[data-okayu-validate],[data-okayu-team-options]');
  add(marked,marked===back?1:0);
  add(validate,6);
  add(find('[data-okayu-team-sprites]'),10);
  const replayToggle=query('#okayu-replay-toggle');
  if(battleStage(scope)){
   add(query('[data-battle-tool=moemon]'),10);
   add(query('#okayu-choice-back'),1);
   add(replayToggle,4);
   add(query('[data-inspect-side=ally] header button'),8);
   add(query('[data-inspect-side=opponent] header button'),9);
   const tera=mechanic('tera');
   const item=mechanic('item');
   if(!visible(replayToggle))add(tera?.closest('label'),4);
   add(mechanic('max')?.closest('label'),5);
   add(item?.closest('label'),6);
   if(marked?.matches('button.movebutton[data-tooltip]'))add(marked,7);
  }
  const moveClose=find('.okayu-tooltip-close');
  if(moveClose)add(moveClose,7);
  for(const [target,badge] of badges){
   if(wanted.has(target)&&target.contains(badge))continue;
   badge.remove();
   delete target.dataset.okayuPadBadge;
   badges.delete(target);
  }
  for(const [target,symbol] of wanted){
   let badge=badges.get(target);
   if(!badge){
    badge=document.createElement('span');
    badge.className='okayu-pad-glyph';
    badge.setAttribute('aria-hidden','true');
    target.dataset.okayuPadBadge='';
    target.append(badge);
    badges.set(target,badge);
   }
   if(badge.dataset.symbol!==symbol){
    badge.dataset.symbol=symbol;
    badge.style.setProperty('--okayu-pad-mask',iconMask(symbol));
   }
  }
 }
 function refresh() {
  frame=0;
  if(!family)return;
  const {scope}=reconcile();
  syncHighlight(scope);
  syncBadges(scope);
 }
 function schedule(){if(family&&!frame)frame=requestAnimationFrame(refresh);}
 function reset(){
  if(!family)return;
  family=null;
  delete html.dataset.okayuGamepad;
  mark(null);
  syncHighlight([]);
  previousScope=null;
  saved=new WeakMap();
  for(const [target,badge] of badges){badge.remove();delete target.dataset.okayuPadBadge;}
  badges.clear();
 }
 function input(layout,action) {
  if(action==='reset'){picker?.close();reset();return;}
  if(document.hidden||!window.PS||!Object.hasOwn(layouts,layout))return;
  family=layout;
  html.dataset.okayuGamepad=layout;
  const {scope,targets}=reconcile();
  const tab=editorTab(scope);
  const stage=battleStage(scope);
  const moveInfoOpen=scope[0]?.matches?.('[data-okayu-move-info]');
  const dpad=action.startsWith('dpad-');
  const direction=dpad?action.slice(5):action;
  const spritePicker=action==='moemon'&&targets.find(control=>control.matches('[data-okayu-team-sprites]'));
  if(action==='moemon'&&(stage||spritePicker||scope[0]?.id==='okayu-moemon-menu')){
   if(spritePicker)spritePicker.click();
   else window.okayuMoemon?.open();
   schedule();return;
  }
  if(action==='previousPokemon'&&html.classList.contains('okayu-battle')&&window.okayuBattleExtras?.toggleReplay()){
   schedule();return;
  }
  const fields=tab?targets.filter(control=>!control.closest('.tabs,.neighbors')):targets;
  if(activeRange&&(direction==='left'||direction==='right')){
   const before=activeRange.value;
   if(direction==='left')activeRange.stepDown();
   else activeRange.stepUp();
   if(before!==activeRange.value)activeRange.dispatchEvent(new Event('input',{bubbles:true}));
  } else if(directions[direction]){
   if(stage)combatDirection(direction,dpad,scope,targets);
   else if(tab&&dpad){
    if(direction==='left'||direction==='right')shortcuts(direction==='left'?'previousSection':'nextSection',scope);
    else shortcuts(direction==='up'?'previousPokemon':'nextPokemon',scope);
   } else if(dpad&&(scope[0]?.matches?.('#okayu-pad-select[data-editor]')||
      (scope[0]&&query('#preview:is([data-page=picker],[data-page=training],[data-page=text])',scope[0]))))return;
   else if(tab&&!fields.includes(marked))mark(fields[0],true);
   else spatial(direction,fields);
  } else if(action==='confirm'){
   if(tab&&tab===marked)mark(fields[0],true);
   else confirm();
  }
  else if(action==='inspectMove'&&(stage||moveInfoOpen))window.okayuMoveInfo?.toggle(marked);
  else if(stage&&(action==='inspectAlly'||action==='inspectOpponent')){
   window.okayuBattleExtras?.inspect(action==='inspectAlly'?'ally':'opponent');
  }
  else if(stage&&action==='previousPokemon')mechanic('tera')?.click();
  else if(stage&&action==='nextPokemon')mechanic('max')?.click();
  else if(action==='validate'){
   if(stage)mechanic('item')?.click();
   else{
    const validate=scope[0]&&query('[data-okayu-validate],[data-okayu-team-options]',scope[0]);
    if(visible(validate))validate.click();
   }
  }
  else if(action==='back'){
   if(activeRange)releaseRange();
   else if(picker?.open)picker.close();
   else if(marked?.matches('[role=combobox][aria-expanded=true]'))sendKey(marked,'Escape');
   else if(!window.okayuAndroid?.back?.()&&PS.panel!==PS.mainmenu)PS.focusRoom('');
  } else if(/^(previous|next)(Section|Pokemon)$/.test(action))shortcuts(action,scope);
  schedule();
 }
 window.okayuGamepad={restoreFocus(control){
  if(family&&reconcile().targets.includes(control))mark(control,true);
  else control.focus();
 },configure(swap){swapButtons=!!swap;schedule();},input,keyboardInset,activeDialog};
 document.addEventListener('pointerdown',reset,true);
 document.addEventListener('focusin',schedule);
 addEventListener('okayu:pause',()=>{keyboardInset(0);input('generic','reset');});
 addEventListener('resize',schedule);
 const observer=new MutationObserver(schedule);
 observer.observe(document.body,{childList:true,subtree:true});
 window.PS?.subscribe(schedule);
})();
