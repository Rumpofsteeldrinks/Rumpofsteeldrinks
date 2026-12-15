'use strict';
/* RUMPOFSTEELDRINKS - app logic. Data: drinks.js. Music/SFX: music.js (window.Chip). */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rnd = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const isPhone = () => matchMedia('(max-width: 760px)').matches; // must match the @media width in style.css

/* ================= Storage ================= */
const STORE_KEY = 'rumpofsteeldrinks.v1';
const state = loadState();
function loadState() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { s = {}; }
  return {
    custom: Array.isArray(s.custom) ? s.custom : [],      // drinks you added / invented / edited
    hidden: Array.isArray(s.hidden) ? s.hidden : [],      // ids of built-in drinks you deleted
    favs: Array.isArray(s.favs) ? s.favs : [],
    music: s.music !== false, sfx: s.sfx !== false, vol: typeof s.vol === 'number' ? s.vol : 55,
  };
}
function saveState() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { toast('Could not save: ' + e.message); }
}

/* ================= Drinks ================= */
const BUILTIN = [...HOUSE, ...CLASSICS].map((d, i) => ({ ...d, id: (d.src === 'house' ? 'h' : 'c') + i }));
function allDrinks() {
  const over = new Map(state.custom.filter(d => d.overrides).map(d => [d.overrides, d]));
  const out = [];
  for (const d of BUILTIN) {
    if (state.hidden.includes(d.id)) continue;
    out.push(over.get(d.id) || d);
  }
  for (const d of state.custom) if (!d.overrides) out.push(d);
  return out;
}
const byId = id => allDrinks().find(d => d.id === id);

/* ================= Audio helpers ================= */
const sfx = name => { if (state.sfx && window.Chip) Chip.sfx(name); };

