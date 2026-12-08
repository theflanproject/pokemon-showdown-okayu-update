/* Inspect own team without choosing. Confirm delegates to the original switch button. */
(()=>{
 if(window.okayuTeamPanel)return;let index=0,currentRoom=null,detail,confirm,back,committing=false;
 const teamModes=new Set(['pokemon','forced']);
 const choosingLeads=()=>document.documentElement.hasAttribute('data-okayu-leads');
 const pickerActive=phase=>teamModes.has(phase)||choosingLeads();
 const selector='.switchmenu [data-cmd^="/switch "]';
 const cardsIn=root=>[...(choosingLeads()?root.querySelector('.switchcontrols')||root:root).querySelectorAll(selector)];
 const disabled=card=>card.getAttribute('aria-disabled')==='true'||card.classList.contains('disabled');
 const slotOf=card=>Number(card.dataset.cmd.split(' ')[1])-1;
 const phrase=(en,es)=>window.okayuRoomSurfaces?.phrase(en,es)||es;
 const text=id=>window.okayuI18n.t(id);
 function clear(){detail?.remove();confirm?.remove();back?.remove();detail=confirm=back=null;}
 function addType(element,type){
  const path=window.okayuMoveEffectiveness?.iconPath(type);
  if(path){const icon=document.createElement('img');icon.className='okayu-team-type-icon';icon.src=path;icon.alt='';element.append(icon);}
  element.append(window.TL?TL(Dex.types.get(type)):type);
 }
 function preview(root,room){
  const cards=cardsIn(root),card=cards.find(b=>slotOf(b)===index&&(!choosingLeads()||!disabled(b)))||cards.find(b=>!disabled(b))||cards[0];if(!card)return;
  index=Number(card.dataset.cmd.split(' ')[1])-1;for(const b of cards){b.classList.toggle('okayu-team-selected',b===card);b.setAttribute('aria-pressed',String(b===card));}
  const p=room.request?.side?.pokemon[index];if(!p)return;
  const dex=room.battle.dex,heading=document.createElement('h2');heading.textContent=p.name||p.ident.replace(/^p\d: /,'');detail.replaceChildren(heading);
  const type=document.createElement('p'),species=dex.species.get(p.speciesForme||p.name);(species.types||[]).forEach((name,i)=>{if(i)type.append(' / ');addType(type,name);});detail.append(type);
  const moves=document.createElement('div');moves.className='okayu-team-moves';
  for(const id of p.moves||[]){const move=dex.moves.get(id),row=document.createElement('div'),name=document.createElement('span'),pp=document.createElement('span');row.className='okayu-team-move';name.textContent=window.TL?TL(move):move.name;const type=document.createElement('small');type.className='okayu-team-move-type';addType(type,move.type);const data=room.request?.active?.[index]?.moves?.find(m=>m.id===move.id);pp.textContent=data?data.pp+'/'+data.maxpp:'PP: —';row.append(name,type,pp);moves.append(row);}detail.append(moves);
  const ability=dex.abilities.get(p.ability||p.baseAbility||''),label=document.createElement('h3'),description=document.createElement('p');label.textContent=ability.exists?(window.TL?TL(ability):ability.name):text('Ability');description.textContent=dex.text.get(ability)?.desc||dex.text.get(ability)?.shortDesc||'';detail.append(label,description);
  const full=document.createElement('details'),summary=document.createElement('summary');summary.textContent=text('Full information');full.append(summary);
  // Native tooltip provides exact known HP/status/stats; never estimate hidden data.
  room.battle.scene.tooltips.showTooltip(card);if(BattleTooltips.elem){const content=BattleTooltips.elem.cloneNode(true);BattleTooltips.hideTooltip();full.append(content);}detail.append(full);
  confirm.disabled=disabled(card);confirm.onclick=e=>{e.preventDefault();e.stopPropagation();if(confirm.disabled)return;const target=cardsIn(root).find(b=>slotOf(b)===index);if(!target||disabled(target))return;committing=true;try{target.click();}finally{committing=false;}};
 }
 function sync(root,room,phase){
  if(!pickerActive(phase)){clear();return;}
  if(currentRoom!==room){currentRoom=room;index=0;}
  if(!detail){detail=document.createElement('section');detail.id='okayu-team-detail';detail.setAttribute('aria-label',text('Selected Pokémon information'));confirm=document.createElement('button');confirm.id='okayu-team-confirm';confirm.textContent=text('Confirm switch');back=document.createElement('button');back.id='okayu-team-back';back.textContent='← '+text('Back');back.onclick=e=>{e.preventDefault();e.stopPropagation();window.okayuAndroid.back();};document.body.append(detail,confirm,back);}
  const language=window.okayuI18n.language();
  if(detail.__language!==language){
   detail.setAttribute('aria-label',text('Selected Pokémon information'));
   back.textContent='← '+text('Back');
   detail.__request=null;
   detail.__language=language;
  }
  const leads=choosingLeads();
  const chosen=leads?(room.choices?.alreadySwitchingIn||[]):[];
  const label=leads?phrase('Confirm Pokémon','Confirmar Pokémon'):text('Confirm switch');
  if(confirm.textContent!==label)confirm.textContent=label;
  back.hidden=phase==='forced'||(leads&&!chosen.length);
  for(const card of cardsIn(root)){
   const order=chosen.indexOf(slotOf(card)+1)+1;
   if(order&&card.dataset.okayuLead!==String(order))card.dataset.okayuLead=String(order);
   if(!order&&card.hasAttribute('data-okayu-lead'))delete card.dataset.okayuLead;const p=room.request?.side?.pokemon[Number(card.dataset.cmd.split(' ')[1])-1];if(!p)continue;let info=card.querySelector('.okayu-team-health');if(!info){info=document.createElement('small');info.className='okayu-team-health';card.append(info);}const level=phrase('Lv.','Nv.')+' '+(p.level||100);const value=leads?level:(p.fainted?text('Fainted'):p.hp+' / '+p.maxhp)+' · '+level;if(info.textContent!==value)info.textContent=value;}
  const cards=cardsIn(root);
  const selected=cards.find(card=>slotOf(card)===index);if(selected)confirm.disabled=disabled(selected);
  if(leads&&selected&&disabled(selected)){const available=cards.find(card=>!disabled(card));if(available)index=slotOf(available);}

  if(detail.__request!==room.request||detail.__selected!==index||detail.__source!==root.querySelector('.switchmenu')||detail.__leadCount!==chosen.length){detail.__request=room.request;detail.__leadCount=chosen.length;detail.__selected=index;detail.__source=root.querySelector('.switchmenu');preview(root,room);}
 }
 function inspect(event){
  if(committing||!pickerActive(document.documentElement.dataset.okayuMenu))return;
  const card=event.target.closest?.('.okayu-active-battle .switchmenu [data-cmd^="/switch "]');
  if(!card)return;
  if(event.type==='click'){event.preventDefault();event.stopImmediatePropagation();}
  index=Number(card.dataset.cmd.split(' ')[1])-1;
  const root=card.closest('[id^="room-"]'),room=PS.rooms[root.id.slice(5)];
  preview(root,room);
 }
 document.addEventListener('click',inspect,true);
 document.addEventListener('okayu:preview',inspect);
 window.okayuTeamPanel={sync,clear};
})();
