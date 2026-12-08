(async()=>{
 const assert=(value,message)=>{if(!value)throw Error(message);};
 const until=async(read,message)=>{
  for(let i=0;i<220;i++){
   const value=read();if(value)return value;
   await new Promise(resolve=>setTimeout(resolve,40));
  }
  throw Error(message);
 };
 const locale=window.okayuI18n;
 const settings=PS.prefs.serversettings;
 const oldLanguage=PS.prefs.language;
 const oldSend=PS.connection.send,rooms=[];
 const setGame=language=>PS.prefs.set('serversettings',{...settings,language});
 let serial=994000;
 try{
  PS.connection.send=()=>{};
  PS.prefs.set('language',undefined);
  setGame('spanish');
  PS.focusRoom('');
  PS.join('options');
  const select=()=>document.querySelector('.ps-popup select[name=interfaceLanguage]');
  const choose=async(code,expected)=>{
   const input=await until(select,'Language selector is missing from the options popup');
   input.value=code;
   input.dispatchEvent(new Event('change',{bubbles:true}));
   await until(()=>document.documentElement.lang===expected,'Language was not applied: '+expected);
  };
  await choose('auto','es');
  await choose('en','en');
  assert(PS.prefs.serversettings.language==='spanish','Manual mode changed Showdown preferences');
  await until(()=>document.querySelector('.okayu-home-hero')?.textContent.includes('Quick battle'),'Home did not update to English');
  await choose('es','es');
  await until(()=>document.querySelector('.okayu-home-hero')?.textContent.includes('Combate rápido'),'Home did not update to Spanish');
  const input=select();
  input.focus();
  await until(()=>document.activeElement===input,'The language selector cannot get focus');
  okayuGamepad.input('switch','confirm');
  const japan=await until(()=>[...document.querySelectorAll('#okayu-pad-select button')].find(button=>button.textContent==='日本語'),'Controller did not open the language picker');
  japan.focus();
  okayuGamepad.input('switch','confirm');
  await until(()=>locale.mode==='ja'&&document.documentElement.lang==='ja','Controller did not select Japanese');
  await until(()=>document.querySelector('.okayu-home-hero')?.textContent.includes('クイックバトル'),'Home did not update to Japanese');
  assert(document.fonts.check('16px sans-serif','ダイマックス'),'CJK system font fallback is unavailable');
  if(!select())PS.join('options');
  const option=(await until(select,'Settings did not reopen in Japanese')).closest('label');
  assert(option.scrollWidth<=option.clientWidth+1,'Japanese language option overflowed its row');

  await choose('auto','es');
  setGame('japanese');
  await until(()=>locale.language()==='ja'&&document.documentElement.lang==='ja','Automatic mode did not react to a game change');
  assert(locale.name(Dex.species.get('Zacian')).startsWith('ザシアン'),'Japanese species names were not loaded');
  assert(Object.keys(window.BattleText).includes('es')&&Object.keys(window.BattleText).includes('ja'),'Localized Dex assets missing from the APK');
  while(PS.popups.length)PS.closePopup();
  const id='battle-gen8customgame-'+(++serial);
  rooms.push(id);
  PS.receive('>'+id+'\n'+[
   '|init|battle','|title|Language QA','|player|p1|Tester|1','|player|p2|Other|1','|gametype|singles','|gen|8',
   '|tier|[Gen 8] Custom Game','|start','|switch|p1a: Alias|Zacian, L50|100/100',
   '|switch|p2a: Opponent|Pikachu, L50|100/100','|turn|1',
  ].join('\n'));
  PS.focusRoom(id);
  const room=await until(()=>PS.rooms[id]?.battle&&PS.rooms[id],'Battle did not open');
  room.battle.seekTurn(Infinity);room.battle.play();
  const move={move:'Protect',id:'protect',target:'self',pp:10,maxpp:10,disabled:false};
  const side={name:'Tester',id:'p1',pokemon:[{ident:'p1: Alias',details:'Zacian, L50',condition:'100/100',
   active:true,stats:{atk:100,def:100,spa:100,spd:100,spe:100},moves:['protect'],baseAbility:'pressure',item:''}]};
  PS.receive('>'+id+'\n|request|'+JSON.stringify({active:[{moves:[move]}],side,rqid:1}));
  await until(()=>room.request?.requestType==='move'&&document.documentElement.dataset.okayuMenu==='main','Actions were not available');
  document.querySelector('#okayu-combat-menu button').click();
  const labels=[];
  for(const [language,message] of [['ja','ザシアンはダイマックスできません'],['en','Zacian cannot Dynamax'],['es','Zacian no puede hacer Dinamax']]){
   locale.set(language);
   const button=await until(()=>[...document.querySelectorAll('button[data-okayu-dynamax-explain]')].find(el=>el.getAttribute('aria-label')===message),
    'Battle did not refresh the localized control for '+language);
   if(language==='ja'){
    button.focus();
    button.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
   }else button.click();
   await until(()=>[...document.querySelectorAll('.ps-popup')].some(el=>el.innerText.split('\n').includes(message)),'Popup did not show '+message);
   labels.push(message);
   PS.closePopup();
   await until(()=>!PS.popups.length,'Popup did not close');
   assert(PS.rooms[id]===room&&room.request.rqid===1&&!room.choices.choices.length,'Locale or explanation changed the battle');
  }
  locale.set('ja');
  return {manual:true,controller:true,keyboardEvent:true,automatic:true,japaneseLayout:true,battleUnchanged:true,
   dex:Object.keys(window.BattleText),labels,persisted:localStorage.getItem('okayu.interface-language.v1')};
 }finally{
  while(PS.popups.length)PS.closePopup();
  PS.focusRoom('');
  for(const id of rooms)if(PS.rooms[id])PS.removeRoom(PS.rooms[id]);
  PS.prefs.set('serversettings',settings);
  PS.prefs.set('language',oldLanguage);
  PS.connection.send=oldSend;
  okayuGamepad.input('generic','reset');
 }
})()
