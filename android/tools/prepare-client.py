#!/usr/bin/env python3
"""Package a locally built pinned upstream client; no server or Electron runtime."""
import argparse,hashlib,json,re,shutil,concurrent.futures,urllib.request,subprocess,zipfile
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--source',type=Path,required=True);p.add_argument('--pro',type=Path,required=True);a=p.parse_args()
root=Path(__file__).resolve().parents[2];out=root/'android/app/src/main/assets/client';web=a.source/'play.pokemonshowdown.com';archive=a.pro/'build/upstream/pokemon-showdown-client-source.zip'
expected='22977619245aecc47dd1f656754eed68c957509292205c6c25aec35e89aaea1f'
if hashlib.sha256(archive.read_bytes()).hexdigest()!=expected:raise SystemExit('Unrecognized client source archive')
with zipfile.ZipFile(archive) as z:
 for name in z.namelist():
  if name.startswith('play.pokemonshowdown.com/src/') and name.endswith(('.ts','.tsx','.js')):
   if (a.source/name).read_bytes()!=z.read(name):raise SystemExit('Client source modified: '+name)
if out.exists():shutil.rmtree(out)
out.mkdir(parents=True)
lock=json.loads((root/'android/client-data.lock.json').read_text())
cache=root/'android/build/data-cache'

for name in ['js','style','src','fx','sprites']:
 shutil.copytree(web/name,out/name,dirs_exist_ok=True,ignore_dangling_symlinks=True)
(out/'config').mkdir(exist_ok=True)
for f in (web/'config').iterdir():
 if f.is_file():shutil.copy2(f.resolve(),out/'config'/f.name)
for f in web.rglob('*'):
 if f.is_symlink() and f.is_file() and f.relative_to(web).parts[0] in ['js','style','src','fx','sprites']:
  dest=out/f.relative_to(web);dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(f.resolve(),dest)
# Upstream local/test-client path keeps local teams and official login endpoint.
config=out/'config/config.js';config.write_text(config.read_text()+"\nConfig.testclient=true;Config.server=Config.defaultserver;\n")
html=(web/'index-new.html').read_text().replace('https://play.pokemonshowdown.com/favicon-256.png','/okayu/okayu-icon.png').replace('<title>Showdown!</title>','<title>Pokemon Okayu</title>').replace('alt="Pokémon Showdown! (beta)"','alt="Pokemon Okayu"');html=html.replace('<meta charset="UTF-8" />','<meta charset="UTF-8" /><base href="/" />')
panels=out/'js/panels.js'
panel_source=panels.read_text()
panel_title="var newTitle=roomid===''?'Showdown!':room.getTitle()+\" - Showdown!\";"
if panel_source.count(panel_title)!=1:raise RuntimeError('Android client title no longer matches')
panels.write_text(panel_source.replace(panel_title,panel_title.replace('Showdown!','Pokemon Okayu')))
# The standalone client archive omits the server's chat formatter. Render
# escaped text in Android when that optional asset is absent.
if not (out/'js/server/chat-formatter.js').is_file():
 formatter=out/'js/server/chat-formatter.js'
 formatter.parent.mkdir(parents=True,exist_ok=True)
 formatter.write_text("window.formatText = text => BattleLog.escapeHTML(text);\n")
# Fixed root URLs are served by the native asset loader, not by a remote page.
extras=out/'okayu';extras.mkdir(exist_ok=True)
for sheet in (root/'android/app/src/main/assets/android/sprite-sheets').glob('*.png'):
 shutil.copy2(sheet,out/'sprites'/sheet.name)
audio=out/'audio';audio.mkdir(exist_ok=True)
shutil.copy2(root/'android/app/src/main/assets/android/okayu-arena.ogg',audio/'okayu-arena.ogg')
offline=extras/'offline'
subprocess.run(['node', str(root/'offline/build.mjs'), str(offline)], check=True)
shutil.copy2(root/'offline/src/screen.css', offline/'screen.css')
shutil.copy2(root/'offline/data/trainers.json', offline/'trainers.json')
html=html.replace('</head>','<link rel="stylesheet" href="/okayu/offline/screen.css"><link rel="stylesheet" href="/okayu/battle-extras.css"></head>')
emerald=extras/'emerald'
emerald.mkdir()
with zipfile.ZipFile(root/'android/moemon/emerald-sprites.zip') as archive:
 manifest=json.loads(archive.read('index.json'))
 sprite_paths=manifest['paths']
 for filename in {asset[0] for asset in sprite_paths.values()}:
  if not re.fullmatch(r'(?:front|back)(?:-shiny)?/[a-z0-9]+\.png',filename):
   raise RuntimeError('Unexpected Emerald asset path')
  destination=emerald/filename
  destination.parent.mkdir(parents=True,exist_ok=True)
  destination.write_bytes(archive.read(filename))
 (emerald/'index.js').write_text('window.okayuEmeraldSprites='+json.dumps(sprite_paths,separators=(',',':'))+';\n')
