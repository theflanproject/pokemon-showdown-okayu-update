(async()=>{
 const assert=(value,message)=>{if(!value)throw Error(message);};
 const until=async(read,message)=>{
  for(let i=0;i<320;i++){
   const value=read();if(value)return value;
   await new Promise(resolve=>setTimeout(resolve,35));
  }
  throw Error(message);
 };
 const original=(await fetch('/okayu/moemon-pack.json').then(r=>r.json())).species;
 const unleashed=(await fetch('/okayu/moemon-unleashed.json').then(r=>r.json())).species;
 const id='battle-gen9customgame-994830';
 const send=PS.connection.send;
 const team={name:'Origen QA',format:'gen9ou',folder:'',packedTeam:Teams.pack(Teams.import(
  'Dialga\n- Protect\n\nPalkia\n- Protect\n\nDialga-Origin\nShiny: Yes\n- Protect\n\nPalkia-Origin\nShiny: Yes\n- Protect\n\nTauros\n- Protect'))};
 const member=(form,shiny)=>({getSpeciesForme:()=>form,volatiles:{},shiny});
 const art=(form,front,shiny)=>okayuMoemon.sprite(member(form,shiny),front,{},undefined,false);
 const menu=()=>document.querySelector('#okayu-moemon-menu[open]');
 try{
  PS.connection.send=()=>{};
  okayuMoemon.setPreference('moemonScope','both');
  await okayuMoemon.setPreference('moemonEnabled',true);
  for(const beta of [false,true]){
   await okayuMoemon.setPreference('moemonBeta',beta);
   for(const name of ['Dialga-Origin','Palkia-Origin']){
    const [variant]=original[Dex.species.get(name).id];
    for(const front of [true,false])for(const shiny of [false,true]){
     const sprite=art(name,front,shiny);
     assert(sprite?.okayuMoemon===variant.id,'Incorrect exact Origin design for '+name);
     const bytes=new Uint8Array(await fetch(sprite.url).then(r=>r.arrayBuffer()));
     const expected=atob(variant.frames[(front?0:2)+Number(shiny)]);
     assert(bytes.length===expected.length&&bytes.every((byte,i)=>byte===expected.charCodeAt(i)),
      'Incorrect palette or orientation for '+name);
    }
   }
  }
  PS.teams.push(team);
  PS.join('team-'+team.key);
  const choose=await until(()=>okayuLiveTeam.surface()?.querySelector('[data-okayu-team-sprites]:not([hidden])'),'Team editor did not open');
  const roster=okayuLiveTeam.surface().querySelectorAll('.roster img');
  assert(roster[2]?.src===art('Dialga-Origin',true,true).url&&roster[3]?.src===art('Palkia-Origin',true,true).url,
   'The team editor did not display exact shiny Origin art');
  choose.click();
  const list=()=>menu().querySelectorAll('.okayu-moemon-card');
  list()[0].click();
  assert(list().length===4,'Dialga base no longer has exactly four designs');
  okayuMoemon.back();
  list()[1].click();
  assert(list().length===2,'Palkia base no longer has exactly two designs');
  okayuMoemon.back();
  list()[4].click();
  assert(list().length===5,'Tauros should have three Original and two additional designs');
  for(const index of [0,1]){
   list()[original.tauros.length+index].click();
   assert(art('Tauros',true,false).okayuMoemon===unleashed.tauros[index].id,'Unleashed Tauros design is unreachable');
   list()[4].click();
  }
  okayuMoemon.closeTeam();

  okayuBalls.setEnabled(false);
  okayuActivations.setEnabled(false);
  PS.receive('>'+id+'\n'+[
   '|init|battle','|title|Origin QA','|gametype|doubles','|player|p1|Test|1','|player|p2|Other|2','|gen|9',
   '|tier|[Gen 9] Custom Game','|start',
   '|switch|p1a: Origin back|Palkia-Origin, shiny|100/100','|switch|p1b: Base back|Dialga|100/100',
   '|switch|p2a: Origin front|Dialga-Origin, shiny|100/100','|switch|p2b: Base front|Palkia|100/100','|turn|1',
  ].join('\n'));
  PS.focusRoom(id);
  const battle=await until(()=>PS.rooms[id]?.battle,'Battle did not open');
  battle.seekTurn(Infinity);battle.play();
  const [near,nearBase,far,farBase]=await until(()=>{
   const mons=[...battle.nearSide.active,...battle.farSide.active];
   return battle.atQueueEnd&&mons.length===4&&mons.every(mon=>mon?.sprite?.$el?.[0]?.isConnected)&&mons;
  },'Battle sprites did not render');
  assert(near.sprite.sp.url===art('Palkia-Origin',false,true).url&&far.sprite.sp.url===art('Dialga-Origin',true,true).url,
   'Doubles rendered the wrong Origin front or back');
  assert(nearBase.sprite.sp.url===art('Dialga',false,false).url&&farBase.sprite.sp.url===art('Palkia',true,false).url,
   'Doubles changed the normal base art');
  PS.receive('>'+id+'\n|switch|p1b: Mask|Ogerpon-Wellspring, shiny|100/100');
  const mask=await until(()=>battle.atQueueEnd&&battle.nearSide.active[1]?.speciesForme==='Ogerpon-Wellspring'&&
    battle.nearSide.active[1],'Ogerpon did not enter the field');
  PS.receive('>'+id+'\n|-terastallize|p1b: Mask|Water\n|detailschange|p1b: Mask|Ogerpon-Wellspring-Tera, shiny, tera:Water');
  await until(()=>battle.atQueueEnd&&mask.sprite.sp.url===art('Ogerpon-Wellspring-Tera',false,true).url,
   'The battle did not use the shiny Ogerpon Tera back');
  return {forms:2,palettesAndViews:16,baseCounts:[4,2],taurosDesigns:5,
   teamEditor:true,doubles:true,betaIndependent:true,ogerponTera:true};
 }finally{
  okayuMoemon.closeTeam();
  if(PS.rooms[id])PS.removeRoom(PS.rooms[id]);
  PS.connection.send=send;
  if(team.key&&PS.rooms['team-'+team.key])PS.leave('team-'+team.key);
  if(team.key)PS.teams.delete(team);
  PS.focusRoom('');
 }
})()
