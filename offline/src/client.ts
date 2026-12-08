import {difficulties, freeRuleset, type BattleMode, type CatalogGame, type GameType, type Match, type Result, type Ruleset, type ValidationCommand, type ValidationEvent} from './protocol.ts';
import {RoomTransport, type Showdown} from './transport.ts';
import {OfflineStore} from './store.ts';
import {randomOpponentName} from './opponent-names.ts';
import {defaultRules, loadRules, loadValidationCatalog, modeLabel, renderRules} from './rules-view.ts';
import type * as Media from './media.ts';

type BallMember = {species: string; name?: string; pokeball?: string; shiny?: boolean};
type SpriteMember = {speciesForme?: string; getSpeciesForme?(): string; shiny?: boolean; volatiles?: {dynamax?: unknown[]}; side?: {battle?: {id: string; atQueueEnd?: boolean}}};
type Sprite = {url: string; cryurl: string; w: number; h: number; y: number; pixelated: boolean; shiny?: boolean; okayuStatic?: boolean};
type SpriteOptions = {noScale?: boolean; dynamax?: boolean; gen?: number; shiny?: boolean; gender?: string};
type SpriteScope = 'online' | 'offline';

interface AppWindow extends Window {
  PS?: Showdown;
  Teams?: {unpack(team: string): BallMember[] | null};
  okayuMenuIcon?: (name: string) => SVGElement;
  BattleSound?: {getSound(url: string): HTMLAudioElement | undefined; muted: boolean; bgmVolume: number};
  Dex?: {
    text: {getLanguage(): string};
    species: {get(name: string): {id: string; name: string; types: string[]; spriteid?: string; exists?: boolean}};
    getPokemonIconNum(name: string, isFemale?: boolean, facingLeft?: boolean): number;
    getSpriteData(pokemon: string | SpriteMember, ...args: unknown[]): Sprite;
    getTeambuilderSprite?(pokemon: BallMember & {gender?: string}, dex?: {gen?: number}, x?: number, y?: number): string;
  };
  okayuGamepad?: {configure(swap: boolean): void; restoreFocus?(control: HTMLElement): void};
  okayuPlusStorage?: {get(keys: string[]): Promise<Record<string, unknown>>};
  okayuTeamFormats?: () => Promise<Ruleset<CatalogGame>[]>;
  okayuEmeraldSprites?: Record<string, [string, number, number]>;
  okayuEmerald?: {setMode(key: string, mode: unknown): void};
  okayuSpritePreview?: {
    get(name: string, options: SpriteOptions): Sprite | undefined;
    setScope(scope: SpriteScope): void;
    form(name: string): string;
    crySource(path: string): Promise<string | undefined>;
  };
  okayuI18n?: {phrase(en: string, es: string): string; t(id: string): string};
  okayuMoemon?: {
    staticSprite<T>(original: T, width: number, height: number, gmax: boolean, pokemon: unknown, options: unknown):
      T & {w: number; h: number; y: number; pixelated: boolean; okayuStatic: boolean; okayuStaticEnlarged: boolean};
    scopeEnabled(battle: unknown, previewLocal?: boolean): boolean;
    sprite(pokemon: unknown, front: boolean, original: object, options?: unknown, previewLocal?: boolean): Sprite | undefined;
  };
  okayuBridge?: {request(method: string, value: unknown): Promise<unknown>};
  okayuChooseTeamRules?: (name: string, format: string, trigger: HTMLElement, apply: (rule: Ruleset<CatalogGame>) => void) => void;
  okayuTeamValidation?: (packed: string, name: string, format: string, trigger: HTMLElement, approved: (rule: Ruleset<CatalogGame>) => void) => void;
  okayuOffline?: {open(): void; active(id: string): boolean; dynamaxSandbox(id: string): boolean; plusAsset(url:string): boolean; ballTeam(id: string, side: string): BallMember[] | undefined};
}

const app = window as AppWindow;
const t = (en: string, es: string) => app.okayuI18n?.phrase(en, es) ?? (app.Dex?.text.getLanguage() === 'es' ? es : en);
const icons = {custom: 'team', random: 'moves', trainers: 'flag', tower: 'trophy'} as const;
const headings = () => ({
  custom: t('Custom battle', 'Combate personalizado'), random: t('Random battle', 'Combate aleatorio'),
  trainers: t('Trainer challenge', 'Desafío de entrenadores'), tower: t('Battle Tower', 'Torre de batalla'),
});
const levels = () => [
  t('Beginner', 'Principiante'), t('Easy', 'Fácil'), t('Normal', 'Normal'), t('Hard', 'Difícil'), t('Expert', 'Experto'),
];
const gameName = (mode: Match['game']) => mode === 'singles' ? t('Singles', 'Individual') : t('Doubles', 'Dobles');
const outcomeName = (result: Result['outcome']) =>
  result === 'win' ? t('Victory', 'Victoria') : result === 'loss' ? t('Defeat', 'Derrota') : t('Draw', 'Empate');

function node<K extends keyof HTMLElementTagNameMap>(tag: K, klass = '', label = '') {
  const element = document.createElement(tag);
  element.className = klass;
  element.textContent = label;
  return element;
}

function button(label: string, action: () => void, klass = '') {
  const control = node('button', 'offline-button ' + klass, label);
  control.type = 'button';
  control.onclick = action;
  return control;
}

function select(label: string, options: ReadonlyArray<readonly [string, string]>, selected = '') {
  const row = node('label', 'offline-row');
  const input = node('select', 'offline-select');
  for (const [value, name] of options) input.add(new Option(name, value));
  if (options.some(([value]) => value === selected)) input.value = selected;
  row.append(node('span', '', label), input);
  return {row, input};
}