html=html.replace('</head>','<script src="/okayu/emerald/index.js"></script></head>')
html=html.replace('</body>','<script type="module" src="/okayu/offline/client.js"></script></body>')

for name in ['layout.js','battle-layout.js','battle-layout.css','combat-skin.css','ui-surfaces.css','backgrounds.js','move-effectiveness.js','battle-presentation.js','battle-occlusion.js','themes.js','narration.js','themes.js','options.js','move-info.js','team-panel.js','teambuilder.js','teambuilder.css','team-editor-android.js','team-manager.js','team-manager.css','home-dashboard.js','home-dashboard.css','room-surfaces.js','room-surfaces.css','menu-controls.css','battle-windows.css','gamepad.js','gamepad.css','battle-extras.js','battle-extras.css']:
 shutil.copy2(root/'android/app/src/main/assets/android'/name,extras/name)
shutil.copy2(root/'android/app/src/main/res/drawable/okayu_icon.png',extras/'okayu-icon.png')
shutil.copytree(root/'android/app/src/main/assets/android/type-icons',extras/'type-icons')
shutil.copytree(root/'android/app/src/main/assets/android/category-icons',extras/'category-icons')
shutil.copytree(root/'android/app/src/main/assets/android/mechanic-icons',extras/'mechanic-icons')
for name in ['moemon.js','moemon.css','moemon-entry.js','ball-effects.js','activation-effects.js','activation-effects.css','ball-open.wav','ball-throw.wav']:
 shutil.copy2(root/'android/app/src/main/assets/android'/name,extras/name)
shutil.copy2(root/'android/moemon/Moemon-Okayu.json',extras/'moemon-pack.json')
shutil.copy2(root/'android/moemon/Moemon-Unleashed.json',extras/'moemon-unleashed.json')
shutil.copy2(root/'android/moemon/Moemon-Okayu.beta.json',extras/'moemon-beta.json')
shutil.copy2(root/'android/moemon/entry-data.js',extras/'moemon-entry-data.js')
subprocess.run(['python3',str(root/'android/tools/generate-activation-audio.py'),str(extras)],check=True)
html=html.replace('</head>','<link rel="stylesheet" href="/okayu/moemon.css"><link rel="stylesheet" href="/okayu/activation-effects.css"></head>')
type_css=out/'style/sim-types.css'
type_css.write_text(type_css.read_text().replace('https://play.pokemonshowdown.com/sprites/typeicons/','/okayu/type-icons/'))

for source, target in [('preview.js','team-editor-view.js'),('preview.css','team-editor-view.css')]:
 shutil.copy2(root/'android/prototypes/teambuilder'/source,extras/target)
for module in ['battle-messages','showdown-plus']:
 base=root/'modules'/module/'files/app'
 for f in base.rglob('*'):
  if f.is_file() and (f.suffix in ['.png','.css'] or f.name in ['battle-messages.js','showdown-plus-panels.js']):
   dest=extras/f.relative_to(base);dest.parent.mkdir(parents=True,exist_ok=True)
   if f.suffix=='.js':dest.write_text(f.read_text().replace('showdown-pro://assets/','/okayu/assets/'))
   else:shutil.copy2(f,dest)
# Only visible modules are loaded; no Electron scripts/Glass/streamer.
html=html.replace('</head>','<link rel="stylesheet" href="/okayu/battle-messages.css"><link rel="stylesheet" href="/okayu/battle-layout.css"></head>')
html=html.replace('</body>',''.join('<script defer src="/okayu/'+f+'"></script>' for f in ['bridge.js','layout.js','battle-messages.js','narration.js','themes.js','options.js','move-info.js','team-panel.js','battle-presentation.js','battle-occlusion.js','backgrounds.js','move-effectiveness.js','teambuilder.js','team-editor-view.js','team-editor-android.js','team-manager.js','home-dashboard.js','room-surfaces.js','battle-extras.js','ball-effects.js','activation-effects.js','moemon.js','moemon-entry-data.js','moemon-entry.js','battle-layout.js','gamepad.js'])+'</body>')
# Pure browser bridge/theme adapters remain upstream implementations.
for filename,source in [('client-bridge.js',a.pro/'app/client-bridge.js'),('client-theme.js',root/'modules/theme-okayu/files/app/client-theme.js')]:
 shutil.copy2(source,extras/filename)
