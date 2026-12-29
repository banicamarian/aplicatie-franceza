// Contul: adresa Supabase, intrarea în cont și legătura cu schema franceza, tabelul progres.
// Adresa și cheia publică NU stau în cod. Vin din link, după #, și se țin pe dispozitiv.
// Format: #p=<id-proiect>&k=<cheie-publică>
{
const CFG = 'carnet.config', WHO = 'carnet.user', SOLO = 'carnet.faracont', DATA = 'carnet-v1';
const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* ignorat */ } };
const main = document.getElementById('main');

function config() {
  const h = new URLSearchParams(location.hash.slice(1)), p = h.get('p'), k = h.get('k');
  if (p && k && /^[a-z0-9]{10,40}$/.test(p)) { const c = { url: `https://${p}.supabase.co`, key: k }; put(CFG, JSON.stringify(c)); return c; }
  for (const key of [CFG, 'buget.config']) { // aplicația Buget de pe aceeași adresă folosește același proiect
    try { const c = JSON.parse(get(key) || 'null'); if (c?.url && c?.key) return c; } catch { /* ignorat */ }
  }
  return null;
}

// Aceeași formă ca un depozit de documente: fiecare rând ține o parte din progres.
function store(sb, uid) {
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  const snap = r => ({ id: r?.cheie, exists: !!r, data: () => r ? { j: JSON.stringify(r.date) } : undefined });
  const T = () => sb.schema('franceza').from('progres');
  return {
    async get() { return { docs: ok(await T().select('cheie,date').eq('user_id', uid)).map(snap) }; },
    doc: k => ({
      async get() { return snap(ok(await T().select('cheie,date').eq('user_id', uid).eq('cheie', k).maybeSingle())); },
      async set(v) { ok(await T().upsert({ user_id: uid, cheie: k, date: JSON.parse(v.j), actualizat: new Date().toISOString() })); }
    })
  };
}

function startApp() { const s = document.createElement('script'); s.src = 'js/app.js'; document.body.append(s); }

function enter(sb, user) {
  const before = get(WHO);
  if (before && before !== user.id) put(DATA, null); // alt cont pe același dispozitiv: nu amestecăm progresul
  put(WHO, user.id); put(SOLO, null);
  Object.assign(window.CARNET, { col: store(sb, user.id), email: user.email || 'Cont conectat' });
  startApp();
}

function loginView(sb) {
  main.innerHTML = `<div class="login"><section class="sheet"><p class="ro" style="font-size:26px">Intră în cont</p>
    ${sb ? `<p class="sm">Folosește emailul și parola de la aplicația Buget.</p>
    <form id="login"><label for="email">Email</label><input id="email" type="email" autocomplete="email" required>
    <label for="pass">Parola</label><input id="pass" type="password" autocomplete="current-password" required>
    <p id="err" class="bad" aria-live="polite"></p><button class="pri">Intră</button></form>`
    : '<p class="sm">Deschide aplicația din linkul tău personal, ca să se poată lega de cont.</p>'}
    </section><div class="acts"><button class="txt" id="solo">Continuă fără cont</button></div></div>`;
  document.getElementById('solo').onclick = () => { put(SOLO, '1'); startApp(); };
  const f = document.getElementById('login');
  if (f) f.onsubmit = async e => {
    e.preventDefault(); e.stopPropagation();
    const b = f.querySelector('button'), err = document.getElementById('err');
    b.disabled = true; err.textContent = '';
    try {
      const { data, error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.pass.value });
      if (error) throw error;
      enter(sb, data.user);
    } catch (x) {
      err.textContent = /invalid login/i.test(x.message) ? 'Email sau parolă greșită.' : /not confirmed/i.test(x.message) ? 'Confirmă întâi contul din emailul primit.' : 'Nu m-am putut conecta. Verifică internetul și încearcă din nou.';
      b.disabled = false;
    }
  };
}

(async () => {
  const cfg = config();
  // cheie proprie de sesiune: ieșirea de aici nu te scoate și din Buget
  const sb = cfg && window.supabase ? window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'carnet-auth' } }) : null;
  window.CARNET = {
    col: null, email: '', canLogin: !!sb,
    login() { put(SOLO, null); location.reload(); },
    async signOut() { await sb.auth.signOut({ scope: 'local' }); for (const k of [WHO, DATA]) put(k, null); location.reload(); }
  };
  let user = null, failed = false;
  if (sb) { try { const { data, error } = await sb.auth.getSession(); user = data?.session?.user || null; failed = !!error; } catch { failed = true; } }
  if (user) enter(sb, user);
  else if (sb && get(WHO) && (failed || !navigator.onLine)) startApp(); // fără internet: continuă cu copia locală
  else if (!sb || get(SOLO)) startApp(); // fără link personal: progresul rămâne pe dispozitiv
  else loginView(sb);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
}