function setup(ps: Showdown) {
  const store = new OfflineStore(localStorage);
  const dialog = node('dialog', 'okayu-offline');
  const resultsButton = button(t('Results', 'Resultados'), showResult, 'offline-float');
  resultsButton.id = 'okayu-offline-results';
  resultsButton.hidden = true;
  let selected: Match | undefined;
  let ballTeams: Partial<Record<string, BallMember[]>> = {};
  const thisSessionRules = new Map<string, Ruleset>();
  let outcome: Result | undefined;
  let screen = 'home';
  let returnFocus: HTMLElement | null = null;
  let returnRules: (() => void) | undefined;
  let waiting = false;
  let lastNativeMode = 'online';
  let resultPending = false;
  let plusIdle = new Set<string>();
  let plusActions = new Set<string>();
  let canDownloadSprites = false;
  let spriteConnectivityKnown = false;
  let previewScope: SpriteScope | undefined;
  const spriteFallbacks = new Map<string, string>();
  const pendingSprites = new Set<string>();
  const modes = {emeraldOnline: 'placeholder', emeraldOffline: 'placeholder'};
  const emeraldIndex = app.okayuEmeraldSprites;
  const normalizeEmeraldMode = (mode: unknown) => mode === 'off' || mode === 'main' ? mode : 'placeholder';
  const notifyPreviews = () => app.dispatchEvent(new Event('okayu:sprite-styles'));
  app.okayuEmerald = {
    setMode(key, mode) {
      if (key !== 'emeraldOnline' && key !== 'emeraldOffline') return;
      modes[key] = normalizeEmeraldMode(mode);
      notifyPreviews();
      if (emeraldIndex && modes[key] !== 'off') void readPlus().catch(() => {});
    },
  };
  const emeraldPreferences = app.okayuPlusStorage?.get(Object.keys(modes)).then(values => {
    modes.emeraldOnline = normalizeEmeraldMode(values.emeraldOnline);
    modes.emeraldOffline = normalizeEmeraldMode(values.emeraldOffline);
    notifyPreviews();
    if (emeraldIndex) return readPlus();
  }).catch(() => {});
  let savingPlus = false;
  let iconSheet: HTMLImageElement | undefined;
  let iconSheetReady: Promise<void> | undefined;
  function loadIconSheet() {
    return iconSheetReady ??= new Promise(resolve => {
      const sheet = new Image();
      sheet.onload = () => { iconSheet = sheet; resolve(); };
      sheet.onerror = () => resolve();
      sheet.src = new URL('../../sprites/pokemonicons-sheet.png', import.meta.url).href;
    });
  }
  async function readPlus() {
    const list = await app.okayuBridge?.request('offline.spriteIndex', null) as {idle: string[]; actions: string[]; online: boolean} | undefined;
    if (list) {
      plusIdle = new Set(list.idle);
      plusActions = new Set(list.actions);
      canDownloadSprites = list.online;
      spriteConnectivityKnown = true;
      notifyPreviews();
    }
  }
  let pack: Awaited<ReturnType<typeof Media.readPack>>;
  let packURLs = new Map<string, string>();
  let mediaRead: Promise<typeof pack> | undefined;
  function getMedia() {
    return mediaRead ??= import('./media.ts').then(media => media.readPack()).then(value => pack = value);
  }
  function setMedia(value: typeof pack) {
    for (const url of packURLs.values()) URL.revokeObjectURL(url);
    packURLs = new Map();
    pack = value;
    mediaRead = Promise.resolve(value);
  }
  function mediaURL(asset: string) {
    const blob = pack?.assets[asset];
    if (!blob) return undefined;
    if (!packURLs.has(asset)) packURLs.set(asset, URL.createObjectURL(blob));
    return packURLs.get(asset);
  }
  let fallbackAssets = new Map<string, string>();

  const transport = new RoomTransport(ps, new URL('./worker.js', import.meta.url), {
    ready() {
      waiting = false;
      dialog.close();
      dialog.dataset.localFight = 'true';
      sync();
    },
    error(message) {
      waiting = false;
      delete dialog.dataset.localFight;
      if (!dialog.open) open();
      displayError(message);
    },
    result(result) {
      outcome = result;
      if (selected && transport.id) {
        try { store.record(transport.id, selected, result); }
        catch { dialog.dataset.storageUnavailable = 'true'; }
      }
      resultPending = true;
      sync();
    },
  });

  function localFocused() {
    return !!transport.id && [ps.panel?.id, ps.room?.id].includes(transport.id);
  }

  function sync() {
    const battleId = [ps.panel?.id, ps.room?.id].find(id => id?.startsWith('battle-'));
    if (battleId) app.okayuSpritePreview?.setScope(battleId === transport.id ? 'offline' : 'online');
    const mode = localFocused() ? 'battle' : dialog.open ? 'menu' : 'online';
    if (lastNativeMode !== mode) {
      lastNativeMode = mode;
      void app.okayuBridge?.request('offline.resources', mode).catch(() => {});
    }
    document.documentElement.toggleAttribute('data-okayu-local-battle', localFocused());
    resultsButton.hidden = !localFocused() || !outcome || dialog.open;
    const battle = transport.id ? ps.rooms[transport.id]?.battle : undefined;
    if (resultPending && localFocused() && battle?.ended && battle.atQueueEnd && !dialog.open && !document.querySelector('dialog[open]')) {
      resultPending = false;
      showResult();
    }
  }

  function show() {
    if (!dialog.open) dialog.showModal();
    sync();
  }

  function open() {
    app.okayuSpritePreview?.setScope('offline');
    returnFocus = document.activeElement as HTMLElement;
    if (outcome && localFocused()) showResult();
    else menu();
  }

  function back() {
    if (screen === 'rules' && returnRules) { returnRules(); return; }
    if (waiting) {
      waiting = false;
      transport.close();
      configure(selected?.mode ?? 'custom');
    } else if (screen === 'home' || screen === 'result') dialog.close();
    else menu();
  }

  function frame(title: string, subtitle: string, target = dialog, onBack = back) {
    target.setAttribute('aria-label', title);
    const header = node('header', 'offline-head');
    const sign = node('span', 'offline-sign');
    sign.append(app.okayuMenuIcon?.('team') || node('span', '', '◈'));
    header.append(sign, node('div', 'offline-heading'));
    header.lastElementChild!.append(node('h1', '', title), node('p', '', subtitle));
    const body = node('section', 'offline-body');
    const footer = node('footer', 'offline-footer');
    const backButton = button('‹  ' + t('Back', 'Volver'), onBack);
    backButton.dataset.okayuOfflineBack = '';
    footer.append(backButton);
    target.replaceChildren(header, body, footer);
    return {body, footer};
  }

  app.okayuTeamFormats = () => loadValidationCatalog('all', t);

  async function savedTeamRules(game: CatalogGame | 'all') {
    const catalog = await loadValidationCatalog(game, t);
    return catalog.filter(rule => rule.id && rule.group !== 'random').map(rule =>
      rule.id === freeRuleset ? {...rule, id: 'gen9' + freeRuleset + rule.game} : rule);
  }

  function teamDialog(id: string, trigger: HTMLElement) {
    const previous = document.getElementById(id) as HTMLDialogElement | null;
    if (previous?.open) return;
    previous?.remove();
    const modal = node('dialog', 'okayu-offline');
    modal.id = id;
    modal.addEventListener('close', () => {
      modal.remove();
      if (document.querySelector('dialog.okayu-offline[open]') || !trigger.isConnected) return;
      if (app.okayuGamepad?.restoreFocus) app.okayuGamepad.restoreFocus(trigger);
      else trigger.focus();
    }, {once: true});
    document.body.append(modal);
    return modal;
  }

  app.okayuChooseTeamRules = (name, format, trigger, apply) => {
    const dialog = teamDialog('okayu-team-rules', trigger);
    if (!dialog) return;
    const modal = dialog;
    let game: CatalogGame | 'all' = 'all';
    const stepBack = () => modal.close();

    async function pick() {
      const picker = frame(t('Ruleset', 'Reglamento'), name, modal, stepBack);
      picker.body.classList.add('offline-rules-body');
      picker.body.append(node('p', 'offline-message', t('Loading rulesets…', 'Cargando reglamentos…')));
      const mode = node('select', 'offline-select offline-validation-game');
      mode.setAttribute('aria-label', t('Battle type', 'Tipo de combate'));
      for (const [value, title] of [
        ['all', t('All battle types', 'Todas las modalidades')],
        ['singles', gameName('singles')], ['doubles', gameName('doubles')],
        ['triples', t('Triples', 'Triples')], ['multi', t('Multi Battle', 'Combate múltiple')],
        ['freeforall', t('Free-for-all', 'Todos contra todos')],
      ]) mode.add(new Option(title, value));
      mode.value = game;
      mode.onchange = () => { game = mode.value as CatalogGame | 'all'; void pick(); };
      const confirm = button(t('Confirm ruleset', 'Confirmar reglamento'), () => {}, 'offline-primary');
      confirm.disabled = true;
      picker.footer.append(mode, confirm);
      if (!modal.open) modal.showModal();
      const available = await savedTeamRules(game);
      if (!modal.open || !picker.body.isConnected) return;
      if (!available.length) {
        picker.body.classList.remove('offline-rules-body');
        picker.body.replaceChildren(node('p', 'offline-message', t('No formats available.', 'No hay formatos disponibles.')));
        return;
      }
      const current = available.find(rule => rule.id === format);
      renderRules(picker.body, confirm, available, current || available[0], choice => {
        modal.close();
        apply(choice);
      }, {t, node, button, icon: app.okayuMenuIcon}, current ? 'assigned' : 'all');
    }

    void pick();
  };

  app.okayuTeamValidation = (packed, name, format, trigger, approved) => {
    const dialog = teamDialog('okayu-team-validation', trigger);
    if (!dialog) return;
    const modal = dialog;
    let worker: Worker | undefined;
    const cancelWorker = () => { worker?.terminate(); worker = undefined; };
    const stepBack = () => modal.close();
    modal.addEventListener('close', cancelWorker, {once: true});

    async function check() {
      const {body} = frame(t('Validate team', 'Validar equipo'), name, modal, stepBack);
      body.append(node('p', 'offline-message', t('Loading ruleset…', 'Cargando reglamento…')));
      modal.showModal();
      const choice = (await savedTeamRules('all')).find(rule => rule.id === format);
      if (!modal.open) return;
      if (!choice || choice.reference) {
        const message = choice ? t('This ruleset is unavailable in the bundled simulator.',
          'Este reglamento aún no está disponible en el simulador incluido.') :
          t('Choose a ruleset for this team using the Ruleset button.',
            'Elige un reglamento para este equipo con el botón Reglamento.');
        body.replaceChildren(node('p', 'offline-message', message));
        return;
      }
      validate(choice);
    }

    function validate(choice: Ruleset<CatalogGame>) {
      const label = choice.name + ' · Gen ' + choice.generation + ' · ' + modeLabel(choice.game, t);
      const {body} = frame(t('Validating team', 'Validando equipo'), label, modal, stepBack);
      body.append(node('p', 'offline-message', t('Checking team…', 'Comprobando equipo…')));
      const finish = (result: ValidationEvent) => {
        cancelWorker();
        if (!modal.open) return;
        const failed = 'error' in result;
        const issues = failed ? [result.error] : result.issues;
        const heading = failed ? t('Could not validate the team', 'No se pudo validar el equipo') :
          issues.length ? t('Changes required', 'Cambios necesarios') : t('Team is valid', 'El equipo es válido');
        const resultFrame = frame(heading, label, modal, stepBack);
        if (issues.length) {
          const list = node('ul', 'offline-validation-issues');
          for (const issue of issues) {
            const item = node('li', '', issue);
            item.tabIndex = 0;
            item.dataset.okayuValidationIssue = '';
            list.append(item);
          }
          resultFrame.body.append(list);
        } else {
          approved(choice);
          resultFrame.body.append(node('p', 'offline-message', t('This team meets the selected ruleset.', 'El equipo cumple el reglamento elegido.')));
        }
        resultFrame.footer.append(button(t('Close', 'Cerrar'), () => modal.close(), 'offline-primary'));
        resultFrame.footer.querySelector('button')?.focus();
      };
      if (!packed) {
        finish({issues: [t('Add at least one Pokémon.', 'Añade al menos un Pokémon.')]});
        return;
      }
      try {
        worker = new Worker(new URL('./worker.js', import.meta.url), {type: 'module', name: 'okayu-team-validation'});
        worker.onmessage = ({data}: MessageEvent<ValidationEvent>) => finish(data);
        worker.onerror = () => finish({error: t('The local validator could not start.', 'No pudo iniciarse el validador local.')});
        const request: ValidationCommand = {type: 'validate', packed, game: choice.game, ruleset: choice.id === 'gen9' + freeRuleset + choice.game ? freeRuleset : choice.id};
        worker.postMessage(request);
      } catch {
        finish({error: t('The local validator could not start.', 'No pudo iniciarse el validador local.')});
      }
    }

    void check();
  };

  function menu() {
    screen = 'home';
    const {body, footer} = frame(t('Offline battle', 'Combate offline'), t('Play locally with an AI opponent', 'Juega en local contra la IA'));
    body.className += ' offline-grid';
    const descriptions = [
      t('Play with two saved teams', 'Enfrenta dos equipos guardados'),
      t('Play with generated teams', 'Juega con equipos generados'),
      t('Browse trainers by game and region', 'Explora entrenadores por juego y región'),
      t('Play for your longest winning streak', 'Supera tu mejor racha de victorias'),
    ];
    const modes = Object.keys(icons) as BattleMode[];
    for (const [index, mode] of modes.entries()) {
      const card = button('', () => mode === 'trainers' ? void catalog() : configure(mode), 'offline-card');
      const icon = node('span', 'offline-card-icon');
      icon.append(app.okayuMenuIcon?.(icons[mode]) || node('span', '', '◈'));
      card.append(icon, node('strong', '', headings()[mode]), node('small', '', descriptions[index]));
      body.append(card);
    }
    footer.append(button(t('History', 'Historial'), history), button(t('Resources', 'Recursos'), () => void resources()),
      button(t('Controls', 'Mandos'), controls));
    show();
  }

  function history() {
    screen = 'history';
    const {body} = frame(t('Battle history', 'Historial de combates'), t('Local results', 'Resultados locales'));
    body.classList.add('offline-history');
    for (const entry of store.history) {
      body.append(node('p', 'offline-message', outcomeName(entry.result) + ' · ' + headings()[entry.mode] +
        ' · ' + gameName(entry.game) + ' · ' + new Date(entry.at).toLocaleDateString()));
    }
    if (!store.history.length) body.append(node('p', 'offline-message', t('No battles yet.', 'Todavía no hay combates.')));
    show();
  }

  async function resources() {
    screen = 'resources';
    const {body} = frame(t('Offline resources', 'Recursos offline'), t('Optional visuals and audio', 'Recursos visuales y audio opcionales'));
    const status = node('p', 'offline-message');
    status.setAttribute('aria-live', 'polite');
    const setStatus = () => { status.textContent = pack ? pack.title + ' · ' + pack.version : t('Basic resources installed', 'Recursos básicos instalados'); };
    setStatus();
    const file = node('input');
    file.type = 'file';
    file.accept = '.json,application/json';
    file.hidden = true;
    const remove = button(t('Remove package', 'Quitar paquete'), async () => {
      try {
        const media = await import('./media.ts');
        await media.removePack();
        setMedia(undefined);
        remove.disabled = true;
        setStatus();
      } catch { status.textContent = t('Could not remove the package.', 'No se pudo quitar el paquete.'); }
    });
    remove.disabled = !pack;
    const choose = button(t('Import media package', 'Importar paquete multimedia'), () => file.click());
    file.onchange = async () => {
      const selectedFile = file.files?.[0];
      if (!selectedFile) return;
      choose.disabled = remove.disabled = true;
      status.textContent = t('Checking package…', 'Comprobando el paquete…');
      try {
        const media = await import('./media.ts');
        setMedia(await media.installPack(selectedFile));
        setStatus();
      } catch {
        status.textContent = t('Invalid package. Your installed resources were kept.',
          'El paquete no es válido. Se conservaron los recursos instalados.');
      } finally {
        file.value = '';
        choose.disabled = false;
        remove.disabled = !pack;
      }
    };
    const plusStatus = node('p', 'offline-message');
    plusStatus.setAttribute('aria-live','polite');
    const refreshPlus = () => {
      plusStatus.textContent = t('Showdown+ sprites available offline', 'Sprites de Showdown+ disponibles offline') + ' · ' + plusIdle.size;
    };
    const save = button(t('Save Showdown+ sprites for my teams', 'Guardar sprites de Showdown+ de mis equipos'), async () => {
      if (savingPlus) return;
      const paths = new Set<string>();
      for (const entry of ps.teams.list) {
        if (entry.isBox) continue;
        for (const pokemon of app.Teams?.unpack(entry.packedTeam) || []) {
          const sprite = app.Dex?.species.get(pokemon.species).spriteid;
          if (!sprite) continue;
          for (const side of ['', '-back']) paths.add('/sprites/ani'+side+(pokemon.shiny?'-shiny':'')+'/'+sprite+'.gif');
        }
      }
      if (!paths.size) {
        plusStatus.textContent = t('Save a team first.', 'Guarda un equipo primero.');
        return;
      }
      savingPlus = true;
      save.disabled = true;
      const requestedPaths = [...paths].slice(0, 80);
      let available = 0;
      let requested = 0;
      try {
        for (let i = 0; i < requestedPaths.length; i += 2) {
          plusStatus.textContent = t('Saving Showdown+ sprites', 'Guardando sprites de Showdown+') + ' · ' + i + '/' + requestedPaths.length;
          const batch = await app.okayuBridge?.request('offline.saveSprites', requestedPaths.slice(i, i+2)) as
            {available: number; requested: number} | undefined;
          available += batch?.available || 0;
          requested += batch?.requested || 0;
        }
        await readPlus();
        plusStatus.textContent = t('Files available', 'Archivos disponibles') + ' · ' + available + '/' + requested;
      } catch {
        plusStatus.textContent = t('Download interrupted. Saved files remain available.', 'Descarga interrumpida. Se conservaron los archivos guardados.');
      } finally {
        savingPlus = false;
        save.disabled = false;
      }
    });
    save.disabled = !app.okayuBridge || savingPlus;
    refreshPlus();
    void readPlus().then(refreshPlus).catch(() => {});
    body.append(plusStatus, save, status, choose, remove, file);
    show();
    try { await getMedia(); setStatus(); remove.disabled = !pack; } catch { /* Basic resources are available. */ }
  }

  function controls() {
    screen = 'controls';
    const {body} = frame(t('Controller settings', 'Configuración del mando'), t('Android gamepad', 'Mando de Android'));
    const saved = store.controls;
    const dead = select(t('Stick activation threshold', 'Umbral del stick'),
      [['.45','45%'],['.60','60%'],['.75','75%']], saved.threshold.toFixed(2).replace(/^0/, ''));
    const order = select(t('Confirm and back', 'Confirmar y volver'), [
      ['default',t('Controller default', 'Convención del mando')], ['reverse',t('Swap buttons', 'Intercambiar botones')],
    ], saved.swap ? 'reverse' : 'default');
    const changed = () => {
      const config = {threshold: Number(dead.input.value), swap: order.input.value === 'reverse'};
      store.setControls(config);
      app.okayuGamepad?.configure(config.swap);
      void app.okayuBridge?.request('controller.config', config).catch(() => {});
    };
    dead.input.onchange = order.input.onchange = changed;
    body.append(dead.row, order.row);
    show();
  }

  function start(setup: Match) {
    const match = setup.mode === 'trainers' ? setup : {
      ...setup,
      opponent: {...setup.opponent, name: randomOpponentName(setup.player.name, selected?.opponent.name)},
    };
    selected = match;
    const unpack = (team: string | null) => team ? app.Teams?.unpack(team) ?? undefined : undefined;
    ballTeams = {p1: unpack(match.player.team), p2: unpack(match.opponent.team)};
    spriteFallbacks.clear();
    outcome = undefined;
    resultPending = false;
    waiting = true;
    const message = t('Preparing the battle…', 'Preparando el combate…');
    screen = 'loading';
    const rule = thisSessionRules.get(match.mode + match.game);
    const generation = (match.trainerFormat || match.ruleset)?.match(/^gen([1-9])/)?.[1] || '9';
    const subtitle = ['Gen ' + generation, gameName(match.game), rule?.id && rule.id === match.ruleset ? rule.name : ''].filter(Boolean);
    const {body} = frame(headings()[match.mode], subtitle.join(' · '));
    body.append(node('p', 'offline-message', message));
    show();
    void Promise.allSettled([getMedia(), loadIconSheet(), readPlus(), emeraldPreferences]).then(() => {
      if (!waiting || selected !== match) return;
      try { transport.start(match); } catch (error) {
        waiting = false;
        displayError(error instanceof Error ? error.message : String(error));
      }
    });
  }

  function displayError(message: string) {
    screen = 'error';
    const mode = selected?.mode ?? 'custom';
    const rules = selected && thisSessionRules.get(mode + selected.game);
    const label = rules?.id === selected?.ruleset && rules?.name ? rules.name : headings()[mode];
    const {body, footer} = frame(t('Could not start the battle', 'No se pudo iniciar el combate'), label);
    body.append(node('pre', 'offline-error', message));
    footer.append(button(t('Edit setup', 'Editar configuración'),
      () => mode === 'trainers' ? void catalog() : configure(mode), 'offline-primary'));
  }

  function configure(mode: BattleMode, trainer?: TrainerSelection) {
    screen = 'setup';
    const {body, footer} = frame(headings()[mode], 'Gen ' + (trainer?.format?.[3] || '9'));
    const subtitle = dialog.querySelector<HTMLElement>('.offline-heading p');
    const teams = ps.teams.list.filter(team => !team.isBox && team.packedTeam);
    const teamOptions = teams.map(team => [team.key, team.name] as const);
    const single = trainer?.layout === 'singles';
    const pair = trainer?.layout === 'doubles';
    const gameOptions = (['singles', 'doubles'] as const).filter(game => single ? game === 'singles' : !pair || game === 'doubles');
    const game = select(t('Battle type', 'Tipo de combate'), gameOptions.map(game => [game, gameName(game)]));
    const random = ['', t('Random team', 'Equipo aleatorio')] as const;
    const player = select(t('Your team', 'Tu equipo'),
      mode === 'random' || mode === 'trainers' ? [random, ...teamOptions] : teamOptions);
    const opponent = select(t('Opponent’s team', 'Equipo del rival'), mode === 'random' ? [random, ...teamOptions] : teamOptions, teams[1]?.key);
    if (mode === 'random') opponent.input.value = '';
    const difficulty = select(t('Difficulty', 'Dificultad'), difficulties.map((option, i) => [option, levels()[i]]), store.difficulty);
    body.append(game.row);
    const randomMode = mode === 'random';
    let rules = defaultRules(game.input.value as GameType, randomMode, t);
    if (!trainer && (mode === 'custom' || randomMode)) {
      const ruleButton = button(rules.name, () => { void chooseRules(); });
      ruleButton.dataset.offlineRulesButton = '';
      const rulesRow = node('div', 'offline-row offline-rules-entry');
      rulesRow.append(node('span', '', t('Ruleset', 'Reglamento')), ruleButton);
      body.append(rulesRow);
      const setRules = (value: Ruleset) => {
        rules = value;
        ruleButton.textContent = value.name;
        ruleButton.setAttribute('aria-label', t('Ruleset', 'Reglamento') + ' · ' + value.name);
        if (subtitle) subtitle.textContent = 'Gen ' + value.generation;
        const generated = value.group === 'random';
        player.input.disabled = opponent.input.disabled = generated;
        if (generated) player.input.value = opponent.input.value = '';
      };
      const saved = thisSessionRules.get(mode + game.input.value);
      if (saved) setRules(saved);
      game.input.onchange = () => {
        const gameType = gameOptions.find(value => value === game.input.value);
        if (!gameType) return;
        const key = mode + gameType;
        if (rules.id === freeRuleset) {
          const next = {...rules, game: gameType};
          thisSessionRules.set(key, next);
          setRules(next);
        } else {
          setRules(thisSessionRules.get(key) || defaultRules(gameType, randomMode, t));
        }
      };

      async function chooseRules() {
        const setup = [...dialog.children];
        screen = 'rules';
        const picker = frame(t('Choose ruleset', 'Elegir reglamento'), gameName(game.input.value as GameType));
        picker.body.classList.add('offline-rules-body');
        picker.body.append(node('p', 'offline-message', t('Loading rulesets…', 'Cargando reglamentos…')));
        const confirm = button(t('Use ruleset', 'Usar reglamento'), () => {}, 'offline-primary');
        confirm.disabled = true;
        picker.footer.append(confirm);
        returnRules = () => {
          dialog.replaceChildren(...setup);
          dialog.setAttribute('aria-label', headings()[mode]);
          screen = 'setup';
          returnRules = undefined;
          ruleButton.focus();
        };
        const available = await loadRules(game.input.value as GameType, randomMode, t);
        if (screen !== 'rules' || !picker.body.isConnected) return;
        renderRules(picker.body, confirm, available, rules, choice => {
          thisSessionRules.set(mode + game.input.value, choice);
          setRules(choice);
          returnRules?.();
        }, {t, node, button, icon: app.okayuMenuIcon});
      }
    }
    body.append(player.row);
    if (mode === 'custom' || mode === 'random') body.append(opponent.row);
    if (mode !== 'tower') body.append(difficulty.row);
    if (trainer) body.prepend(node('p', 'offline-message', trainer.name + ' · ' + trainer.label));
    if (mode === 'tower') {
      body.prepend(node('p', 'offline-message', t('Records', 'Récords') + ' · ' +
        gameName('singles') + ' ' + (store.records.singles || 0) + ' · ' + gameName('doubles') + ' ' + (store.records.doubles || 0)));
      if (store.tower) {
        const tower = store.tower;
        body.prepend(button(t('Resume', 'Continuar') + ' · ' + tower.name + ' · ' + tower.streak, nextTower));
      }
    }
    const needsTeam = mode === 'custom' || mode === 'tower';
    if (needsTeam && !teams.length) body.append(node('p', 'offline-message',
      t('Save a team in the Teambuilder to use it here.', 'Guarda un equipo en el editor para usarlo aquí.')));
    const play = button(t('Start battle', 'Empezar combate'), () => {
      const gameType = game.input.value as Match['game'];
      const chosen = teams.find(value => value.key === player.input.value);
      const rival = teams.find(value => value.key === opponent.input.value);
      const playerName = ps.user?.name?.replace(/^Guest\s*\d+$/i, '') || t('Player', 'Jugador');
      if (mode === 'tower' && chosen) {
        store.beginTower({key: chosen.key, team: chosen.packedTeam, name: chosen.name, game: gameType});
        nextTower();
        return;
      }
      start({mode, game: gameType, difficulty: difficulty.input.value as Match['difficulty'],
        player: {name: playerName, team: chosen?.packedTeam ?? null},
        opponent: {name: trainer?.name || '',
          team: trainer?.team ?? (mode === 'custom' || mode === 'random' ? rival?.packedTeam : null) ?? null},
        ...(trainer?.format ? {trainerFormat: trainer.format} : {}),
        ...(rules.id ? {ruleset: rules.id} : {}),
      });
    }, 'offline-primary');
    play.disabled = (needsTeam && !teams.length) || (mode === 'tower' && !!store.tower);
    footer.append(play);
    show();
  }

  function nextTower() {
    const tower = store.tower;
    if (!tower) return configure('tower');
    start({mode: 'tower', game: tower.game, difficulty: store.towerDifficulty(),
      player: {name: ps.user?.name || t('Player', 'Jugador'), team: tower.team},
      opponent: {name: '', team: null}});
  }

  function showResult() {
    if (!outcome || !selected) return menu();
    screen = 'result';
    const match = selected;
    const {body, footer} = frame(t('Battle results', 'Resultados del combate'), headings()[match.mode]);
    body.append(node('strong', 'offline-outcome', outcomeName(outcome.outcome)),
      node('p', 'offline-message', match.opponent.name + ' · ' + outcome.turns + ' ' + t('turns', 'turnos')));
    if (match.mode === 'tower') body.append(node('p', 'offline-message', t('Streak', 'Racha') + ' ' +
      (store.tower?.streak || 0) + ' · ' + t('Record', 'Récord') + ' ' + (store.records[match.game] || 0)));
    if (dialog.dataset.storageUnavailable) body.append(node('p', 'offline-message',
      t('The result could not be saved.', 'No se pudo guardar el resultado.')));
    footer.append(button(t('Offline menu', 'Menú offline'), () => {
      outcome = undefined;
      transport.close();
      ps.focusRoom('');
      menu();
    }));
    footer.append(button(match.mode === 'tower' && store.tower ? t('Next battle', 'Siguiente combate') : t('Play again', 'Repetir'),
      () => match.mode === 'tower' ? nextTower() : start(match), 'offline-primary'));
    show();
  }

  type TrainerSelection = {name: string; team: string; label: string; format?: string; layout?: Match['game']};
  async function catalog() {
    screen = 'catalog';
    const {body} = frame(headings().trainers, t('Trainer catalog', 'Catálogo de entrenadores'));
    body.append(node('p', 'offline-message', t('Loading…', 'Cargando…')));
    show();
    try {
      const response = await fetch(new URL('./trainers.json', import.meta.url));
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (screen !== 'catalog' || !dialog.open) return;
      const {renderCatalog} = await import('./catalog-view.ts');
      if (screen === 'catalog' && dialog.open) renderCatalog(body, data, {t, node, button, select, choose: configure});
    } catch {
      if (screen === 'catalog') body.replaceChildren(node('p', 'offline-message',
        t('The local catalog could not be loaded.', 'No se pudo cargar el catálogo local.')));
    }
  }

  dialog.addEventListener('cancel', event => { event.preventDefault(); back(); });
  dialog.addEventListener('close', () => {
    if (!localFocused()) returnFocus?.focus();
    sync();
  });
  document.body.append(dialog, resultsButton);
  addEventListener('okayu:locale',()=>{
    resultsButton.textContent = t('Results', 'Resultados');
    if (dialog.open && screen === 'home') menu();
    if (dialog.open && screen === 'result') showResult();
  });
  ps.subscribe(sync);
  const watcher = new MutationObserver(sync);
  watcher.observe(document.getElementById('ps-frame') || document.body, {childList: true, subtree: true});

  function refreshSpriteAvailability() {
    if (transport.id || modes.emeraldOnline==='placeholder') void readPlus().catch(() => {});
  }
  addEventListener('online', () => { pendingSprites.clear(); refreshSpriteAvailability(); });
  addEventListener('offline', refreshSpriteAvailability);
  addEventListener('okayu:resume', refreshSpriteAvailability);
  document.addEventListener('error', event => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.closest('.battle') || !localFocused()) return;
    const backup = spriteFallbacks.get(image.src.split('#')[0]);
    if (backup) image.src = backup;
  }, true);

  const dex = app.Dex;
  if (dex) {
    const original = dex.getSpriteData;
    const previewForm = (name: string) => dex.species.get(name).id === 'xerneas' ? 'Xerneas-Neutral' : name;
    function spriteKeys(name: string, sprite: Sprite, front: boolean) {
      const species = dex!.species.get(name);
      const slug = species.spriteid || species.name.toLowerCase().replaceAll(/[^a-z0-9-]/g, '');
      const direction = front ? 'front' : 'back';
      const shiny = sprite.shiny ? '-shiny' : '';
      return {species, slug, asset: direction + shiny + '/' + slug,
        path: '/sprites/ani' + (front ? '' : '-back') + shiny + '/' + slug + '.gif'};
    }
    function alternateSprite(keys: ReturnType<typeof spriteKeys>, sprite: Sprite, member: SpriteMember,
      front: boolean, local: boolean, options?: SpriteOptions, preview = false) {
      const {species, slug, path} = keys;
      const mode = modes[local ? 'emeraldOffline' : 'emeraldOnline'];
      const gmax = !!member.volatiles?.dynamax?.[1];
      const alternate = gmax && dex!.species.get(species.name + '-Gmax');
      const emeraldSpecies = alternate && alternate.exists ? alternate : species;
      const direction = front ? 'front' : 'back';
      const emeraldKey = direction + (sprite.shiny ? '-shiny' : '') + '/' + emeraldSpecies.id;
      const emerald = mode !== 'off' && emeraldIndex?.[emeraldKey];
      const previewLocal = preview ? local : undefined;
      if (mode !== 'main' || !emerald) {
        const moemon = app.okayuMoemon?.sprite(member, front, sprite, options, previewLocal);
        if (moemon) return moemon;
      }
      const moemonScoped = app.okayuMoemon?.scopeEnabled(member.side?.battle, previewLocal);
      if (emerald && (mode === 'main' || moemonScoped || !plusIdle.has(path))) {
        if (!preview && mode === 'placeholder' && !moemonScoped && slug && canDownloadSprites && !pendingSprites.has(path)) {
          pendingSprites.add(path);
          const probe = new Image();
          probe.onload = () => { plusIdle.add(path); notifyPreviews(); };
          probe.src = 'https://play.pokemonshowdown.com' + path;
        }
        const [filename, width, height] = emerald;
        return app.okayuMoemon?.staticSprite(
          {...sprite, url: '/okayu/emerald/' + filename, okayuEmerald: true, cryurl: local ? '' : sprite.cryurl},
          width, height, gmax || !!emeraldSpecies.spriteid?.endsWith('-gmax'), member, options);
      }
      if (preview && mode === 'placeholder' && !moemonScoped && plusIdle.has(path)) {
        return {...sprite, url: 'https://play.pokemonshowdown.com' + path};
      }
    }
    app.okayuSpritePreview = {
      form: previewForm,
      setScope(scope) {
        if (previewScope === scope) return;
        previewScope = scope;
        notifyPreviews();
      },
      async crySource(path) {
        await getMedia().catch(() => {});
        return mediaURL(path) || app.BattleSound?.getSound(path)?.src;
      },
      get(name, options) {
        const form = previewForm(name);
        const sprite = original.call(dex, form, true, {...options, noScale: true});
        const keys = spriteKeys(form, sprite, true);
        const member = {getSpeciesForme: () => form, shiny: !!sprite.shiny, volatiles: {}};
        const online = spriteConnectivityKnown ? canDownloadSprites : navigator.onLine;
        const local = previewScope ? previewScope === 'offline' : !online;
        return alternateSprite(keys, sprite, member, true, local, options, true);
      },
    };
    const teamSprite = dex.getTeambuilderSprite;
    if (teamSprite) {
      dex.getTeambuilderSprite = function (pokemon, mod, x = 0, y = 0) {
        const art = pokemon?.species && app.okayuSpritePreview?.get(pokemon.species,
          {gen: mod?.gen, shiny: pokemon.shiny, gender: pokemon.gender});
        if (!art) {
          const previewSet = pokemon?.species ? {...pokemon, species: previewForm(pokemon.species)} : pokemon;
          return teamSprite.call(this, previewSet, mod, x, y);
        }
        const scale = art.okayuStatic ? 84 / Math.max(art.w, art.h) : 1;
        const width = Math.min(84, art.w * scale), height = Math.min(84, art.h * scale);
        return `background-image:url("${art.url}");background-size:${width}px ${height}px;background-position:${x + (96 - width) / 2}px ${y + (88 - height) / 2}px;background-repeat:no-repeat`;
      };
    }
    dex.getSpriteData = function (pokemon, ...args) {
      let sprite = original.call(this, pokemon, ...args);
      const front = !!args[0];
      const options = args[1] as SpriteOptions | undefined;
      const member = typeof pokemon === 'object' ? pokemon : undefined;
      const battle = member?.side?.battle;
      const local = battle ? !!app.okayuOffline?.active(battle.id) : localFocused();
      let name = typeof pokemon === 'string' ? pokemon : member?.getSpeciesForme?.() || member?.speciesForme || '';
      if (battle && dex.species.get(name).id === 'xerneasneutral') {
        name = 'Xerneas';
        sprite = original.call(this, name, front, {...options, shiny: sprite.shiny,
          dynamax: !!member?.volatiles?.dynamax && options?.dynamax !== false});
      }
      const keys = spriteKeys(name, sprite, front);
      if (member && battle) {
        const art = alternateSprite(keys, sprite, member, front, local, options);
        if (art) return art;
      }
      if (!local) return sprite;
      const {species, asset, path} = keys;
      const localSprite = mediaURL(asset);
      const cryurl = mediaURL(sprite.cryurl || '') ? sprite.cryurl : '';
      if (localSprite) return {...sprite, url: localSprite, cryurl};
      const key = species.name + '|' + sprite.url;
      let uri = fallbackAssets.get(key);
      if (!uri) {
        if (fallbackAssets.size > 160) fallbackAssets = new Map();
        uri = placeholder(species.name || name, species.types[0], iconSheet, dex.getPokemonIconNum(species.spriteid || name));
        fallbackAssets.set(key, uri);
      }
      if (species.spriteid && (plusIdle.has(path) || canDownloadSprites)) {
        const url = 'https://play.pokemonshowdown.com' + path;
        spriteFallbacks.set(url, uri);
        return {...sprite, url, cryurl};
      }
      return {...sprite, url: uri, cryurl, w: 68, h: 68, y: 0, pixelated: false};
    };
  }
  const sound = app.BattleSound;
  if (sound) {
    const getSound = sound.getSound;
    sound.getSound = function (url) {
      if (!localFocused()) return getSound.call(this, url);
      const source = mediaURL(url);
      if (source) return new Audio(source);
      if (!/^audio\/(dpp|hgss|bw2?|xy|oras|sm|xd|colosseum|spl)-[a-z0-9-]+\.mp3$/.test(url)) return undefined;
      const fallback = new URL('../../audio/okayu-arena.ogg', import.meta.url).href;
      const audio = new Audio(canDownloadSprites ? 'https://play.pokemonshowdown.com/' + url : fallback);
      if (!canDownloadSprites) audio.loop = true;
      else audio.addEventListener('error', () => {
        audio.src = fallback;
        audio.loop = true;
        const battle = transport.id && ps.rooms[transport.id]?.battle;
        if (battle && !battle.paused && !battle.ended && localFocused() && !sound.muted && sound.bgmVolume) {
          void audio.play().catch(() => {});
        }
      }, {once: true});
      return audio;
    };
  }
  app.okayuGamepad?.configure(store.controls.swap);
  void app.okayuBridge?.request('controller.config', store.controls).catch(() => {});
  app.okayuOffline = {open, ballTeam: (id, side) => id === transport.id ? ballTeams[side] : undefined, active: id => id === transport.id,
    dynamaxSandbox: id => id === transport.id && selected?.ruleset === freeRuleset &&
      selected.mode !== 'trainers' && selected.mode !== 'tower',
    plusAsset: url => !localFocused() || canDownloadSprites || plusActions.has(url)};
}