# Android-only theme choices share the Pro layout and replace its palette.
theme=extras/'client-theme.js';code=theme.read_text()
code=code.replace("const okayu = ps.prefs.theme === 'okayu';", "const okayu = ['okayu','gura','raora','cecilia','amelia','baelz'].includes(ps.prefs.theme);")
code=code.replace("['pro','okayu'].includes(ps.prefs.theme)", "['pro','okayu','gura','raora','cecilia','amelia','baelz'].includes(ps.prefs.theme)")
code=code.replace("node.props.children = children;", "node.props.children = children.filter(child=>!['pro','light','dark','system'].includes(child?.props?.value)); for(const [value,label] of [['gura','Gura'],['raora','Raora'],['cecilia','Ceci'],['amelia','Ame'],['baelz','Bae']]) if(!node.props.children.some(c=>c?.props?.value===value)) node.props.children.push(preact.h('option',{value},label));")
theme.write_text(code)
css=subprocess.check_output(['node','-e',"const p=require(process.argv[1]);process.stdout.write(p.tokenize(require(process.argv[2]))+'\\n'+p.css)",str(root/'modules/theme-okayu/files/app/theme-palette.cjs'),str(a.pro/'app/client-theme-css.cjs')]).decode()
(extras/'theme.css').write_text(css)
html=html.replace('</head>','<link rel="stylesheet" href="/okayu/theme.css"><link rel="stylesheet" href="/okayu/combat-skin.css"><link rel="stylesheet" href="/okayu/ui-surfaces.css"><link rel="stylesheet" href="/okayu/teambuilder.css"><link rel="stylesheet" href="/okayu/home-dashboard.css"><link rel="stylesheet" href="/okayu/room-surfaces.css"><link rel="stylesheet" href="/okayu/menu-controls.css"><link rel="stylesheet" href="/okayu/battle-windows.css"><link rel="stylesheet" href="/okayu/gamepad.css"></head>')
seed="<script>if(location.hash==='#hellodex')history.replaceState(null,'',location.pathname+location.search);try{let p=JSON.parse(localStorage.getItem('showdown_prefs')||'{}');if(!p.okayuDefaultThemeVersion){p.theme='okayu';p.okayuDefaultThemeVersion=1;localStorage.setItem('showdown_prefs',JSON.stringify(p));}}catch{}document.documentElement.classList.add('showdown-pro','showdown-okayu','dark','showdown-new-client');</script>"
startup_assets=root/'android/app/src/main/assets/android'
for name in ('i18n-messages.js','i18n.js'):
 shutil.copy2(startup_assets/name,extras/name)
locale_data=''.join('<script defer src="/data/text/'+lang+'.js"></script>' for lang in ('es','ja'))
html,locale_insertions=re.subn(r'<script defer src="/data/text/en[.]js[^"]*"></script>',
 lambda match:match[0]+locale_data,html)
