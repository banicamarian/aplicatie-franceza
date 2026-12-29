// Logică pură: programarea recapitulărilor (FSRS-4.5), citirea cuvintelor, verificarea răspunsurilor.
const SRS = (() => {
  const W = [0.4872,1.4003,3.7145,13.8206,5.1618,1.2298,0.8975,0.031,1.6474,0.1367,1.0461,2.1072,0.0793,0.3246,1.587,0.2272,2.8755];
  const F = 19 / 81, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const recall = (days, s) => (1 + F * days / s) ** -0.5;
  const interval = (s, ret) => clamp(Math.round(s / F * (ret ** -2 - 1)), 1, 1095);
  // g: 1 = uitat, 2 = greu, 3 = știut, 4 = ușor
  function next(c, g, day, ret) {
    let s, d;
    if (!c || !c.n) { s = W[g - 1]; d = W[4] - (g - 3) * W[5]; }
    else {
      const r = recall(Math.max(0, day - c.l), c.s);
      d = W[7] * W[4] + (1 - W[7]) * (c.d - W[6] * (g - 3));
      s = g === 1
        ? Math.min(c.s, W[11] * c.d ** -W[12] * ((c.s + 1) ** W[13] - 1) * Math.exp(W[14] * (1 - r)))
        : c.s * (1 + Math.exp(W[8]) * (11 - c.d) * c.s ** -W[9] * (Math.exp(W[10] * (1 - r)) - 1) * (g === 2 ? W[15] : g === 4 ? W[16] : 1));
    }
    s = clamp(s, 0.1, 3650); d = clamp(d, 1, 10);
    return { s: +s.toFixed(3), d: +d.toFixed(3), l: day, due: day + Math.min(interval(s, ret), !c?.n ? (g === 4 ? 4 : 1) : g === 1 ? 3 : 1095), n: (c?.n || 0) + 1, f: (c?.f || 0) + (g === 1 && c?.n ? 1 : 0) };
  }

  const norm = x => String(x).toLowerCase().normalize('NFC').replace(/[’‘`´]/g, "'").replace(/œ/g, 'oe').replace(/[.!?;,]+\s*$/, '').replace(/'\s+/g, "'").replace(/\s+/g, ' ').trim();
  const bare = x => norm(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const ART = /^(les |le |la |l'|une |un |des )/;
  function parse(fr) {
    let g = '';
    fr = fr.trim().replace(/ (m|f)$/, (_, x) => (g = x, ''));
    let v = fr.split('/').map(x => x.trim());
    if (v[0] === 'le' && /^la /.test(v[1] || '')) v[0] = 'le ' + v[1].slice(3);
    return { v, g };
  }
  const gender = (v, g) => /^le /i.test(v) ? 'm' : /^la /i.test(v) ? 'f' : g;
  function lev(a, b) {
    let p = [...Array(b.length + 1).keys()];
    for (let i = 1; i <= a.length; i++) {
      const q = [i];
      for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1]));
      p = q;
    }
    return p[b.length];
  }
  // Întoarce {r: 'ok' | 'near' | 'bad', m: explicație}
  function check(input, w, form) {
    const a = norm(input), near = m => ({ r: 'near', m });
    if (form) {
      const t = norm(form);
      if (a === t) return { r: 'ok' };
      if (bare(a) === bare(t)) return near('Atenție la accente.');
      if (w.v.some(x => bare(x) === bare(a) || bare(x).replace(ART, '') === bare(a).replace(ART, ''))) return near('E cuvântul potrivit, dar aici are altă formă.');
      if (t.length > 4 && lev(bare(a), bare(t)) === 1) return near('O literă diferită.');
      return { r: 'bad' };
    }
    const V = w.v.map(norm);
    if (V.includes(a) || a.replace(/\s*[,/]\s*/g, ' ') === V.join(' ')) return { r: 'ok' };
    let best = null;
    const put = (rank, m) => { if (!best || rank < best[0]) best = [rank, m]; };
    for (const t of V) {
      const tb = t.replace(ART, ''), ab = a.replace(ART, ''), art = (a.match(ART) || [''])[0].trim(), g = gender(t, w.g), noun = tb !== t;
      if (noun && ab === tb) {
        if ((art === 'un' && g === 'm') || (art === 'une' && g === 'f') || (art === 'des' && /^les /.test(t))) return { r: 'ok' };
        put(1, art ? 'Cuvântul e bun, articolul nu.' : 'Cuvântul e bun, dar lipsește articolul.');
      }
      if (bare(a) === bare(t)) put(0, 'Atenție la accente.');
      if (noun && bare(ab) === bare(tb)) put(2, 'Atenție la articol și la accente.');
      if (/^(se |s')/.test(t) && bare(a) === bare(t.replace(/^(se |s')/, ''))) put(1, 'E verb reflexiv: lipsește „se”.');
      if (tb.length > 4 && lev(bare(ab), bare(tb)) === 1) put(3, 'O literă diferită.');
    }
    return best ? near(best[1]) : { r: 'bad' };
  }
  function load(texts) {
    const out = [];
    let lv = '', th = '', ct = '';
    for (const line of texts.join('\n').split('\n')) {
      if (!line.trim()) continue;
      const h = line.match(/^#(\w+) (.+)/);
      if (h) { lv = h[1]; ct = h[2][0] === '@' ? h[2][1] : ''; th = ct ? '' : h[2].trim(); continue; } // „@s” = categorie, altfel temă
      const [fr, ro, ex = '', exr = '', note = '', cat = ct] = line.split('|').map(x => x.trim());
      out.push({ id: fr, ...parse(fr), ro, ex, exr, note, lv, th, cat });
    }
    return out;
  }
  return { next, recall, interval, norm, bare, parse, gender, check, load, lev };
})();
if (typeof module !== 'undefined') module.exports = SRS;