/* ================= Pixel glass renderer ================= */
// Each glass: outline path, interior clip path, fill top/bottom y, ice style, extra decorations.
const GLASS = {
  rocks:    { body: 'M24 62 H96 V140 H24 Z', inner: 'M29 66 H91 V135 H29 Z', top: 76, bot: 135, ice: 'cube' },
  highball: { body: 'M34 28 H86 V146 H34 Z', inner: 'M38 32 H82 V141 H38 Z', top: 44, bot: 141, ice: 'cubes' },
  collins:  { body: 'M38 16 H82 V148 H38 Z', inner: 'M42 20 H78 V143 H42 Z', top: 32, bot: 143, ice: 'cubes' },
  coupe:    { body: 'M14 46 H106 Q104 92 60 92 Q16 92 14 46 Z', inner: 'M18 50 H102 Q100 88 60 88 Q20 88 18 50 Z', top: 56, bot: 88, stem: [92, 138], ice: null },
  martini:  { body: 'M12 36 H108 L60 96 Z', inner: 'M19 40 H101 L60 91 Z', top: 46, bot: 91, stem: [96, 138], ice: null },
  flute:    { body: 'M44 14 H76 L73 98 Q60 106 47 98 Z', inner: 'M48 18 H72 L69.5 95 Q60 101 50.5 95 Z', top: 30, bot: 100, stem: [104, 140], ice: null },
  wine:     { body: 'M28 26 H92 Q96 96 60 100 Q24 96 28 26 Z', inner: 'M32 30 H88 Q91 92 60 96 Q29 92 32 30 Z', top: 54, bot: 96, stem: [100, 140], ice: 'cubes' },
  tiki:     { body: 'M30 22 H90 L86 146 H34 Z', inner: 'M35 27 H85 L81.5 141 H38.5 Z', top: 34, bot: 141, ice: 'crushed', tiki: true },
  hurricane:{ body: 'M38 14 H82 Q94 50 76 78 Q92 104 80 132 H40 Q28 104 44 78 Q26 50 38 14 Z', inner: 'M42 18 H78 Q88 50 72 78 Q88 104 77 128 H43 Q32 104 48 78 Q32 50 42 18 Z', top: 28, bot: 128, base: true, ice: 'crushed' },
  mug:      { body: 'M24 44 H86 V142 H24 Z', inner: 'M29 49 H81 V137 H29 Z', top: 58, bot: 137, handle: true, ice: null },
  copper:   { body: 'M26 46 H88 V142 H26 Z', inner: 'M31 51 H83 V137 H31 Z', top: 60, bot: 137, handle: true, ice: 'cubes', metal: '#c8743a' },
  julep:    { body: 'M30 32 H90 L86 142 H34 Z', inner: 'M35 37 H85 L81.5 137 H38.5 Z', top: 44, bot: 137, ice: 'crushed', metal: '#c8ccc8' },
  beer:     { body: 'M28 22 H84 V146 H28 Z', inner: 'M33 27 H79 V141 H33 Z', top: 40, bot: 141, handle: true, ice: null },
  shot:     { body: 'M42 92 H78 L76 146 H44 Z', inner: 'M46 96 H74 L72.5 142 H47.5 Z', top: 102, bot: 142, ice: null },
};
let svgUid = 0;
function hexToRgb(h) { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function rgbToHex(r) { return '#' + r.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join(''); }
function shade(h, f) { const c = hexToRgb(h); return rgbToHex(c.map(v => f < 0 ? v * (1 + f) : v + (255 - v) * f)); }
function blend(layers) {
  const tot = layers.reduce((s, l) => s + l.v, 0) || 1;
  const acc = [0, 0, 0];
  for (const l of layers) { const c = hexToRgb(l.color); for (let i = 0; i < 3; i++) acc[i] += c[i] * l.v / tot; }
  return rgbToHex(acc);
}

/**
 * glassSVG(type, layers, opts) -> svg markup.
 * layers: [{color, v}] bottom-up volumes. opts.fill: 0..1 fraction of the glass to fill.
 * opts.garnish: text used to pick a garnish sprite.
 */
function glassSVG(type, layers, opts = {}) {
  const g = GLASS[type] || GLASS.rocks;
  const id = 'gc' + (++svgUid);
  const fill = clamp(opts.fill == null ? 0.82 : opts.fill, 0, 1);
  const liquidTop = g.bot - (g.bot - g.top) * fill;
  const tot = layers.reduce((s, l) => s + l.v, 0) || 1;
  let y = g.bot, rects = '';
  for (const l of layers) {
    const h = (g.bot - liquidTop) * l.v / tot;
    rects += `<rect x="0" y="${(y - h).toFixed(1)}" width="120" height="${(h + 0.6).toFixed(1)}" fill="${l.color}"/>`;
    y -= h;
  }
  const outline = opts.outline || g.metal || '#f6e7c8';
  let deco = '';
  // ice
  if (g.ice && fill > 0.05 && opts.ice !== false) {
    if (g.ice === 'cube') deco += `<rect x="40" y="${liquidTop - 6}" width="40" height="40" fill="#ffffff" opacity=".28" stroke="#ffffff" stroke-opacity=".55" stroke-width="2"/>`;
    else if (g.ice === 'cubes') for (let i = 0; i < 4; i++) deco += `<rect x="${42 + (i % 2) * 18}" y="${liquidTop - 4 + i * 20}" width="16" height="16" fill="#fff" opacity=".25" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>`;
    else if (g.ice === 'crushed') for (let i = 0; i < 26; i++) { const px = 36 + (i * 37) % 48, py = liquidTop - 10 + (i * 53) % 40; deco += `<rect x="${px}" y="${py}" width="6" height="6" fill="#fff" opacity="${(0.25 + (i % 3) * .15).toFixed(2)}"/>`; }
  }
  // foam / bubbles
  if (opts.foam) deco += `<rect x="0" y="${liquidTop - 6}" width="120" height="8" fill="#fbf6e6"/>`;
  if (opts.bubbles) for (let i = 0; i < 8; i++) deco += `<rect x="${44 + (i * 29) % 34}" y="${liquidTop + 10 + (i * 41) % 60}" width="3" height="3" fill="#fff" opacity=".7"/>`;
  // shine
  const shine = `<rect x="0" y="0" width="7" height="200" fill="#fff" opacity=".18" transform="translate(${(GLASS[type] ? 0 : 0)})"/>`;
  let extra = '';
  if (g.stem) extra += `<rect x="57" y="${g.stem[0]}" width="6" height="${g.stem[1] - g.stem[0]}" fill="${outline}"/><rect x="38" y="${g.stem[1]}" width="44" height="6" fill="${outline}"/>`;
  if (g.base) extra += `<rect x="36" y="132" width="48" height="8" fill="${outline}"/><rect x="52" y="140" width="16" height="6" fill="${outline}"/>`;
  if (g.handle) extra += `<path d="M${type === 'beer' ? 84 : 86} 66 h14 v50 h-14" fill="none" stroke="${outline}" stroke-width="6"/>`;
  if (g.tiki) extra += `<g fill="none" stroke="#3a2010" stroke-width="3" opacity=".55"><rect x="44" y="70" width="10" height="8"/><rect x="66" y="70" width="10" height="8"/><path d="M58 84 v14 M46 108 h28 M48 108 v6 h24 v-6"/></g>`;
  // garnish sprite
  const gt = (opts.garnish || '').toLowerCase();
  const rimX = type === 'coupe' || type === 'martini' ? 96 : 78, rimY = (g.inner.match(/M[\d.]+ ([\d.]+)/) || [0, 40])[1] - 4;
  if (/cherr/.test(gt)) extra += `<rect x="${rimX - 30}" y="${liquidTop - 8}" width="10" height="10" fill="#8a0a1a" stroke="#2a0a0a" stroke-width="2"/><rect x="${rimX - 26}" y="${liquidTop - 22}" width="2" height="14" fill="#3a6a1a"/>`;
  if (/orange|peel|twist/.test(gt)) extra += `<rect x="${rimX}" y="${rimY}" width="16" height="8" fill="#f0902a" stroke="#241409" stroke-width="2"/>`;
  else if (/lime|lemon|wheel|wedge/.test(gt)) extra += `<circle cx="${rimX + 6}" cy="${rimY + 4}" r="9" fill="${/lime/.test(gt) ? '#9ad03a' : '#f2e04a'}" stroke="#241409" stroke-width="2"/>`;
  if (/mint|herb|bouquet/.test(gt)) extra += `<g fill="#3aa03a" stroke="#1a4a1a" stroke-width="1.5"><rect x="${rimX - 8}" y="${rimY - 16}" width="8" height="8"/><rect x="${rimX}" y="${rimY - 22}" width="8" height="8"/><rect x="${rimX - 2}" y="${rimY - 10}" width="8" height="8"/></g>`;
  if (/pineapple|umbrella/.test(gt)) extra += `<path d="M${rimX - 6} ${rimY - 24} l14 -10 l14 10 Z" fill="#e8402a" stroke="#241409" stroke-width="2"/><rect x="${rimX + 7}" y="${rimY - 24}" width="2" height="24" fill="#241409"/>`;
  if (/cinnamon/.test(gt)) extra += `<rect x="${rimX - 4}" y="${rimY - 26}" width="6" height="40" fill="#7a3a14" stroke="#241409" stroke-width="1.5" transform="rotate(12 ${rimX} ${rimY})"/>`;
  if (/salt|sugar/.test(gt)) extra += `<rect x="0" y="${rimY}" width="120" height="5" fill="#fff" opacity=".85" clip-path="url(#${id}o)"/>`;
  if (/olive|onion/.test(gt)) extra += `<circle cx="60" cy="${liquidTop + 12}" r="6" fill="${/onion/.test(gt) ? '#f4f0e0' : '#7a9a2a'}" stroke="#241409" stroke-width="2"/><rect x="59" y="${rimY - 10}" width="2" height="${liquidTop - rimY + 12}" fill="#c8a06a"/>`;

  return `<svg viewBox="0 0 120 160" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">
    <defs><clipPath id="${id}"><path d="${g.inner}"/></clipPath><clipPath id="${id}o"><path d="${g.body}"/></clipPath></defs>
    <path d="${g.body}" fill="${g.metal ? shade(g.metal, -0.35) : '#ffffff'}" fill-opacity="${g.metal ? 1 : .10}"/>
    <g clip-path="url(#${id})">${rects}${deco}${shine}</g>
    <path d="${g.body}" fill="none" stroke="${outline}" stroke-width="4" stroke-linejoin="round"/>
    ${extra}
  </svg>`;
}
function drinkGlass(d) {
  const foam = d.ing.some(i => /egg white|fee foam/i.test(i));
  const bubbles = /champagne|prosecco|soda|tonic|ginger beer|ginger ale|cola|lager/i.test(d.ing.join(' '));
  return glassSVG(d.glass, [{ color: shade(d.color, -0.18), v: 1 }, { color: d.color, v: 2.2 }], { garnish: d.garnish, foam, bubbles });
}

/* ================= Toast / modal ================= */
let toastT;
function toast(msg) {
  let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), 2400);
}
function openModal(html) { $('#modal-box').innerHTML = html; $('#modal').classList.remove('hidden'); }
function closeModal() { $('#modal').classList.add('hidden'); $('#modal-box').innerHTML = ''; }
$('#modal').addEventListener('mousedown', e => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

/* ================= Tabs ================= */
$$('nav button[data-tab]').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));
function switchTab(tab) {
  sfx('blip');
  $$('nav button[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $$('.view').forEach(v => v.classList.toggle('hidden', v.id !== 'v-' + tab));
  if (tab === 'builder') renderBuilder();
}

/* ================= Library ================= */
// dismissed: on phones the list and the recipe are separate screens; this is the drink the user went "back" from.
const lib = { q: '', src: 'all', base: 'All', sel: null, scale: 1, dismissed: null };
const SRC_FILTERS = [['all', 'All'], ['house', 'House Cards'], ['classic', 'Classics'], ['mine', 'Mine'], ['favs', '★ Favs'], ['70s', '1970s']];

function renderFilters() {
  $('#src-filters').innerHTML = SRC_FILTERS.map(([k, l]) => `<button class="chip ${lib.src === k ? 'on' : ''}" data-src="${k}">${l}</button>`).join('');
  $('#base-filters').innerHTML = ['All', ...BASES].map(b => `<button class="chip ${lib.base === b ? 'on' : ''}" data-base="${b}">${b}</button>`).join('');
}
$('#src-filters').addEventListener('click', e => { const b = e.target.closest('[data-src]'); if (!b) return; lib.src = b.dataset.src; sfx('blip'); renderLibrary(); });
$('#base-filters').addEventListener('click', e => { const b = e.target.closest('[data-base]'); if (!b) return; lib.base = b.dataset.base; sfx('blip'); renderLibrary(); });
$('#search').addEventListener('input', e => { lib.q = e.target.value.trim().toLowerCase(); renderList(); });

function filtered() {
  return allDrinks().filter(d => {
    if (lib.base !== 'All' && d.base !== lib.base) return false;
    if (lib.src === 'house' && d.src !== 'house') return false;
    if (lib.src === 'classic' && d.src !== 'classic') return false;
    if (lib.src === 'mine' && d.src !== 'mine') return false;
    if (lib.src === 'favs' && !state.favs.includes(d.id)) return false;
    if (lib.src === '70s' && !(d.tags || []).includes('70s')) return false;
    if (lib.q) {
      const hay = (d.name + ' ' + d.base + ' ' + d.glass + ' ' + d.ing.join(' ') + ' ' + (d.tags || []).join(' ')).toLowerCase();
      if (!lib.q.split(/\s+/).every(w => hay.includes(w))) return false;
    }
    return true;
  }).sort((a, b) => (a.src === 'house' ? 0 : a.src === 'mine' ? 1 : 2) - (b.src === 'house' ? 0 : b.src === 'mine' ? 1 : 2) || a.name.localeCompare(b.name));
}
function badge(d) { return d.src === 'house' ? '<span class="badge house">House</span>' : d.src === 'mine' ? '<span class="badge mine">Mine</span>' : '<span class="badge classic">Classic</span>'; }
function renderList() {
  const list = filtered();
  $('#count').textContent = `${allDrinks().length} DRINKS ON THE MENU`;
  if (!list.length) { $('#drink-list').innerHTML = '<div class="empty" style="height:160px">NO DRINKS MATCH. TRY ANOTHER FILTER.</div>'; return; }
  $('#drink-list').innerHTML = list.map(d => `
    <div class="di ${lib.sel === d.id ? 'on' : ''}" data-id="${d.id}">
      <div style="width:40px;height:52px">${glassSVG(d.glass, [{ color: d.color, v: 1 }], { ice: false, garnish: '' })}</div>
      <div><div class="nm">${esc(d.name)} ${state.favs.includes(d.id) ? '<span class="fav">★</span>' : ''}</div><div class="sub">${esc(d.base)} &middot; ${esc(d.method)} &middot; ${esc(d.glass)}</div></div>
      ${badge(d)}
    </div>`).join('');
}
$('#drink-list').addEventListener('click', e => { const r = e.target.closest('.di'); if (!r) return; lib.sel = r.dataset.id; lib.scale = 1; lib.dismissed = null; sfx('blip'); renderList(); renderDetail(); });

function scaleLine(line, k) {
  if (k === 1) return esc(line);
  const fmt = v => { const r = Math.round(v * 100) / 100; return String(r); };
  return esc(line).replace(/(\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?(\s*)(oz|tbsp|tsp|cups?|dash(?:es)?|barspoons?|drops?|leaves|mint leaves|whole|egg)/gi,
    (m, a, b, sp, u) => `<b>${fmt(a * k)}${b ? '-' + fmt(b * k) : ''}</b>${sp}${u}`);
}
function renderDetail() {
  const d = lib.sel && byId(lib.sel);
  const box = $('#detail');
  const showing = !!d && lib.sel !== lib.dismissed;
  if (showing && !$('#v-library').classList.contains('show-detail')) $('#v-library').scrollTop = 0;
  $('#v-library').classList.toggle('show-detail', showing);
  if (!d) {
    box.innerHTML = `<div class="empty"><div><div style="width:180px;margin:0 auto 20px">${glassSVG('martini', [{ color: '#e6a92a', v: 1 }], { garnish: 'olive' })}</div>PICK A DRINK FROM THE MENU,<br>OR HIT THE FUNK-O-MATIC FOR A SURPRISE.</div></div>`;
    return;
  }
  const fav = state.favs.includes(d.id);
  box.innerHTML = `
    <button class="btn alt back-btn" data-act="back">&larr; Back to the Menu</button>
    <div class="d-top">
      <div class="glassbox">${drinkGlass(d)}</div>
      <div>
        <h2 class="d-title">${esc(d.name)}</h2>
        <div class="d-meta"><span>${esc(d.base)}</span><span>${esc(d.method)}</span><span>${esc(d.glass)} glass</span>${(d.tags || []).filter(t => t !== 'house').map(t => `<span>${esc(t)}</span>`).join('')}</div>
        ${badge(d)}
        <div class="d-section"><h4>Ingredients <span class="scaler">${[1, 2, 4, 8].map(k => `<button class="chip ${lib.scale === k ? 'on' : ''}" data-scale="${k}">x${k}</button>`).join('')}</span></h4>
          <ul class="d-ing">${d.ing.map(i => `<li>${scaleLine(i, lib.scale)}</li>`).join('')}</ul></div>
        ${d.garnish ? `<div class="d-section"><h4>Garnish</h4><div class="d-text">${esc(d.garnish)}</div></div>` : ''}
      </div>
    </div>
    ${d.steps ? `<div class="d-section"><h4>Master Technique</h4><div class="d-text">${esc(d.steps)}</div></div>` : ''}
    ${d.notes ? `<div class="d-section"><h4>Pro Tip</h4><div class="d-text d-notes">${esc(d.notes)}</div></div>` : ''}
    <div class="d-actions">
      <button class="btn" data-act="fav">${fav ? '★ Favorited' : '☆ Favorite'}</button>
      <button class="btn alt" data-act="copy">Copy Recipe</button>
      <button class="btn alt" data-act="remix">Remix in Builder</button>
      <button class="btn alt" data-act="edit">Edit</button>
      <button class="btn red" data-act="del">Delete</button>
    </div>`;
}
$('#detail').addEventListener('click', e => {
  const s = e.target.closest('[data-scale]');
  if (s) { lib.scale = +s.dataset.scale; sfx('blip'); renderDetail(); return; }
  const a = e.target.closest('[data-act]'); if (!a) return;
  const d = byId(lib.sel); if (!d) return;
  sfx('blip');
  if (a.dataset.act === 'back') { lib.dismissed = lib.sel; renderDetail(); return; }
  if (a.dataset.act === 'fav') {
    state.favs = fav(d.id) ? state.favs.filter(x => x !== d.id) : [...state.favs, d.id];
    saveState(); renderList(); renderDetail();
  } else if (a.dataset.act === 'copy') {
    const txt = `${d.name}\n${d.base} / ${d.method} / ${d.glass} glass\n\n${d.ing.map(i => '- ' + i).join('\n')}\n${d.garnish ? '\nGarnish: ' + d.garnish : ''}\n${d.steps ? '\n' + d.steps : ''}\n${d.notes ? '\nTip: ' + d.notes : ''}`;
    navigator.clipboard.writeText(txt).then(() => toast('Recipe copied!'), () => toast('Clipboard blocked'));
  } else if (a.dataset.act === 'remix') {
    loadIntoBuilder(d); switchTab('builder');
  } else if (a.dataset.act === 'edit') {
    openEditor(d);
  } else if (a.dataset.act === 'del') {
    openModal(`<h2>86 the ${esc(d.name)}?</h2><p>Take it off the menu? ${d.src === 'mine' ? 'This removes your drink for good (export a backup first if unsure).' : 'You can bring built-in drinks back later with Save / Load &rarr; Restore.'}</p>
      <div class="d-actions"><button class="btn red" id="m-yes">Delete</button><button class="btn alt" id="m-no">Keep it</button></div>`);
    $('#m-no').onclick = closeModal;
    $('#m-yes').onclick = () => {
      if (d.src === 'mine' && !d.overrides) state.custom = state.custom.filter(x => x.id !== d.id);
      else { const base = d.overrides || d.id; state.custom = state.custom.filter(x => x.overrides !== base); state.hidden.push(base); }
      state.favs = state.favs.filter(x => x !== d.id);
      saveState(); closeModal(); lib.sel = null; renderList(); renderDetail(); toast('86\'d!'); sfx('drop');
    };
  }
});
const fav = id => state.favs.includes(id);
function renderLibrary() { renderFilters(); renderList(); renderDetail(); }

/* ================= Add / edit drink ================= */
function openEditor(d) {
  const isNew = !d;
  d = d || { name: '', base: 'Rum', glass: 'rocks', method: 'Stirred', color: '#c07a30', ing: [], garnish: '', steps: '', notes: '', tags: [] };
  openModal(`
    <h2>${isNew ? 'Add a Drink to the Menu' : 'Edit ' + esc(d.name)}</h2>
    <div class="form-grid">
      <div class="wide"><label class="f">Name</label><input type="text" id="e-name" value="${esc(d.name)}"></div>
      <div><label class="f">Base spirit</label><select id="e-base">${BASES.map(b => `<option ${b === d.base ? 'selected' : ''}>${b}</option>`).join('')}</select></div>
      <div><label class="f">Glass</label><select id="e-glass">${GLASSES.map(b => `<option ${b === d.glass ? 'selected' : ''}>${b}</option>`).join('')}</select></div>
      <div><label class="f">Method</label><select id="e-method">${METHODS.map(b => `<option ${b === d.method ? 'selected' : ''}>${b}</option>`).join('')}</select></div>
      <div class="wide"><label class="f">Ingredients (one per line, e.g. "2 oz Pusser's Navy Rum")</label><textarea id="e-ing" rows="6">${esc(d.ing.join('\n'))}</textarea></div>
      <div class="wide"><label class="f">Garnish</label><input type="text" id="e-garnish" value="${esc(d.garnish)}"></div>
      <div class="wide"><label class="f">How to make it</label><textarea id="e-steps" rows="3">${esc(d.steps)}</textarea></div>
      <div class="wide"><label class="f">Pro tip / notes</label><textarea id="e-notes" rows="2">${esc(d.notes)}</textarea></div>
      <div><label class="f">Drink color</label><input type="color" id="e-color" value="${esc(d.color)}" style="width:100%;height:40px;border:3px solid var(--ink);border-radius:6px"></div>
      <div class="wide" style="grid-column:2/-1"><label class="f">Tags (comma separated)</label><input type="text" id="e-tags" value="${esc((d.tags || []).filter(t => t !== 'house').join(', '))}"></div>
    </div>
    <div class="d-actions"><button class="btn green" id="e-save">${isNew ? 'Add to Menu' : 'Save Changes'}</button><button class="btn alt" id="e-cancel">Cancel</button></div>`);
  $('#e-cancel').onclick = closeModal;
  $('#e-save').onclick = () => {
    const nd = {
      name: $('#e-name').value.trim(), base: $('#e-base').value, glass: $('#e-glass').value, method: $('#e-method').value,
      color: $('#e-color').value, ing: $('#e-ing').value.split('\n').map(s => s.trim()).filter(Boolean),
      garnish: $('#e-garnish').value.trim(), steps: $('#e-steps').value.trim(), notes: $('#e-notes').value.trim(),
      tags: $('#e-tags').value.split(',').map(s => s.trim()).filter(Boolean),
    };
    if (!nd.name) { toast('Give it a name, baby!'); return; }
    if (!nd.ing.length) { toast('Add at least one ingredient'); return; }
    if (isNew || d.src === 'mine' && !d.overrides) {
      const id = isNew ? 'm' + Date.now().toString(36) : d.id;
      const rec = { ...nd, id, src: 'mine' };
      state.custom = isNew ? [...state.custom, rec] : state.custom.map(x => x.id === id ? rec : x);
      lib.sel = id;
    } else {
      // edits of built-in drinks are stored as an override that keeps the original id
      const base = d.overrides || d.id;
      const rec = { ...nd, id: base, src: d.src, overrides: base };
      state.custom = [...state.custom.filter(x => x.overrides !== base), rec];
      lib.sel = base;
    }
    saveState(); closeModal(); switchTab('library'); renderLibrary(); toast('On the menu!'); sfx('win');
  };
  setTimeout(() => $('#e-name').focus(), 30);
}
$('#add-btn').addEventListener('click', () => { sfx('blip'); openEditor(null); });

/* ================= Save / Load ================= */
$('#io-btn').addEventListener('click', () => {
  sfx('blip');
  openModal(`<h2>Save / Load</h2>
    <p class="d-text">Your drinks are saved automatically on this device. Export a backup file to keep them safe or move them to another phone or PC, then Import it there.</p>
    <div class="d-actions">
      <button class="btn" id="io-export">Export Backup (.json)</button>
      <button class="btn alt" id="io-import">Import Backup</button>
      <button class="btn alt" id="io-restore">Restore deleted built-ins (${state.hidden.length})</button>
      <button class="btn alt" id="io-close">Close</button>
    </div>`);
  $('#io-close').onclick = closeModal;
  $('#io-export').onclick = () => {
    const blob = new Blob([JSON.stringify({ app: 'rumpofsteeldrinks', version: 1, custom: state.custom, hidden: state.hidden, favs: state.favs }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'rumpofsteeldrinks-backup.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast('Backup saved to Downloads');
  };
  $('#io-import').onclick = () => $('#import-file').click();
  $('#io-restore').onclick = () => { state.hidden = []; saveState(); renderLibrary(); closeModal(); toast('Built-in drinks restored'); };
});
$('#import-file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (!Array.isArray(j.custom)) throw new Error('not a RUMPOFSTEELDRINKS backup');
    const ids = new Set(state.custom.map(d => d.id + '|' + (d.overrides || '')));
    let added = 0;
    for (const d of j.custom) {
      if (!d || typeof d.name !== 'string' || !Array.isArray(d.ing)) continue;
      if (ids.has(d.id + '|' + (d.overrides || ''))) state.custom = state.custom.filter(x => !(x.id === d.id && (x.overrides || '') === (d.overrides || '')));
      state.custom.push(d); added++;
    }
    if (Array.isArray(j.favs)) state.favs = [...new Set([...state.favs, ...j.favs])];
    saveState(); renderLibrary(); closeModal(); toast(`Imported ${added} drinks`);
  } catch (err) { toast('Import failed: ' + err.message); }
});

/* ================= Builder ================= */
const PANTRY_FLAT = Object.entries(PANTRY).flatMap(([cat, items]) => items.map(([name, kind, color, abv]) => ({ cat, name, kind, color, abv })));
const UNIT = { spirit: ['oz', 2, 0.25], bitter: ['oz', 0.75, 0.25], liqueur: ['oz', 0.5, 0.25], vermouth: ['oz', 1, 0.25], syrup: ['oz', 0.5, 0.25], acid: ['oz', 0.75, 0.25], juice: ['oz', 1, 0.25], cream: ['oz', 1, 0.25], top: ['oz', 4, 0.5], dash: ['dash', 2, 1], foam: ['egg white', 1, 1], herb: ['leaves', 8, 2] };
const OZ = { oz: 1, dash: 0.03, 'egg white': 1, leaves: 0 };
const bld = { cat: 'Spirits', q: '', glass: 'rocks', method: 'Stirred', base: 'Rum', garnish: 'Expressed orange peel', items: [], mixed: false, name: '' };

function renderBuilder() {
  $('#pantry-cats').innerHTML = Object.keys(PANTRY).map(c => `<button class="chip ${bld.cat === c && !bld.q ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  const items = bld.q ? PANTRY_FLAT.filter(p => p.name.toLowerCase().includes(bld.q)) : PANTRY_FLAT.filter(p => p.cat === bld.cat);
  $('#pantry-items').innerHTML = items.map(p => `<button class="pi" data-name="${esc(p.name)}"><span class="sw" style="background:${p.color}"></span><span>${esc(p.name)}<span class="k">${esc(p.kind)}${p.abv ? ' &middot; ' + p.abv + '%' : ''}</span></span></button>`).join('') || '<div class="pixel">NOTHING ON THE SHELF BY THAT NAME.</div>';
  const fillSel = (sel, arr, v) => { $(sel).innerHTML = arr.map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join(''); };
  fillSel('#b-glass', GLASSES, bld.glass); fillSel('#b-method', METHODS, bld.method); fillSel('#b-base', BASES, bld.base); fillSel('#b-garnish', ['None', ...GARNISHES], bld.garnish);
  $('#b-name').value = bld.name;
  renderPour();
}
$('#pantry-cats').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (!b) return; bld.cat = b.dataset.cat; bld.q = ''; $('#pantry-search').value = ''; sfx('blip'); renderBuilder(); });
$('#pantry-search').addEventListener('input', e => { bld.q = e.target.value.trim().toLowerCase(); renderBuilder(); });
$('#pantry-items').addEventListener('click', e => {
  const b = e.target.closest('[data-name]'); if (!b) return;
  const p = PANTRY_FLAT.find(x => x.name === b.dataset.name);
  const ex = bld.items.find(x => x.name === p.name);
  const [unit, amt, step] = UNIT[p.kind];
  if (ex) ex.amt = +(ex.amt + step).toFixed(2); else bld.items.push({ ...p, unit, amt, step });
  if (p.kind === 'spirit' && !bld.items.some(x => x.kind === 'spirit' && x !== ex && x.name !== p.name)) bld.base = guessBase(p.name);
  bld.mixed = false; sfx('pour'); renderBuilder();
  if (isPhone()) { const it = bld.items.find(x => x.name === p.name); toast(`Poured: ${p.name} (${fmtAmt(it)}) · ${bld.items.length} in the glass`); }
});
['glass', 'method', 'base', 'garnish'].forEach(k => $('#b-' + k).addEventListener('change', e => { bld[k] = e.target.value; sfx('blip'); renderPour(); }));
$('#b-name').addEventListener('input', e => { bld.name = e.target.value; });
$('#b-rows').addEventListener('click', e => {
  const b = e.target.closest('[data-i]'); if (!b) return;
  const it = bld.items[+b.dataset.i];
  if (b.dataset.op === '+') it.amt = +(it.amt + it.step).toFixed(2);
  if (b.dataset.op === '-') it.amt = +(it.amt - it.step).toFixed(2);
  if (b.dataset.op === 'x' || it.amt <= 0) bld.items.splice(+b.dataset.i, 1);
  bld.mixed = false; sfx('blip'); renderPour();
});
$('#b-mix').addEventListener('click', () => {
  if (!bld.items.length) { toast('Pour something first!'); return; }
  bld.mixed = true; sfx(bld.method === 'Shaken' ? 'shake' : 'stir'); renderPour();
});
$('#b-clear').addEventListener('click', () => { bld.items = []; bld.mixed = false; bld.name = ''; sfx('drop'); renderBuilder(); });
$('#b-namegen').addEventListener('click', () => { bld.name = funkName(bld.items.map(i => i.name)); $('#b-name').value = bld.name; sfx('coin'); });
$('#b-save').addEventListener('click', () => {
  if (!bld.items.length) { toast('Nothing in the glass yet'); return; }
  const name = (bld.name || '').trim() || funkName(bld.items.map(i => i.name));
  const rec = builderToDrink(name);
  state.custom.push(rec); saveState();
  lib.sel = rec.id; lib.src = 'all'; lib.base = 'All';
  toast(`"${name}" is on the menu!`); sfx('win'); renderLibrary();
});

function guessBase(n) {
  n = n.toLowerCase();
  if (/rye|bourbon|scotch|whiskey/.test(n)) return 'Whiskey';
  if (/rum|rhum/.test(n)) return 'Rum';
  if (/gin/.test(n)) return 'Gin';
  if (/mezcal/.test(n)) return 'Mezcal';
  if (/tequila/.test(n)) return 'Tequila';
  if (/vodka/.test(n)) return 'Vodka';
  if (/cognac|pisco|applejack|brandy/.test(n)) return 'Brandy';
  return 'Liqueur';
}
function fmtAmt(it) {
  const a = it.amt;
  if (it.unit === 'dash') return `${a} dash${a === 1 ? '' : 'es'}`;
  if (it.unit === 'egg white') return a === 1 ? '1 egg white' : `${a} egg whites`;
  if (it.unit === 'leaves') return `${a} leaves`;
  return `${a} oz`;
}
function analyze(items, method) {
  let vol = 0, alc = 0, sweet = 0, sour = 0, bitter = 0, dashes = 0;
  for (const it of items) {
    const oz = it.unit === 'oz' ? it.amt : it.unit === 'dash' ? it.amt * 0.03 : it.unit === 'egg white' ? it.amt * 1 : 0;
    vol += oz; alc += oz * (it.abv || 0) / 100;
    if (it.kind === 'syrup') sweet += oz * (/apple butter/i.test(it.name) ? 0.6 : 1);
    if (it.kind === 'liqueur') sweet += oz * 0.5;
    if (it.kind === 'vermouth') sweet += oz * 0.25;
    if (it.kind === 'juice') { sweet += oz * 0.15; if (/grapefruit|cranberry/i.test(it.name)) sour += oz * 0.3; }
    if (it.kind === 'cream') sweet += oz * (/coconut/i.test(it.name) ? 0.7 : 0.1);
    if (it.kind === 'top') { if (/cola|ginger|soda|tonic/i.test(it.name) && !/soda water/i.test(it.name)) sweet += oz * 0.12; }
    if (it.kind === 'acid') sour += oz * (/grapefruit/i.test(it.name) ? 0.5 : 1);
    if (it.kind === 'bitter') { bitter += oz; sweet += oz * 0.35; }
    if (it.kind === 'dash') { dashes += it.amt; if (/bitters/i.test(it.name)) bitter += it.amt * 0.08; }
  }
  const dil = { Stirred: .28, Shaken: .35, Built: .12, Swizzled: .4, Blended: .55, Hot: 0, Rolled: .25, Layered: 0 }[method] ?? .25;
  const water = method === 'Hot' ? 0 : vol * dil;
  const abv = vol ? alc / (vol + water) * 100 : 0;
  return { vol, abv, sweet, sour, bitter, dashes, final: vol + water };
}
function renderPour() {
  const glass = $('#b-glass').value || bld.glass;
  const a = analyze(bld.items, bld.method);
  const layers = bld.items.filter(i => i.unit === 'oz' || i.unit === 'egg white').map(i => ({ color: i.unit === 'egg white' ? '#fbf6ea' : i.color, v: Math.max(i.amt, 0.05) }));
  const capacity = { rocks: 6, coupe: 5, martini: 5, highball: 10, collins: 12, tiki: 12, hurricane: 14, mug: 8, copper: 10, flute: 6, wine: 10, julep: 8, beer: 16, shot: 1.5 }[glass] || 8;
  const fill = clamp(a.final / capacity, 0, 1);
  const shown = bld.mixed && layers.length ? [{ color: blend(layers), v: 1 }] : layers;
  const foam = bld.items.some(i => i.kind === 'foam') && bld.mixed;
  const bubbles = bld.items.some(i => i.kind === 'top' && /champ|prosec|soda|tonic|ginger|cola|lager/i.test(i.name));
  $('#build-glass').innerHTML = shown.length ? glassSVG(glass, shown, { fill, garnish: bld.garnish === 'None' ? '' : bld.garnish, foam, bubbles, ice: bld.mixed })
    : glassSVG(glass, [], { fill: 0, garnish: '' });
  $('#b-rows').innerHTML = bld.items.length ? bld.items.map((it, i) => `<div class="rr"><span class="sw" style="background:${it.color}"></span><span>${esc(it.name)}</span><span class="amt">${fmtAmt(it)}</span><button data-i="${i}" data-op="-">&minus;</button><button data-i="${i}" data-op="+">+</button></div>`).join('')
    : '<div class="pixel" style="color:var(--cream-dk);font-size:12px">THE GLASS IS EMPTY. POUR FROM THE BACK BAR &larr;</div>';
  // 8-bit meters
  const bar = (v, max, hot = .7, over = .92) => { const n = 12, lit = Math.round(clamp(v / max, 0, 1) * n); return `<div class="meter">${Array.from({ length: n }, (_, i) => `<i class="${i < lit ? 'lit' + (i >= n * over ? ' over' : i >= n * hot ? ' hot' : '') : ''}"></i>`).join('')}</div>`; };
  $('#b-meters').innerHTML = `
    <span>STRENGTH</span>${bar(a.abv, 40)}<span>${a.abv.toFixed(0)}%</span>
    <span>SWEET</span>${bar(a.sweet, 1.5)}<span>${a.sweet.toFixed(2)}</span>
    <span>SOUR</span>${bar(a.sour, 1.5)}<span>${a.sour.toFixed(2)}</span>
    <span>BITTER</span>${bar(a.bitter + a.dashes * 0.05, 1.2)}<span>${(a.bitter + a.dashes * .05).toFixed(2)}</span>
    <span>VOLUME</span>${bar(a.final, capacity, .85, 1)}<span>${a.final.toFixed(1)}oz</span>`;
  $('#b-advice').innerHTML = advise(a, capacity);
}
function advise(a, cap) {
  if (!bld.items.length) return 'BARTENDER: WHAT\'LL IT BE, FRIEND?';
  const t = [];
  const spirits = bld.items.filter(i => i.kind === 'spirit');
  if (!spirits.length && !bld.items.some(i => ['liqueur', 'bitter', 'vermouth'].includes(i.kind))) t.push('No booze yet - this is a mocktail, baby.');
  if (a.sour > 0.2 && a.sweet < a.sour * 0.6) t.push('Too tart: add ~' + (a.sour * 0.8 - a.sweet).toFixed(2) + ' oz syrup.');
  else if (a.sour > 0.2 && a.sweet > a.sour * 1.5) t.push('Too sweet for the citrus: add lime or lemon.');
  else if (a.sour > 0.2) t.push('Sweet & sour are in balance. Groovy!');
  if (a.sour < 0.2 && spirits.length && a.sweet === 0 && !bld.items.some(i => i.kind === 'top')) t.push('Spirit-forward with no sugar: a barspoon of syrup rounds it out.');
  if (a.sour < 0.2 && a.sweet > 1.2 && !bld.items.some(i => i.kind === 'top' || i.kind === 'cream')) t.push('Heavy on sugar - add bitters or more spirit.');
  if (a.abv > 32) t.push('Rocket fuel! Stir longer or serve over a big cube.');
  if (a.final > cap) t.push('Overflow! Use a bigger glass.');
  if (a.sour > 0.2 && bld.method === 'Stirred') t.push('Citrus drinks love to be SHAKEN.');
  if (a.sour < 0.2 && bld.method === 'Shaken' && !bld.items.some(i => ['juice', 'cream', 'foam'].includes(i.kind))) t.push('All-booze drinks are best STIRRED.');
  if (bld.items.some(i => i.kind === 'foam') && bld.method !== 'Shaken') t.push('Egg white needs a dry shake - set method to SHAKEN.');
  if (!t.length) t.push('Looking righteous. Hit MIX IT!');
  return 'BARTENDER: ' + t.map(esc).join('<br>');
}
function builderToDrink(name) {
  const a = analyze(bld.items, bld.method);
  const layers = bld.items.filter(i => i.unit !== 'dash').map(i => ({ color: i.unit === 'egg white' ? '#fbf6ea' : i.color, v: Math.max(i.amt, .05) }));
  return {
    id: 'm' + Date.now().toString(36), src: 'mine', name, base: bld.base, glass: bld.glass, method: bld.method,
    color: layers.length ? blend(layers) : '#c07a30',
    ing: bld.items.map(i => `${fmtAmt(i)} ${i.name}`),
    garnish: bld.garnish === 'None' ? '' : bld.garnish,
    steps: methodSteps(bld.method, bld.glass, bld.items),
    notes: `Built in the RUMPOFSTEELDRINKS lab. About ${a.abv.toFixed(0)}% ABV after dilution.`,
    tags: ['my build'],
  };
}
function methodSteps(method, glass, items) {
  const tops = items.filter(i => i.kind === 'top').map(i => i.name);
  const foam = items.some(i => i.kind === 'foam');
  const herb = items.some(i => i.kind === 'herb');
  const g = glass + ' glass';
  const topTxt = tops.length ? ` Top with ${tops.join(' and ')}.` : '';
  switch (method) {
    case 'Shaken': return `${herb ? 'Gently muddle the mint. ' : ''}${foam ? 'Dry shake everything 15 seconds without ice, then ' : 'Add everything but the topper to a shaker, '}shake hard with ice 10-12 seconds. ${glass === 'coupe' || glass === 'martini' ? 'Double-strain into a chilled ' + g + '.' : 'Strain into a ' + g + ' over fresh ice.'}${topTxt}`;
    case 'Stirred': return `Combine everything but the topper in a mixing glass with plenty of solid ice. Stir smoothly 25-30 seconds. Strain into a ${glass === 'rocks' ? 'rocks glass over one large cube' : 'chilled ' + g}.${topTxt}`;
    case 'Swizzled': return `${herb ? 'Gently press the mint in the glass. ' : ''}Build in a ${g}, fill 3/4 with crushed ice and swizzle between your palms until the glass frosts. Crown with more crushed ice.${topTxt}`;
    case 'Blended': return `Flash-blend everything with a scoop of crushed ice 5 seconds. Pour into a ${g}.${topTxt}`;
    case 'Hot': return `Pre-heat the ${glass} with boiling water 60 seconds and dump. Add the spirits and sweetener, top with hot water or coffee, stir gently.${topTxt}`;
    case 'Rolled': return `Roll between two tins with ice 4-5 times, strain into an ice-filled ${g}.`;
    case 'Layered': return `Layer each ingredient in order over the back of a barspoon into a ${g}.`;
    default: return `Build in a ${g} over ice, stir briefly.${topTxt}`;
  }
}
function loadIntoBuilder(d) {
  bld.items = []; bld.glass = d.glass; bld.method = d.method; bld.base = d.base; bld.mixed = false; bld.name = d.name + ' (Remix)';
  bld.garnish = GARNISHES.find(gn => d.garnish.toLowerCase().includes(gn.toLowerCase().split(' ').pop())) || 'None';
  for (const line of d.ing) {
    const m = line.match(/^(?:top\s+)?(\d+(?:\.\d+)?)(?:-\d+(?:\.\d+)?)?\s*(oz|dash(?:es)?|barspoons?|drops?|leaves)?/i);
    const p = matchPantry(line);
    if (!p) continue;
    const [unit, def, step] = UNIT[p.kind];
    let amt = def;
    if (m) { const n = +m[1], u = (m[2] || '').toLowerCase(); if (unit === 'oz' && u === 'oz') amt = n; else if (unit === 'oz' && /barspoon/.test(u)) amt = 0.25; else if (unit === 'dash' && /dash|drop/.test(u)) amt = n; }
    if (!bld.items.some(i => i.name === p.name)) bld.items.push({ ...p, unit, amt, step });
  }
  toast(`Loaded ${bld.items.length} of ${d.ing.length} ingredients into the builder`);
}
function matchPantry(line) {
  const l = line.toLowerCase();
  let best = null, bestLen = 0;
  for (const p of PANTRY_FLAT) {
    const words = p.name.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 3 && !['fresh', 'juice', 'syrup', 'bitters', 'aromatic', 'year', 'house', 'straight'].includes(w));
    const hit = words.filter(w => l.includes(w)).length;
    const keyHit = l.includes(p.name.toLowerCase());
    const score = keyHit ? 100 : hit;
    if (score > bestLen) { best = p; bestLen = score; }
  }
  if (bestLen > 0) return best;
  if (/lime/.test(l)) return PANTRY_FLAT.find(p => p.name === 'Fresh Lime Juice');
  if (/lemon/.test(l)) return PANTRY_FLAT.find(p => p.name === 'Fresh Lemon Juice');
  if (/angostura/.test(l)) return PANTRY_FLAT.find(p => /Angostura/.test(p.name));
  if (/simple|sugar/.test(l)) return PANTRY_FLAT.find(p => p.name === 'Simple Syrup');
  if (/rye|bourbon|whiskey/.test(l)) return PANTRY_FLAT.find(p => p.name === 'Four Roses Bourbon');
  if (/rum/.test(l)) return PANTRY_FLAT.find(p => p.name === 'White Rum');
  if (/gin/.test(l)) return PANTRY_FLAT.find(p => p.name === 'London Dry Gin');
  if (/tequila/.test(l)) return PANTRY_FLAT.find(p => p.name === 'Blanco Tequila');
  if (/vermouth/.test(l)) return PANTRY_FLAT.find(p => p.name === 'Carpano Antica Formula');
  return null;
}

/* ================= Funk name generator ================= */
const ADJ = ['Funky', 'Cosmic', 'Groovy', 'Velvet', 'Disco', 'Boogie', 'Mothership', 'Interstellar', 'Chocolate City', 'Starchild', 'Supersonic', 'Steel-Plated', 'Flashlight', 'Afro-Galactic', 'Psychedelic', 'Platform-Shoe', 'Shag-Carpet', 'Lava Lamp', 'Bell-Bottom', 'Mirrorball', 'Atomic Dog', 'Bootsy', 'Super Bad', 'Uptown', 'Midnight', 'Golden', 'Smokin\'', 'Sweet Thang'];
const NOUN = ['Booty', 'Bounce', 'Swizzle', 'Sling', 'Sunset', 'Groove', 'Thang', 'Jam', 'Shuffle', 'Strut', 'Fizz', 'Flip', 'Punch', 'Bump', 'Get-Down', 'Hustle', 'Boogaloo', 'Slide', 'Breakdown', 'Freak-Out', 'Satellite', 'Holiday', 'Nightcap', 'Daydream', 'Reverie'];
function funkName(names = []) {
  const flavor = (names.find(n => /cherry|coconut|chocolate|apple|pineapple|coffee|elderflower|mint|ginger|banana|honey/i.test(n)) || '').match(/cherry|coconut|chocolate|apple|pineapple|coffee|elderflower|mint|ginger|banana|honey/i);
  const r = Math.random();
  if (flavor && r < 0.35) return `The ${rnd(ADJ)} ${flavor[0][0].toUpperCase() + flavor[0].slice(1).toLowerCase()} ${rnd(NOUN)}`;
  if (r < 0.5) return `Rumpofsteel ${rnd(NOUN)}`;
  if (r < 0.62) return `Dr. Funk's ${rnd(NOUN)}`;
  return `The ${rnd(ADJ)} ${rnd(NOUN)}`;
}

/* ================= Funk-O-Matic (random) ================= */
const rm = { mode: 'pick', base: 'Any', spinning: false, last: null };
function renderRandomControls() {
  $('#r-bases').innerHTML = ['Any', ...BASES.slice(0, 7)].map(b => `<button class="chip ${rm.base === b ? 'on' : ''}" data-rb="${b}">${b}</button>`).join('');
  $$('#r-modes .chip').forEach(c => c.classList.toggle('on', c.dataset.mode === rm.mode));
  $('#bulbs').innerHTML = Array.from({ length: 14 }, (_, i) => `<i class="${i % 2 ? 'lit' : ''}"></i>`).join('');
}
$('#r-modes').addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (!b) return; rm.mode = b.dataset.mode; sfx('blip'); renderRandomControls(); });
$('#r-bases').addEventListener('click', e => { const b = e.target.closest('[data-rb]'); if (!b) return; rm.base = b.dataset.rb; sfx('blip'); renderRandomControls(); });
function setReel(el, glass, color, label) { el.innerHTML = glassSVG(glass, [{ color, v: 1 }], { ice: false, outline: '#241409' }) + `<div class="rl">${esc(label)}</div>`; }
function initReels() { const all = allDrinks(); $$('.reel').forEach(el => { const d = rnd(all); setReel(el, d.glass, d.color, d.name); }); }

$('#spin-btn').addEventListener('click', () => {
  if (rm.spinning) return;
  let pool = allDrinks();
  if (rm.base !== 'Any') pool = pool.filter(d => d.base === rm.base || (rm.base === 'Tequila' && d.base === 'Mezcal'));
  if (rm.mode === 'pick' && !pool.length) { toast('No drinks with that base'); return; }
  const result = rm.mode === 'pick' ? rnd(pool) : invent(rm.base === 'Any' ? null : rm.base);
  rm.spinning = true; $('#spin-btn').disabled = true;
  const reels = $$('.reel'); const all = allDrinks();
  reels.forEach(r => r.classList.add('spin'));
  let tick = 0;
  const bulbs = setInterval(() => $$('#bulbs i').forEach((b, i) => b.classList.toggle('lit', (i + tick) % 2 === 0)), 120);
  const iv = setInterval(() => {
    tick++;
    reels.forEach((r, i) => { if (!r.classList.contains('spin')) return; const d = rnd(all); setReel(r, d.glass, d.color, d.name); });
    sfx('tick');
  }, 90);
  // reel 1: glass, reel 2: base/method, reel 3: the drink
  const stops = [
    () => setReel(reels[0], result.glass, '#bfe3ea', result.glass + ' glass'),
    () => setReel(reels[1], result.glass, shade(result.color, -0.25), result.base + ' / ' + result.method),
    () => setReel(reels[2], result.glass, result.color, result.name),
  ];
  stops.forEach((fn, i) => setTimeout(() => { reels[i].classList.remove('spin'); fn(); sfx('stop'); }, 900 + i * 600));
  setTimeout(() => {
    clearInterval(iv); clearInterval(bulbs); rm.spinning = false; $('#spin-btn').disabled = false;
    $$('#bulbs i').forEach(b => b.classList.add('lit'));
    rm.last = result; renderResult(result); sfx('win');
    if (isPhone()) setTimeout(() => $('#r-result').scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
  }, 900 + 3 * 600);
});
function renderResult(d) {
  const invented = !d.id;
  $('#r-result').innerHTML = `
    <div class="pixel" style="color:var(--orange);letter-spacing:3px;margin-bottom:8px">${invented ? '&#9733; THE MAD BARTENDER INVENTED &#9733;' : '&#9733; THE MACHINE PICKED &#9733;'}</div>
    <div class="d-top">
      <div class="glassbox">${drinkGlass(d)}</div>
      <div>
        <h2 class="d-title">${esc(d.name)}</h2>
        <div class="d-meta"><span>${esc(d.base)}</span><span>${esc(d.method)}</span><span>${esc(d.glass)} glass</span></div>
        ${invented ? '' : badge(d)}
        <div class="d-section"><h4>Ingredients</h4><ul class="d-ing">${d.ing.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>
        ${d.garnish ? `<div class="d-section"><h4>Garnish</h4><div class="d-text">${esc(d.garnish)}</div></div>` : ''}
      </div>
    </div>
    ${d.steps ? `<div class="d-section"><h4>How to make it</h4><div class="d-text">${esc(d.steps)}</div></div>` : ''}
    ${d.notes ? `<div class="d-section"><h4>Pro Tip</h4><div class="d-text d-notes">${esc(d.notes)}</div></div>` : ''}
    <div class="d-actions">
      ${invented ? '<button class="btn green" data-r="save">Save to Menu</button><button class="btn alt" data-r="rename">New Name</button>' : '<button class="btn" data-r="open">Open on the Menu</button>'}
      <button class="btn alt" data-r="remix">Tweak in Builder</button>
      <button class="btn alt" data-r="again">Spin Again</button>
    </div>`;
}
$('#r-result').addEventListener('click', e => {
  const b = e.target.closest('[data-r]'); if (!b) return; const d = rm.last; if (!d) return;
  sfx('blip');
  if (b.dataset.r === 'save') { const rec = { ...d, id: 'm' + Date.now().toString(36), src: 'mine' }; state.custom.push(rec); saveState(); rm.last = rec; renderResult(rec); renderLibrary(); toast(`"${d.name}" is on the menu!`); sfx('win'); }
  if (b.dataset.r === 'rename') { d.name = funkName(d.ing); renderResult(d); }
  if (b.dataset.r === 'open') { lib.sel = d.id; lib.dismissed = null; lib.src = 'all'; lib.base = 'All'; switchTab('library'); renderLibrary(); }
  if (b.dataset.r === 'remix') { loadIntoBuilder(d); switchTab('builder'); }
  if (b.dataset.r === 'again') $('#spin-btn').click();
});

/* ---- Mad Bartender: invents a balanced drink from proven templates ---- */
function pick(kind, filter) { const c = PANTRY_FLAT.filter(p => p.kind === kind && (!filter || filter(p))); return rnd(c); }
function spiritFor(base) {
  const map = { Whiskey: /rye|bourbon|scotch|whiskey/i, Rum: /rum|rhum/i, Gin: /gin/i, Tequila: /tequila/i, Mezcal: /mezcal/i, Vodka: /vodka/i, Brandy: /cognac|pisco|applejack/i };
  return pick('spirit', base && map[base] ? p => map[base].test(p.name) && !/islay|coconut|navy strength/i.test(p.name) : p => !/islay|coconut|navy strength/i.test(p.name));
}
function invent(base) {
  if (base && !['Whiskey', 'Rum', 'Gin', 'Tequila', 'Mezcal', 'Vodka', 'Brandy'].includes(base)) base = null;
  const sp = spiritFor(base);
  const L = (amt, p, unit = 'oz') => ({ ...p, amt, unit });
  const templates = [
    { key: 'sour', w: 3, glass: rnd(['coupe', 'rocks']), method: 'Shaken', make: () => { const acid = pick('acid', p => !/grapefruit/i.test(p.name)); const syr = pick('syrup', p => !/apple butter|falernum|cherry/i.test(p.name)); const out = [L(2, sp), L(0.75, acid), L(0.75, syr)]; if (Math.random() < .4) { out[2].amt = 0.5; out.push(L(0.25, pick('liqueur', p => !/coffee|cacao|menthe|blue|midori/i.test(p.name)))); } if (Math.random() < .35) out.push(L(1, PANTRY_FLAT.find(p => p.kind === 'foam'), 'egg white')); if (Math.random() < .5) out.push(L(2, pick('dash', p => /bitters/i.test(p.name)), 'dash')); return out; }, garnish: ['Lemon twist', 'Lime wheel', 'Amarena Fabbri cherry'] },
    { key: 'oldfashioned', w: 3, glass: 'rocks', method: 'Stirred', make: () => { const out = [L(2, sp)]; if (Math.random() < .5) out.push(L(0.25, pick('syrup', p => /demerara|honey|agave|maple|simple|cherry/i.test(p.name)))); else out.push(L(0.5, pick('liqueur', p => /st-germain|amaretto|bénédictine|drambuie|curaçao|allspice|heering/i.test(p.name)))); out.push(L(2, pick('dash', p => /angostura|orange|chocolate|peychaud/i.test(p.name)), 'dash')); if (Math.random() < .6) out.push(L(1, pick('dash', p => /orange|chocolate|saline/i.test(p.name)), 'dash')); return out; }, garnish: ['Expressed orange peel', 'Flamed orange peel', 'Amarena Fabbri cherry', 'Cinnamon stick'] },
    { key: 'manhattan', w: 2, glass: rnd(['coupe', 'martini']), method: 'Stirred', make: () => { const out = [L(2, sp), L(1, pick('vermouth', p => !/sherry/i.test(p.name) || Math.random() < .3)), L(2, pick('dash', p => /bitters/i.test(p.name)), 'dash')]; if (Math.random() < .4) out.push(L(0.25, pick('liqueur', p => /maraschino|bénédictine|chartreuse|curaçao|heering/i.test(p.name)))); return out; }, garnish: ['Brandied cherry', 'Lemon twist', 'Expressed orange peel'] },
    { key: 'negroni', w: 2, glass: 'rocks', method: 'Stirred', make: () => [L(1, sp), L(1, pick('bitter', p => !/fernet/i.test(p.name))), L(1, pick('vermouth', p => !/sherry/i.test(p.name)))], garnish: ['Expressed orange peel'] },
    { key: 'highball', w: 2, glass: rnd(['highball', 'collins', 'copper']), method: 'Built', make: () => { const out = [L(2, sp), L(4, pick('top', p => /ginger|soda|tonic|grapefruit|cola/i.test(p.name)))]; if (Math.random() < .7) out.splice(1, 0, L(0.5, pick('acid'))); if (Math.random() < .4) out.splice(1, 0, L(0.25, pick('syrup', p => /honey|demerara|grenadine|passion|raspberry/i.test(p.name)))); return out; }, garnish: ['Lime wheel', 'Lemon twist', 'Mint bouquet', 'Cucumber ribbon'] },
    { key: 'tiki', w: 3, glass: rnd(['tiki', 'hurricane']), method: rnd(['Swizzled', 'Shaken', 'Blended']), make: () => { const sp2 = pick('spirit', p => /rum|rhum/i.test(p.name) && p.name !== sp.name); const out = [L(1.5, sp), L(0.75, sp2 || sp), L(0.75, pick('acid')), L(1, pick('juice', p => /pineapple|orange|grapefruit/i.test(p.name))), L(0.5, pick('syrup', p => /orgeat|falernum|passion|demerara|honey|cinnamon/i.test(p.name)) || pick('syrup')), L(3, PANTRY_FLAT.find(p => /Angostura/.test(p.name)), 'dash')]; if (Math.random() < .35) out.push(L(0.25, pick('liqueur', p => /allspice|curaçao|banana|maraschino|chartreuse/i.test(p.name)))); return out; }, garnish: ['Pineapple wedge', 'Mint bouquet', 'Cocktail umbrella', 'Grated nutmeg'] },
    { key: 'royale', w: 1, glass: 'flute', method: 'Shaken', make: () => [L(1, sp), L(0.5, pick('acid', p => /lemon|lime/i.test(p.name))), L(0.5, pick('syrup', p => /honey|simple|raspberry|passion/i.test(p.name))), L(3, pick('top', p => /champagne|prosecco/i.test(p.name)))], garnish: ['Lemon twist'] },
    { key: 'flip', w: 1, glass: 'coupe', method: 'Shaken', make: () => [L(1, sp), L(1, pick('liqueur', p => /cacao|coffee|amaretto|galliano|banana|menthe/i.test(p.name))), L(1, PANTRY_FLAT.find(p => p.name === 'Heavy Cream'))], garnish: ['Grated nutmeg', 'Coffee beans'] },
  ];
  // whiskey/brandy lean stirred, rum leans tiki
  const weights = templates.map(t => t.w * (sp && /rum|rhum/i.test(sp.name) && t.key === 'tiki' ? 2 : 1) * (sp && /rye|bourbon|scotch|cognac/i.test(sp.name) && (t.key === 'oldfashioned' || t.key === 'manhattan') ? 1.6 : 1));
  let r = Math.random() * weights.reduce((a, b) => a + b, 0), t = templates[0];
  for (let i = 0; i < templates.length; i++) { r -= weights[i]; if (r <= 0) { t = templates[i]; break; } }
  const items = t.make().filter(x => x && x.name).map(x => ({ ...x, step: UNIT[x.kind][2] }));
  const dedup = []; for (const it of items) { const e = dedup.find(x => x.name === it.name); if (e) e.amt += it.amt; else dedup.push(it); }
  const layers = dedup.filter(i => i.unit !== 'dash').map(i => ({ color: i.unit === 'egg white' ? '#fbf6ea' : i.color, v: i.amt }));
  const a = analyze(dedup, t.method);
  return {
    name: funkName(dedup.map(i => i.name)), base: base || guessBase(sp.name), glass: t.glass, method: t.method,
    color: blend(layers), ing: dedup.map(i => `${fmtAmt(i)} ${i.name}`), garnish: rnd(t.garnish),
    steps: methodSteps(t.method, t.glass, dedup),
    notes: `Mad Bartender spec, ${t.key === 'oldfashioned' ? 'old fashioned' : t.key} template. About ${a.abv.toFixed(0)}% ABV. Taste and tweak - that's the funk.`,
    tags: ['invented'],
  };
}

/* ================= Jukebox ================= */
function syncJukebox() {
  $('#music-btn').innerHTML = state.music ? '&#9835; ON' : '&#9835; OFF';
  $('#sfx-btn').style.opacity = state.sfx ? 1 : .5;
  $('#vol').value = state.vol;
}
$('#music-btn').addEventListener('click', () => { state.music = !state.music; saveState(); syncJukebox(); if (window.Chip) state.music ? Chip.play() : Chip.stop(); });
$('#sfx-btn').addEventListener('click', () => { state.sfx = !state.sfx; saveState(); syncJukebox(); sfx('blip'); });
$('#vol').addEventListener('input', e => { state.vol = +e.target.value; if (window.Chip) Chip.setVolume(state.vol / 100); saveState(); });
function eqLoop() {
  const bars = $$('#eq i'); const lv = window.Chip && Chip.levels ? Chip.levels() : null;
  bars.forEach((b, i) => { const v = lv ? lv[i % lv.length] : 0; b.style.height = (3 + Math.round(v * 19)) + 'px'; });
  requestAnimationFrame(eqLoop);
}

/* ================= Logo + boot ================= */
function drawLogo() {
  // 16x16 pixel coupe with a cherry
  const px = ['................', '..............r.', '.............rr.', '..cccccccccccrc.', '..coooooooooooc.', '...cooooooooooc.', '....cooooooooc..', '.....coooooc....', '......cccc......', '.......cc.......', '.......cc.......', '.......cc.......', '.......cc.......', '.....cccccc.....', '................', '................'];
  const col = { c: '#241409', o: '#f6e7c8', r: '#8a0a1a' };
  let s = ''; px.forEach((row, y) => [...row].forEach((ch, x) => { if (col[ch]) s += `<rect x="${x}" y="${y}" width="1" height="1" fill="${col[ch]}"/>`; }));
  $('#logo-glass').innerHTML = s;
}
function boot() {
  drawLogo(); syncJukebox(); renderLibrary(); renderRandomControls(); initReels(); eqLoop();
  $('#start-btn').addEventListener('click', () => {
    if (window.Chip) { Chip.init(); Chip.setVolume(state.vol / 100); Chip.sfx('coin'); if (state.music) Chip.play(); }
    $('#start').classList.add('hidden');
  });
  // Phones: stop the music when the app is switched away from or the screen turns off, resume on return.
  document.addEventListener('visibilitychange', () => {
    if (!window.Chip || !$('#start').classList.contains('hidden') || !state.music) return;
    document.hidden ? Chip.stop() : Chip.play();
  });
  document.addEventListener('keydown', e => { if (!$('#start').classList.contains('hidden') && (e.key === 'Enter' || e.key === ' ')) $('#start-btn').click(); });
  // Test hook for screenshots: index.html#skip&tab=builder&demo
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.has('selftest')) {
    const out = []; let errs = 0;
    try {
      for (let i = 0; i < 500; i++) { const d = invent(rnd([null, ...BASES])); if (!d.name || !d.ing.length || d.ing.some(x => /undefined|NaN/.test(x)) || !/^#[0-9a-f]{6}$/.test(d.color)) { errs++; out.push('BAD INVENT ' + JSON.stringify(d)); } }
      let loaded = 0, total = 0;
      for (const d of allDrinks()) { loadIntoBuilder(d); total += d.ing.length; loaded += bld.items.length; renderPour(); if (/NaN|undefined/.test($('#b-meters').textContent)) { errs++; out.push('BAD METER ' + d.name); } }
      for (const g of GLASSES) { const s = glassSVG(g, [{ color: '#aa5500', v: 1 }], { garnish: 'orange peel cherry mint' }); if (/NaN|undefined/.test(s)) { errs++; out.push('BAD SVG ' + g); } }
      out.push(`drinks=${allDrinks().length} builderMatch=${loaded}/${total}`);
      bld.items = []; renderBuilder();
    } catch (e) { errs++; out.push('EXCEPTION ' + e.stack); }
    const pre = document.createElement('pre'); pre.id = 'selftest'; pre.textContent = `SELFTEST errors=${errs}\n` + out.join('\n'); document.body.appendChild(pre);
  }
  if (h.has('skip')) {
    $('#start').classList.add('hidden');
    if (h.get('tab')) switchTab(h.get('tab'));
    if (h.has('demo')) {
      lib.sel = BUILTIN[0].id; renderLibrary();
      bld.items = ["Pusser's Navy Rum", 'Fresh Lime Juice', '2:1 Demerara Syrup', 'Angostura Aromatic Bitters'].map(n => { const p = PANTRY_FLAT.find(x => x.name === n); const [unit, amt, step] = UNIT[p.kind]; return { ...p, unit, amt, step }; });
      bld.method = 'Shaken'; bld.glass = 'coupe'; renderBuilder();
      rm.last = invent(null); renderResult(rm.last);
    }
  }
}
boot();