if locale_insertions!=1:raise RuntimeError('English client catalog entry no longer matches')
locale_head='<script src="/okayu/i18n-messages.js"></script><script src="/okayu/i18n.js"></script>'
startup_head=locale_head+'<style>'+ (startup_assets/'startup.css').read_text()+'</style><script>'+ (startup_assets/'startup.js').read_text()+'</script>'
html=html.replace('<html>', '<html data-okayu-startup>',1).replace('<head>', '<head>'+startup_head,1)
startup_body='''<div id="okayu-startup">
 <img src="/okayu/okayu-icon.png" alt="Pokemon Okayu" width="96" height="96">
 <p role="status"></p><button type="button" hidden></button>
</div>'''
html=html.replace('<body>', '<body>'+seed+startup_body,1)
html=html.replace('<script defer src="/okayu/bridge.js"></script>','<script defer src="/okayu/bridge.js"></script><script defer src="/okayu/client-bridge.js"></script><script defer src="/okayu/client-theme.js"></script>')
showdex=a.pro/'build/okayu-update-showdex'
if not showdex.is_dir():showdex=a.pro/'build/showdex'
if showdex.is_dir():
 shutil.copytree(showdex,out/'showdex',dirs_exist_ok=True)
 bundle=out/'showdex/main.js';text=bundle.read_text();text=text.replace('STANDALONE_RESOURCE_PROTOCOL:"showdown-pro"','STANDALONE_RESOURCE_PROTOCOL:"https"').replace('STANDALONE_RESOURCE_PREFIX:"showdex"','STANDALONE_RESOURCE_PREFIX:"appassets.androidplatform.net/showdex"');theme_case='case"okayu":case"pro":return"dark"'
 if text.count(theme_case)!=1:raise RuntimeError('Showdex theme adapter no longer matches')
 text=text.replace(theme_case,'case"okayu":case"gura":case"raora":case"cecilia":case"amelia":case"baelz":return"light";case"pro":return"dark"')
 # Register the module for manual access, without opening it during Android startup.
 hellodex_start='debug("Attempting to open the Hellodex w/ roomId",this.roomId),this.open(),this.endTimer("(hellodex enabled)")'
 if text.count(hellodex_start)!=1:raise RuntimeError('Showdex Hellodex startup adapter no longer matches')
 text=text.replace(hellodex_start,'debug("Hellodex available on request",this.roomId),this.endTimer("(hellodex enabled)")')
 bundle.write_text(text)
 html=html.replace('<script defer src="/okayu/battle-layout.js"></script>','<script defer src="/showdex/main.js"></script><script defer src="/okayu/battle-layout.js"></script>')
