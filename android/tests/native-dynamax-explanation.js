(async()=>{
 const assert=(value,message)=>{if(!value)throw Error(message);};
 const until=async(read,message)=>{
  for(let i=0;i<210;i++){
   const value=read();
   if(value)return value;
   await new Promise(resolve=>setTimeout(resolve,35));
  }
  throw Error(message);
 };
 const beforeLanguage=PS.prefs.serversettings, beforeSend=PS.connection.send, beforeMode=okayuI18n.mode;
 const sent=[],rooms=[];
 const explain='button[data-okayu-dynamax-explain]';
 const move={move:'Protect',id:'protect',target:'self',pp:10,maxpp:10,disabled:false};
 const state=room=>JSON.stringify([room.choices.choices,room.choices.current]);
 let serial=993000;
 function receive(id,lines){PS.receive('>'+id+'\n'+lines.join('\n'));}
 async function open(species,{gen=8,allowed=false,clause=false,ally}={}){
  const mode=ally?'doubles':'singles',id='battle-gen'+gen+'customgame-'+(++serial);
  rooms.push(id);
  receive(id,[
   '|init|battle','|title|Dynamax UI QA','|player|p1|Tester|1','|player|p2|Other|1',
   '|gametype|'+mode,'|gen|'+gen,'|tier|[Gen '+gen+'] Custom Game',
   ...(clause?['|rule|Dynamax Clause: You cannot dynamax']:[]),'|start',
   '|switch|p1a: Apodo|'+species+', L50|100/100','|switch|p2a: Opponent|Pikachu, L50|100/100',
   ...(ally?['|switch|p1b: Ally|'+ally+', L50|100/100','|switch|p2b: Companion|Pikachu, L50|100/100']:[]),
   '|turn|1',
  ]);
  PS.focusRoom(id);
  const room=await until(()=>PS.rooms[id]?.battle&&PS.rooms[id],'Battle view was not created');
  room.battle.seekTurn(Infinity);
  room.battle.play();
  const pokemon=(ally?[[species,'Apodo'],[ally,'Ally']]:[[species,'Apodo']]).map(([name,nick])=>({
   ident:'p1: '+nick,details:name+', L50',condition:'100/100',active:true,stats:{atk:100,def:100,spa:100,spd:100,spe:100},
   moves:['protect'],baseAbility:'pressure',item:'',pokeball:'pokeball',
  }));
  receive(id,['|request|'+JSON.stringify({active:pokemon.map((_,i)=>i===1||allowed?
   {moves:[move],canDynamax:true,maxMoves:[{move:'maxguard',target:'self'}]}:{moves:[move]}),
   side:{name:'Tester',id:'p1',pokemon},rqid:serial})]);
  await until(()=>room.request?.requestType==='move'&&document.documentElement.dataset.okayuMenu==='main','Move request was not displayed');
  document.querySelector('#okayu-combat-menu button').click();
  const root=document.getElementById('room-'+id);
  await until(()=>document.documentElement.dataset.okayuMenu==='moves'&&root.querySelector('.movemenu .megaevo-box'),'Move menu did not open');
  return {room,root};
 }
 async function popup(message){
  await until(()=>[...document.querySelectorAll('.ps-popup')].some(node=>node.innerText.split('\n').includes(message)),
   'Missing exact popup '+message);
  PS.closePopup();
  await until(()=>!PS.popups.length,'Popup did not close');
 }
 try{
  PS.connection.send=command=>sent.push(command);
  okayuI18n.set('es');
  const names=[];
  for(const species of ['Zacian','Zamazenta','Eternatus','Zacian-Crowned','Zamazenta-Crowned','Eternatus-Eternamax']){
   const {room,root}=await open(species);
   const control=await until(()=>root.querySelector(explain),'Missing restriction for '+species);
   const capsule=control.closest('label');
   const message=okayuI18n.name(Dex.species.get(species))+' no puede hacer Dinamax';
   assert(control.getAttribute('aria-label')===message&&!control.disabled&&control.tabIndex===0,'Missing accessible species name');
   assert(getComputedStyle(capsule,'::after').backgroundImage.includes('255, 66, 66'),'Red X was not drawn');
   const rect=control.getBoundingClientRect();
   assert(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)===control,'The icon did not accept taps');
   const previous=state(room),count=sent.length;
   control.click();
   await popup(message);
   const restored=await until(()=>root.querySelector(explain),'The control did not return after the popup');
   await until(()=>{
    restored.focus();
    return document.activeElement===restored;
   },'Restriction is not keyboard focusable');
   okayuGamepad.input('switch','nextPokemon');
   await popup(message);
   assert(state(room)===previous&&sent.length===count&&!root.querySelector('input[name=max]'),'Explanation sent or changed a choice');
   names.push(message);
  }
  const flutter=await open('Flutter Mane',{gen:9,allowed:true});
  assert(flutter.root.querySelector('input[name=max]')&&!flutter.root.querySelector(explain),'Flutter Mane lost its available Dynamax');
  const plain=await open('Zacian',{gen:9});
  assert(!plain.root.querySelector(explain)&&!plain.root.querySelector('input[name=max]'),'A format without Dynamax showed a control');
  const banned=await open('Zacian',{clause:true});
  assert(!banned.root.querySelector(explain),'Dynamax Clause was ignored');
  const {room,root}=await open('Zamazenta-Crowned',{ally:'Corviknight'});
  const count=sent.length,first=state(room);
  root.querySelector(explain).click();
  await popup(okayuI18n.name(Dex.species.get('Zamazenta-Crowned'))+' no puede hacer Dinamax');
  assert(state(room)===first&&room.choices.index()===0&&sent.length===count,'The first slot was changed by the popup');
  root.querySelector('.movemenu .movebutton').click();
  await until(()=>room.choices.index()===1,'The eligible ally never got its turn');
  await until(()=>document.documentElement.dataset.okayuMenu==='main','Next ally action list was not restored');
  document.querySelector('#okayu-combat-menu button').click();
  await until(()=>root.querySelector('input[name=max]')&&!root.querySelector(explain),'The ally inherited the restriction');
  root.querySelector('input[name=max]').click();
  assert(room.choices.current.max&&sent.length===count,'The normal Dynamax toggle was replaced or sent a partial choice');
  return {names,doubles:true,flutterMane:true,excludedFormats:true,redCross:true,sentOnExplanation:0};
 }finally{
  while(PS.popups.length)PS.closePopup();
  PS.focusRoom('');
  for(const id of rooms)if(PS.rooms[id])PS.removeRoom(PS.rooms[id]);
  okayuGamepad.input('generic','reset');
  PS.prefs.set('serversettings',beforeLanguage);
  okayuI18n.set(beforeMode);
  PS.connection.send=beforeSend;
 }
})()
