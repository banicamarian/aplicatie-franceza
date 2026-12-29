{
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
const dayOf = t => Math.floor((t - new Date(t).getTimezoneOffset() * 6e4) / 864e5), today = () => dayOf(Date.now());
const dateOf = (d, o = { day: 'numeric', month: 'long' }) => new Date(d * 864e5).toLocaleDateString('ro-RO', { timeZone: 'UTC', ...o });
const inDays = n => n <= 0 ? 'azi' : n === 1 ? 'mâine' : n < 30 ? `peste ${n}${n > 19 ? ' de' : ''} zile` : n < 60 ? 'peste o lună' : n < 365 ? `peste ${Math.round(n / 30)} luni` : 'peste un an';
const cnt = (n, one, many) => n === 1 ? `1 ${one}` : `${n} ${n === 0 || (n % 100 > 0 && n % 100 < 20) ? '' : 'de '}${many}`;

/* ---------- date ---------- */
const BASE = SRS.load(window.WORDS), KEY = 'carnet-v1', NS = 8;
const CATS = [['s', 'Substantive', 'substantiv'], ['v', 'Verbe', 'verb'], ['a', 'Adjective', 'adjectiv'], ['d', 'Adverbe', 'adverb'], ['o', 'Pronume și determinanți', 'pronume sau determinant'], ['p', 'Prepoziții', 'prepoziție'], ['c', 'Conjuncții și conectori', 'conjuncție sau conector'], ['n', 'Numere', 'numeral'], ['e', 'Expresii și formule', 'expresie']];
const catName = Object.fromEntries(CATS.map(([k, , one]) => [k, one])), LEVELS = ['A1', 'A2', 'B1', 'B2'];
const guess = (fr, ro) => /^(le |la |les |l')/i.test(fr) ? 's' : /^a(-| )/.test(ro) ? 'v' : fr.includes('/') ? 'a' : /ment$/.test(fr) ? 'd' : fr.includes(' ') ? 'e' : 's';
const DEF = { min: 30, new: 15, level: 'A1', ret: 0.9, cats: [], voice: 'auto', rate: 0.9, auto: true, t: 0 };
const PLAN = { 15: 7, 30: 15, 45: 22 };
let db = { srs: {}, own: {}, log: {}, set: { ...DEF }, ses: null };
try { const j = JSON.parse(localStorage.getItem(KEY)); if (j) db = { ...db, ...j, set: { ...DEF, ...j.set } }; } catch {}
let words = [], byId = {};
function index() {
  const own = Object.entries(db.own).filter(([id, o]) => !o.x && o.fr).map(([id, o]) => ({ id, ...SRS.parse(o.fr), ro: o.ro, ex: o.ex || '', exr: o.exr || '', note: o.note || '', lv: 'Ale mele', th: o.th || '', cat: o.cat || guess(o.fr, o.ro) }));
  words = [...own, ...BASE]; byId = Object.fromEntries(words.map(w => [w.id, w]));
  for (const w of words) { w.base ??= w.cat; const o = db.own['c:' + w.id]; w.cat = o && !o.x && catName[o.c] ? o.c : w.base; w.key ??= SRS.bare(w.v.join(' ') + ' ' + w.ro); w.nv ??= w.v.map(SRS.norm); }
}
index();
const card = id => { const c = db.srs[id]; return c && !c.x ? c : null; };
const hash = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt()) >>> 0; return h % NS; };
const dirty = new Set();
let saveErr = false, closed = false; // closed: după ieșirea din cont nu mai scriem nimic pe dispozitiv
function local() { if (closed) return; try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { saveErr = true; } }
function touch(...ks) { ks.forEach(k => dirty.add(k)); local(); clearTimeout(touch.t); touch.t = setTimeout(flush, 2500); }
const setCard = (id, c) => { db.srs[id] = { ...c, t: Date.now() }; touch('s' + hash(id)); };
const logDay = () => db.log[today()] ??= { n: 0, r: 0, ok: 0, sec: 0 };

/* ---------- sincronizare cu contul ---------- */
const cloud = { col: null, state: 'wait', busy: false, at: 0 };
const newer = (a, b) => !b || (a.t || 0) > (b.t || 0);
function shard(k) {
  const pick = (o, n) => Object.fromEntries(Object.entries(o).filter(([id]) => hash(id) === n));
  return k === 'meta' ? { log: db.log, set: db.set } : k[0] === 's' ? pick(db.srs, +k[1]) : pick(db.own, +k[1]);
}
function merge(k, j) { // aduce ce e mai nou din cont; întoarce true dacă local are ceva în plus
  let extra = false;
  if (k === 'meta') {
    if (j.set && newer(j.set, db.set)) db.set = { ...DEF, ...j.set }; else if (newer(db.set, j.set)) extra = true;
    for (const [d, r] of Object.entries(j.log || {})) { const l = db.log[d] ??= {}; for (const f of ['n', 'r', 'ok', 'sec']) l[f] = Math.max(l[f] || 0, r[f] || 0); }
    if (JSON.stringify(db.log) !== JSON.stringify(j.log || {})) extra = true;
    return extra;
  }
  const loc = k[0] === 's' ? db.srs : db.own;
  for (const [id, r] of Object.entries(j)) if (newer(r, loc[id])) loc[id] = r;
  for (const [id, l] of Object.entries(shard(k))) if (newer(l, j[id])) extra = true;
  return extra;
}
const unpack = s => { try { return JSON.parse(s.data()?.j || '{}'); } catch { return {}; } };
async function pull() {
  const snap = await cloud.col.get(), seen = {};
  if (snap.metadata?.fromCache) throw { code: 'unavailable' };
  for (const d of snap.docs) if (/^(meta|[so]\d)$/.test(d.id)) { seen[d.id] = 1; if (merge(d.id, unpack(d))) dirty.add(d.id); }
  for (const k of ['meta', ...Array.from({ length: NS }, (_, i) => ['s' + i, 'o' + i]).flat()]) if (!seen[k] && (k === 'meta' ? db.set.t || Object.keys(db.log).length : Object.keys(shard(k)).length)) dirty.add(k);
  cloud.at = Date.now(); index(); local();
}
async function flush() {
  if (closed || !cloud.col || cloud.busy || !dirty.size) return;
  cloud.busy = true;
  try {
    for (const k of [...dirty]) {
      const ref = cloud.col.doc(k);
      merge(k, unpack(await ref.get()));
      dirty.delete(k);
      try { await ref.set({ j: JSON.stringify(shard(k)) }); } catch (e) { dirty.add(k); throw e; }
    }
    cloud.state = 'on'; cloud.at = Date.now();
  } catch (e) {
    cloud.state = 'err';
    if (!/invalid|quota|revoked|not_granted|disabled/.test(e?.code || '')) { clearTimeout(touch.t); touch.t = setTimeout(flush, 30000); }
  }
  cloud.busy = false; local(); syncLine();
}
async function connect() {
  cloud.col = window.CARNET?.col || null; // vine din js/cont.js, după intrarea în cont
  if (!cloud.col) { cloud.state = 'off'; syncLine(); return; }
  try { await pull(); cloud.state = 'on'; } catch { cloud.state = 'err'; }
  await flush(); syncLine();
}
const syncText = () => ({ wait: 'Se verifică progresul salvat în cont…', on: 'Progresul este salvat în contul tău.', off: 'Progresul se salvează doar pe acest dispozitiv.', err: 'Contul nu răspunde acum. Progresul e păstrat în acest browser și se retrimite.' })[cloud.state] + (saveErr ? ' Browserul nu permite copia locală.' : '');
const syncLine = () => { const e = $('#sync'); if (e) e.textContent = syncText(); };