plus=a.pro/'vendor/browser-addons/showdownPlus'
if plus.is_dir():
 shutil.copytree(plus,out/'plus',dirs_exist_ok=True)
 panels=out/'plus/ui/panels.js'
 panel_text=panels.read_text()
 panel_update='function C(t,e){'
 if panel_text.count(panel_update)!=1:raise RuntimeError('Showdown+ health panel adapter no longer matches')
 statbar='t.$statbar[0].querySelector(".status")'
 if panel_text.count(statbar)!=1:raise RuntimeError('Showdown+ status chip adapter no longer matches')
 panel_text=panel_text.replace(statbar,'t.$statbar?.[0]?.querySelector(".status")')
 panels.write_text(panel_text.replace(panel_update,'window.__okayuPrepareHealthPanel=q;'+panel_update))
 background_lock=json.loads((root/'android/backgrounds.lock.json').read_text())
 for name,expected_hash in background_lock['files'].items():
  asset=out/'plus/bg'/name
  if not asset.is_file() or hashlib.sha256(asset.read_bytes()).hexdigest()!=expected_hash:raise RuntimeError('Showdown+ background missing or incompatible: '+name)
 for asset in sorted((root/'android/backgrounds').glob('*.webp')):
  shutil.copy2(asset,out/'plus/bg'/asset.name)
 catalog=json.loads(subprocess.check_output(['node','-p','JSON.stringify(require(process.argv[1]).files)',str(extras/'backgrounds.js')]))
 if set(catalog)!=(set(background_lock['files']) | {asset.name for asset in (root/'android/backgrounds').glob('*.webp')}):
  raise RuntimeError('Android background catalog and assets differ')
 # Reuse Showdown+'s anchor path so animation offsets, FX and tooltips agree.
 page=out/'plus/page.js';text=page.read_text();old='return anchored(anchor, place);'
 if text.count(old)!=1:raise RuntimeError('Showdown+ anchor adapter no longer matches')
 text=text.replace(old,'return anchored(window.okayuBattlePerspective?.anchor(scene, sp, anchor) || anchor, place);')
 placement_reset='        if (this.sp) syncCoords(this);'
 if text.count(placement_reset)!=1:raise RuntimeError('Showdown+ sprite initialization no longer matches')
 text=text.replace(placement_reset,'''        window.okayuBattlePerspective?.prepareSprite(this);
'''+placement_reset)
 # Android already reserves space over the allied HP cards.
 lift='if (content && content.h * height < SHORT_HEIGHT) cy -= SHORT_LIFT;'
 if text.count(lift)!=1:raise RuntimeError('Showdown+ short sprite placement no longer matches')
 text=text.replace(lift,'''const dock = window.okayuBattlePerspective?.plusDock(this, obj);
        if (dock && mine && content) {
          cx = dock.cx + anim.x + (0.5 - content.x - content.w / 2) * width;
          cy = dock.bottom + anim.y + (0.5 - content.y - content.h) * height;
        }''')
 text=text.replace('window.__phdPlacementOf = placementOf;', '''window.__phdPlacementOf = placementOf;
  window.__okayuPlusHitbox = sprite => hitboxOf(actionUrl(sprite, ""));
  window.__okayuPrepareSummon = sprite => {
    const url = sprite?.sp && placementOf(sprite.sp) && actionUrl(sprite, "");
    if (!url || hitboxDone.has(url)) return;
    hitboxOf(url);
    return new Promise(resolve => (hitboxWaiters[url] = hitboxWaiters[url] || []).push(resolve));
  };''')
 moemon_pos='const css = pos.apply(this, arguments);'
 if text.count(moemon_pos)!=1:raise RuntimeError('Showdown+ scene position adapter no longer matches')
 text=text.replace(moemon_pos,moemon_pos+'\n      const moemon = window.okayuBattlePerspective?.moemonPosition(this, loc, obj, css, pos);\n      if (moemon) return moemon;')
 action='return (cache.kinds[kind] = m && phdSpriteUrl(list, m[3], kind, (m[1] || "") + (m[2] || "")));'
 if text.count(action)!=1:raise RuntimeError('Showdown+ action resolver no longer matches')
 text=text.replace('if (kind in cache.kinds) return cache.kinds[kind];', '')
 text=text.replace(action,'const url = kind in cache.kinds ? cache.kinds[kind] : (cache.kinds[kind] = m && phdSpriteUrl(list, m[3], kind, (m[1] || "") + (m[2] || ""))); return url && (!window.okayuOffline || window.okayuOffline.plusAsset(url)) ? url : null;')
 playback='if (sprite.__phdToken !== token || !el || !el[0].isConnected) return;'
 if text.count(playback)!=1:raise RuntimeError('Showdown+ playback adapter no longer matches')
 text=text.replace(playback,playback+'\n      if (window.okayuOffline?.active(sprite.scene?.battle?.id) && !loadedImages[url]?.naturalWidth) return;')
 # Share the original Tera artwork and timing with static sprites, using their actual stage box.
 tera_anchor='  function playMorphFx(scene, sprite, fx, pivot) {'
 if text.count(tera_anchor)!=1:raise RuntimeError('Showdown+ Tera animation adapter no longer matches')
 text=text.replace(tera_anchor,'''  window.__okayuPlusTera = (sprite, box) => {
    const fx = MORPH_FX.terra;
    const view = sprite.isFrontSprite ? "front" : "back";
    const url = fx.urls[view];
    if (!fx.table?.[view] || !fx.size[view]) return;
    const scale = Math.max(.45, Math.min(1.3, Math.max(box.width, box.height) / 128));
    const pivot = { ox: box.left + box.width / 2, oy: box.top + box.height, scale };
    return {
      url, frame: morphFrame(fx, pivot, view), shrinkAt: fx.shrinkAt, reveal: fx.reveal,
      shrink: MORPH_SHRINK, grow: MORPH_GROW, duration: durations[url] || fx.length,
      playSound: () => playStatSound(fx.sound),
    };
  };

'''+tera_anchor)
 page.write_text(text)
 tera=out/'plus/tera.js'
 tera_text=tera.read_text()
 idle_resolver='r=window.__phdActionUrl,'
 if tera_text.count(idle_resolver)!=1:raise RuntimeError('Showdown+ Tera texture adapter no longer matches')
 tera.write_text(tera_text.replace(idle_resolver,'''r=(sprite,kind)=>{
  if(sprite?.sp?.okayuMoemon||sprite?.sp?.okayuEmerald)return kind ? null : new URL(sprite.sp.url, location.href).href;
  return window.__phdActionUrl(sprite,kind);
 },'''))
 api="""const changes=[],messages=[];const stored=()=>JSON.parse(localStorage.getItem('okayu.plus')||'{}');const browser={storage:{local:{get:async keys=>{const all=stored();if(keys==null)return all;if(typeof keys==='string')return {[keys]:all[keys]};return Object.fromEntries((Array.isArray(keys)?keys:Object.keys(keys)).map(k=>[k,all[k]??keys[k]]));},set:async values=>{const all=stored(),change={};for(const [k,v] of Object.entries(values)){change[k]={oldValue:all[k],newValue:v};all[k]=v;}localStorage.setItem('okayu.plus',JSON.stringify(all));changes.forEach(f=>f(change,'local'));}},onChanged:{addListener:f=>changes.push(f)}},runtime:{getURL:file=>new URL('/plus/'+file.replace(/^\\//,''),location.origin).href,onMessage:{addListener:f=>messages.push(f)},sendMessage:async message=>{for(const f of messages){const result=f(message,{});if(result!==undefined)return await result;}}}};const chrome={runtime:browser.runtime};window.okayuPlusStorage=browser.storage.local;"""
 code='(()=>{'+api+'\n'+'\n'.join((plus/name).read_text() for name in ['config.js','patch.js','background-electron.js','css-assets.js','loader.js'])+'\n})();'
 (extras/'plus-loader.js').write_text(code)
 html=html.replace('<script defer src="/okayu/battle-layout.js"></script>','<script defer src="/okayu/plus-loader.js"></script><script defer src="/okayu/showdown-plus-panels.js"></script><script defer src="/okayu/battle-layout.js"></script>')
 html=html.replace('</head>','<link rel="stylesheet" href="/okayu/showdown-plus.css"></head>')
 node="const fs=require('fs'),p=process.argv[1],c=require(p+'/config-node.cjs'),list=c.phdParseList(fs.readFileSync(p+'/sprites.txt','utf8')),out={};for(const name of new Set([...Object.keys(list.folders),...Object.keys(list.aliases)]))for(const dir of ['ani','ani-back','ani-shiny','ani-back-shiny']){const url=c.phdRedirectUrl(list,dir,name);if(url)out['/sprites/'+dir+'/'+name+'.gif']=url;}process.stdout.write(JSON.stringify(out));"
 (out/'plus/redirects.json').write_bytes(subprocess.check_output(['node','-e',node,str(plus)]))
 node=r"""const fs=require('fs'), p=process.argv[1], vm=require('vm');
 const raw=fs.readFileSync(p+'/config.js','utf8');
 const api=vm.runInNewContext(raw+'\n;({phdParseList, phdSpriteUrl})');
 const list=api.phdParseList(fs.readFileSync(p+'/sprites.txt','utf8')), result={};
 for(const name of new Set([...Object.keys(list.folders),...Object.keys(list.aliases)])){
  for(const view of ['', '-back', '-shiny', '-back-shiny']){
   const urls=['','tap','physical','special'].map(kind=>api.phdSpriteUrl(list,name,kind,view)).filter(Boolean);
   if(urls.length)result['/sprites/ani'+view+'/'+name+'.gif']=urls;
  }
 }
 console.log(JSON.stringify(result));"""
 (out/'plus/offline-sprites.json').write_bytes(subprocess.check_output(['node','-e',node,str(plus)]))

