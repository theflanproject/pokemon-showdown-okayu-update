const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const source = path.join(__dirname, '../app/src/main/assets/android');

function setup({game, languages = [], store = new Map()} = {}) {
  const events = [];
  const native = [];
  const prefs = {serversettings: {language: game}, subscribe(fn) { this.notify = fn; }};
  const context = {
    PS: {prefs}, navigator: {languages},
    document: {documentElement: {}},
    localStorage: {
      getItem: key => store.get(key),
      setItem: (key, value) => store.set(key, value),
    },
    okayuBridge: {request(method, data) { native.push([method, data.mode, data.language]); return Promise.resolve(); }},
    Event, addEventListener() {}, dispatchEvent(event) { events.push(event.type); },
  };
  context.window = context;
  for (const name of ['i18n-messages.js', 'i18n.js']) {
    vm.runInNewContext(fs.readFileSync(path.join(source, name), 'utf8'), context);
  }
  return {context, native, events, prefs, locale: context.okayuI18n, store};
}

test('automatic uses real game preference, then system regions, then Spanish', () => {
  const {locale, prefs, events, native} = setup({game: 'japanese', languages: ['en-US']});
  assert.equal(locale.mode, 'auto');
  assert.equal(locale.language(), 'ja');
  prefs.serversettings.language = undefined;
  prefs.notify();
  assert.equal(locale.language(), 'en');
  assert.deepEqual(events, ['okayu:locale', 'okayu:locale']);
  assert.deepEqual(native, [['ui.language', 'auto', 'ja'], ['ui.language', 'auto', 'en']]);
  assert.equal(setup({languages: ['pt-BR', 'ja_JP']}).locale.language(), 'ja');
  assert.equal(setup({game: 'unknown', languages: ['fr-CA']}).locale.language(), 'es');
});

test('manual choice survives restart and takes precedence without modifying game preferences', () => {
  const {locale, prefs, store} = setup({game: 'spanish', languages: ['ja']});
  locale.set('en');
  locale.set('invalid');
  assert.equal(locale.language(), 'en');
  assert.equal(prefs.serversettings.language, 'spanish');
  const next = setup({game: 'spanish', store});
  assert.equal(next.locale.mode, 'en');
  next.locale.set('auto');
  assert.equal(next.locale.language(), 'es');
});

test('catalog interpolation, interface fallback and original species fallback', () => {
  const {locale, context} = setup({game: 'japanese'});
  assert.equal(locale.t('battle.dynamax.restriction', {species: 'ザシアン'}), 'ザシアンはダイマックスできません');
  assert.equal(locale.phrase('Ability', 'Habilidad'), 'とくせい');
  assert.equal(locale.t('Unknown error'), 'Unknown error');
  assert.equal(locale.name({name: 'Zacian'}), 'Zacian');
  locale.set('en');
  assert.equal(locale.t('Back'), 'Back');
  locale.set('es');
  assert.equal(locale.t('battle.dynamax.restriction', {species: 'Zacian'}), 'Zacian no puede hacer Dinamax');
  assert.equal(locale.t('Back'), 'Volver');
  for (const [id, labels] of Object.entries(context.okayuMessages)) {
    assert(labels.es && labels.ja, 'Missing translation: ' + id);
    const tokens = value => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
    assert.deepEqual(tokens(labels.ja), tokens(labels.en || id), id);
    assert.deepEqual(tokens(labels.es), tokens(labels.en || id), id);
  }
});
