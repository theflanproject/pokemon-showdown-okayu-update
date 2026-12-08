/* Keep the native room, editor state and inputs mounted throughout navigation. */
(() => {
 const html = document.documentElement;
 const roomSelector = '.ps-room[id^="room-team-"]';
 let room = null;
 let scheduled = false;
 let selected = null;
 let page = 'team';
 let tab = 'general';
 let toolbar = null;
 let toolbarKey = '';

 function button(label, action, selected = false) {
  const control = document.createElement('button');
  control.type = 'button';
  control.className = 'button' + (selected ? ' cur' : '');
  control.textContent = label;
  control.onclick = action;
  return control;
 }

 let committing = false;

 function confirmChoice(title, entries, apply, returnTo) {
  const dialog = document.createElement('dialog');
  dialog.className = 'okayu-team-choice';
  dialog.setAttribute('aria-label', title);
  const heading = document.createElement('h2');
  heading.textContent = title;
  const list = document.createElement('div');
  list.className = 'okayu-team-choice-list';
  let candidate = entries.find(entry => entry.current);
  const cancel = button(window.okayuI18n.phrase('Cancel', 'Cancelar'), () => dialog.close());
  const confirm = button(window.okayuI18n.phrase('Confirm', 'Confirmar'), () => {
   const choice = candidate;
   dialog.close('confirmed');
   if (choice) apply(choice.value);
  });
  confirm.disabled = !candidate;
  for (const entry of entries) {
   const option = button(entry.label, () => {
    candidate = entry;
    for (const control of list.children) {
     const active = control === option;
     control.classList.toggle('cur', active);
     control.setAttribute('aria-pressed', String(active));
    }
    confirm.disabled = false;
   }, entry === candidate);
   option.setAttribute('aria-pressed', String(entry === candidate));
   list.append(option);
  }
  const footer = document.createElement('footer');
  footer.append(cancel, confirm);
  dialog.append(heading, list, footer);
  room.append(dialog);
  dialog.addEventListener('close', () => {
   dialog.remove();
   if (dialog.returnValue !== 'confirmed' && returnTo?.isConnected) returnTo.focus();
  }, {once: true});
  dialog.showModal();
 }

 function selectCandidate(event) {
  if (!room?.contains(event.target) || committing || PS.popups.length) return;
  const select = event.target.closest('select[name="nature"],select[name="teratype"]');
  if (select && !select.disabled) {
   event.preventDefault();
   event.stopImmediatePropagation();
   const nature = select.name === 'nature';
   const title = nature ? (window.okayuI18n.phrase('Nature', 'Naturaleza')) : (window.okayuI18n.phrase('Tera Type', 'Teratipo'));
   const entries = [...select.options].filter(option => !option.disabled).map(option => ({
    value: option.value, label: option.label.trim() || window.TL?.(Dex.types.get(option.value)) || option.value,
    current: option.selected,
   }));
   confirmChoice(title, entries, value => {
    if (!select.isConnected || select.value === value) return;
    select.value = value;
    select.dispatchEvent(new Event('change', {bubbles: true}));
   }, select);
   return;
  }
  const row = event.target.closest('.set-searchresults a[data-entry]');
  const focus = PS.room?.editor?.innerFocus;
  if (!row || !focus) return;
  const [type, name] = row.dataset.entry.split('|');
  if (type !== focus.type || !['pokemon', 'move', 'ability', 'item'].includes(type)) return;
  if (row.getAttribute('aria-disabled') === 'true') return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const label = row.querySelector('.col.namecol,.col.movenamecol,.col.pokemonnamecol')?.textContent.trim() || name;
  const description = row.querySelector('.desccol')?.textContent.trim();
  const adding = type === 'pokemon' && !PS.room.editor.sets[focus.setIndex];
  const species = type === 'pokemon' && PS.room.editor.dex.species.get(name);
  const details = species?.exists ? species.types.join(' · ') + ' · #' + species.num : description;
  const previous = PS.room.editor.sets[focus.setIndex]?.species;
  const warning = type === 'pokemon' && previous && previous !== name ?
   (window.okayuI18n.phrase('Review the set fields after changing species.', 'Revisa los campos del set después de cambiar la especie.')) : '';
  confirmChoice(label || (window.okayuI18n.phrase('Clear slot', 'Vaciar espacio')),
   [{value: row.dataset.entry, label: [details || label || (window.okayuI18n.phrase('None', 'Sin selección')), warning].filter(Boolean).join(' · '), current: true}], () => {
    if (!row.isConnected || PS.room?.editor?.innerFocus !== focus) return;
    committing = true;
    try { row.click(); } finally { committing = false; }
    if (adding && PS.room.editor.sets[focus.setIndex]) {
     selected = PS.room.editor.sets[focus.setIndex];
     page = 'pokemon';
     tab = 'general';
     room.querySelector('.team-focus-editor .home-li button')?.click();
     schedule();
    }
   }, row);
 }

 const statIds = ['hp', 'atk', 'def', 'spe', 'spd', 'spa'];
 const statLabels = () => [['HP','PS'],['Atk','Ata'],['Def','Def'],['Spe','Vel'],
  ['Sp. Def','Def. Esp.'],['Sp. Atk','At. Esp.']].map(([en,es])=>window.okayuI18n.phrase(en,es));
 let preview;
 let previewKey;
 let previewedMember;
 let cancelPreview;
 let training = null;

 function statValues(editor, set) {
  const ivs = editor.getIVs(set);
  return statIds.map(id => editor.getStat(id, set, ivs[id]));
 }

 function renderPreview(editor) {
  if (!selected) {
   cancelPreview?.();
   previewedMember = null;
   preview?.remove();
   preview = null;
   return;
  }
  if (!preview?.isConnected) {
   preview = document.createElement('aside');
   preview.className = 'okayu-editor-preview';
   room.append(preview);
   previewKey = '';
  }
  const key = JSON.stringify([editor.sets.indexOf(selected), selected, tab, page, editor.defaultLevel, editor.format, window.okayuI18n.language()]);
  if (key === previewKey) return;
  previewKey = key;
  const species = editor.dex.species.get(selected.species);
  const speciesName = editor.dex.text.get(species).name || species.name;
  const nickname = selected.name?.trim();
  const hasNickname = nickname && nickname.toLowerCase() !== species.name.toLowerCase() &&
   nickname.toLowerCase() !== speciesName.toLowerCase();
  const heading = document.createElement('h2');
  heading.textContent = hasNickname ? nickname : speciesName;
  const sprite = document.createElement('img');
  const form = window.okayuSpritePreview?.form(species.name) || species.name;
  const data = Dex.getTeambuilderSpriteData({...selected,species:form}, editor.dex);
  const still = Dex.resourcePrefix + data.spriteDir + (data.shiny ? '-shiny' : '') + '/' + data.spriteid + '.png';
  const animate = page === 'pokemon' && tab === 'general' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const options = {
   gen: editor.gen, shiny: selected.shiny, gender: selected.gender, noScale: true,
  };
  const alternate = window.okayuSpritePreview?.get(species.name, options);
  const art = alternate?.url || (animate ? Dex.getSpriteData(form, true, options).url : still);
  if (alternate?.okayuStatic) sprite.style.imageRendering = 'pixelated';
  sprite.src = art || still;
  sprite.alt = species.name;
  sprite.addEventListener('error', () => {
   if (sprite.getAttribute('src') !== still) sprite.src = still;
   else sprite.hidden = true;
  });
  const meta = document.createElement('p');
  meta.textContent = [hasNickname ? speciesName : '', (window.okayuI18n.phrase('Lv. ', 'Nv. ')) + (selected.level || editor.defaultLevel),
   ...species.types.map(type => window.TL?.(editor.dex.types.get(type)) || type)].filter(Boolean).join(' · ');
  preview.replaceChildren(heading, sprite, meta);
  if(previewedMember&&previewedMember!==selected&&!window.okayuLiveTeam?.surface()&&sprite.getClientRects().length){
   cancelPreview?.();
   cancelPreview=window.okayuMoemonEntry?.preview(sprite,species.name,
    ()=>sprite.getAttribute('src')===alternate?.url?alternate:undefined,options);
  }
  previewedMember=selected;
  if (page === 'team') {
   const summary = document.createElement('p');
   summary.textContent = [selected.ability && TL(editor.dex.abilities.get(selected.ability)),
    selected.item && TL(editor.dex.items.get(selected.item)),
    selected.nature && TL(BattleNatures[selected.nature])].filter(Boolean).join(' · ');
   preview.append(summary);
  }
  if (page === 'pokemon' && tab === 'stats') {
   const values = statValues(editor, selected);
   const chart = document.createElement('canvas');
   chart.width = 180;
   chart.height = 180;
   chart.setAttribute('aria-hidden', 'true');
   const ctx = chart.getContext('2d');
   const polygon = (ratios, fill) => {
    ctx.beginPath();
    ratios.forEach((ratio, index) => {
     const angle = Math.PI * index / 3 - Math.PI / 2;
     ctx.lineTo(90 + Math.cos(angle) * 79 * ratio, 90 + Math.sin(angle) * 79 * ratio);
    });
    ctx.closePath();
    ctx.stroke();
    if (fill) ctx.fill();
   };
   ctx.strokeStyle = getComputedStyle(html).getPropertyValue('--okayu-theme-banner').trim() || '#17151a';
   ctx.fillStyle = ctx.strokeStyle;
   polygon(statIds.map(() => 1), false);
   polygon(statIds.map(() => .5), false);
   ctx.globalAlpha = .5;
   polygon(values.map(value => Math.min(1,value / 750)), true);
   const stats = document.createElement('p');
   stats.textContent = statLabels().map((label,i) => label + ' ' + values[i]).join(' · ');
   preview.append(chart, stats);
  }
 }

 function openTraining(editor, set) {
  if (editor.readonly || editor.gen < 3 || editor.isLetsGo || editor.isChampions || editor.formeLegality === 'hackmons') return false;
  const sourceRoom = PS.room;
  const draft = {...set, evs: {...set.evs}, ivs: {...editor.getIVs(set)}};
  const dialog = document.createElement('dialog');
  dialog.className = 'okayu-team-choice okayu-training';
  const header = document.createElement('h2');
  header.textContent = window.okayuI18n.phrase('Training', 'Entrenamiento');
  dialog.setAttribute('aria-label',header.textContent);
  const budget = document.createElement('p');
  budget.setAttribute('aria-live','polite');
  const bar = document.createElement('progress');
  bar.max = 510;
  const grid = document.createElement('div');
  grid.className = 'okayu-training-grid';
  const outputs = [];
  let dirty = false;
  const close = () => dialog.close();
  const apply = button(window.okayuI18n.phrase('Apply', 'Aplicar'), () => {
   if (PS.room !== sourceRoom || !editor.sets.includes(set)) return close();
   if (dirty) {
    Object.assign(set, {evs:draft.evs, ivs:draft.ivs, nature:draft.nature});
    editor.save();
    sourceRoom.save();
    sourceRoom.update();
    schedule();
   }
   close();
  });
  const cancel = button(window.okayuI18n.phrase('Discard', 'Descartar'), close);
  const refresh = () => {
   const used = statIds.reduce((sum,id)=>sum+(draft.evs[id] || 0),0);
   bar.value = used;
   budget.textContent = used + ' / 510 EV · ' + (window.okayuI18n.phrase('Available ', 'Disponibles ')) + (510-used);
   apply.disabled = used > 510;
   statValues(editor,draft).forEach((value,i)=>{outputs[i].textContent=value;});
  };
  for (const text of [window.okayuI18n.phrase('Stat', 'Estadística'),'EV','IV',window.okayuI18n.phrase('Final', 'Total')]) {
   const heading = document.createElement('strong');
   heading.textContent = text;
   grid.append(heading);
  }
  statIds.forEach((id,index)=>{
   const name = document.createElement('span');
   name.textContent = statLabels()[index];
   grid.append(name);
   for (const [field, max, step] of [['evs',252,4],['ivs',31,1]]) {
    const input = document.createElement('input');
    input.dataset.stat = index;
    input.dataset.field = field;
    input.type = 'number';
    input.className = 'textbox';
    input.inputMode = 'numeric';
    input.min = 0;
    input.max = max;
    input.step = 1;
    input.value = draft[field][id] ?? 0;
    input.setAttribute('aria-label', name.textContent + ' ' + field.slice(0,2).toUpperCase());
    const change = value => {
     const previous = draft[field][id] || 0;
     const remaining = field === 'evs' ? 510 - statIds.reduce((sum,key)=>sum+(draft.evs[key]||0),0) + previous : max;
     const limit = Math.min(max, Math.max(previous, remaining));
     draft[field][id] = Math.max(0, Math.min(limit, Math.trunc(value)));
     input.value = draft[field][id];
     dirty = dirty || previous !== draft[field][id];
     refresh();
    };
    input.oninput = () => {if (input.value !== '') change(Number(input.value));};
    input.onblur = () => {if (input.value === '') change(0);};
    const group = document.createElement('div');
    group.className = 'okayu-stepper';
    const minus = button('−',()=>change(Number(input.value)-step));
    const plus = button('+',()=>change(Number(input.value)+step));
    minus.setAttribute('aria-label','− '+input.getAttribute('aria-label'));
    plus.setAttribute('aria-label','+ '+input.getAttribute('aria-label'));
    group.append(minus,input,plus);
    grid.append(group);
   }
   const value = document.createElement('output');
   outputs.push(value);
   grid.append(value);
  });
  const nature = button('', () => {
   const entries = Object.values(BattleNatures).map(value => ({
    value:value.name, current:value.name === (draft.nature || 'Serious'),
    label:TL(value) + (value.plus ? ' (+' + TL.statShort[value.plus] + ' / −' + TL.statShort[value.minus] + ')' : ''),
   }));
   confirmChoice(window.okayuI18n.phrase('Nature', 'Naturaleza'),entries,value=>{
    dirty = dirty || value !== (draft.nature || 'Serious');
    draft.nature = value === 'Serious' ? undefined : value;
    labelNature();
    refresh();
   },nature);
  });
  function labelNature() {nature.textContent = (window.okayuI18n.phrase('Nature: ', 'Naturaleza: ')) + TL(BattleNatures[draft.nature || 'Serious']);}
  labelNature();
  const footer = document.createElement('footer');
  footer.append(cancel,apply);
  const presets = document.createElement('div');
  presets.className = 'okayu-training-presets';
  const setPreset = (field, value, title) => {
   confirmChoice(title, [{label:title,value,current:true}], () => {
    for (const id of statIds) draft[field][id] = value;
    for (const input of grid.querySelectorAll('input')) {
     const id = statIds[Number(input.dataset.stat)];
     input.value = draft[input.dataset.field][id] ?? 0;
    }
    dirty = true;
    refresh();
   }, null);
  };
  presets.append(button(window.okayuI18n.phrase('Reset EVs', 'Restablecer EV'), () =>
   setPreset('evs',0,window.okayuI18n.phrase('Reset all EVs', 'Restablecer todos los EV'))));
  presets.append(button(window.okayuI18n.phrase('Maximize IVs', 'Maximizar IV'), () =>
   setPreset('ivs',31,window.okayuI18n.phrase('Replace all IVs with 31, including zeroes', 'Reemplazar todos los IV por 31, incluidos los ceros'))));
  dialog.append(header,budget,bar,nature,grid,presets,footer);
  room.append(dialog);
  training = {dialog,dirty:()=>dirty,apply};
  dialog.oncancel = event => {event.preventDefault(); closeTraining();};
  dialog.addEventListener('close',()=>{if(training?.dialog===dialog)training=null;dialog.remove();schedule();},{once:true});
  refresh();
  dialog.show();
  return true;
 }

 function closeTraining(next = schedule) {
  if (!training?.dialog.open) return false;
  const current = training;
  if (!current.dirty()) {current.dialog.close();next();}
  else {
   confirmChoice(window.okayuI18n.phrase('Training changes', 'Cambios de entrenamiento'),[
    {value:'apply',label:window.okayuI18n.phrase('Apply', 'Aplicar')},
    {value:'discard',label:window.okayuI18n.phrase('Discard', 'Descartar')},
   ],value=>{if(value==='apply'){if(current.apply.disabled)return;current.apply.click();}else current.dialog.close();next();},null);
  }
  return true;
 }

 function navigate(action) {if (!closeTraining(action)) action();}

 function renderNavigation() {
  const editor = PS.room?.editor;
  const list = room.querySelector('.set-list');
  const focus = room.querySelector('.team-focus-editor');
  if (!editor || (!list && !focus)) {
   toolbar?.remove();
   toolbar = null;
   return;
  }
  const focusedSet = editor.sets[editor.innerFocus?.setIndex];
  if (focus && focusedSet) selected = focusedSet;
  if (!editor.sets.includes(selected)) selected = editor.sets[0] || null;
  const index = editor.sets.indexOf(selected);
  for (const card of list?.querySelectorAll('.set-form') || []) {
   card.toggleAttribute('data-okayu-selected', Number(card.dataset.setIndex) === index);
  }
  renderPreview(editor);
  room.dataset.okayuTeamPage = page;
  room.dataset.okayuTeamTab = tab;
  if (!toolbar?.isConnected) {
   toolbar = document.createElement('nav');
   toolbar.className = 'okayu-editor-nav';
   room.prepend(toolbar);
   toolbarKey = '';
  }
  const names = editor.sets.map(set => editor.getNickname(set));
  const key = JSON.stringify([page, tab, index, names, editor.sets.map(set => set.species), !!focus, window.okayuI18n.language()]);
  const picker = focus?.querySelector('.searchboxwrapper');
  if (picker) {
   let context = picker.previousElementSibling;
   if (!context?.matches('.okayu-picker-context')) {
    context = document.createElement('section');
    context.className = 'okayu-picker-context';
    picker.before(context);
   }
   const kind = editor.innerFocus?.type;
   const labels={pokemon:'Species',move:'Move',item:'Item',ability:'Ability'};
   const slot = editor.innerFocus?.typeIndex;
   const label = [labels[kind]&&window.okayuI18n.t(labels[kind]), focusedSet && editor.getNickname(focusedSet),
    kind === 'move' && slot >= 0 ? (window.okayuI18n.phrase('Slot ', 'Espacio ')) + (slot + 1) : ''].filter(Boolean).join(' · ');
   if (context.textContent !== label) context.textContent = label;
  }
  toolbar.hidden = !!focus;
  if (!focus && page === 'pokemon' && tab === 'stats' && selected && !training?.dialog.open) {
   if (!openTraining(editor,selected)) room.querySelector('.set-list [data-okayu-selected] button[name="stats"]')?.click();
  }
  if (key === toolbarKey) return;
  toolbarKey = key;
  if (focus) return;
  const roster = document.createElement('div');
  roster.className = 'okayu-editor-roster';
  names.forEach((name, slot) => {
   const entry = button(name, () => navigate(() => {
    selected = editor.sets[slot];
   delete room.dataset.okayuSetActions;
    schedule();
   }), slot === index);
   const icon = document.createElement('span');
   icon.className = 'okayu-roster-icon';
   icon.style.cssText = Dex.getPokemonIcon(editor.sets[slot]);
   icon.setAttribute('aria-hidden', 'true');
   entry.prepend(icon);
   entry.setAttribute('aria-pressed', String(slot === index));
   roster.append(entry);
  });
  toolbar.replaceChildren(roster);
  const actions = document.createElement('div');
  actions.className = 'okayu-editor-actions';
  toolbar.append(actions);
  if (page === 'team') {
   if (selected) actions.append(button(window.okayuI18n.phrase('Edit Pokémon', 'Editar Pokémon'), () => {
    page = 'pokemon';
    tab = 'general';
    schedule();
   }));
   return;
  }
  actions.append(button(window.okayuI18n.phrase('Back to team', 'Volver al equipo'), () => navigate(() => {
   page = 'team';
   schedule();
  })));
  const tabs = [
   ['general', 'General', 'General'],
   ['stats', 'Estadísticas', 'Stats'],
   ['moves', 'Movimientos', 'Moves'],
   ['details', 'Detalles', 'Details'],
   ['actions', 'Más acciones', 'More actions'],
  ];
  for (const [id, labelEs, labelEn] of tabs) {
   const control = button(window.okayuI18n.phrase(labelEn,labelEs), () => navigate(() => {
    tab = id;
    if (id === 'details') {
     room.querySelector('.set-list [data-okayu-selected] button[name="' + id + '"]')?.click();
    }
    schedule();
   }), tab === id);
   control.dataset.okayuTab = id;
   control.setAttribute('aria-pressed', String(tab === id));
   actions.append(control);
  }

 }

 function goBack() {
  if (!room || PS.popups.length) return false;
  if (page === 'pokemon' && !room.querySelector('.team-focus-editor')) {
   navigate(() => {page = 'team';schedule();});
   return true;
  }
  const action = room.querySelector('.team-focus-editor .home-li button') ||
   room.querySelector('a[href="teambuilder"]');
  if (!action) return false;
  action.click();
  return true;
 }

 function refresh() {
  scheduled = false;
  const next = document.getElementById('room-' + PS.room?.id);
  if (room && room !== next) {
   cancelPreview?.();
   previewedMember = null;
   training?.dialog.close();
   room.removeAttribute('data-okayu-editor');
   toolbar?.remove();
   preview?.remove();
   preview = null;
   toolbar = null;
   selected = null;
   page = 'team';
   tab = 'general';
  }
  room = next?.matches(roomSelector) && next.querySelector('.teameditor') ? next : null;
  html.toggleAttribute('data-okayu-teambuilder', !!room);
  if (room) {
   room.setAttribute('data-okayu-editor', '');
   renderNavigation();
  }
 }

 function schedule() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(refresh);
 }

 function moveFocus(dx, dy) {
  const live = window.okayuLiveTeam?.surface();
  const surface = Array.from(document.querySelectorAll('dialog[open]:not(.okayu-training)')).at(-1) || live || room;
  const current = surface.activeElement || document.activeElement;
  const targets = [...surface.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled)')]
   .filter(control => control.getClientRects().length && control.tabIndex >= 0);
  if (!targets.includes(current)) {
   targets[0]?.focus();
   return;
  }
  const origin = current.getBoundingClientRect();
  const rank = targets.map(control => {
   const bounds = control.getBoundingClientRect();
   const x = bounds.x + bounds.width / 2 - origin.x - origin.width / 2;
   const y = bounds.y + bounds.height / 2 - origin.y - origin.height / 2;
   const forward = x * dx + y * dy;
   return {control, score:forward > 4 ? forward + 3 * Math.abs(x * dy - y * dx) : Infinity};
  }).sort((a,b)=>a.score-b.score);
  if (Number.isFinite(rank[0]?.score)) rank[0].control.focus();
 }

 function directionalInput(event) {
  if (!room || event.isComposing || event.composedPath()[0]?.matches?.('input,textarea,select,[contenteditable]')) return;
  const directions = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
  const direction = directions[event.key];
  if (!direction) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  moveFocus(...direction);
 }

 function start() {
  PS.subscribe(schedule);
  addEventListener('okayu:locale',schedule);
  window.addEventListener('okayu:sprite-styles', () => {
   previewKey = '';
   if (room && !window.okayuLiveTeam?.surface()) PS.room?.update(null);
   schedule();
  });
  document.addEventListener('keydown', directionalInput, true);
  document.addEventListener('click', selectCandidate, true);
  document.addEventListener('keydown', event => {
   if (event.key !== 'Enter' || event.isComposing || event.repeat ||
       !room?.contains(event.target) || !event.target.matches('.searchboxwrapper input,.team-focus-editor input.set-field')) return;
   const row = room.querySelector('.set-searchresults a[aria-selected="true"][data-entry]');
   if (!row || row.dataset.entry.split('|')[0] !== PS.room?.editor?.innerFocus?.type) return;
   event.preventDefault();
   event.stopImmediatePropagation();
   row.click();
  }, true);
  new MutationObserver(schedule).observe(document.getElementById('ps-frame') || document.body,
   {childList: true, subtree: true});
  refresh();
 }

 window.okayuTeambuilder = {back: goBack, closeTraining};
 if (window.PS) start();
 else addEventListener('load', start, {once: true});
})();