(out/'index.html').write_text(html)
(out/'okayu/bridge.js').write_text('''(()=>{let serial=0;const pending=new Map();window.okayuBridge={request(method,value){return new Promise((resolve,reject)=>{const id=String(++serial),timer=setTimeout(()=>{pending.delete(id);reject(Error('Native request timed out'));},30000);pending.set(id,{resolve,reject,timer});okayuNative.postMessage(JSON.stringify({id,method,value}));});}};window.showdownProEvents={receive(){},sent(){},themeStyleReady:()=>Promise.resolve(true)};okayuNative.onmessage=e=>{const r=JSON.parse(e.data),p=pending.get(r.id);if(!p)return;clearTimeout(p.timer);pending.delete(r.id);r.error?p.reject(Error(window.okayuI18n?.t(r.error)||r.error)):p.resolve(r.value);};window.open=(url)=>{const target=new URL(url,location.href);if(target.protocol==='https:')okayuBridge.request('external.open',target.href).catch(console.error);return null;};if(window.PSLoginServer)PSLoginServer.rawQuery=(act,data)=>okayuBridge.request('login.query',{...data,act});})();''')
# Data scripts missing from the source release are captured once and hashed.
urls=set(re.findall(r'(?:src|href)="(/data/[^"?]+)',html));urls.update(['/data/graphics.js','/data/text/en.js'])
def fetch(url):
 dest=out/url.lstrip('/');dest.parent.mkdir(parents=True,exist_ok=True)
 cached=cache/url.lstrip('/')
 if cached.is_file():shutil.copy2(cached,dest)
 if not dest.exists():
  print('Fetching',url,flush=True)
  with urllib.request.urlopen(urllib.request.Request('https://play.pokemonshowdown.com'+url,headers={'User-Agent':'Mozilla/5.0'}),timeout=60) as response:dest.write_bytes(response.read())
 if url not in lock or hashlib.sha256(dest.read_bytes()).hexdigest()!=lock[url]:raise RuntimeError('Data hash mismatch: '+url)
 if not cached.exists():cached.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(dest,cached)
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:list(pool.map(fetch,sorted(urls)))
notices=out/'notices';notices.mkdir();shutil.copy2(root/'LICENSE',notices/'LICENSE');shutil.copy2(root/'AI_DISCLOSURE.md',notices/'AI_DISCLOSURE.md');shutil.copy2(root/'THIRD_PARTY_NOTICES.md',notices/'THIRD_PARTY_NOTICES.md');shutil.copy2(root/'android/FAN_PROJECT_NOTICE.md',notices/'FAN_PROJECT_NOTICE.md')
# Attach to actual scene entrances after the engine queues its own movement.
battle_script=out/'data/graphics.js'
battle_code=battle_script.read_text()
for method in ['animSummon','animDragIn']:
 start=battle_code.rindex(f'{method}=function {method}(pokemon,slot')
 wait=battle_code.index('this.scene.waitFor(this.$el);',start)
 if wait > battle_code.index('};_proto3.',start):
  raise RuntimeError(f'No entry animation queue in {method}')
 battle_code=battle_code[:wait]+'window.okayuMoemonEntry?.queue(this,pokemon);\n'+battle_code[wait:]
