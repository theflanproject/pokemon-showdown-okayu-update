(() => {
 'use strict';
 const namespace='okayu.team-manager';
 const node=(tag,cls,text)=>{
  const element=document.createElement(tag);
  if(cls)element.className=cls;
  if(text!==undefined)element.textContent=text;
  return element;
 };
 const tr=(en,es)=>window.okayuI18n.phrase(en,es);
 const norm=value=>value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
 const icon=name=>window.okayuMenuIcon(name);
 let metadata;
 try {metadata=JSON.parse(localStorage.getItem(namespace))||{};} catch {metadata={};}
 const favorites=new Set(metadata.favorites||[]);
 const opened=Object.assign(Object.create(null),metadata.opened);
 function remember(){
  localStorage.setItem(namespace,JSON.stringify({favorites:[...favorites],opened}));
 }
 const approvalsKey='okayu.team-approvals.v2';
 let savedApprovals;
 try {savedApprovals=JSON.parse(localStorage.getItem(approvalsKey));} catch {}
 const approvals=new Map(Object.entries(savedApprovals||{}));
 function saveApprovals(){
  try{localStorage.setItem(approvalsKey,JSON.stringify(Object.fromEntries(approvals)));}catch{}
 }
 function approval(team){
  const record=approvals.get(team.key);
  return record&&record.rule.id===team.format&&record.snapshot===PS.teams.packAll([team])?record:undefined;
 }
 function invalidateApprovals(){
  if(!approvals.size)return;
  // Drop stale records on every Showdown team change, including changes outside the Okayu editor.
  const teams=new Map(PS.teams.list.map(team=>[team.key,team]));
  let changed=false;
  for(const key of approvals.keys()){
   const team=teams.get(key);
   if(!team||!approval(team)){approvals.delete(key);changed=true;}
  }
  if(changed)saveApprovals();
 }
 function approvalBadge(team,record){
  const label=record.rule.name;
  const badge=node('span','manager-team-approved');
  badge.title=tr('Validated locally','Validado localmente')+' · '+label;
  badge.setAttribute('role','img');
  badge.setAttribute('aria-label',badge.title);
  badge.append(icon('check'));
  return badge;
 }
 const cache=new WeakMap();
 function sets(team){
  const old=cache.get(team);
  if(old?.packed===team.packedTeam)return old.sets;
  const unpacked=Teams.unpack(team.packedTeam);
  cache.set(team,{packed:team.packedTeam,sets:unpacked});
  return unpacked;
 }
 function pill(label,glyph,action,cls=''){
  const el=node('button','manager-button '+cls);
  el.type='button';
  if(glyph)el.append(icon(glyph));
  el.append(node('span','',label));
  el.addEventListener('click',action);
  return el;
 }
 function drop(label,entries,value,action){
  const select=node('select','manager-select');
  select.setAttribute('aria-label',label);
  for(const [key,name] of entries)select.append(new Option(name,key,false,key===value));
  select.addEventListener('change',()=>action(select.value));
  return select;
 }
 const state={filter:'',sort:'recent',query:'',selected:'',scroll:0};
 let mounted, scheduled;
 let formatLabels;
 const folderName=key=>key.slice(0,-1)||tr('Uncategorized','Sin categoría');
 function formatName(id='gen9'){
  const format=id||'gen9';
  if(format==='gen9okayufreesingles')return tr('Unrestricted · Singles','Sin restricciones · Individual');
  if(format==='gen9okayufreedoubles')return tr('Unrestricted · Doubles','Sin restricciones · Dobles');
  const name=formatLabels?.get(format)||BattleLog.formatName(format);
  const generation=format.match(/^gen(\d+)/)?.[1];
  if(!generation||/gen\s*\d/i.test(name))return name;
  return format==='gen'+generation?'Gen '+generation:'Gen '+generation+' · '+name;
 }
 function matches(team){
  const format=team.format||'gen9';
  const filter=state.filter;
  if(filter==='favorites'&&!favorites.has(team.key))return false;
  if(filter.startsWith('folder:')&&(team.folder||'')!==filter.slice(7))return false;
  if(filter.startsWith('format:')&&format!==filter.slice(7))return false;
  if(filter.startsWith('gen:')&&!format.startsWith('gen'+filter.slice(4)))return false;
  const tokens=norm(state.query.trim()).split(/\s+/).filter(Boolean);
  if(!tokens.length)return true;
  const haystack=norm([team.name,team.folder||'',format,formatName(format),...sets(team).flatMap(set=>{
   const species=Dex.species.get(set.species);
   return [set.species,set.name||'',Dex.text.get(species).name];
  })].join(' '));
  return tokens.every(token=>haystack.includes(token));
 }
 function showManager(room){
  const host=node('div');
  host.dataset.okayuTeamManager='';
  Object.assign(host.style,{position:'fixed',inset:'0',zIndex:'18'});
  const shadow=host.attachShadow({mode:'open'});
  const sheet=node('link');
  sheet.rel='stylesheet';sheet.href='/okayu/team-manager.css';
  const root=node('main','manager');
  const gamepad=node('link');
  gamepad.rel='stylesheet';gamepad.href='/okayu/gamepad.css';
  shadow.append(sheet,gamepad,root);
  document.body.append(host);
  const header=node('header','manager-header');
  const heading=node('h1','',tr('Teams','Equipos'));
  heading.prepend(icon('team'));
  const searchBox=node('label','manager-search');
  const search=node('input');
  search.type='search';search.value=state.query;search.placeholder=tr('Search teams…','Buscar equipos…');
  search.setAttribute('aria-label',search.placeholder);
  searchBox.append(icon('search'),search);
  const sort=drop(tr('Sort teams','Ordenar equipos'),[
   ['recent',tr('Recent','Reciente')],['name',tr('Name A–Z','Nombre A–Z')],
   ['format',tr('Format','Formato')],
  ],state.sort,value=>{state.sort=value;renderList(true);});
  header.append(heading,searchBox,sort);

  const navigation=node('nav','manager-navigation');
  navigation.setAttribute('aria-label',tr('Main navigation','Navegación principal'));
  const current=pill(tr('Teams','Equipos'),'edit',()=>search.focus(),'current');
  current.setAttribute('aria-current','page');
  navigation.append(pill(tr('Home','Inicio'),'home',()=>PS.focusRoom('')),current,
   pill(tr('Chat Rooms','Salas de chat'),'chat',()=>PS.join('rooms')));
  navigation.append(node('div','manager-emblem'));navigation.lastChild.append(icon('team'));

  const filters=node('aside','manager-filters');
  const filterList=node('div','manager-filter-list');
  const filterTop=node('div','manager-filter-top');
  const footer=node('footer','manager-footer');
  const list=node('section','manager-list');
  list.setAttribute('aria-label',tr('Team list','Lista de equipos'));
  const options=pill(tr('Options','Opciones'),'menu',()=>showOptions());
  options.dataset.okayuTeamOptions='';
  const newTeam=pill(tr('New team','Nuevo equipo'),'plus',()=>createTeam(newTeam,room),'create');
  footer.append(newTeam,options,pill(tr('Back','Volver'),'back',()=>PS.focusRoom('')));
  root.append(header,navigation,filters,list,footer);
  const modal=node('dialog','manager-dialog');
  root.append(modal);

  function command(message){room.send(message);schedule();}
  function filterBy(value){
   state.filter=value;
   room.curFolder=value.startsWith('folder:')?value.slice(7)+'/':value.startsWith('format:')?value.slice(7):'';
   renderFilters();renderList(true);
  }
  function open(team){
   state.selected=team.key;
   opened[team.key]=Date.now();
   remember();
   PS.join('team-'+team.key);
  }
  function closeDialog(){if(modal.open)modal.close();}
  function showDialog(title,controls){
   modal.replaceChildren(node('h2','',title),...controls,pill(tr('Close','Cerrar'),'back',closeDialog));
   if(!modal.open)modal.showModal();
  }
  function askFolder(rename=false){
   const input=node('input','manager-input');
   input.maxLength=48;
   input.placeholder=tr('Folder name','Nombre de carpeta');
   input.setAttribute('aria-label',input.placeholder);
   if(rename)input.value=folderName(room.curFolder);
   const apply=()=>{
    const name=input.value.trim().replace(/[\\/|]/g,'');
    if(!name)return;
    closeDialog();
    command((rename?'/renamefolder ':'/createfolder ')+name);
    filterBy('folder:'+name);
   };
   input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();apply();}});
   showDialog(tr(rename?'Rename folder':'Add folder',rename?'Renombrar carpeta':'Añadir carpeta'),
    [input,pill(tr('Save','Guardar'),'check',apply)]);
   input.focus();
  }
  async function addFormat(){
   const bundled=await window.okayuTeamFormats?.()||[];
   if(!host.isConnected)return;
   const labels=new Map(bundled.filter(rule=>rule.id&&!rule.reference&&rule.group!=='free'&&rule.group!=='random')
    .map(rule=>[rule.id,/^\[Gen /.test(rule.name)?rule.name:'Gen '+rule.generation+' · '+rule.name]));
   const known=[...new Set([...PS.teams.list.map(team=>team.format),...labels.keys(),...Object.values(window.BattleFormats||{})
    .filter(format=>format.teambuilderFormat||format.searchShow||format.challengeShow).map(format=>format.id)])].filter(Boolean);
   const picker=drop(tr('Format','Formato'),[['gen9','Gen 9'],...known.filter(id=>id!=='gen9').sort().map(id=>[id,labels.get(id)||formatName(id)])],'gen9',()=>{});
   showDialog(tr('Add format folder','Añadir carpeta de formato'),[picker,pill(tr('Add','Añadir'),'check',()=>{
    room.curFolderKeep=picker.value;
    closeDialog();
    filterBy('format:'+picker.value);
   })]);
  }
  function showOptions(){
   const team=PS.teams.byKey[state.selected];
   const controls=[];
   if(team&&matches(team)){
    const star=favorites.has(team.key);
    controls.push(pill(star?tr('Remove from favorites','Quitar de favoritos'):tr('Add to favorites','Añadir a favoritos'),'star',()=>{
     if(star)favorites.delete(team.key);else favorites.add(team.key);
     remember();closeDialog();renderFilters();renderList();
    }),pill(tr('Copy / move team','Copiar / mover equipo'),'copy',()=>{closeDialog();command('/copyteam '+team.key);}),
    pill(tr('Delete team','Eliminar equipo'),'trash',()=>{
     closeDialog();
     if(confirm(tr('Delete this team?','¿Eliminar este equipo?'))){command('/deleteteam '+team.key);favorites.delete(team.key);delete opened[team.key];remember();}
    }));
   }
   if(state.filter.startsWith('folder:')&&room.curFolder!=='/'){
    controls.push(pill(tr('Rename folder','Renombrar carpeta'),'edit',()=>askFolder(true)),
     pill(tr('Remove folder','Eliminar carpeta'),'trash',()=>{
      if(confirm(tr('Remove folder? Teams will be kept.','¿Eliminar carpeta? Los equipos se conservarán.'))){
       closeDialog();command('/deletefolder');filterBy('');
      }
     }));
   }
   if(PS.teams.deletedTeams?.length)controls.push(pill(tr('Undo delete','Deshacer eliminación'),'back',()=>{closeDialog();command('/undeleteteam');}));
   controls.push(pill(tr('New box','Nueva caja'),'plus',()=>{closeDialog();command('/newteam box');}));
   showDialog(tr('Options','Opciones'),controls);
  }
  function renderFilters(){
   const teams=PS.teams.list;
   const formats=[...new Set([...teams.map(team=>team.format||'gen9'),...(room.curFolderKeep&&!room.curFolderKeep.endsWith('/')?[room.curFolderKeep]:[])])].sort();
   const folders=[...new Set(['/',...teams.map(team=>(team.folder||'')+'/'),...(room.curFolderKeep.endsWith('/')?[room.curFolderKeep]:[])])].sort();
   const generations=[...new Set(formats.map(id=>id.match(/^gen(\d+)/)?.[1]).filter(Boolean))].sort((a,b)=>b-a);
   const entries=[['',tr('All teams','Todos los equipos')],...generations.map(gen=>['gen:'+gen,'Gen '+gen]),...formats.map(id=>['format:'+id,formatName(id)])];
   const typeFilter=state.filter.startsWith('gen:')||state.filter.startsWith('format:')?state.filter:'';
   filterTop.replaceChildren(drop(tr('Filter by format','Filtrar por formato'),entries,typeFilter,filterBy));
   const listItems=[...folders.map(key=>['folder:'+key.slice(0,-1),folderName(key),
    teams.filter(team=>(team.folder||'')===key.slice(0,-1)).length,'folder']),
    ['favorites',tr('Favorites','Favoritos'),teams.filter(team=>favorites.has(team.key)).length,'star']];
   filterList.replaceChildren(...listItems.map(([value,label,count,glyph])=>{
    const el=pill(label+' ('+count+')',glyph,()=>filterBy(value),'folder');
    el.setAttribute('aria-pressed',String(value===state.filter));return el;
   }));
  }
  filters.append(filterTop,filterList,
   pill(tr('Add format folder','Añadir formato'),'folder',addFormat,'filter-action'),
   pill(tr('Add folder','Añadir carpeta'),'plus',()=>askFolder(),'filter-action'));

  function updateSelected(){
   for(const card of list.querySelectorAll('.manager-team'))card.toggleAttribute('data-selected',card.dataset.team===state.selected);
  }
  function renderList(reset=false){
   const scroll=reset?0:state.scroll;
   const results=PS.teams.list.filter(matches);
   if(state.sort==='name')results.sort((a,b)=>a.name.localeCompare(b.name));
   else if(state.sort==='format')results.sort((a,b)=>formatName(a.format).localeCompare(formatName(b.format))||a.name.localeCompare(b.name));
   else results.sort((a,b)=>(opened[b.key]||0)-(opened[a.key]||0));
   if(!results.some(team=>team.key===state.selected))state.selected=results[0]?.key||'';
   list.replaceChildren(...results.map(team=>{
    const roster=sets(team);
    const card=node('button','manager-team');
    card.type='button';card.dataset.team=team.key;
    const title=node('div','manager-team-title');
    const name=node('strong','',team.name);
    if(favorites.has(team.key))name.prepend(icon('star'));
    title.append(name,node('span','format-chip',formatName(team.format)));
    const checked=approval(team);
    if(checked)title.append(approvalBadge(team,checked));
    title.append(node('span','member-count',
     roster.length+' '+(team.isBox?tr('in box','en caja'):roster.length===1?tr('member','miembro'):tr('members','miembros'))));
    const portraits=node('div','manager-portraits');
    for(const pokemon of roster.slice(0,6)){
     const picture=node('span','manager-portrait');
     const sprite=node('span','pokemon-icon');
     sprite.style.cssText=Dex.getPokemonIcon(pokemon);
     sprite.setAttribute('role','img');
     sprite.setAttribute('aria-label',Dex.text.get(Dex.species.get(pokemon.species)).name);
     picture.append(sprite);portraits.append(picture);
    }
    if(!roster.length)portraits.append(node('span','',tr('Empty team','Equipo vacío')));
    card.append(title,portraits,icon('team'));
    card.addEventListener('focus',()=>{state.selected=team.key;updateSelected();});
    card.addEventListener('click',()=>open(team));
    card.addEventListener('contextmenu',event=>{event.preventDefault();state.selected=team.key;updateSelected();showOptions();});
    const shell=node('article','manager-card');
    const cardOptions=node('button','manager-card-options');
    cardOptions.type='button';
    cardOptions.setAttribute('aria-label',tr('Options','Opciones')+' · '+team.name);
    cardOptions.append(icon('menu'));
    cardOptions.addEventListener('click',()=>{state.selected=team.key;updateSelected();showOptions();});
    shell.append(card,cardOptions);
    return shell;
   }));
   if(!results.length)list.append(node('p','manager-empty',tr('No teams found','No hay equipos en esta vista')));
   updateSelected();
   list.scrollTop=scroll;
   state.scroll=list.scrollTop;
  }
  search.addEventListener('input',()=>{state.query=search.value;renderList(true);});
  list.addEventListener('scroll',()=>{state.scroll=list.scrollTop;},{passive:true});
  list.addEventListener('keydown',event=>{
   if(!['ArrowDown','ArrowUp'].includes(event.key))return;
   event.preventDefault();
   const card=event.target.closest('.manager-card');
   const adjacent=event.key==='ArrowDown'?card?.nextElementSibling:card?.previousElementSibling;
   adjacent?.querySelector('.manager-team')?.focus();
  });
  function signature(){
   return JSON.stringify([PS.prefs.theme,window.okayuI18n.language(),room.curFolderKeep,PS.teams.list.map(team=>[team.key,team.name,team.format,formatName(team.format),team.folder,team.packedTeam,approval(team)?.rule])]);
  }
  let last=signature();
  renderFilters();renderList();
  return {host,room,back(){if(modal.open)closeDialog();else PS.focusRoom('');},update(){
   const next=signature();
   if(next!==last){last=next;renderFilters();renderList();}
  }};
 }
 function detach(){mounted?.host.remove();mounted=null;}
 function update(){
  if(!formatLabels&&window.okayuTeamFormats){
   formatLabels=new Map();
   window.okayuTeamFormats().then(rules=>{
    for(const rule of rules)if(rule.id)formatLabels.set(rule.id,rule.name);
    schedule();
   }).catch(()=>{});
  }
  scheduled=0;
  const room=PS.room;
  if(room?.id!=='teambuilder'){
   detach();
   return;
  }
  if(window.TeamEditorState?.clipboard){detach();return;}
  if(mounted?.room!==room){detach();mounted=showManager(room);}
  else mounted.update();
 }
 function schedule(){if(!scheduled)scheduled=requestAnimationFrame(update);}
 function chooseRules(team,trigger){
  window.okayuChooseTeamRules?.(team.name,team.format||'',trigger,rule=>{
   if(!PS.teams.list.includes(team)||team.format===rule.id)return;
   team.format=rule.id;
   PS.teams.save();
   PS.rooms['team-'+team.key]?.update(null);
   schedule();
  });
 }
 function validate(team,trigger){
  const snapshot=PS.teams.packAll([team]);
  window.okayuTeamValidation?.(team.packedTeam,team.name,team.format||'',trigger,({id,name,generation,game})=>{
   if(id!==team.format||!PS.teams.list.includes(team)||PS.teams.packAll([team])!==snapshot)return;
   approvals.set(team.key,{snapshot,rule:{id,name,generation,game}});
   saveApprovals();
   schedule();
  });
 }
 function createTeam(trigger,room=PS.rooms.teambuilder,options={}){
  const team=room?.createTeam(null);
  if(!team)return;
  if(options.folder!==undefined)team.folder=options.folder;
  if(options.name)team.name=options.name;
  window.okayuChooseTeamRules?.(team.name,options.format||team.format,trigger,rule=>{
   team.format=rule.id;
   if(options.bottom)PS.teams.push(team);
   else PS.teams.unshift(team);
   PS.teams.save();
   room.update(null);
   PS.join('team-'+team.key);
  });
 }
 document.addEventListener('click',event=>{
  const trigger=event.target.closest?.('[data-cmd^="/newteam"]');
  if(!trigger||!PS.rooms.teambuilder)return;
  const parts=trigger.dataset.cmd.split(/\s+/);
  if(parts[0]!=='/newteam'||parts.includes('box'))return;
  event.preventDefault();
  event.stopImmediatePropagation();
  createTeam(trigger,PS.rooms.teambuilder,{bottom:parts.includes('bottom')});
 },true);
 window.okayuTeamManager={chooseRules,validate,createTeam,formatName,
  back(){if(!mounted)return false;mounted.back();return true;}};
 function start(){
  PS.subscribe(schedule);
  addEventListener('okayu:locale',schedule);
  invalidateApprovals();
  PS.teams.subscribe(()=>{invalidateApprovals();schedule();});
  new MutationObserver(schedule).observe(document.getElementById('ps-frame')||document.body,{childList:true,subtree:true});
  schedule();
 }
 if(window.PS)start();else addEventListener('load',start,{once:true});
})();
