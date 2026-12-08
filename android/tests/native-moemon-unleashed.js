(async()=>{
 const assert=(condition,message)=>{if(!condition)throw Error(message);};
 const until=async(read,message)=>{
  for(let i=0;i<400;i++){
   const value=read();
   if(value)return value;
   await new Promise(resolve=>setTimeout(resolve,35));
  }
  throw Error(message);
 };
 const original=await fetch('/okayu/moemon-pack.json').then(r=>r.json());
 const unleashed=await fetch('/okayu/moemon-unleashed.json').then(r=>r.json());
 let enamorusVariant=0;
 const saved=JSON.parse(localStorage.getItem('okayu.moemon.variants.v1')||'{}');
 const design=name=>{
  if(name==='enamorus')return unleashed.species.enamorus[enamorusVariant];
  const choices=[...(original.species[name]||[]),...(unleashed.species[name]||[])];
  return choices.find(variant=>variant.id===saved[name])||choices[0];
 };
 const expected=name=>design(name).id;
 const member=(form,shiny=false)=>({getSpeciesForme:()=>form,volatiles:{},shiny});
 const resolve=(form,front,shiny)=>okayuMoemon.sprite(member(form,shiny),front,{},undefined,false);
 const team={name:'Unleashed QA',format:'gen9ou',folder:'',packedTeam:Teams.pack(Teams.import(
  'Manaphy\n- Surf\n\nEnamorus\nShiny: Yes\n- Moonblast\n\nOrbeetle\n- Psychic\n\nCharizard-Gmax\n- Flamethrower\n\nGreninja\n- Surf'))};
 const id='battle-gen9customgame-992842';
 const send=PS.connection.send;
 const selector=()=>document.querySelector('#okayu-moemon-menu[open]');
 try{
  PS.connection.send=()=>{};
  okayuMoemon.setPreference('moemonScope','both');
  okayuEmerald.setMode('emeraldOnline','placeholder');
  okayuEmerald.setMode('emeraldOffline','placeholder');
  await okayuMoemon.setPreference('moemonEnabled',true);
  let checked=0;
  for(const enabled of [true,false]){
   await okayuMoemon.setPreference('moemonBeta',enabled);
   for(const key of Object.keys(unleashed.species)){
    const name=Dex.species.get(key).name;
    const views=[];
    for(const front of [true,false])for(const shiny of [false,true]){
     const sprite=resolve(name,front,shiny);
     assert(sprite?.okayuMoemon===expected(key),'Wrong design for '+[name,front,shiny,enabled]);
     const actual=new Uint8Array(await fetch(sprite.url).then(r=>r.arrayBuffer()));
     const frame=design(key).frames[(front?0:2)+Number(shiny)];
     const image=Uint8Array.from(atob(frame),c=>c.charCodeAt(0));
     assert(actual.length===image.length&&actual.every((byte,i)=>byte===image[i]),'Wrong frame for '+name);
     views.push(sprite.url);
     checked++;
    }
    assert(new Set(views).size===4,'Four view URLs were not preserved for '+name);
   }
   assert(resolve('Greninja',true,false)?.okayuMoemon===expected('greninja'),'Base Greninja lost its default art');
   assert(resolve('Greninja-Ash',false,true)?.okayuMoemon===expected('greninjaash'),'Ash-Greninja lost its art');
   assert(enabled?resolve('Greninja-Bond',true,false)?.okayuMoemon===expected('greninja'):!resolve('Greninja-Bond',true,false),
    'Greninja-Bond fallback changed');
   assert(resolve('Manaphy',true,false)?.okayuMoemon===expected('manaphy'),'Original art changed');
   for(const [form,key] of [
    ['Meowstic','meowstic'],['Meowstic-F','meowsticf'],
    ['Meowstic-M-Mega','meowsticmmega'],['Meowstic-F-Mega','meowsticfmega'],
    ['Oinkologne','oinkologne'],['Oinkologne-F','oinkolognef'],
   ]) {
    assert(original.species[key].length===1,'Unexpected alternate design for '+form);
    assert(resolve(form,false,true)?.okayuMoemon===expected(key),'Wrong original form for '+form);
   }
   assert(resolve('Enamorus-Therian',true,false)?.okayuMoemon!==expected('enamorus'),'Avatar replaced Therian');
   assert(resolve('Calyrex-Ice',false,true)?.okayuMoemon===expected('calyrexice'),'Beta overrode exact Calyrex-Ice art');
   for(const [name,key,max] of [
    ['Urshifu','urshifu','urshifugmax'],
    ['Urshifu-Rapid-Strike','urshifurapidstrike','urshifurapidstrikegmax'],
   ]){
    assert(resolve(name,false,true)?.okayuMoemon===expected(key),'Unleashed hid original '+name);
    const transformed=member(name,true);
    transformed.volatiles.dynamax=['dynamax',true];
    const art=okayuMoemon.sprite(transformed,false,{},undefined,false);
    assert(art?.okayuMoemon===expected(max)&&art.okayuStaticEnlarged,'Wrong Gigamax art or scale for '+name);
   }
   const hole=resolve('Charizard-Gmax',false,true);
   assert(enabled?hole?.okayuMoemon===expected('charizard'):!hole,'Beta failed to handle a real art gap');
   const preview=okayuSpritePreview.get('Charizard-Gmax',{gen:9});
   assert(enabled?preview?.okayuMoemon===expected('charizard'):preview?.okayuEmerald,'Editor fallback did not follow Beta');
  }

  await okayuMoemon.setPreference('moemonBeta',true);
  PS.teams.push(team);
  PS.join('team-'+team.key);
  const button=await until(()=>okayuLiveTeam.surface()?.querySelector('[data-okayu-team-sprites]:not([hidden])'),'Team editor did not open');
  const editor=okayuLiveTeam.surface();
  const preview=editor.querySelectorAll('.roster img');
  assert(preview[1].src===resolve('Enamorus',true,true).url&&preview[2].src===resolve('Orbeetle',true,false).url,'Editor showed the wrong art');
  button.click();
  const cards=selector().querySelectorAll('.okayu-moemon-card');
  assert(cards[1].querySelector('img').src===preview[1].src&&cards[2].querySelector('img').src===preview[2].src,
   'Favorite sprites did not use the same front art');
  assert(cards[3].querySelector('img').src===preview[3].src,'Selector missed the Beta fallback');
  cards[4].click();
  const greninjaDesigns=selector().querySelectorAll('.okayu-moemon-card');
  assert(greninjaDesigns.length===3,'Base Greninja should have three designs and no Rocket');
  okayuMoemon.back();
  selector().querySelectorAll('.okayu-moemon-card')[1].click();
  const designs=selector().querySelectorAll('.okayu-moemon-card');
  assert(designs.length===2&&designs[0].getAttribute('aria-pressed')==='true','Enamorus did not keep both designs in order');
  designs[1].click();
  enamorusVariant=1;
  const selected=JSON.parse(localStorage.getItem('okayu.moemon.variants.v1')).enamorus;
  assert(selected===expected('enamorus'),'Enamorus C preference was not saved');
  assert(preview[1].src===resolve('Enamorus',true,true).url,'Editor did not switch to Enamorus C');
  for(const enabled of [true,false]){
   await okayuMoemon.setPreference('moemonBeta',enabled);
   for(const front of [true,false])for(const shiny of [false,true]){
    const sprite=resolve('Enamorus',front,shiny);
    assert(sprite?.okayuMoemon===expected('enamorus'),'Wrong motif after selecting Enamorus C');
    const image=new Uint8Array(await fetch(sprite.url).then(r=>r.arrayBuffer()));
    const expectedBytes=Uint8Array.from(atob(unleashed.species.enamorus[1].frames[(front?0:2)+Number(shiny)]),c=>c.charCodeAt(0));
    assert(image.length===expectedBytes.length&&image.every((byte,i)=>byte===expectedBytes[i]),'Enamorus C used the wrong view or palette');
    checked++;
   }
  }
  await okayuMoemon.setPreference('moemonBeta',true);
  okayuMoemon.closeTeam();

  okayuBalls.setEnabled(false);
  okayuActivations.setEnabled(false);
  PS.receive('>'+id+'\n'+[
   '|init|battle','|title|Unleashed QA','|gametype|doubles','|player|p1|Test|1','|player|p2|Other|2','|gen|9',
   '|tier|[Gen 9] Custom Game','|start',
   '|switch|p1a: Original|Meowstic-F-Mega, shiny|100/100','|switch|p1b: Beetle|Orbeetle, shiny|100/100',
   '|switch|p2a: Avatar|Enamorus, shiny|100/100','|switch|p2b: Gap|Charizard-Gmax|100/100','|turn|1',
  ].join('\n'));
  PS.focusRoom(id);
  const battle=await until(()=>PS.rooms[id]?.battle,'Battle did not open');
  battle.seekTurn(Infinity);
  battle.play();
  const [ally,beetle,avatar,gap]=await until(()=>{
   const mons=[...battle.nearSide.active,...battle.farSide.active];
   return battle.atQueueEnd&&mons.length===4&&mons.every(mon=>mon?.sprite?.$el?.[0]?.isConnected)&&mons;
  },'Doubles battlefield did not render');
  assert(ally.sprite.sp.okayuMoemon===expected('meowsticfmega'),'Battle lost original Moemon art');
  assert(beetle.sprite.sp.url===resolve('Orbeetle',false,true).url,'Battle lost shiny Unleashed back');
  assert(avatar.sprite.sp.url===resolve('Enamorus',true,true).url,'Battle lost shiny Unleashed front');
  assert(gap.sprite.sp.okayuMoemon===expected('charizard'),'Battle did not use Beta for the gap');

  PS.receive('>'+id+'\n|-start|p1b: Beetle|Dynamax|Gmax');
  await until(()=>beetle.sprite.sp.okayuMoemon===expected('orbeetlegmax')&&battle.atQueueEnd,'Gigamax did not use its exact art');
  assert(beetle.sprite.sp.url===resolve('Orbeetle-Gmax',false,true).url&&beetle.sprite.sp.okayuStaticEnlarged,
   'Gigamax lost its shiny back or Dynamax scale');
  await okayuMoemon.setPreference('moemonBeta',false);
  await until(()=>gap.sprite.sp.okayuEmerald,'Turning off Beta did not reveal the usual battle placeholder');
  assert(ally.sprite.sp.okayuMoemon===expected('meowsticfmega')&&avatar.sprite.sp.okayuMoemon===expected('enamorus')&&
   beetle.sprite.sp.okayuMoemon===expected('orbeetlegmax'),'Turning off Beta changed exact battle art');
  PS.receive('>'+id+'\n|switch|p1a: Rocket|Greninja, shiny|100/100');
  const greninja=await until(()=>{
   const mon=battle.nearSide.active[0];
   return battle.atQueueEnd&&mon?.sprite?.sp?.okayuMoemon===expected('greninja')&&mon;
  },'Greninja base did not render in battle');
  PS.receive('>'+id+'\n|detailschange|p1a: Rocket|Greninja-Mega, shiny');
  await until(()=>battle.atQueueEnd&&greninja.sprite.sp.okayuMoemon===expected('greninjamega'),'Mega Greninja did not switch to Rocket');
  assert(greninja.sprite.sp.url===resolve('Greninja-Mega',false,true).url,'Mega Greninja lost its shiny back');
  return {greninjaMega:true,framesChecked:checked,enamorusC:true,teamEditor:true,favorites:true,doubles:true,gigantamax:true,betaFallback:true};
 }finally{
  okayuMoemon.closeTeam();
  if(PS.rooms[id])PS.removeRoom(PS.rooms[id]);
  PS.connection.send=send;
  if(team.key&&PS.rooms['team-'+team.key])PS.leave('team-'+team.key);
  if(team.key){PS.teams.delete(team);if(PS.teams.deletedTeams.at(-1)?.[0]===team)PS.teams.deletedTeams.pop();}
  PS.focusRoom('');
 }
})()