for method, prefix, returning in [('animSummon','pokemon,slot','false'),('animUnsummon','pokemon,instant','true')]:
 start=battle_code.rindex(f'{method}=function {method}({prefix}')
 effect=battle_code.index("this.scene.showEffect('pokeball',",start)
 if effect > battle_code.index('};_proto3.',start):
  raise RuntimeError(f'No native Poké Ball effect in {method}')
 play=f'window.okayuBalls?.play(this,pokemon,{returning})'
 if returning=='true':
  battle_code=battle_code[:effect]+f'if (window.okayuBalls?.motionEnabled() !== false && !{play}) '+battle_code[effect:]
 else:
  cry=battle_code.index('if(this.cryurl){',start)
  battle_code=battle_code[:effect]+'if (!okayuBallPlayed && window.okayuBalls?.motionEnabled() !== false) '+battle_code[effect:]
  battle_code=battle_code[:cry]+f'var okayuBallPlayed={play};\nif(this.cryurl&&!okayuBallPlayed){{'+battle_code[cry+len('if(this.cryurl){'):]
summon_start=battle_code.rindex('animSummon=function animSummon(pokemon,slot')
materialize=battle_code.index('if(this.scene.gen<=4){',summon_start)
shiny=battle_code.index('if(this.sp.shiny',materialize)
if battle_code[materialize:shiny].count('this.delay(this.scene.timeOffset+300/this.scene.acceleration)')!=2:
 raise RuntimeError('Unexpected native materialization timing')
battle_code=battle_code[:materialize]+'''this.delay(this.scene.timeOffset+(okayuBallPlayed||300)/this.scene.acceleration).anim({
x:this.x,
y:this.y,
z:this.z,
time:400/this.scene.acceleration
});
'''+battle_code[shiny:]
hidden_pos="y:this.y-10,\nz:this.z,\nscale:0,"
hidden=battle_code.index(hidden_pos,summon_start,materialize)
battle_code=battle_code[:hidden]+battle_code[hidden:].replace(hidden_pos,hidden_pos.replace('this.y-10','this.y'),1)
# The core sprite swap remains responsible for updating the resolved form and size.
for old,new in [
 ('stopAnimation=function stopAnimation(){\nthis.interruptionCount++;','stopAnimation=function stopAnimation(){\nthis.interruptionCount++;\nwindow.okayuActivations?.stop(this);'),
 ('reset=function reset(){\nthis.updateGen();','reset=function reset(){\nwindow.okayuActivations?.interrupt(this);\nthis.updateGen();'),
 ('destroy=function destroy(){\nthis.log.destroy();','destroy=function destroy(){\nwindow.okayuActivations?.interrupt(this);\nthis.log.destroy();'),
 ('if(useSpeciesAnim&&!skipAnim){','if(useSpeciesAnim&&!skipAnim&&!okayuMorph){'),
 ('var scene=this.scene;\nif(useSpeciesAnim', 'var scene=this.scene;\nvar okayuMorph=window.okayuActivations?.selected(scene,pokemon,oldsp);\nif(useSpeciesAnim'),
 ('if(skipAnim){\nthis.$el.replaceWith($newEl);', '''if(okayuMorph&&oldsp.url!==sp.url)$newEl.one('error',function(){this.src=oldsp.url;});
if(okayuMorph&&!skipAnim&&window.okayuActivations.replace(this,pokemon,oldsp,function(){
window.okayuBattlePerspective?.prepareSprite(_this8);
_this8.$el.replaceWith($newEl);
_this8.$el=$newEl;
_this8.animReset();
})){
// Custom activation handled the handoff.
}else if(skipAnim){
this.$el.replaceWith($newEl);'''),
]:
 if battle_code.count(old)!=1:raise RuntimeError('Activation sprite adapter no longer matches pinned client')
 battle_code=battle_code.replace(old,new)