/* ---------- sunet ---------- */
let voice = null;
const findVoice = () => { const v = (window.speechSynthesis?.getVoices() || []).filter(v => /^fr/i.test(v.lang)); voice = v.find(x => /natural|premium|enhanced|google/i.test(x.name)) || v.find(x => /fr.FR/i.test(x.lang)) || v[0] || null; };
try { findVoice(); speechSynthesis.addEventListener('voiceschanged', () => { findVoice(); audioUi(); }); } catch {}
const engine = () => !!voice;
const audioUi = () => $$('.say').forEach(b => b.hidden = !engine());
function say(text) {
  if (!voice) return;
  const u = new SpeechSynthesisUtterance(text.replace(/\*/g, '')); u.voice = voice; u.lang = voice.lang; u.rate = db.set.rate; speechSynthesis.cancel(); speechSynthesis.speak(u);
}
const sayBtn = (t, l = 'Ascultă') => `<button class="say" data-say="${esc(t)}"${engine() ? '' : ' hidden'}>${l}</button>`;
const spoken = w => w.v.join(', ');

/* ---------- afișarea unui cuvânt ---------- */
const frHtml = w => w.v.map(v => { const m = v.match(/^(les |le |la |l'|une |un )(.*)/i), g = SRS.gender(v, w.g); return m && g ? `<span class="${g}">${esc(m[1])}</span>${esc(m[2])}` : esc(v); }).join(', ');
const kind = w => { const g = w.cat === 's' && w.v.length === 1 && SRS.gender(w.v[0], w.g); return !g ? catName[w.cat] || '' : `<span class="${g}">${g === 'm' ? 'masculin' : 'feminin'}${/^les /.test(w.v[0]) ? ', plural' : ''}</span>`; };
const exHtml = w => esc(w.ex).replace(/\*(.+?)\*/, '<b>$1</b>');
const exBlock = w => w.ex ? `<p class="ex" lang="fr">${exHtml(w)}</p><p class="sm">${esc(w.exr)}</p>` : '';
const full = w => `<p class="word" lang="fr">${frHtml(w)}</p><p class="ro">${esc(w.ro)} <span class="sm">${kind(w)}</span></p><div style="margin-top:32px">${exBlock(w)}</div>${w.note ? `<p class="note sm">${esc(w.note)}</p>` : ''}`;
const target = w => w.ex.match(/\*(.+?)\*/)?.[1];

/* ---------- sesiunea ---------- */
let S = null, cur = null, undo = null, shownAt = Date.now();
function order() { // cuvintele mele întâi, apoi pe niveluri, amestecând temele ca să nu se confunde cuvinte înrudite
  const from = LEVELS.indexOf(db.set.level), out = words.filter(w => w.lv === 'Ale mele');
  for (const l of [...LEVELS.slice(from), ...LEVELS.slice(0, from)]) {
    const g = {}; for (const w of words) if (w.lv === l) (g[w.th || w.base] ??= []).push(w);
    const t = Object.values(g);
    if (l === 'A1') for (let i = 0; t.some(x => x[i]); i++) for (const x of t) { if (x[i]) out.push(x[i]); }
    else out.push(...t.flatMap(x => x.map((w, i) => [(i + .5) / x.length, w])).sort((a, b) => a[0] - b[0]).map(x => x[1])); // proporțional cu mărimea grupei
  }
  return out;
}
const inCats = w => !db.set.cats?.length || w.lv === 'Ale mele' || db.set.cats.includes(w.cat);
const freshWords = n => { const q = new Set(S ? S.q.map(x => x.id) : []); return order().filter(w => inCats(w) && !card(w.id) && !q.has(w.id)).slice(0, n); };
const dueList = () => { const d = today(); return words.filter(w => { const c = card(w.id); return c && c.n && c.due <= d; }).sort((a, b) => { const r = w => { const c = card(w.id); return SRS.recall(d - c.l, c.s); }; return r(a) - r(b); }); };
function revKind(w) {
  const c = card(w.id), k = ['type', 'cloze', 'listen'][(c.n - 1) % 3];
  return k === 'cloze' && !target(w) ? 'type' : k === 'listen' && !engine() ? 'recog' : k;
}
function build() {
  const d = today();
  if (db.ses?.day === d) { S = db.ses; S.q = S.q.filter(x => byId[x.id]); if (S.q.length) return; }
  const old = db.ses?.day === d ? db.ses : null;
  S = { day: d, q: [], done: old?.done || [], hard: old?.hard || [], fresh: old?.fresh || [] };
  const cap = db.set.new * 8, due = dueList(), rev = due.slice(0, cap).map(w => ({ id: w.id, k: revKind(w), ph: 'rev', e: 0 }));
  const half = words.filter(w => { const c = card(w.id); return c && !c.n; }).map(w => ({ id: w.id, k: 'recog', ph: 'learn', e: 0 }));
  S.held = due.length > cap;
  const nw = S.held ? [] : freshWords(Math.max(0, db.set.new - (db.log[d]?.n || 0))).map(w => ({ id: w.id, k: 'intro', ph: 'learn', e: 0 }));
  const step = Math.max(1, Math.floor(rev.length / (nw.length + 1)));
  S.q = [...half];
  while (rev.length || nw.length) { S.q.push(...rev.splice(0, nw.length ? step : rev.length)); if (nw.length) S.q.push(nw.shift()); }
  keep();
}
function keep() { db.ses = S; local(); }
const later = (it, n) => S.q.splice(Math.min(n, S.q.length), 0, it);
function markDone(id) { if (!S.done.includes(id)) S.done.push(id); }
function tick() { if (tab !== 'azi') return; const s = Math.min(60, (Date.now() - shownAt) / 1000); shownAt = Date.now(); const l = logDay(); l.sec = Math.round((l.sec || 0) + s); }
function commit(g) { // g: 1 uitat, 2 greu, 3 știut, 4 ușor
  const it = S.q[0], w = byId[it.id], d = today(), l = logDay();
  undo = JSON.stringify({ id: it.id, c: db.srs[it.id] || null, S, l });
  tick(); S.q.shift();
  if (it.k === 'intro') {
    if (g === 9) { setCard(it.id, { s: 30, d: 5, l: d, due: d + 30, n: 1, f: 0, k: 1 }); const a = freshWords(1)[0]; if (a) later({ id: a.id, k: 'intro', ph: 'learn', e: 0 }, 1); }
    else { setCard(it.id, { n: 0, due: d }); l.n = (l.n || 0) + 1; S.fresh.push(it.id); later({ ...it, k: 'recog' }, 3); }
  } else if (it.ph === 'rev') {
    setCard(it.id, SRS.next(card(it.id), g, d, db.set.ret)); l.r = (l.r || 0) + 1; if (g > 1) l.ok = (l.ok || 0) + 1;
    if (g === 1) { S.hard.push(it.id); later({ id: it.id, k: 'type', ph: 'again', e: 1 }, 4); } else markDone(it.id);
  } else if (it.k === 'recog') later(g === 1 ? { ...it, e: it.e + 1 } : { ...it, k: 'type' }, g === 1 ? 3 : 5);
  else if (g === 1) later({ ...it, e: it.e + 1 }, 3);
  else {
    if (it.ph === 'learn') { setCard(it.id, SRS.next(null, it.e > 1 ? 1 : it.e || g === 2 ? 2 : g, d, db.set.ret)); if (it.e > 1) S.hard.push(it.id); }
    markDone(it.id);
  }
  touch('meta'); keep(); cur = null; render();
}
function goBack() {
  const u = JSON.parse(undo); undo = null; S = u.S; db.log[S.day] = u.l;
  if (u.c) setCard(u.id, u.c); else if (db.srs[u.id]) setCard(u.id, { x: 1 });
  touch('meta'); keep(); cur = null; render();
}

const KEYS = 'éèêàâçùûîïôœ';
const askBox = (id, val, lock) => `<label class="sm" for="${id}">Scrie în franceză</label><input id="${id}" lang="fr" value="${esc(val)}" ${lock ? 'readonly' : ''} autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-describedby="verdict">${lock ? '' : `<div class="keys" role="group" aria-label="Litere cu accent">${[...KEYS].map(c => `<button type="button" data-c="${c}">${c}</button>`).join('')}</div>`}`;
const LABEL = { intro: 'Cuvânt nou', recog: 'Ce înseamnă?', listen: 'Ascultă: ce înseamnă?', type: 'Cum se spune în franceză?', cloze: 'Completează propoziția' };
function study(typed = '') {
  if (!S || S.day !== today()) build();
  const l = db.log[today()] || {}, mins = Math.round((l.sec || 0) / 60), it = S.q[0];
  if (!it) return finish(mins);
  const w = byId[it.id];
  cur ??= { id: it.id, open: false, val: typed, res: null, g: 0 };
  const left = new Set(S.q.map(x => x.id)).size, tot = left + S.done.length;
  let body = '', acts = '';
  if (it.k === 'intro') {
    body = full(w);
    acts = `<button data-g="9">Știu deja</button><button class="pri" data-g="3">Continuă</button>`;
  } else if (it.k === 'recog' || it.k === 'listen') {
    body = cur.open ? full(w) : it.k === 'recog' ? `<p class="word" lang="fr">${frHtml(w)}</p><p class="sm">Spune în gând sensul, apoi verifică.</p>` : `<p class="word">${sayBtn(spoken(w), 'Ascultă din nou')}</p><p class="sm">Spune în gând cuvântul și sensul lui, apoi verifică.</p>`;
    acts = cur.open ? `<button data-g="1">Nu știam</button><button data-g="2">Cu greu</button><button class="pri" data-g="3">Am știut</button>` : `<button class="pri" data-a="open">Arată răspunsul</button>`;
  } else {
    const cz = it.k === 'cloze', gap = esc(w.ex).replace(/\*(.+?)\*/, '<span class="gap">&nbsp;</span>');
    const r = cur.res;
    body = r ? `<p id="verdict" class="${r.r === 'ok' ? 'ok' : r.r}" style="font-weight:600">${r.r === 'ok' ? 'Corect.' : r.r === 'near' ? 'Aproape. ' + esc(r.m) : 'Nu încă.'}${r.r !== 'ok' && cur.val ? ` <span style="font-weight:400">Ai scris: <span lang="fr">${esc(cur.val)}</span></span>` : ''}</p>${full(w)}`
      : `${cz ? `<p class="ex" lang="fr" style="font-size:25px">${gap}</p><p class="sm">${esc(w.exr)}</p>` : `<p class="ro" style="font-size:28px;line-height:32px;margin-bottom:32px">${esc(w.ro)}</p>`}<form id="ask">${askBox('ans', cur.val)}<p id="verdict" class="near" aria-live="polite">${cur.hint || ''}</p></form>`;
    acts = !r ? `<button data-a="dunno">Nu știu</button><button class="pri" data-a="check">Verifică</button>`
      : r.r === 'ok' ? `<button data-g="4">Prea ușor</button><button class="pri" data-g="3">Continuă</button>`
      : r.r === 'near' ? `<button data-g="1">Nu știam de fapt</button><button class="pri" data-g="2">Continuă</button>`
      : `${cur.val ? '<button data-g="3">Răspunsul meu era bun</button>' : ''}<button class="pri" data-g="1">Continuă</button>`;
  }
  const audio = it.k === 'intro' || cur.open || cur.res ? `<div class="row" style="margin-top:14px">${sayBtn(spoken(w), 'Ascultă cuvântul')}${w.ex ? sayBtn(w.ex, 'Ascultă propoziția') : ''}</div>` : '';
  $('#main').innerHTML = `<div class="desk"><div class="row sp"><b>${LABEL[it.k]}</b><span class="sm">${cnt(left, 'cuvânt rămas', 'cuvinte rămase')} · ${mins} din ${db.set.min} min</span></div><div class="prog"><i style="width:${Math.round(S.done.length / tot * 100)}%"></i></div>
  <section class="sheet" aria-live="polite">${body}${audio}</section>
  <div class="acts">${undo ? '<button class="txt l" data-a="undo">Anulează ultimul</button>' : ''}${acts}</div>${S.held && it.ph === 'rev' ? '<p class="sm" style="margin-top:14px">Ai multe recapitulări adunate, așa că azi nu apar cuvinte noi.</p>' : ''}</div>`;
  shownAt = Math.max(shownAt, Date.now() - 6e4);
  const inp = $('#ans');
  if (inp) { inp.focus({ preventScroll: true }); inp.setSelectionRange(inp.value.length, inp.value.length); }
  else ($('.acts .pri')).focus({ preventScroll: true });
  if (cur.said !== !!(cur.open || cur.res)) { if (db.set.auto && navigator.userActivation?.hasBeenActive !== false && (it.k === 'intro' || it.k === 'listen' && !cur.open || cur.res || it.k === 'recog' && cur.open)) say(spoken(w)); cur.said = !!(cur.open || cur.res); }
}
function verify(give) {
  const it = S.q[0], w = byId[it.id], v = give ? '' : $('#ans').value.trim();
  if (!give && !v) { $('#verdict').textContent = 'Scrie un răspuns sau alege „Nu știu”.'; $('#ans').focus(); return; }
  cur.val = v;
  cur.res = give ? { r: 'bad' } : SRS.check(v, w, it.k === 'cloze' ? target(w) : null);
  if (cur.res.r === 'bad' && !give && it.k === 'type') { // sinonim corect: mai încearcă, fără penalizare
    const sens = x => SRS.norm(x.ro).split(/[,;(]/).map(y => y.trim()).filter(Boolean), mine = sens(w);
    if (words.some(x => x !== w && x.nv.includes(SRS.norm(v)) && sens(x).some(y => mine.includes(y)))) { cur.res = null; cur.hint = `E bun ca sens. Aici caut alt cuvânt, care începe cu „${esc(w.v[0].replace(/^(les |le |la |l'|se |s')/, '')[0])}”.`; return render(); }
  }
  cur.at = Date.now(); render();
}
function finish(mins) {
  const wl = ids => [...new Set(ids)].filter(i => byId[i]).map(i => `<p style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><span lang="fr" style="font-size:19px">${frHtml(byId[i])}</span><span>${esc(byId[i].ro)}</span></p>`).join('');
  const d = today(), tom = words.filter(w => { const c = card(w.id); return c && c.due === d + 1; }).length, more = freshWords(5).length;
  $('#main').innerHTML = `<div class="desk"><div class="row sp"><b>Gata pentru azi</b><span class="sm">${mins} din ${db.set.min} min</span></div><div class="prog"><i style="width:100%"></i></div>
  <section class="sheet"><p class="ro" style="font-size:26px">${S.fresh.length ? cnt(S.fresh.length, 'cuvânt nou', 'cuvinte noi') + ' azi' : 'Recapitularea e terminată'}</p><p class="sm">Mâine revin ${cnt(tom, 'cuvânt', 'cuvinte')}, plus cele noi.</p>
  ${S.hard.length ? `<p style="margin-top:32px;font-weight:600">Mai grele azi</p>${wl(S.hard)}` : ''}${S.fresh.length ? `<p style="margin-top:32px;font-weight:600">Noi</p>${wl(S.fresh)}` : ''}</section>
  ${!more && db.set.cats?.length ? '<p class="sm" style="margin-top:14px">Ai terminat cuvintele noi din categoriile alese. Poți alege altele din Setări.</p>' : ''}<div class="acts">${undo ? '<button class="txt l" data-a="undo">Anulează ultimul</button>' : ''}<button data-tab="progres">Vezi progresul</button>${more ? '<button class="pri" data-a="more">Încă 5 cuvinte noi</button>' : ''}</div></div>`;
}

/* ---------- cuvinte ---------- */
const L = { q: '', th: '', st: '', lv: '', cat: '', n: 60, add: false, prop: null, msg: '' };
const status = w => { const c = card(w.id); return !c ? 'nou' : c.k && c.n === 1 ? 'știut deja' : !c.n || c.s < 7 ? 'fragil' : c.s < 21 ? 'se fixează' : 'stăpânit'; };
function rows() {
  const q = SRS.bare(L.q), f = words.filter(w => (!q || w.key.includes(q)) && (!L.cat || w.cat === L.cat) && (!L.lv || w.lv === L.lv) && (!L.th || w.th === L.th) && (!L.st || status(w) === L.st));
  return `<p class="mut sm" style="padding:8px 4px">${cnt(f.length, 'cuvânt', 'cuvinte')}</p>` + f.slice(0, L.n).map(w => `<details data-id="${esc(w.id)}"><summary><span lang="fr">${frHtml(w)}</span><span class="rr">${esc(w.ro)}</span><span class="st">${status(w)}</span></summary></details>`).join('') + (f.length > L.n ? '<p style="padding:16px 0"><button data-a="page">Arată mai multe</button></p>' : '') + (f.length ? '' : '<p style="padding:16px 4px">Niciun cuvânt nu se potrivește. Îl poți adăuga cu „Adaugă cuvinte”.</p>');
}
function inner(id) {
  const w = byId[id], c = card(id), own = w.lv === 'Ale mele';
  return `<div class="in">${exBlock(w)}${w.note ? `<p class="sm">${esc(w.note)}</p>` : ''}<p class="sm mut">${esc(w.lv)}${w.th ? ' · ' + esc(w.th) : ''}${c ? ` · următoarea recapitulare: ${c.n ? inDays(c.due - today()) : 'azi'}${c.f ? ` · uitat de ${c.f} ori` : ''}` : ''}</p><div class="row">${sayBtn(spoken(w))}${c ? `<button data-w="reset">Învață de la zero</button>` : `<button data-w="today">Învață azi</button><button data-w="known">Știu deja</button>`}${own ? '<button data-w="del">Șterge</button>' : ''}<label class="sm" style="margin-left:auto">Categorie <select class="wcat" style="width:auto">${CATS.map(([k, n]) => `<option value="${k}"${k === w.cat ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div></div>`;
}
function wordsPage() {
  const ths = [...new Set(words.map(w => w.th).filter(Boolean))], n = {}; for (const w of words) n[w.cat] = (n[w.cat] || 0) + 1;
  const sel = (id, all, o) => `<select id="${id}" aria-label="${all}"><option value="">${all}</option>${o.map(x => `<option>${esc(x)}</option>`).join('')}</select>`;
  const chips = [['', 'Toate', words.length], ...CATS.map(([k, name]) => [k, name, n[k] || 0])].map(([k, name, c]) => `<button data-cat="${k}" aria-pressed="${L.cat === k}">${name} <span class="sm">${c}</span></button>`).join('');
  $('#main').innerHTML = `<div class="page"><div class="row sp"><h2>${cnt(words.length, 'cuvânt', 'cuvinte')} în carnet</h2><button class="pri" data-a="add" aria-expanded="${L.add}">${L.add ? 'Închide' : 'Adaugă cuvinte'}</button></div>
  <section class="box" id="addbox" ${L.add ? '' : 'hidden'}></section>
  <div><div class="seg" id="cats" role="group" aria-label="Categorii" style="margin-bottom:12px">${chips}</div><div class="fil"><input id="q" type="search" placeholder="Caută în franceză sau română" aria-label="Caută" value="${esc(L.q)}">${sel('flv', 'Toate nivelurile', [...(words[0]?.lv === 'Ale mele' ? ['Ale mele'] : []), ...LEVELS])}${sel('fst', 'Orice stare', ['nou', 'fragil', 'se fixează', 'stăpânit', 'știut deja'])}${sel('fth', 'Toate temele', ths)}</div><p id="focus" style="margin-top:12px"></p><div class="list" id="list" style="margin-top:14px">${rows()}</div></div></div>`;
  focusLine();
  $('#fth').value = L.th; $('#fst').value = L.st; $('#flv').value = L.lv; if (L.add) addBox();
}
function focusLine() {
  const c = CATS.find(x => x[0] === L.cat), on = db.set.cats || [], only = c && on.length === 1 && on[0] === c[0];
  $('#focus').innerHTML = only ? `Acum înveți doar: <b>${c[1]}</b>. <button class="txt" data-focus="">Învață din toate categoriile</button>` : c ? `<button data-focus="${c[0]}">Învață doar ${c[1].toLowerCase()}</button>` : on.length ? `Cuvintele noi vin doar din: ${CATS.filter(x => on.includes(x[0])).map(x => x[1].toLowerCase()).join(', ')}. <button class="txt" data-focus="">Învață din toate categoriile</button>` : '';
}
function addBox() {
  $('#addbox').innerHTML = L.prop ? `<h3>Verifică înainte de adăugare</h3><div>${L.prop.map((p, i) => `<label class="pick"><input type="checkbox" id="p${i}" ${p.dup ? '' : 'checked'}><span><span lang="fr" style="font-size:19px;font-weight:500">${esc(p.fr.replace(/ (m|f)$/, ''))}</span> – ${esc(p.ro)}${p.dup ? ' <span class="near">(există deja)</span>' : ''} <span class="mut sm">${catName[guess(p.fr, p.ro)]}</span>${p.ex ? `<br><span lang="fr">${esc(p.ex.replace(/\*/g, ''))}</span> <span class="mut">${esc(p.exr)}</span>` : ''}</span></label>`).join('')}</div><div class="row"><button class="pri" data-a="saveadd">Adaugă cele bifate</button><button data-a="cancel">Renunță</button></div>`
    : `<label for="mine"><b>Cuvintele tale</b>, câte unul pe rând: <span lang="fr">la clé = cheia</span></label><textarea id="mine" rows="5" placeholder="le parapluie = umbrela">${esc(L.mine || '')}</textarea>
    <div class="row"><button class="pri" data-a="parse">Adaugă din listă</button></div>`;
  $('#addbox').insertAdjacentHTML('beforeend', `<p id="addmsg" class="near" aria-live="polite">${esc(L.msg)}</p>`);
}
const known = fr => { const b = SRS.parse(fr).v.map(SRS.norm); return words.some(w => w.v.some(v => b.includes(SRS.norm(v)))); };
const lines = () => (L.mine || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 200);
function parseMine() {
  const ps = lines().map(l => { const [fr, ...r] = l.split(/\s*(?:=|\t|;| – | - )\s*/); return { fr, ro: r.join(', ') }; });
  if (!ps.length) L.msg = 'Scrie cel puțin un cuvânt.';
  else if (ps.some(p => !p.ro)) L.msg = `Lipsește traducerea la „${ps.find(p => !p.ro).fr}”. Scrie-o după semnul =.`;
  else { L.msg = ''; L.prop = ps.map(p => ({ ...p, ex: '', exr: '', note: '', dup: known(p.fr) })); }
  addBox();
}
function saveAdd() {
  const sel = L.prop.filter((p, i) => $('#p' + i).checked); let n = 0;
  for (const p of sel) { const id = 'o:' + SRS.norm(p.fr); db.own[id] = { fr: p.fr, ro: p.ro, ex: p.ex, exr: p.exr, note: p.note, th: p.th || '', t: Date.now() }; dirty.add('o' + hash(id)); n++; }
  if (!n) { $('#addmsg').textContent = 'Bifează cel puțin un cuvânt.'; return; }
  index(); touch('meta'); L.prop = null; L.mine = ''; L.lv = 'Ale mele'; L.cat = L.th = ''; L.msg = `${n === 1 ? 'Am adăugat un cuvânt' : `Am adăugat ${cnt(n, '', 'cuvinte')}`}. Intră primele la următoarele cuvinte noi.`; wordsPage();
}

/* ---------- punți ---------- */
const PAT = [
  ['-ție, -siune', '-tion, -sion', [['informație', "l'information f"], ['situație', 'la situation'], ['soluție', 'la solution'], ['pasiune', 'la passion']], 'Toate sunt feminine. Terminația -tion se pronunță „sion”.'],
  ['-tate', '-té', [['libertate', 'la liberté'], ['realitate', 'la réalité'], ['calitate', 'la qualité'], ['societate', 'la société']], 'Toate acestea sunt feminine.'],
  ['-ență, -anță', '-ence, -ance', [['diferență', 'la différence'], ['experiență', "l'expérience f"], ['importanță', "l'importance f"], ['distanță', 'la distance']], 'Feminine. Cele două terminații se pronunță la fel. Excepție: le silence.'],
  ['-ură', '-ure', [['cultură', 'la culture'], ['natură', 'la nature'], ['temperatură', 'la température'], ['aventură', "l'aventure f"]], 'Feminine. Sunetul u e cel francez, cu buzele rotunjite.'],
  ['-tor', '-teur', [['actor', "l'acteur m"], ['director', 'le directeur'], ['autor', "l'auteur m"], ['motor', 'le moteur']], "Femininul e adesea -trice: l'actrice, la directrice."],
  ['-ism', '-isme', [['turism', 'le tourisme'], ['optimism', "l'optimisme m"], ['realism', 'le réalisme'], ['jurnalism', 'le journalisme']], 'Toate sunt masculine.'],
  ['-ist', '-iste', [['artist', "l'artiste m"], ['turist', 'le touriste'], ['dentist', 'le dentiste'], ['jurnalist', 'le journaliste']], 'Aceeași formă la feminin: la touriste.'],
  ['-ment', '-ment', [['moment', 'le moment'], ['document', 'le document'], ['monument', 'le monument'], ['argument', "l'argument m"]], 'Substantivele acestea sunt masculine. La adverbe, -ment înseamnă altceva: rapidement = repede.'],
  ['-os', '-eux', [['curios', 'curieux/curieuse'], ['serios', 'sérieux/sérieuse'], ['generos', 'généreux/généreuse'], ['delicios', 'délicieux/délicieuse']], 'Feminin: -euse. Excepție: periculos = dangereux.'],
  ['-ic', '-ique', [['practic', 'pratique'], ['economic', 'économique'], ['fantastic', 'fantastique'], ['electric', 'électrique']], 'Aceeași formă la ambele genuri. Excepție: public, publique.'],
  ['-bil', '-ble', [['posibil', 'possible'], ['probabil', 'probable'], ['responsabil', 'responsable'], ['vizibil', 'visible']], 'Aceeași formă la ambele genuri.'],
  ['-iv', '-if', [['activ', 'actif/active'], ['pozitiv', 'positif/positive'], ['sportiv', 'sportif/sportive'], ['negativ', 'négatif/négative']], 'Feminin: -ive.'],
  ['-ar', '-aire', [['necesar', 'nécessaire'], ['popular', 'populaire'], ['militar', 'militaire'], ['contrar', 'contraire']], 'Aceeași formă la ambele genuri.'],
  ['a …a', '-er', [['a continua', 'continuer'], ['a invita', 'inviter'], ['a prepara', 'préparer'], ['a accepta', 'accepter']], 'Cea mai mare grupă de verbe, cu conjugare regulată.']
];
const FAUX = [['la veste', 'jacheta, sacoul', 'vesta', 'le gilet'], ['le magazine', 'revista', 'magazinul', 'le magasin'], ['la figure', 'fața, chipul', 'siluetă', 'la silhouette'], ['la carte', 'harta, meniul, cardul', 'cartea', 'le livre'], ['gros/grosse', 'gras, mare', 'gros (la grosime)', 'épais'], ['sale', 'murdar', 'sala', 'la salle'], ['la cave', 'pivnița', 'cavoul', 'le caveau'], ['la pomme', 'mărul', 'pomul', "l'arbre fruitier"], ['la pile', 'bateria', 'pila', 'la lime'], ['entendre', 'a auzi', 'a înțelege', 'comprendre'], ['le comédien/la comédienne', 'actorul, actrița', 'comediantul', 'le comique'], ['passer un examen', 'a da un examen', 'a trece examenul', 'réussir un examen'], ['le car', 'autocarul', 'carul', 'le chariot']];
const P = { i: 0, res: null, val: '' }, PX = Array.from({ length: 4 }, (_, i) => PAT.map(p => ({ ro: p[2][i][0], ...SRS.parse(p[2][i][1]), p }))).flat();
function drill() {
  const x = PX[P.i % PX.length], r = P.res;
  $('#drill').innerHTML = `<p class="mut">Exersează tiparul <b>${x.p[0]} → <span lang="fr">${x.p[1]}</span></b></p><p style="font-size:28px;font-weight:600;line-height:1.2">${esc(x.ro)}</p>${r ? `<p class="${r.r}"><b>${r.r === 'ok' ? 'Corect.' : r.r === 'near' ? 'Aproape. ' + r.m : 'Nu încă.'}</b> <span lang="fr" style="font-size:22px">${frHtml(x)}</span></p><div class="row"><button class="pri" data-a="dnext">Următorul</button>${sayBtn(x.v.join(', '))}</div>` : `<form id="dask">${askBox('dans', P.val)}<div class="row" style="margin-top:8px"><button class="pri">Verifică</button><button type="button" data-a="dshow">Arată răspunsul</button></div></form>`}`;
}
function bridges() {
  $('#main').innerHTML = `<div class="page"><div style="display:grid;gap:8px"><h2>Ce știi deja din română</h2><p style="max-width:62ch">Româna și franceza împart mii de cuvinte. Învață terminațiile de mai jos și vei recunoaște, și adesea vei ghici, cuvinte pe care nu le-ai studiat.</p></div><section class="box" id="drill"></section>
  <div class="two">${PAT.map(p => `<section class="pat"><h3>${p[0]} → <span lang="fr">${p[1]}</span></h3><dl>${p[2].map(([r, f]) => `<dt>${r}</dt><dd lang="fr">${frHtml(SRS.parse(f))}</dd>`).join('')}</dl><p class="sm mut">${p[3]}</p></section>`).join('')}</div>
  <div><h2 style="margin-bottom:14px">Prieteni falși</h2><div class="two" style="gap:0 44px">${FAUX.map(([f, m, n, t]) => `<div style="border-top:1px solid var(--rule);padding:12px 0"><p><span lang="fr" style="font-size:20px;font-weight:500">${frHtml(SRS.parse(f))}</span> = ${m}</p><p class="sm mut">Pentru ${n}: <span lang="fr" style="font-size:16px">${esc(t)}</span></p></div>`).join('')}</div></div></div>`;
  drill();
}

/* ---------- progres ---------- */
function progress() {
  const d = today(), C = { stăpânit: 0, 'se fixează': 0, fragil: 0, 'știut deja': 0, nou: 0 }; words.forEach(w => C[status(w)]++);
  const kn = words.length - C.nou, days = Object.entries(db.log).filter(([k]) => +k > d - 30), sum = f => days.reduce((a, [, l]) => a + (l[f] || 0), 0), r = sum('r');
  const fc = Array.from({ length: 14 }, (_, i) => words.filter(w => { const c = card(w.id); return c && (i ? c.due === d + i : c.due <= d); }).length), mx = Math.max(1, ...fc);
  const hard = words.filter(w => (card(w.id)?.f || 0) > 0).sort((a, b) => card(b.id).f - card(a.id).f).slice(0, 10);
  const left = C.nou, seg = [['stăpânit', 'var(--ok)'], ['se fixează', 'var(--acc)'], ['fragil', 'var(--margin)'], ['știut deja', 'var(--rule)']];
  $('#main').innerHTML = `<div class="page"><h2>${kn ? cnt(kn, 'cuvânt în lucru sau știut', 'cuvinte în lucru sau știute') : 'Încă nu ai început niciun cuvânt'}</h2>
  <div class="figs"><div><b>${C['stăpânit']}</b>stăpânite<br><span class="sm mut">rezistă peste 3 săptămâni</span></div><div><b>${C['se fixează'] + C.fragil}</b>în lucru<br><span class="sm mut">${C.fragil} încă fragile</span></div><div><b>${r ? Math.round(sum('ok') / r * 100) + '%' : '–'}</b>ținute minte<br><span class="sm mut">${r ? `din ${cnt(r, 'recapitulare', 'recapitulări')}, 30 de zile` : 'apare după primele recapitulări'}</span></div><div><b>${Math.round(sum('sec') / 60)}</b>minute<br><span class="sm mut">în ultimele 30 de zile</span></div></div>
  <section><h3 style="margin-bottom:8px">Pe niveluri</h3>${[...['Ale mele', ...LEVELS].map(l => [l, w => w.lv === l]), null, ...CATS.map(([k, n]) => [n, w => w.cat === k])].map(x => { if (!x) return '<h3 style="margin:22px 0 8px">Pe categorii</h3>'; const [l, f] = x, W = words.filter(f); if (!W.length) return ''; return `<div class="lv"><span>${l}</span><div class="bar">${seg.map(([s, c]) => `<i style="width:${W.filter(w => status(w) === s).length / W.length * 100}%;background:${c}"></i>`).join('')}</div><span class="sm mut">${W.filter(w => card(w.id)).length} din ${W.length}</span></div>`; }).join('')}<p class="sm mut row" style="gap:4px 16px">${seg.map(([s, c]) => `<span><i style="display:inline-block;width:11px;height:11px;border-radius:3px;background:${c}"></i> ${s}</span>`).join('')}</p></section>
  <section><h3 style="margin-bottom:8px">Recapitulări programate</h3><div class="fc" role="img" aria-label="Recapitulări pe zile, următoarele 14 zile: ${fc.join(', ')}">${fc.map((n, i) => `<div>${n || ''}<i style="height:${n / mx * 105}px"></i><span class="mut">${i ? dateOf(d + i, { day: 'numeric' }) : 'azi'}</span></div>`).join('')}</div></section>
  <section><h3 style="margin-bottom:8px">Cele mai încăpățânate</h3>${hard.length ? `<div class="list">${hard.map(w => `<details data-id="${esc(w.id)}"><summary><span lang="fr">${frHtml(w)}</span><span class="rr">${esc(w.ro)}</span><span class="st">uitat ×${card(w.id).f}</span></summary></details>`).join('')}</div>` : '<p class="mut">Aici apar cuvintele uitate la recapitulare.</p>'}</section>
  ${left ? `<p>Mai ai ${cnt(left, 'cuvânt nou', 'cuvinte noi')} în carnet. În ritmul actual le începi pe toate până pe ${dateOf(d + Math.ceil(left / db.set.new), { day: 'numeric', month: 'long', year: 'numeric' })}.</p>` : ''}</div>`;
}

/* ---------- setări ---------- */
let confirmReset = false, setMsg = '';
function settings() {
  const s = db.set, sg = (k, o) => `<div class="seg">${o.map(([v, l]) => `<button data-set="${k}" data-v="${v}" aria-pressed="${String(s[k]) === String(v)}">${l}</button>`).join('')}</div>`, row = (t, h, b) => `<div class="set"><div><h3>${t}</h3><p class="sm mut">${h}</p></div><div>${b}</div></div>`;
  $('#main').innerHTML = `<div class="page" style="gap:0"><h2 style="margin-bottom:20px">Setări</h2>
  ${row('Timp pe zi', 'Alege câte cuvinte noi primești. Recapitulările se adaugă la ele.', sg('min', [[15, '15 min'], [30, '30 min'], [45, '45 min']]))}
  ${row('Cuvinte noi pe zi', 'Scade numărul dacă se adună recapitulările.', `<input id="snew" type="number" min="0" max="60" value="${s.new}" aria-label="Cuvinte noi pe zi" style="max-width:120px">`)}
  ${row('De unde încep cuvintele noi', 'Celelalte niveluri vin după.', sg('level', [['A1', 'A1, început'], ['A2', 'A2, baze'], ['B1', 'B1, mediu'], ['B2', 'B2, avansat']]))}
  ${row('Din ce categorii', 'Fără nicio alegere, cuvintele noi vin din toate.', `<div class="seg">${CATS.map(([k, n]) => `<button data-pick="${k}" aria-pressed="${(s.cats || []).includes(k)}">${n}</button>`).join('')}</div>`)}
  ${row('Cât de sigur vrei să știi', 'Mai sigur înseamnă recapitulări mai dese.', sg('ret', [[0.85, 'Mai lejer, 85%'], [0.9, 'Echilibrat, 90%'], [0.94, 'Mai sigur, 94%']]))}
  ${row('Voce', voice ? 'Dispozitivul tău are voce franceză.' : 'Nu am găsit o voce franceză. Exercițiile de ascultare sunt înlocuite cu citire.', `<div style="display:grid;gap:10px">${sg('rate', [[0.7, 'Lent'], [0.9, 'Clar'], [1, 'Normal']])}${sg('auto', [[true, 'Redă automat'], [false, 'Doar la apăsare']])}<div>${sayBtn('Bonjour, je parle un peu français.', 'Probează vocea')}</div></div>`)}
  ${row('Cont', window.CARNET?.email ? esc(window.CARNET.email) : 'Fără cont, progresul rămâne doar aici.', window.CARNET?.email ? '<button data-a="out">Ieși din cont</button><p id="outmsg" class="near" aria-live="polite"></p>' : window.CARNET?.canLogin ? '<button data-a="login">Intră în cont</button>' : '<p>Poți folosi aplicația și așa. Descarcă din când în când o copie de siguranță, mai jos.</p>')}
  ${row('Datele tale', `<span id="sync">${esc(syncText())}</span>`, `<div class="row"><button data-a="export">Descarcă o copie</button><label for="imp" class="sm" style="flex-basis:100%">Restaurează dintr-o copie descărcată</label><input id="imp" type="file" accept=".json,application/json">${confirmReset ? '<p style="flex-basis:100%">Ștergi tot progresul? Cuvintele adăugate de tine rămân. Nu se poate anula.</p><button data-a="reset2">Da, șterge progresul</button><button data-a="noreset">Renunță</button>' : '<button data-a="reset">Șterge progresul</button>'}<p id="setmsg" class="ok" aria-live="polite" style="flex-basis:100%">${esc(setMsg)}</p></div>`)}
  ${row('Cum alege aplicația ce repeți', '', '<p>Fiecare cuvânt are o estimare proprie: cât timp îl vei ține minte. Revine când șansa să ți-l amintești scade la pragul ales mai sus. Răspunsurile bune lungesc intervalul, uitarea îl scurtează. Calculul urmează algoritmul public FSRS.</p>')}</div>`;
}
function restore(j) {
  if (!j || typeof j !== 'object' || !j.srs || !j.own) throw 0;
  let n = 0; const T = Date.now();
  const num = v => Number.isFinite(+v) ? +v : 0, str = v => String(v ?? '').slice(0, 500);
  for (const [id, c] of Object.entries(j.srs)) if (c && !c.x) { db.srs[id] = { s: num(c.s), d: num(c.d), l: num(c.l), due: num(c.due), n: num(c.n), f: num(c.f), ...(c.k ? { k: 1 } : {}), t: T }; dirty.add('s' + hash(id)); n++; }
  for (const [id, o] of Object.entries(j.own)) if (o && catName[o.c]) { db.own[id] = { c: o.c, t: T }; dirty.add('o' + hash(id)); } else if (o && !o.x && o.fr && o.ro) { db.own[id] = { fr: str(o.fr), ro: str(o.ro), ex: str(o.ex), exr: str(o.exr), note: str(o.note), th: str(o.th), t: T }; dirty.add('o' + hash(id)); }
  merge('meta', { log: Object.fromEntries(Object.entries(j.log || {}).filter(([k]) => /^\d+$/.test(k)).map(([k, l]) => [k, { n: num(l?.n), r: num(l?.r), ok: num(l?.ok), sec: num(l?.sec) }])) });
  index(); db.ses = null; S = null; cur = null; undo = null; touch('meta'); return n;
}

/* ---------- navigare și evenimente ---------- */
const TABS = [['azi', 'Azi'], ['cuvinte', 'Cuvinte'], ['punti', 'Punți'], ['progres', 'Progres'], ['setari', 'Setări']];
let tab = 'azi';
function render() {
  document.body.classList.toggle('study', tab === 'azi');
  $('nav').innerHTML = TABS.map(([k, l]) => `<button data-tab="${k}"${k === tab ? ' aria-current="page"' : ''}>${l}</button>`).join('');
  ({ azi: study, cuvinte: wordsPage, punti: bridges, progres: progress, setari: settings })[tab]();
}
function go(t) { tab = t; shownAt = Date.now(); setMsg = ''; confirmReset = false; L.msg = ''; render(); scrollTo(0, 0); }
function wordAct(id, a) {
  const d = today(), inQ = S?.day === d;
  if (inQ) S.q = S.q.filter(x => x.id !== id);
  if (a === 'known') setCard(id, { s: 30, d: 5, l: d, due: d + 30, n: 1, f: 0, k: 1 });
  if (a === 'reset') setCard(id, { x: 1 });
  if (a === 'today') { if (!inQ) build(); S.q = S.q.filter(x => x.id !== id); S.q.unshift({ id, k: 'intro', ph: 'learn', e: 0 }); }
  if (a === 'del') { db.own[id] = { x: 1, t: Date.now() }; dirty.add('o' + hash(id)); setCard(id, { x: 1 }); index(); }
  if (S) keep(); cur = null; undo = null; touch('meta');
}
const ACT = {
  open() { cur.open = true; render(); }, check: () => verify(false), dunno: () => verify(true), undo: goBack,
  more() { for (const w of freshWords(5)) S.q.push({ id: w.id, k: 'intro', ph: 'learn', e: 0 }); keep(); render(); },
  page() { L.n += 100; $('#list').innerHTML = rows(); }, add() { L.add = !L.add; L.msg = ''; wordsPage(); }, parse: parseMine, saveadd: saveAdd, cancel() { L.prop = null; L.msg = ''; addBox(); },
  dnext() { P.i++; P.res = null; P.val = ''; drill(); $('#dans').focus(); }, dshow() { P.res = { r: 'bad' }; drill(); },
  reset() { confirmReset = true; settings(); }, noreset() { confirmReset = false; settings(); },
  reset2() { for (const id in db.srs) setCard(id, { x: 1 }); db.ses = null; S = null; cur = null; undo = null; confirmReset = false; local(); setMsg = 'Progresul a fost șters.'; settings(); },
  login() { window.CARNET.login(); },
  async out() {
    clearTimeout(touch.t); await flush();
    if (dirty.size || cloud.busy || cloud.state === 'err') { $('#outmsg').textContent = 'Nu am ieșit: progresul nu a ajuns încă în cont. Încearcă din nou când ai internet.'; return; }
    closed = true; clearTimeout(touch.t); await window.CARNET.signOut();
  },
  async export() { try { await dl.save({ filename: 'carnet-franceza.json', data: JSON.stringify({ srs: db.srs, own: db.own, log: db.log }) }); $('#setmsg').textContent = 'Copia e pregătită.'; } catch { $('#setmsg').textContent = 'Descărcarea nu a fost făcută.'; } }
};
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const D = b.dataset;
  if (D.tab) go(D.tab);
  else if (D.say) say(D.say);
  else if (D.c) { const i = b.closest('form').querySelector('input'), p = i.selectionStart; i.setRangeText(D.c, p, i.selectionEnd, 'end'); i.focus(); i.dispatchEvent(new Event('input', { bubbles: true })); }
  else if (D.g) { if (cur && Date.now() - (cur.at || 0) > 250) commit(+D.g); }
  else if (D.a) ACT[D.a]?.();
  else if (D.set) { const v = D.v === 'true' ? true : D.v === 'false' ? false : isNaN(D.v) ? D.v : +D.v; db.set = { ...db.set, [D.set]: v, t: Date.now() }; if (D.set === 'min') db.set.new = PLAN[v]; if (/min|level/.test(D.set)) replan(); touch('meta'); settings(); $(`[data-set="${D.set}"][data-v="${D.v}"]`)?.focus(); }
  else if ('cat' in D) { L.cat = D.cat; L.n = 60; $$('#cats button').forEach(x => x.setAttribute('aria-pressed', x === b)); $('#list').innerHTML = rows(); focusLine(); }
  else if ('focus' in D) { setCats(D.focus ? [D.focus] : []); focusLine(); }
  else if (D.pick) { const o = db.set.cats || []; setCats(o.includes(D.pick) ? o.filter(x => x !== D.pick) : [...o, D.pick]); settings(); $(`[data-pick="${D.pick}"]`)?.focus(); }
  else if (D.w) { const det = b.closest('details'), id = det.dataset.id; wordAct(id, D.w); if (D.w === 'today') go('azi'); else render(); }
});
const setCats = c => { db.set = { ...db.set, cats: c, t: Date.now() }; replan(); touch('meta'); };
function replan() { if (S) { S.q = S.q.filter(x => x.k !== 'intro'); const n = Math.max(0, db.set.new - (db.log[today()]?.n || 0)); if (S.day === today()) freshWords(n).forEach((w, i) => S.q.splice(i * 2 + 1, 0, { id: w.id, k: 'intro', ph: 'learn', e: 0 })); keep(); cur = null; undo = null; } }
document.addEventListener('submit', e => { e.preventDefault(); if (e.target.id === 'ask') verify(false); if (e.target.id === 'dask') { const v = $('#dans').value.trim(); if (!v) return $('#dans').focus(); P.val = v; P.res = SRS.check(v, PX[P.i % PX.length]); drill(); $('#drill .pri').focus(); } });
document.addEventListener('toggle', e => { const d = e.target; if (d.dataset?.id && d.open && !d.querySelector('.in')) d.insertAdjacentHTML('beforeend', inner(d.dataset.id)); }, true);
document.addEventListener('input', e => { const t = e.target; if (t.id === 'q') { L.q = t.value; L.n = 60; $('#list').innerHTML = rows(); } if (t.id === 'mine') L.mine = t.value; if (t.id === 'ans' && cur) cur.val = t.value; if (t.id === 'dans') P.val = t.value; });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'fth') { L.th = t.value; L.n = 60; $('#list').innerHTML = rows(); } if (t.id === 'flv') { L.lv = t.value; L.n = 60; $('#list').innerHTML = rows(); }
  if (t.classList.contains('wcat')) { const id = t.closest('details').dataset.id, k = 'c:' + id; db.own[k] = { c: t.value, t: Date.now() }; index(); touch('o' + hash(k)); }
  if (t.id === 'fst') { L.st = t.value; L.n = 60; $('#list').innerHTML = rows(); }
  if (t.id === 'snew') { const v = Math.min(60, Math.max(0, Math.round(+t.value) || 0)); t.value = v; db.set = { ...db.set, new: v, t: Date.now() }; replan(); touch('meta'); }
  if (t.id === 'imp' && t.files[0]) t.files[0].text().then(x => { setMsg = `Am restaurat progresul pentru ${cnt(restore(JSON.parse(x)), 'cuvânt', 'cuvinte')}.`; }).catch(() => { setMsg = 'Fișierul nu este o copie făcută din această aplicație.'; }).then(settings);
});
document.addEventListener('keydown', e => {
  if (tab !== 'azi' || e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (/^[1-4]$/.test(e.key)) { const b = $(`.acts [data-g="${e.key}"]`); if (b) { e.preventDefault(); b.click(); } }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { tick(); clearTimeout(touch.t); touch('meta'); flush(); }
  else { shownAt = Date.now(); if (S && S.day !== today()) { cur = null; undo = null; build(); render(); } if (cloud.col && Date.now() - cloud.at > 6e4 && !cloud.busy) pull().then(flush).catch(() => {}); }
});

const dl = { async save({ filename, data }) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' })); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
} };
{ // pornire: pe un dispozitiv gol așteaptă puțin progresul din cont
  let begun = false;
  const begin = () => { if (!begun) { begun = true; shownAt = Date.now(); render(); } }, before = JSON.stringify([db.srs, db.set]);
  const c = connect().then(() => { if (begun && JSON.stringify([db.srs, db.set]) !== before && !undo && !cur?.val && !cur?.open) { S = null; db.ses = null; cur = null; render(); } });
  if (!Object.keys(db.srs).length && window.CARNET?.col) { $('#main').innerHTML = '<p style="color:#fff;padding:32px max(4vw,16px)">Se aduce progresul din cont…</p>'; const t = setTimeout(begin, 6000); c.finally(() => { clearTimeout(t); begin(); }); } else begin();
}
}
