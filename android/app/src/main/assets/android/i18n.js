(() => {
 'use strict';
 const key='okayu.interface-language.v1';
 const supported=new Set(['es','en','ja']);
 const modeOptions=new Set(['auto',...supported]);
 const legacy={spanish:'es',english:'en',japanese:'ja'};
 const catalog=window.okayuMessages||{};
 function normalize(value){
  if(typeof value!=='string')return;
  const base=value.toLowerCase().trim().split(/[-_]/,1)[0];
  const code=Object.hasOwn(legacy,base)?legacy[base]:base;
  return supported.has(code)?code:undefined;
 }
 function read(){
  try{const value=localStorage.getItem(key);if(modeOptions.has(value))return value;}catch{}
  return 'auto';
 }
 let mode=modeOptions.has(window.okayuNativeLanguageMode)?window.okayuNativeLanguageMode:read();
 let active,notifiedNative;
 function effective(){
  if(mode!=='auto')return mode;
  const prefs=window.PS?.prefs;
  const game=prefs?.language||prefs?.serversettings?.language;
  return normalize(game)||[...(navigator.languages||[]),navigator.language].map(normalize).find(Boolean)||'es';
 }
 function pattern(text,args){
  return text.replace(/\{(\w+)\}/g,(match,name)=>Object.hasOwn(args,name)?String(args[name]):match);
 }
 function t(id,args={}){
  const row=Object.hasOwn(catalog,id)&&catalog[id];
  const lang=effective();
  return pattern(row?.[lang]||(lang==='en'?id:row?.en||row?.es||id),args);
 }
 function phrase(en,es,args={}){
  const row=Object.hasOwn(catalog,en)&&catalog[en];
  const lang=effective();
  return pattern(lang==='es'?es:lang==='ja'?(row?.ja||en):en,args);
 }
 function name(effect){
  if(!effect)return '';
  return window.Dex?.text?.get(effect,effective())?.name||effect.name;
 }
 function sync(){
  const next=effective();
  const preference=mode+':'+next;
  if(window.okayuBridge&&preference!==notifiedNative){
   notifiedNative=preference;
   window.okayuBridge.request('ui.language',{mode,language:next}).catch(()=>{
    if(notifiedNative===preference)notifiedNative=undefined;
   });
  }
  if(next===active)return;
  active=next;
  document.documentElement.lang=next;
  window.dispatchEvent(new Event('okayu:locale'));
 }
 function set(value){
  if(!modeOptions.has(value)||mode===value)return;
  mode=value;
  try{localStorage.setItem(key,value);}catch{}
  sync();
 }
 function control(){
  const label=document.createElement('label');
  label.dataset.okayuInterfaceLanguage='';
  const caption=document.createElement('span');
  const select=document.createElement('select');
  select.name='interfaceLanguage';
  for(const [key,value] of [['auto',''],['es','Español'],['en','English'],['ja','日本語']]){
   const option=document.createElement('option');
   option.value=key;
   option.textContent=value;
   select.append(option);
  }
  const update=()=>{
   const title=t('Interface language'),auto=t('Follow game language');
   if(caption.textContent!==title)caption.textContent=title;
   if(select.options[0].textContent!==auto)select.options[0].textContent=auto;
   if(select.value!==mode)select.value=mode;
  };
  select.onchange=()=>{set(select.value);update();};
  update();
  label.append(caption,select);
  return {label,update};
 }
 window.okayuI18n={get mode(){return mode;},language:effective,t,phrase,name,set,control};
 addEventListener('languagechange',sync);
 addEventListener('storage',event=>{if(event.key===key){mode=read();sync();}});
 function start(){
  window.PS?.prefs?.subscribe(sync);
  sync();
 }
 if(window.PS)start();else addEventListener('load',start,{once:true});
 sync();
})();