battle_script.write_text(battle_code)
battle_script=out/'js/battle.js'
battle_code=battle_script.read_text()
for old,new in [
 ("this.scene.runOtherAnim('zpower',[_poke17]);",
  "if(!window.okayuActivations?.standalone(this.scene,_poke17,'z'))this.scene.runOtherAnim('zpower',[_poke17]);"),
 ('this.scene.animTransform(_poke27,true,true);',
  'if(window.okayuActivations)window.okayuActivations.details(this,_poke27,args,nextArgs);else this.scene.animTransform(_poke27,true,true);'),
 ('_poke30.item=_item4.name;\n}',"_poke30.item=_item4.name;\n}\nwindow.okayuActivations?.standalone(this.scene,_poke30,'mega');"),
 ('_poke31.teraType=type;','var okayuAlreadyTera=!!_poke31.terastallized;\n_poke31.teraType=type;'),
 ('this.scene.animTransform(_poke31,true,lockForme);',
  'if(window.okayuActivations)window.okayuActivations.tera(this,_poke31,lockForme,type,okayuAlreadyTera);else this.scene.animTransform(_poke31,true,lockForme);'),
 ("_poke32.addVolatile('dynamax',!!args[3]);\nthis.scene.animTransform(_poke32,true);",
  "var okayuAlreadyMax=!!_poke32.volatiles.dynamax;\n_poke32.addVolatile('dynamax',!!args[3]);\n"
  "if(window.okayuActivations)window.okayuActivations.transform(this,_poke32,true,undefined,kwArgs.silent||okayuAlreadyMax?'instant':'dynamax');else this.scene.animTransform(_poke32,true);"),
 ("_poke33.removeVolatile(_effect16.id);",
  "_poke33.removeVolatile(_effect16.id);\nif(kwArgs.silent&&_effect16.id==='dynamax')window.okayuActivations?.restore(this,_poke33);"),
 ('this.battle.scene.animSummon(pokemon,slot);','if(!window.okayuBalls?.deferSummon(this.battle.scene,pokemon,slot))this.battle.scene.animSummon(pokemon,slot);'),
 ('if(this.scene.maybeCloseMessagebar(args,kwArgs)){','if(!window.okayuBalls?.collecting(this.scene)&&this.scene.maybeCloseMessagebar(args,kwArgs)){'),
 ('this.run(this.stepQueue[this.currentStep]);\nthis.currentStep++;','var okayuOpening=window.okayuBalls?.opening(this);\nif(okayuOpening){\n animations=okayuOpening;\n break;\n}\nthis.run(this.stepQueue[this.currentStep]);\nthis.currentStep++;'),
]:
 if battle_code.count(old)!=1:raise RuntimeError('Battle protocol adapter no longer matches pinned client: '+old)
 battle_code=battle_code.replace(old,new)
battle_script.write_text(battle_code)
files={str(f.relative_to(out)):hashlib.sha256(f.read_bytes()).hexdigest() for f in out.rglob('*') if f.is_file() and f.name!='provenance.json'}
(out/'provenance.json').write_text(json.dumps({'upstreamCommit':'f7dac498bb00b920227a32502267d7de358ae965','license':'AGPL-3.0','phase':'prototype','excluded':['glass','streamer'],'files':files},indent=2)+'\n')
print('Packaged',len(files),'files')
