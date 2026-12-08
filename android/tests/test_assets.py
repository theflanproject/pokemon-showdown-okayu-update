import base64,hashlib,json,unittest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
ASSETS=ROOT/'app/src/main/assets/client'
class PackagedClient(unittest.TestCase):
 def test_all_packaged_hashes(self):
  manifest=json.loads((ASSETS/'provenance.json').read_text())
  for name,expected in manifest['files'].items():
   with self.subTest(name=name):self.assertEqual(hashlib.sha256((ASSETS/name).read_bytes()).hexdigest(),expected)
 def test_no_desktop_runtime_or_glass(self):
  html=(ASSETS/'index.html').read_text()
  for forbidden in ['electron','streamer-mode','okayu-glass','file://','chrome-extension://']:self.assertNotIn(forbidden,html)
  self.assertIn('/showdex/main.js',html);self.assertIn('/okayu/plus-loader.js',html)
 def test_local_data_matches_lock(self):
  for name,expected in json.loads((ROOT/'client-data.lock.json').read_text()).items():
   with self.subTest(name=name):
    # Packaging verifies the upstream graphics archive before applying Android adapters.
    base=ROOT/'build/data-cache' if name=='/data/graphics.js' else ASSETS
    self.assertEqual(hashlib.sha256((base/name.lstrip('/')).read_bytes()).hexdigest(),expected)
 def test_offline_entry_and_worker_are_packaged(self):
  html=(ASSETS/'index.html').read_text()
  self.assertIn('/okayu/offline/client.js',html)
  offline=ASSETS/'okayu/offline'
  for name in ['client.js','worker.js','screen.css','trainers.json','formats.json']:self.assertTrue((offline/name).is_file(),name)
  self.assertGreater(len(json.loads((offline/'trainers.json').read_text())),0)
  catalog=json.loads((offline/'formats.json').read_text())
  self.assertTrue({'gen3ou','gen9ou','gen9doublesou','gen9nationaldex','gen9vgc2025regi','gen9randombattle'}<={entry['id'] for entry in catalog})
 def test_inventory_and_pokemon_icons_are_available_offline(self):
  for name in ['itemicons-sheet.png','pokemonicons-sheet.png']:
   self.assertTrue((ASSETS/'sprites'/name).read_bytes().startswith(b'\x89PNG'))
 def test_mechanic_icons_are_available_offline(self):
  icons=ASSETS/'okayu/mechanic-icons'
  for name in ['max.png','mega.png','terastal.png','zmove.png']:
   self.assertTrue((icons/name).read_bytes().startswith(b'\x89PNG'))
  self.assertTrue((icons/'LICENSE-MPL-2.0.txt').is_file())
 def test_moemon_adapter_is_packaged(self):
  html=(ASSETS/'index.html').read_text()
  for name in ['moemon.js','moemon.css']:
   self.assertIn('/okayu/'+name,html)
   self.assertTrue((ASSETS/'okayu'/name).is_file())
  pack=json.loads((ASSETS/'okayu/moemon-pack.json').read_text())
  self.assertEqual(pack['schema'],'okayu-moemon-1')
  self.assertTrue({'manaphy','alomomola','empoleon','toxapex','samurotthisui','gastrodoneast','unowng'}<=set(pack['species']))
  self.assertGreater(len(pack['species']['charizard']),6)
  self.assertTrue(any(int.from_bytes(base64.b64decode(v['frames'][2])[16:20],'big')>64
                      for v in pack['species']['porygonz']))
  for variants in pack['species'].values():
   for variant in variants:
    frames=[base64.b64decode(frame,validate=True) for frame in variant['frames']]
    self.assertEqual(len(frames),4)
    self.assertEqual(hashlib.sha256(b''.join(frames)).hexdigest(),variant['sha256'])
 def test_unleashed_catalog_and_frames(self):
  bundle=(ASSETS/'okayu/moemon-unleashed.json').read_bytes()
  self.assertEqual(bundle,(ROOT/'moemon/Moemon-Unleashed.json').read_bytes())
  pack=json.loads(bundle)
  expected_counts={
   'orbeetle':1,'orbeetlegmax':1,'indeedee':2,'indeedeef':2,
   'zarude':1,'zarudedada':1,'glastrier':2,'calyrexice':2,'enamorus':2,'enamorustherian':1,
   'squawkabilly':1,'squawkabillyblue':1,'squawkabillyyellow':1,'squawkabillywhite':1,
   'bramblin':2,'brambleghast':2,'wiglett':1,'wugtrio':1,
   'terapagos':2,'terapagosterastal':2,'terapagosstellar':3,
   'ironleaves':2,'ironboulder':2,'ironcrown':2,
   'pikachualola':1,'pikachucosplay':1,'pikachugmax':1,'garchompmegaz':1,'zaciancrowned':1,
   'tatsugiridroopy':1,'tatsugiristretchy':1,'tatsugiricurlymega':1,'tatsugiridroopymega':1,
   'tatsugiristretchymega':1,'gimmighoulroaming':1,'urshifugmax':1,'urshifurapidstrikegmax':1,
   'raichumegax':1,'raichumegay':1,'floettemega':2,'heatranmega':1,'staraptormega':2,'greninjamega':1,
   'tauros':2,'taurospaldeacombat':2,'taurospaldeablaze':2,'taurospaldeaaqua':2,
   'meganiummega':2,'skarmorymega':1,'delphoxmega':2,'baxcaliburmega':1,
   'excadrillmega':2,'pyroarmega':1,'hawluchamega':2,'clefablemega':3,'malamarmega':2,
   'drampamega':1,'victreebelmega':2,'necrozmaduskmane':2,'necrozmadawnwings':2,
   'ogerpontealtera':2,'ogerponwellspringtera':2,'ogerponhearthflametera':2,'ogerponcornerstonetera':2,
  }
  self.assertEqual(pack['schema'],'okayu-moemon-1')
  self.assertEqual({key:len(variants) for key,variants in pack['species'].items()},expected_counts)
  original=json.loads((ASSETS/'okayu/moemon-pack.json').read_text())['species']
  self.assertTrue({'urshifu','urshifurapidstrike'}<=original.keys())
  self.assertEqual(original.keys() & pack['species'].keys(),{'tauros'})
  ids=set()
  for key,variants in pack['species'].items():
   with self.subTest(key=key):
    numbers=[3,4] if key=='tauros' else list(range(1,expected_counts[key]+1))
    self.assertEqual([variant['number'] for variant in variants],numbers)
    for variant in variants:
     self.assertNotIn(variant['id'],ids)
     ids.add(variant['id'])
     frames=[base64.b64decode(frame,validate=True) for frame in variant['frames']]
     self.assertEqual(len(frames),4)
     self.assertTrue(all(frame.startswith(b'\x89PNG\r\n\x1a\n') for frame in frames))
     self.assertEqual(hashlib.sha256(b''.join(frames)).hexdigest(),variant['sha256'])
 def test_greninja_rocket_is_only_a_mega(self):
  original=json.loads((ASSETS/'okayu/moemon-pack.json').read_text())['species']
  unleashed=json.loads((ASSETS/'okayu/moemon-unleashed.json').read_text())['species']
  rocket='66416187b10685f0d4c89f3b84a13d090103bce29dc6f94d2e20f3d7d19b934b'
  self.assertFalse(any(design['sha256']==rocket for variants in original.values() for design in variants))
  self.assertEqual([design['id'] for design in original['greninja']],
                   ['224de21fc3abce7b','3027d6c34c78c012','281fa2dd2471b3bc'])
  self.assertEqual(original['greninjaash'][0]['id'],'1abc404653eb172c')
  mega_rocket='b2174d41a4537d053b4c847ff059f3b59913dba8835896e2ada285ad1c4efb2a'
  self.assertEqual([key for key, variants in unleashed.items() if any(d['sha256']==mega_rocket for d in variants)],
                   ['greninjamega'])
 def test_origin_art_preserves_original_frames_and_ids(self):
  pack=json.loads((ASSETS/'okayu/moemon-pack.json').read_text())['species']
  unleashed=json.loads((ASSETS/'okayu/moemon-unleashed.json').read_text())['species']
  beta=json.loads((ASSETS/'okayu/moemon-beta.json').read_text())
  for species,bases,variant,sha in [
   ('dialga',['fad78413bb549af1','16fdf088c91b9cd9','729509212ed370fa','087226382bfade89'],
    '97721b79dacc1d43','0ff15db41e21573a1a955b094b76f278b9e4a3dc484af805920e8e21bcce4421'),
   ('palkia',['e8ffde2504e91115','e4220afa3241f545'],
    '99109c8d5e9d2029','26849de909fff5aa40fee48dd71d0350d2887235fc99430c65d61b49a5521d24'),
  ]:
   origin=species+'origin'
   self.assertEqual([v['id'] for v in pack[species]],bases)
   self.assertEqual([(v['id'],v['sha256']) for v in pack[origin]],[(variant,sha)])
   self.assertNotIn(origin,beta)
   self.assertNotIn(origin,unleashed)
 def test_mechanic_activations_are_packaged(self):
  html=(ASSETS/'index.html').read_text()
  for name in ['activation-effects.js','activation-effects.css']:
   self.assertIn('/okayu/'+name,html)
   self.assertTrue((ASSETS/'okayu'/name).is_file(),name)
  for mechanic in ['mega','dynamax','tera','z']:
   data=(ASSETS/'okayu'/f'activation-{mechanic}.wav').read_bytes()
   self.assertEqual((data[:4],data[8:12]),(b'RIFF',b'WAVE'))
 def test_battle_audio_fallback_is_packaged(self):
  self.assertTrue((ASSETS/'audio/okayu-arena.ogg').read_bytes().startswith(b'OggS'))
  for name in ['battle-extras.js','battle-extras.css']:
   self.assertTrue((ASSETS/'okayu'/name).is_file(),name)