function placeholder(name: string, type = 'Normal', sheet?: HTMLImageElement, icon = 0) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const context = canvas.getContext('2d')!;
  const colors: Record<string,string> = {Water:'#1c78ba', Fire:'#b43e29', Grass:'#297552', Electric:'#8b6500', Psychic:'#b43871',
    Poison:'#80329b', Dragon:'#4946a9', Steel:'#485f76', Dark:'#493a4b', Ghost:'#554588', Ice:'#206e91', Fairy:'#a34678'};
  context.fillStyle = '#f9f5ff';
  context.beginPath();
  context.arc(96, 96, 78, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = context.fillStyle = colors[type] || '#6b4a77';
  context.lineWidth = 9;
  context.stroke();
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  if (sheet && icon > 0) {
    const x = icon % 12 * 40;
    const y = Math.floor(icon / 12) * 30;
    context.imageSmoothingEnabled = false;
    context.drawImage(sheet, x, y, 40, 30, 20, 35, 152, 114);
  } else {
    context.font = 'bold 56px sans-serif';
    context.fillText(name.slice(0, 2).toUpperCase() || '·', 96, 91);
  }
  return canvas.toDataURL();
}

if (app.PS) setup(app.PS);
else addEventListener('load', () => { if (app.PS) setup(app.PS); }, {once: true});
