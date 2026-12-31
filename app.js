// Waiting for game — buscador de videojuegos
// Fuentes: Wikidata + Wikipedia (ficha), CheapShark (precios PC), GeForce NOW (nube), open.er-api.com (divisas)
{
const $ = id => document.getElementById(id);
// Enlaces que vienen de datos externos (Wikidata, APIs): solo http/https; cualquier otro esquema (javascript:, data:…) se descarta
const safeUrl = u => { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Fallos pasajeros (límite de peticiones, servidor saturado, red móvil inestable): hasta 2 reintentos con espera creciente.
// El servicio de consultas de Wikidata responde 429/403 cuando muchas personas comparten la misma IP (datos móviles).
const RETRY = new Set([403, 408, 429, 500, 502, 503, 504]);
async function fetchRetry(url, tries = 3) {
  for (let i = 1; ; i++) {
    let r; const t0 = Date.now();
    try { r = await fetch(url); }
    catch (err) { if (i >= tries) throw err; await new Promise(ok => setTimeout(ok, 1500 * i)); continue; }
    if (r.ok) return r.json();
    const retryable = RETRY.has(r.status) && (r.status !== 403 || url.startsWith('https://query.wikidata.org/'));
    if (!retryable || i >= tries || Date.now() - t0 > 20000) throw new Error(r.status + ' ' + url);
    const ra = +r.headers.get('Retry-After');
    await new Promise(ok => setTimeout(ok, Math.min(ra > 0 ? ra * 1000 : 1500 * i * i, 8000)));
  }
}
// Pantalla de error con «Reintentar»: distingue «no hay resultados» de «no se pudo consultar»
const failBox = (err, noneKey) => err?.message === 'none'
  ? `<p class="err">${esc(t(noneKey))}</p>`
  : `<div class="err net-fail"><p>${esc(t('netFail'))}</p><button type="button" class="btn" data-retry>${esc(t('retry'))}</button></div>`;
document.addEventListener('click', e => { if (e.target.closest('[data-retry]')) route(); });
// Las respuestas se guardan en memoria: volver a un juego ya visto o repetir una consulta es instantáneo
const memo = new Map();
const getJSON = url => {
  if (memo.has(url)) return memo.get(url);
  const p = fetchRetry(url);
  p.catch(() => memo.delete(url));
  if (memo.size > 400) memo.delete(memo.keys().next().value);
  memo.set(url, p); return p;
};
// maxage: el navegador puede reutilizar la respuesta de Wikidata/Wikipedia durante 1 hora
const wd = p => getJSON('https://www.wikidata.org/w/api.php?' + new URLSearchParams({...p, format:'json', origin:'*', maxage:3600, smaxage:3600}));
const store = {
  get(k){ try { return localStorage.getItem(k); } catch { return null; } },
  set(k,v){ try { localStorage.setItem(k,v); } catch {} }
};

// Portadas de Steam: los juegos recientes ya no tienen header.jpg en la ruta clásica, sino en una ruta con hash.
// api.steamcmd.net (permite CORS) da esa ruta; se pide solo cuando la clásica falla. En la cola se marca como 'steamcmd:<appid>'.
const STEAM_LANG = {es:'spanish', pt:'brazilian', fr:'french', de:'german', it:'italian', en:'english'};
const steamHeader = id => getJSON(`https://api.steamcmd.net/v1/info/${encodeURIComponent(id)}`).then(d => {
  const h = d?.data?.[id]?.common?.header_image || {};
  const f = h[STEAM_LANG[lang]] || (lang === 'pt' && h.portuguese) || h.english || Object.values(h)[0];
  return f ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${encodeURIComponent(id)}/${f}` : '';
}).catch(() => '');

// ¿La imagen se recortaría demasiado en un recuadro 16:9? (vertical/cuadrada, o panorámica como las cabeceras de Steam 460×215)
const fitWhole = im => { const r = im.naturalWidth / im.naturalHeight; return r < 1.3 || r > 1.95; };

/* ---------- Idioma ---------- */
// Lo guardado en el navegador se valida: un valor alterado o corrupto no debe romper la página
const okLang = c => LANGS.some(l => l[0] === c);
let lang = [store.get('wfg-lang'), navigator.language.slice(0,2)].find(okLang) || 'es';
const t = (k, ...a) => { const v = I18N[lang]?.[k] ?? I18N.en[k] ?? k; return typeof v === 'function' ? v(...a) : v; };
const WDL = () => [...new Set([lang, 'en', 'mul'])].join('|');   // idiomas pedidos a Wikidata
$('lang').innerHTML = LANGS.map(([c,n]) => `<option value="${c}">${n}</option>`).join('');
$('lang').value = lang;
function applyStatic() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); el.setAttribute('aria-label', t(el.dataset.i18nPh)); });
  $('lang').setAttribute('aria-label', t('language')); $('currency').setAttribute('aria-label', t('currency'));
  fillCurrencies();
  fillThemes();
}
// Tema: oscuro (predeterminado), claro o para daltonismo. Se aplica en <html data-theme> y se recuerda.
const THEMES = ['dark', 'light', 'cb'];
let theme = THEMES.includes(store.get('wfg-theme')) ? store.get('wfg-theme') : 'dark';
function fillThemes() {
  $('theme').innerHTML = THEMES.map(k => `<option value="${k}">${esc(t('theme_' + k))}</option>`).join('');
  $('theme').value = theme; $('theme').setAttribute('aria-label', t('theme'));
}
function setTheme(k) {
  theme = k; store.set('wfg-theme', k);
  if (k === 'dark') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = k;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
}
$('theme').addEventListener('change', e => setTheme(e.target.value));
setTheme(theme);
$('lang').addEventListener('change', e => {
  lang = e.target.value; store.set('wfg-lang', lang);
  applyStatic();
  const si = $(sugIn); if (si.value.trim().length > 1 && document.activeElement === si) suggest(si.value).catch(() => {});
  route();   // vuelve a cargar la ficha abierta en el nuevo idioma
});

/* ---------- Divisas ---------- */
// [código, región de las tiendas]; el nombre de la moneda lo da el navegador en el idioma elegido
const CURS = [
  ['USD','en-us'],['EUR','es-es'],['MXN','es-mx'],['ARS','es-ar'],['COP','es-co'],['CLP','es-cl'],['PEN','es-pe'],['BRL','pt-br'],
  ['GBP','en-gb'],['CAD','en-ca'],['JPY','ja-jp'],['GTQ','es-gt'],['CRC','es-cr'],['UYU','es-uy'],['DOP','es-do'],['BOB','es-bo']
];
const REGION_CUR = {MX:'MXN',AR:'ARS',CO:'COP',CL:'CLP',PE:'PEN',BR:'BRL',GB:'GBP',CA:'CAD',JP:'JPY',GT:'GTQ',CR:'CRC',UY:'UYU',DO:'DOP',BO:'BOB',ES:'EUR',DE:'EUR',FR:'EUR',IT:'EUR',PT:'EUR'};
let cur = [store.get('wfg-cur'), REGION_CUR[(navigator.language.split('-')[1]||'').toUpperCase()]].find(c => CURS.some(x => x[0] === c)) || 'USD';
let rates = {USD:1};
const ratesReady = getJSON('https://open.er-api.com/v6/latest/USD').then(d => { rates = d.rates || rates; }).catch(() => {});
function fillCurrencies() {
  let dn; try { dn = new Intl.DisplayNames([lang], {type:'currency'}); } catch {}
  $('currency').innerHTML = CURS.map(([c]) => `<option value="${c}">${c} · ${esc(dn?.of(c) || c)}</option>`).join('');
  $('currency').value = cur;
}
$('currency').addEventListener('change', e => { cur = e.target.value; store.set('wfg-cur', cur); if (last.deals) renderPrices(); if (last.dlc) renderDLC(); });
const money = usd => {
  const r = rates[cur];
  if (r == null) return new Intl.NumberFormat(lang, {style:'currency', currency:'USD'}).format(usd);
  return new Intl.NumberFormat(lang, {style:'currency', currency:cur, maximumFractionDigits: r * usd >= 1000 ? 0 : 2}).format(usd * r);
};
const locale = () => (CURS.find(c => c[0] === cur) || CURS[0])[1];

/* ---------- Wikidata helpers ---------- */
const lbl = (e, lang) => e?.labels?.[lang]?.value;
const name = e => lbl(e,lang) || lbl(e,'en') || lbl(e,'mul') || e?.id || '';
const desc = e => e?.descriptions?.[lang]?.value || e?.descriptions?.en?.value || '';
const claims = (e, p) => (e.claims?.[p] || []).filter(c => c.rank !== 'deprecated').map(c => c.mainsnak?.datavalue?.value).filter(v => v != null);
const ids = (e, p) => claims(e, p).map(v => v.id).filter(Boolean);
const first = (e, p) => claims(e, p)[0];
const qty = (e, p) => { const v = first(e, p); return v ? Math.abs(parseFloat(v.amount)) : null; };
function release(e) {
  const ts = claims(e, 'P577').filter(v => v.time).sort((a,b) => a.time.localeCompare(b.time));
  if (!ts.length) return null;
  const t = ts[0], [y,m,d] = t.time.slice(1,11).split('-').map(Number);
  const prec = t.precision >= 11 && m && d ? 11 : t.precision === 10 && m ? 10 : 9;
  const date = new Date(Date.UTC(y, (m || 1) - 1, d || 1)), o = {timeZone:'UTC'};
  const txt = prec === 11 ? date.toLocaleDateString(lang, {...o, day:'numeric', month:'long', year:'numeric'})
    : prec === 10 ? date.toLocaleDateString(lang, {...o, month:'long', year:'numeric'}) : String(y);
  return {y, m, d, prec, date, txt};
}
async function labels(qids) {
  const out = {}, list = [...new Set(qids)];
  for (let i = 0; i < list.length; i += 50) {
    const d = await wd({action:'wbgetentities', ids:list.slice(i,i+50).join('|'), props:'labels', languages:WDL()});
    Object.assign(out, d.entities);
  }
  return out;
}

/* ---------- Búsqueda con sugerencias ---------- */
let sugItems = [], sugIdx = -1, sugTimer, sugSeq = 0, sugFuzzy = false;
const BASE_ONLY = 'haswbstatement:P31=Q7889 -haswbstatement:P8646 -haswbstatement:P31=Q209163 -haswbstatement:P31=Q1066707'; // solo juegos base: fuera DLC y expansiones
const REMASTER_RX = /remaster|anniversary|\bhd\b|definitive|redux|reloaded|enhanced|royal|director'?s cut|deluxe|complete edition|intergrade|reforged|\bdx\b/i;
// Clasifica la entrada: original, remake, remaster, recopilación, cancelado o próximo
function kindOf(e, en, enDesc, baseE) {
  const p31 = ids(e, 'P31'), year = release(e)?.y, now = new Date().getFullYear();
  if (p31.includes('Q61475894')) return {k:'kCancel', cls:'bad'};
  if (p31.includes('Q16070115') || /compilation|collection|trilogy/i.test(enDesc) || ids(e,'P527').length >= 2) return {k:'kComp', cls:'comp'};
  // Mismo título del original + subtítulo ("Dark Souls II: Scholar…") suele ser edición mejorada, no remake
  const baseEn = baseE ? (lbl(baseE,'en') || lbl(baseE,'mul') || '').toLowerCase() : '';
  const edition = baseEn && en !== baseEn && en.startsWith(baseEn) && !/remake/i.test(en + enDesc);
  const remaster = p31.includes('Q65963104') || /remaster/i.test(enDesc) || REMASTER_RX.test(en) || edition;
  const remake = /remake/i.test(enDesc) || /remake/i.test(en);
  const out = remaster ? {k:'kRemaster', cls:'new'} : remake || baseE ? {k:'kRemake', cls:'new'} : null;
  if (out) { if (baseE) out.of = t('kOf', name(baseE), release(baseE)?.y); }
  if (year > now) return out ? {...out, soon:true} : {k:'kSoon', cls:'soon'};
  if (out) return out;
  if (ids(e, 'P4969').length) return {k:'kOrig', cls:'orig'};
  return null;
}
const STOPW = new Set(['the','of','and','a','an','to','in','de','la','el','los','las','del','y','en','le','les','des','der','die','das','il','lo','di','do','da']);
const qWords = q => q.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^\p{L}\p{N}]+/u).filter(w => w && !STOPW.has(w));
// Letras que se confunden al principio de una palabra (sobre todo al escribir de oído en español)
const SWAP = [['b','p','v'], ['c','k','q','s','z'], ['g','j','h'], ['i','y']];
const firstVariants = w => {
  const out = new Set([w]);
  if (w.length >= 4) {
    for (const g of SWAP) if (g.includes(w[0])) g.forEach(c => out.add(c + w.slice(1)));
    if (w[0] === 'h') out.add(w.slice(1)); else if (/[aeiou]/.test(w[0])) out.add('h' + w);
  }
  return [...out];
};
const lev = (a, b) => {
  const m = a.length, n = b.length; if (!m || !n) return m || n;
  let prev = Array.from({length: n + 1}, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j-1] + 1, prev[j-1] + (a[i-1] === b[j-1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
};
const wsim = (a, b) => 1 - lev(a, b) / Math.max(a.length, b.length);
// Parecido entre lo escrito y el nombre (0-1): cuántas palabras del nombre aparecen, aunque sea mal escritas
function nameMatch(q, names) {
  const qw = qWords(q); let best = 0;
  for (const n of names) {
    const nw = qWords(n || ''); if (!nw.length || !qw.length) continue;
    const hit = nw.map(w => Math.max(...qw.map(x => wsim(x, w)))).filter(v => v >= 0.65);
    const cover = hit.length / nw.length, avg = hit.length ? hit.reduce((a, b) => a + b, 0) / hit.length : 0;
    best = Math.max(best, cover * avg);
  }
  return best;
}
async function suggest(q) {
  const seq = ++sugSeq;
  q = q.trim();
  if (q.length < 2) { sugItems = []; drawSugs(); return []; }
  let fuzzy = false;
  let s = await wd({action:'query', list:'search', srsearch:`${q} ${BASE_ONLY}`, srlimit:12});
  let found = (s.query?.search || []).map(r => r.title);
  if (!found.length) { // tolera errores de escritura: "campaing" -> "campaign"
    const fq = q.split(/\s+/).map(w => w.length >= 4 && /^[\p{L}\p{N}]+$/u.test(w) ? w + '~' : w).join(' ');
    if (fq !== q) {
      s = await wd({action:'query', list:'search', srsearch:`${fq} ${BASE_ONLY}`, srlimit:12});
      found = (s.query?.search || []).map(r => r.title); fuzzy = found.length > 0;
    }
  }
  // Último intento: cualquiera de las palabras, con variantes de la primera letra ("pumpin" -> "bumpin", "jalo" -> "halo"),
  // y luego se ordena por parecido real con el nombre del juego
  let loose = false;
  if (!found.length) {
    const words = qWords(q);
    if (words.length) {
      const sr = words.flatMap(w => firstVariants(w).map(v => v.length >= 4 ? v + '~' : v)).join(' OR ');
      s = await wd({action:'query', list:'search', srsearch:`${sr} ${BASE_ONLY}`, srlimit:40}).catch(() => null);
      found = (s?.query?.search || []).map(r => r.title); fuzzy = loose = found.length > 0;
    }
  }
  if (!found.length) { if (seq === sugSeq) { sugItems = []; sugFuzzy = false; drawSugs(q); } return []; }
  const langs = [...new Set([lang, 'en', 'mul'])].join('|');
  const d = await wd({action:'wbgetentities', ids:found.join('|'), props:'labels|descriptions|sitelinks|claims', languages:langs});
  const ql = q.toLowerCase();
  let items = found.map((id, i) => {
    const e = d.entities[id], n = name(e), nl = n.toLowerCase(), en = (lbl(e,'en')||lbl(e,'mul')||'').toLowerCase();
    const links = Object.keys(e.sitelinks || {}).length;
    const sim = loose ? nameMatch(q, [n, en]) : 1;
    const score = links + (nl === ql || en === ql ? 500 : 0) + (nl.startsWith(ql) || en.startsWith(ql) ? 40 : 0) - i * 2 + (loose ? sim * 400 : 0);
    return {id, e, name:n, en, year: release(e)?.y, desc: desc(e), enDesc: e.descriptions?.en?.value || '', score, sim};
  }).filter(it => !loose || it.sim >= 0.45).sort((a,b) => b.score - a.score);
  if (!items.length) { if (seq === sugSeq) { sugItems = []; sugFuzzy = false; drawSugs(q); } return []; }
  // Juego en el que se basa (P144), para decir "Remake de X (2001)"
  const based = [...new Set(items.flatMap(it => ids(it.e, 'P144')))];
  const B = based.length ? (await wd({action:'wbgetentities', ids:based.join('|'), props:'labels|claims', languages:langs}).catch(() => ({}))).entities || {} : {};
  items = items.map(it => {
    const baseId = ids(it.e, 'P144').find(b => ids(B[b], 'P31').includes('Q7889'));
    return {...it, baseId, kind: kindOf(it.e, it.en, it.enDesc, baseId && B[baseId])};
  });
  // Muestra cada remake/remaster justo debajo de su original para comparar años
  const top = items.slice(0, 7), shown = new Set(top.map(x => x.id)), grouped = [];
  for (const it of top) {
    if (it.baseId && shown.has(it.baseId)) continue;
    grouped.push(it);
    for (const v of items.filter(x => x.baseId === it.id)) { grouped.push(v); shown.add(v.id); }
  }
  for (const it of top) if (it.baseId && shown.has(it.baseId) && !grouped.includes(it)) grouped.splice(grouped.findIndex(g => g.id === it.baseId) + 1, 0, it);
  items = grouped.slice(0, 9);
  if (seq === sugSeq) { sugItems = items; sugIdx = -1; sugFuzzy = fuzzy; drawSugs(q); }
  return items;
}
function drawSugs(q) {
  const ul = sugList();
  if (!sugItems.length) {
    ul.hidden = !q;
    ul.innerHTML = q ? `<li class="muted" role="option">${esc(t('noMatch'))}</li>` : '';
    return;
  }
  ul.hidden = false;
  const badge = k => !k ? '' : `<span class="kb ${k.cls}">${esc(t(k.k))}</span>${k.soon ? `<span class="kb soon">${esc(t('kSoon'))}</span>` : ''}`;
  ul.innerHTML = (sugFuzzy ? `<li class="fz" aria-hidden="true">${esc(t('fuzzy'))}</li>` : '') +
    sugItems.map((s,i) => `<li role="option" id="sug${i}" data-id="${esc(s.id)}" aria-selected="${i===sugIdx}">
    <b><span class="sn">${esc(s.name)}</span>${s.year ? `<span class="yr">${s.year}</span>` : ''}${badge(s.kind)}</b>
    ${s.kind?.of ? `<small class="of">${esc(t(s.kind.k))} ${esc(s.kind.of)}</small>` : ''}<small>${esc(s.desc)}</small></li>`).join('');
}
function hideSugs() { $('sugs').hidden = true; $('miniSugs').hidden = true; }
// Las dos barras (portada y encabezado de la ficha) comparten las mismas sugerencias
const SUG_UL = {q:'sugs', miniQ:'miniSugs'};
let sugIn = 'q';
const sugList = () => $(SUG_UL[sugIn]);
for (const inp of ['q', 'miniQ']) {
  $(inp).addEventListener('input', e => {
    sugIn = inp; clearTimeout(sugTimer);
    const v = e.target.value; sugTimer = setTimeout(() => suggest(v).catch(() => {}), 280);
  });
  $(inp).addEventListener('focus', e => { if (sugIn !== inp) { sugIn = inp; sugItems = []; } else if (sugItems.length && e.target.value.trim().length > 1) drawSugs(e.target.value); });
  $(inp).addEventListener('keydown', e => {
    if (sugList().hidden || !sugItems.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sugIdx = (sugIdx + (e.key === 'ArrowDown' ? 1 : -1) + sugItems.length) % sugItems.length;
      drawSugs(e.target.value);
    } else if (e.key === 'Escape') hideSugs();
  });
  $(inp).addEventListener('blur', () => setTimeout(hideSugs, 150));
  $(SUG_UL[inp]).addEventListener('mousedown', e => { const li = e.target.closest('li[data-id]'); if (li) { e.preventDefault(); open(li.dataset.id); } });
}
for (const [form, inp] of [['searchForm','q'], ['miniForm','miniQ']]) {
  $(form).addEventListener('submit', async e => {
    e.preventDefault();
    sugIn = inp;
    if (sugIdx >= 0 && sugItems[sugIdx]) return open(sugItems[sugIdx].id);
    const items = await suggest($(inp).value).catch(() => []);
    if (items[0]) open(items[0].id);
  });
}
function open(id) { hideSugs(); sugItems = []; $('miniQ').value = ''; $('miniQ').blur(); location.hash = 'game-' + id; }

/* ---------- Plataformas ---------- */
const FAMS = [
  ['famCloud', 'cl', /stadia|luna|cloud|geforce now|nube/],
  ['PlayStation', 'ps', /playstation|ps vita|psp/],
  ['Xbox', 'xb', /xbox/],
  ['Nintendo', 'nin', /nintendo|switch|wii|game ?boy|gamecube|3ds|\bds\b|famicom|super nes/],
  ['PC', 'pc', /windows|macos|mac os|os x|linux|steamos|ms-dos|\bdos\b|personal computer/],
  ['famMobile', 'mob', /android|ios|ipados|iphone|mobile/]
];
const famOf = txt => FAMS.find(f => f[2].test(txt)) || ['famOther', '', null];
// Género corto: «videojuego de rol de acción» → «Rol de acción», «dark fantasy video game» → «Dark fantasy»
const shortGenre = g => {
  const v = g.replace(/^(video ?juego|jogo eletrônico|jeu vidéo|videogioco|videospiel|computerspiel)s? (de |d'|di )?/i, '')
             .replace(/\s*(video ?game|game|videojuego|computerspiel|videospiel)s?$/i, '').trim() || g;
  return v.charAt(0).toUpperCase() + v.slice(1);
};
// Propiedades de Wikidata de clasificación por edad
const RATING = [['P852','ESRB'], ['P908','PEGI'], ['P853','CERO'], ['P914','USK'], ['P3216','ClassInd']];
const famName = f => f.startsWith('fam') ? t(f) : f;

/* ---------- Carga de un juego ---------- */
let seq = 0, last = {};
async function load(id) {
  const my = ++seq;
  last = {};
  $('hero').hidden = true; $('rails').hidden = true; $('miniForm').hidden = false;
  const R = $('result'); R.hidden = false;
  R.innerHTML = `<div class="loading"><div class="spin"></div>${esc(t('loading'))}</div>`;
  scrollTo(0, 0);
  let e, L;
  try {
    const d = await wd({action:'wbgetentities', ids:id, props:'labels|descriptions|claims|sitelinks', languages:WDL()});
    e = d.entities[id];
    if (!e || e.missing !== undefined) throw new Error('missing');
    // Mientras llegan los nombres de plataformas y géneros, ya se piden historia, portada, reseñas y precios
    const Lp = labels(['P400','P404','P178','P123','P136', ...RATING.map(r => r[0])].flatMap(p => ids(e, p)));
    let ready; last.ready = new Promise(r => ready = r); last.openPage = ready;
    let pd; last.pricesDone = new Promise(r => pd = r); last.pricesOk = pd;
    last.ent = e; last.steam = first(e, 'P1733'); last.title = name(e); last.enTitle = lbl(e,'en') || lbl(e,'mul') || last.title;
    loadStory(e, my); loadWikiCover(e, my); loadShots(e, my); loadReviews(e, my); loadPrices(my);
    gfnList ||= gfnIndex(); gfnList.catch(() => { gfnList = null; });
    wd({action:'query', list:'search', srsearch:'haswbstatement:P8646=' + e.id, srlimit:50}).catch(() => {}); // la reutiliza la tarjeta de DLC
    L = await Lp;
  } catch (err) {
    if (my === seq) R.innerHTML = `<div class="err">${esc(t('loadErr'))}</div>`;
    return;
  }
  if (my !== seq) return;
  const lname = q => name(L[q]);
  const en = q => (lbl(L[q],'en') || lbl(L[q],'mul') || '').toLowerCase();
  const plats = ids(e, 'P400').map(q => ({q, es:lname(q), en:en(q)}));
  const has = re => plats.some(p => re.test(p.en));
  const modes = ids(e, 'P404').map(q => ({es:lname(q), en:en(q)}));
  const steam = first(e, 'P1733'), gog = first(e, 'P2725');
  const title = name(e), enTitle = lbl(e,'en') || lbl(e,'mul') || title;
  const rel = release(e);
  const dev = ids(e,'P178').map(lname), pubAll = [...new Set(ids(e,'P123').map(lname))];
  // Clasificación por edad: un chip por valor y sistema (algunos juegos tienen uno distinto por plataforma).
  // Texto corto con la etiqueta «mul»/inglesa (p. ej. «PEGI 16», «D»); la etiqueta en el idioma elegido va en el globo de ayuda.
  const rates = RATING.flatMap(([p, sys]) => {
    const seen = new Set();
    return ids(e, p).flatMap(q => {
      const v = (lbl(L[q], 'mul') || lbl(L[q], 'en') || lname(q)).replace(/\s*\(.*\)$/, '');
      if (!v || seen.has(v)) return [];
      seen.add(v);
      return [{txt: v.toUpperCase().startsWith(sys.toUpperCase()) ? v : `${sys} ${v}`, title: `${sys}: ${lname(q)}`}];
    });
  });
  document.title = title + ' · Waiting for game';
  Object.assign(last, {ent:e, L, title, enTitle, plats, has, steam, gog});

  // Agrupar plataformas
  const groups = {};
  for (const p of plats) { const f = famOf(p.en + ' ' + p.es.toLowerCase()); (groups[f[0]] ||= {cls:f[1], items:[]}).items.push({n: p.es, q: p.q}); }

  // Compatibilidad (reglas conocidas de retrocompatibilidad)
  const compat = [];
  const ps4 = has(/playstation 4/), ps5 = has(/playstation 5/), xone = has(/xbox one/), xsx = has(/xbox series/), sw = has(/nintendo switch(?! 2)/), sw2 = has(/switch 2/);
  if (ps4 && !ps5) compat.push(['PlayStation 5', t('ps5Retro'), 'yes']);
  if (ps4 && ps5) compat.push(['PS4 → PS5', t('ps4ps5'), 'yes']);
  if (xone && !xsx) compat.push(['Xbox Series X|S', t('xsxRetro'), 'yes']);
  if (has(/xbox 360/) && !xone) compat.push(['Xbox One / Series', t('x360'), 'maybe']);
  if (sw && !sw2) compat.push(['Nintendo Switch 2', t('sw2'), 'yes']);
  if (has(/windows/) && !has(/linux|steamos/)) compat.push(['Linux / Steam Deck', steam ? t('protonSteam') : t('proton'), 'maybe']);
  if (has(/linux|steamos/)) compat.push(['Linux / Steam Deck', t('linuxNative'), 'yes']);
  if (has(/macos|os x/)) compat.push(['Mac', t('macNative'), 'yes']);
  if (!compat.length) compat.push([t('retroTitle'), t('retroOnly'), 'no']);

  // Modos de juego
  const mtxt = modes.map(m => m.en + ' ' + m.es.toLowerCase()).join(' | ');
  const single = /single|un jugador|individual/.test(mtxt);
  const multi = /multi|massively|cooperative|cooperativ|co-op/.test(mtxt);
  const coop = /cooperative|cooperativ|co-op/.test(mtxt);
  const online = /online|massively|en línea|mmo/.test(mtxt);
  const local = /local|split|couch|hot.?seat|pantalla dividida/.test(mtxt);
  const maxP = qty(e, 'P1873'), minP = qty(e, 'P1872');
  const players = maxP ? (minP && minP !== maxP ? `${minP}–${maxP}` : (maxP === 1 ? '1' : t('upTo', maxP))) : (single && !multi ? '1' : multi ? t('several') : '—');
  const yn = (v, maybe) => v ? [t('yes'),'yes'] : maybe ? [t('tbc'),'maybe'] : [t('no'),'no'];
  const modeRows = [
    [t('single'), ...yn(single, !modes.length)],
    [t('multi'), ...yn(multi, !modes.length)],
    [t('coop'), ...yn(coop, multi && !coop)],
    [t('online'), ...yn(online, multi && !online)],
    [t('local'), ...yn(local, multi && !local)]
  ];

  const steamImg = steam ? `https://cdn.akamai.steamstatic.com/steam/apps/${encodeURIComponent(steam)}/header.jpg` : '';
  const trailer = pickTrailer(e);
  const p18 = first(e, 'P18');
  // Portada: Steam -> Wikipedia (llega luego) -> Wikimedia Commons -> miniatura del tráiler -> tarjeta con el título
  last.coverQ = [steamImg, steam && 'steamcmd:' + steam].filter(Boolean);
  last.coverLater = [p18 && `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(p18)}?width=800`, trailer && `https://i.ytimg.com/vi/${trailer.id}/hqdefault.jpg`].filter(Boolean);
  last.trailer = trailer;
  R.innerHTML = `
  <div class="top">
    <div class="media" id="media">
      <div class="stack">
        <div class="mcard front" id="cover"><div class="ph"><b>${esc(title)}</b>${rel?.y ? `<span>${rel.y}</span>` : ''}</div></div>
      </div>
    </div>
    <div>
      <h2>${esc(title)}</h2>
      ${ids(e,'P136').length ? `<div class="genres"><span class="g-lbl">${esc(t('genresLbl'))}</span>${ids(e,'P136').map(q => `<a class="g-pill" href="#genre-${esc(q)}" title="${esc(t('genreSee', shortGenre(lname(q))))}">${esc(shortGenre(lname(q)))}</a>`).join('')}</div>` : ''}
      <div class="status no" id="status"><i></i><span>${esc(t('checking'))}</span></div>
      ${Object.keys(groups).length ? `<div class="plat-top"><h4>${esc(t('platforms'))}</h4><div class="chips">${Object.entries(groups).map(([f,g]) =>
        g.items.map(i => `<a class="chip ${g.cls}" href="#plat-${esc(i.q)}" title="${esc(t('platSee', i.n))}">${esc(i.n)}</a>`).join('')).join('')}</div></div>` : ''}
    </div>
  </div>
  <section class="shots" id="shots" hidden></section>
  <div class="grid">
    <article class="card story wide" id="story"><h3>${esc(t('story'))}</h3><div class="skel"></div><div class="skel"></div><div class="skel" style="width:60%"></div></article>
    <article class="card" id="reviews"><h3>${esc(t('reviews'))}</h3><div class="skel"></div><div class="skel"></div><div class="skel"></div></article>
    <article class="card facts"><h3>${esc(t('facts'))}</h3>
      ${(last.upcoming = relFuture(rel, e), releaseBlock(rel, last.upcoming))}
      <ul class="rows">
        <li><span>${esc(t('fDev'))}</span><span>${esc(dev.join(', ') || '—')}</span></li>
        <li><span>${esc(t('fPub'))}</span><span>${esc(pubAll.join(', ') || '—')}</span></li>
        <li class="f-rate"><span>${esc(t('fRate'))}</span>${rates.length
          ? `<span class="rchips">${rates.map(r => `<span class="chip rt" title="${esc(r.title)}">${esc(r.txt)}</span>`).join('')}</span>`
          : `<span class="muted">${esc(t('fRateNone'))}</span>`}</li>
      </ul>
    </article>
    <article class="card"><h3>${esc(t('compat'))}</h3>
      <ul class="rows">${compat.map(([a,b,c]) => `<li><span>${esc(a)}</span><span class="${c}">${esc(b)}</span></li>`).join('')}</ul>
      ${steam ? `<p class="muted" style="margin-top:10px"><a href="https://www.protondb.com/app/${encodeURIComponent(steam)}" target="_blank" rel="noopener">${esc(t('protondb'))}</a></p>` : ''}
    </article>
    <article class="card"><h3>${esc(t('players'))}</h3>
      <div class="big">${esc(players)}</div><p class="muted">${esc(t('playersUnit'))}</p>
      <ul class="rows">${modeRows.map(([a,b,c]) => `<li><span>${esc(a)}</span><span class="${c}">${esc(b)}</span></li>`).join('')}</ul>
    </article>
    <article class="card" id="cloud"><h3>${esc(t('cloud'))}</h3><div class="skel"></div><div class="skel"></div></article>
    <article class="card" id="dlc"><h3>${esc(t('dlc'))}</h3><div class="skel"></div><div class="skel"></div></article>
    <article class="card wide" id="prices"><h3>${esc(t('prices'))}</h3><div class="skel"></div><div class="skel"></div><div class="skel"></div></article>
  </div>`;
  nextCover();
  if (id === surpriseId) R.insertAdjacentHTML('afterbegin', `<div class="sbar"><span>🎲 ${esc(t('surpriseBar'))}</span><button type="button" class="sbtn" data-surprise="again">${esc(t('surpriseAgain'))}</button></div>`);

  // La página ya existe: las partes que estaban esperando pueden pintarse
  last.openPage();
  loadCloud(my);
  loadDLC(my);
}

/* ---------- DLC y expansiones ---------- */
// Wikidata enlaza cada expansión con su juego base (P8646 "expansión de").
// CheapShark da el precio actual en tiendas de PC; consolas se indican por plataforma.
// Consola nueva que ejecuta lo de la anterior: un DLC de PS4 también se juega en PS5
// ("computadora personal" genérica cubre Windows)
const RETRO = [[/playstation 5/, /playstation 4/], [/xbox series/, /xbox one/], [/switch 2/, /nintendo switch(?! 2)/], [/windows/, /personal computer|^pc$/]];
async function loadDLC(my) {
  const box = $('dlc');
  const {ent, plats, enTitle} = last;
  try {
    let s = await wd({action:'query', list:'search', srsearch:'haswbstatement:P8646=' + ent.id, srlimit:50});
    let dids = (s.query?.search || []).map(r => r.title);
    // Sin DLC propios pero reemplazado por una nueva versión (p. ej. Final Fantasy XIV -> A Realm Reborn): sus expansiones
    last.dlcFrom = null;
    const repl = ids(ent, 'P1366');
    if (!dids.length && repl.length) {
      s = await wd({action:'query', list:'search', srsearch:'haswbstatement:' + repl.map(q => 'P8646=' + q).join('|'), srlimit:50});
      dids = (s.query?.search || []).map(r => r.title);
      if (dids.length) { const L = await labels(repl); last.dlcFrom = repl.map(q => name(L[q])).filter(Boolean).join(', '); }
    }
    if (my !== seq) return;
    if (!dids.length) { last.dlc = []; return renderDLC(); }
    const ents = {};
    for (let i = 0; i < dids.length; i += 50)
      Object.assign(ents, (await wd({action:'wbgetentities', ids:dids.slice(i,i+50).join('|'), props:'labels|claims|sitelinks|descriptions', languages:WDL()})).entities);
    const need = [...new Set(Object.values(ents).flatMap(e => ids(e, 'P400')))].filter(q => !last.L[q]);
    const L = {...last.L, ...(need.length ? await labels(need) : {})};
    if (my !== seq) return;
    const baseQ = plats.filter(p => !/cloud|stadia|luna/.test(p.en)).map(p => p.q);
    const list = dids.map(id => ents[id]).filter(Boolean).map(e => {
      const own = ids(e, 'P400'), inherit = !own.length, pq = inherit ? baseQ : own;
      const pl = q => ({es:name(L[q]), en:(lbl(L[q],'en') || lbl(L[q],'mul') || '').toLowerCase()});
      return {
        name: name(e), en: lbl(e,'en') || lbl(e,'mul') || name(e),
        id: e.id, links: e.sitelinks || {}, about: desc(e), steam: first(e, 'P1733'), site: first(e, 'P856'),
        kind: ids(e,'P31').includes('Q209163') ? 'Expansión' : 'DLC',
        rel: release(e), gone: !!first(e, 'P2669'), inherit,
        plats: pq.map(pl),
        missing: inherit ? [] : baseQ.filter(q => !own.includes(q)).map(pl)
          .filter(m => !RETRO.some(([newer, older]) => newer.test(m.en) && own.some(o => older.test(pl(o).en)))).map(m => m.es)
      };
    }).sort((a,b) => (a.kind === b.kind ? 0 : a.kind === 'Expansión' ? -1 : 1) || (a.rel?.y || 9999) - (b.rel?.y || 9999));
    if (my !== seq) return;
    // Se muestra la lista ya; los precios llegan después, cuando termina la consulta principal de precios
    last.dlc = list; last.dlcPricing = true; renderDLC();
    await last.pricesDone;
    await priceDLC(list, enTitle);
    if (my !== seq) return;
    last.dlcPricing = false;
  } catch { if (my !== seq) return; last.dlc = null; box.innerHTML = `<h3>${esc(t('dlc'))}</h3><p class="muted">${esc(t('dlcErr'))}</p>`; return; }
  renderDLC();
}
async function priceDLC(list, base) {
  const nb = norm(base), bt = nb.split(' ');
  // Parte propia del nombre del DLC: "The Witcher 3: Hearts of Stone" -> "hearts of stone"
  const core = d => { const t = norm(d.en).split(' '); let i = 0; while (i < t.length - 1 && t[i] === bt[i]) i++; return t.slice(i).join(' '); };
  const pick = (res, d) => {
    const c = core(d);
    if (c.length < 4) return null;
    return res.filter(g => { const x = norm(g.external); return x.includes(c) && x.includes(bt[0]) && x !== nb; })
      .sort((a,b) => a.external.length - b.external.length)[0] || null;
  };
  const res = await getJSON(CS + 'games?' + new URLSearchParams({title: base, limit: 60})).catch(() => []);
  for (const d of list) d.g = pick(res, d);
  // Búsqueda individual en paralelo para los que faltan (máx. 6, para no saturar la API)
  await Promise.all(list.filter(d => !d.g && !d.gone).slice(0, 6).map(async d => {
    d.g = pick(await getJSON(CS + 'games?' + new URLSearchParams({title: d.en, limit: 10})).catch(() => []), d);
  }));
  for (const d of list) { if (d.g) d.deal = {price: +d.g.cheapest, id: d.g.cheapestDealID}; delete d.g; }
}
const SHORT = [[/playstation 5/,'PS5'],[/playstation 4/,'PS4'],[/playstation 3/,'PS3'],[/xbox series/,'Xbox Series'],[/xbox one/,'Xbox One'],[/xbox 360/,'Xbox 360'],
  [/switch 2/,'Switch 2'],[/nintendo switch/,'Switch'],[/windows|personal computer|computadora/,'PC'],[/macos|os x/,'Mac'],[/linux/,'Linux'],[/stadia/,'Stadia']];
const short = p => (SHORT.find(([re]) => re.test(p.en)) || [0, p.es])[1];
// Quita el nombre del juego base: "The Witcher 3: Wild Hunt – Blood and Wine" -> "Blood and Wine"
const dname = n => {
  for (const pre of [last.title, last.enTitle, last.title.split(':')[0]]) {
    if (pre && n.toLowerCase().startsWith(pre.toLowerCase())) {
      const rest = n.slice(pre.length).replace(/^[\s:\-–—]+/, '');
      if (rest) return rest;
    }
  }
  return n;
};
function renderDLC() {
  const box = $('dlc'); if (!box || !last.dlc) return;
  const list = last.dlc;
  if (!list.length) {
    box.innerHTML = `<h3>${esc(t('dlc'))}</h3><p class="muted">${esc(t('dlcNone'))}</p>`;
    return;
  }
  const onSale = list.filter(d => d.deal).length, gone = list.filter(d => d.gone).length;
  // Fila compacta: nombre arriba, plataformas abreviadas abajo, estado a la derecha
  const row = d => {
    const pl = [...new Set(d.plats.map(p => short(p)))].join(' · ');
    const state = d.deal
      ? `<a class="price-s" href="https://www.cheapshark.com/redirect?dealID=${encodeURIComponent(d.deal.id)}" target="_blank" rel="noopener" title="${esc(t('bestPc'))}">${esc(money(d.deal.price))}</a>`
      : d.gone ? `<span class="st off-sale">${esc(t('retired'))}</span>`
      : d.rel?.y > new Date().getFullYear() ? `<span class="st soon">${esc(t('soon', d.rel.y))}</span>`
      : last.dlcPricing ? `<span class="st pend" aria-label="${esc(t('checking'))}"><i></i><i></i><i></i></span>`
      : `<span class="st nodeal">${esc(t('noDeal'))}</span>`;
    return `<li><details class="dlx" data-i="${list.indexOf(d)}"><summary class="dlc">
      <div>
        <p class="dl-h"><span class="kind">${d.kind === 'Expansión' ? 'EXP' : 'DLC'}</span><b>${esc(dname(d.name))}</b></p>
        <p class="dl-p">${d.rel ? d.rel.y + ' · ' : ''}${esc(pl || t('noPlatData'))}${d.inherit && pl ? ' *' : ''}${d.missing.length ? ` <span class="miss">· ${esc(t('unconfirmed'))}: ${esc(d.missing.map(m => short({es:m, en:m.toLowerCase()})).join(', '))}</span>` : ''}</p>
      </div>
      ${state}
    </summary><div class="dl-info"></div></details></li>`;
  };
  const top = list.slice(0, 4), rest = list.slice(4);
  box.innerHTML = `<h3>${esc(t('dlc'))}</h3>
    ${last.dlcFrom ? `<p class="muted dl-from">${esc(t('dlcFrom', last.dlcFrom))}</p>` : ''}
    <p class="dl-sum"><b>${list.length}</b> ${esc(t('total'))} · <span class="yes">${esc(t('onSalePc', onSale))}</span>${gone ? ` · ${esc(t('retiredN', gone))}` : ''}</p>
    <ul class="dlcs">${top.map(row).join('')}</ul>
    ${rest.length ? `<details><summary>${esc(t('more', rest.length))}</summary><ul class="dlcs">${rest.map(row).join('')}</ul></details>` : ''}
    <details class="note"><summary>${esc(t('dlcSrc'))}</summary><p class="muted">${esc(t('dlcSrcText'))}</p></details>`;
}
// Al abrir un DLC se carga su información: portada, fecha, resumen de Wikipedia y enlaces
document.addEventListener('toggle', e => {
  const x = e.target; if (!x.matches?.('.dlx') || !x.open) return;
  const box = x.querySelector('.dl-info'), d = last.dlc?.[+x.dataset.i];
  if (!d || box.dataset.lang === lang) return;
  box.dataset.lang = lang;
  box.innerHTML = '<div class="skel"></div><div class="skel" style="width:70%"></div>';
  dlcInfo(d).then(html => { if (x.isConnected) box.innerHTML = html; });
}, true);
async function dlcInfo(d) {
  const wl = [lang, 'en'].find(l => d.links[l + 'wiki']);
  let paras = [], img = '', url = '';
  if (wl) {
    const wt = d.links[wl + 'wiki'].title;
    url = `https://${wl}.wikipedia.org/wiki/${encodeURIComponent(wt.replace(/ /g,'_'))}`;
    const r = await getJSON(`https://${wl}.wikipedia.org/w/api.php?` + new URLSearchParams({action:'query', prop:'extracts|pageimages', exintro:1, explaintext:1, piprop:'thumbnail', pithumbsize:400, pilicense:'any', redirects:1, titles:wt, format:'json', origin:'*', maxage:3600, smaxage:3600})).catch(() => null);
    const pg = Object.values(r?.query?.pages || {})[0] || {};
    paras = (pg.extract || '').split(/\n+/).map(p => p.trim()).filter(Boolean);
    img = pg.thumbnail?.source || '';
  }
  // Las Wikipedias en otros idiomas casi nunca tienen la portada (derechos de autor): se toma de la inglesa
  if (!img && wl !== 'en' && d.links.enwiki) {
    const r = await getJSON('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({action:'query', prop:'pageimages', piprop:'thumbnail', pithumbsize:400, pilicense:'any', redirects:1, titles:d.links.enwiki.title, format:'json', origin:'*', maxage:3600, smaxage:3600})).catch(() => null);
    img = Object.values(r?.query?.pages || {})[0]?.thumbnail?.source || '';
  }
  // Sin imagen en Wikipedia: cabecera de Steam (ruta clásica y, si falla, la ruta actual)
  const alt = d.steam ? [`https://cdn.akamai.steamstatic.com/steam/apps/${encodeURIComponent(d.steam)}/header.jpg`, 'steamcmd:' + d.steam] : [];
  if (!img && alt.length) img = alt.shift();
  const text = paras.length ? paras.slice(0, 2) : [d.about || t('dlcInfoNone')];
  const when = d.rel ? `<p class="dl-when"><span class="muted">${esc(t(d.rel.date > new Date() ? 'relSoon' : 'relOut'))}:</span> <b>${esc(d.rel.txt)}</b></p>` : '';
  const links = [
    `<a href="#game-${esc(d.id)}">${esc(t('fullSheet'))}</a>`,
    url && `<a href="${esc(url)}" target="_blank" rel="noopener">Wikipedia${wl !== lang ? esc(t('inEnglish')) : ''}</a>`,
    safeUrl(d.site) && `<a href="${esc(safeUrl(d.site))}" target="_blank" rel="noopener">${esc(t('officialSite'))}</a>`
  ].filter(Boolean).join(' · ');
  return `<div class="dl-body${img ? '' : ' noimg'}">
    ${img ? `<img src="${esc(img)}" data-alt="${esc(JSON.stringify(alt))}" alt="${esc(t('coverAlt', d.name))}" data-imgfix="dlc">` : ''}
    <div>${when}${text.map(p => `<p>${esc(p)}</p>`).join('')}<p class="dl-links">${links}</p></div>
  </div>`;
}
const dlcImgFail = async im => {
  const alt = JSON.parse(im.dataset.alt || '[]');
  while (alt.length) {
    let s = alt.shift();
    if (s.startsWith('steamcmd:')) { s = await steamHeader(s.slice(9)); if (!s) continue; }
    im.dataset.alt = JSON.stringify(alt); im.src = s; return;
  }
  im.closest('.dl-body')?.classList.add('noimg'); im.remove();
};
/* ---------- Bloque de fecha junto a la portada: salida (pasado) o estreno previsto (futuro) ---------- */
// ¿Aún no sale? Con fechas imprecisas ("2027", "marzo de 2027") cuenta como futura mientras el periodo no termine
// Sin fecha registrada: solo cuenta como "por salir" si lo parece (descripción de anunciado/en desarrollo
// o alguna consola actual); si no, es un juego viejo sin fecha en Wikidata (p. ej. Burger King CD-i)
const UPC_RX = /upcoming|unreleased|announced|in development|próxim|anunciad|en desarrollo|por salir|futur|à venir|annoncé|kommend|angekündigt|in sviluppo|in uscita|em desenvolvimento/i;
const MODERN = ['Q63184502', 'Q98973368', 'Q122761124'];   // PS5, Xbox Series X|S, Switch 2
function relFuture(rel, e) {
  if (!rel) return !e || UPC_RX.test(`${e.descriptions?.en?.value || ''} ${desc(e)}`) || ids(e, 'P400').some(q => MODERN.includes(q));
  const now = new Date(), today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const end = rel.prec === 11 ? +rel.date : rel.prec === 10 ? Date.UTC(rel.y, rel.m, 0) : Date.UTC(rel.y, 11, 31);
  return rel.prec === 11 ? +rel.date > today : end >= today;
}
function releaseBlock(rel, up = true) {
  if (!rel) return `<div class="relb tba"><div class="cal"><b class="cd">?</b></div><div class="rinfo"><span class="rl">${esc(t(up ? 'relSoon' : 'relOut'))}</span><b class="rt">${esc(t(up ? 'relTba' : 'relUnknown'))}</b></div></div>`;
  const now = new Date(), today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const future = relFuture(rel);
  const isToday = rel.prec === 11 && +rel.date === today;
  const days = Math.round((+rel.date - today) / DAY);
  let rr = '';
  try {
    const rtf = new Intl.RelativeTimeFormat(lang, {numeric:'auto'}), a = Math.abs(days);
    if (isToday) rr = t('relToday');
    else if (rel.prec === 11) rr = a < 45 ? rtf.format(days, 'day') : a < 548 ? rtf.format(Math.round(days / 30.44), 'month') : rtf.format(Math.round(days / 365.25), 'year');
    else if (!future) rr = rtf.format(rel.y - now.getFullYear(), 'year');
  } catch {}
  const mon = x => x.toLocaleDateString(lang, {timeZone:'UTC', month:'short'}).replace('.', '');
  const cal = rel.prec === 11 ? `<span class="cm">${esc(mon(rel.date))}</span><b class="cd">${rel.d}</b><span class="cy">${rel.y}</span>`
    : rel.prec === 10 ? `<span class="cm">${rel.y}</span><b class="cd sm">${esc(mon(rel.date))}</b>`
    : `<b class="cd sm">${rel.y}</b>`;
  const cls = isToday ? 'today' : future ? 'upc' : 'out';
  return `<div class="relb ${cls}"><div class="cal" aria-hidden="true">${cal}</div>
    <div class="rinfo"><span class="rl">${esc(t(future || isToday ? 'relSoon' : 'relOut'))}</span><b class="rt">${esc(rel.txt)}</b>${rr ? `<span class="rr">${esc(rr)}</span>` : ''}</div></div>`;
}

/* ---------- Portada y tráiler (dos tarjetas superpuestas) ---------- */
// Tráiler de YouTube registrado en Wikidata (P1651): primero el de lanzamiento
function pickTrailer(e) {
  const vids = (e.claims?.P1651 || []).filter(c => c.rank !== 'deprecated' && c.mainsnak?.datavalue).map(c => {
    const q = c.qualifiers || {}, role = q.P3831?.[0]?.datavalue?.value?.id;
    const title = q.P1476?.[0]?.datavalue?.value?.text || q.P1810?.[0]?.datavalue?.value || '';
    const score = (role === 'Q101002274' || /launch/i.test(title) ? 100 : 0) + (/trailer/i.test(title) ? 20 : 0) - (/gameplay|accessib|minutes|behind|developer/i.test(title) ? 15 : 0);
    return {id: c.mainsnak.datavalue.value, title, score};
  }).filter(v => /^[\w-]{6,20}$/.test(v.id));
  return vids.sort((a,b) => b.score - a.score)[0] || null;
}
// Prueba cada imagen candidata hasta que una cargue; si ninguna, queda la tarjeta con el título
function nextCover() {
  const c = $('cover'), me = last; me.coverBusy = false;
  if (!c || c.querySelector('img')) return;
  const src = me.coverQ?.shift(); if (!src) return;
  me.coverBusy = true;
  if (src.startsWith('steamcmd:')) {
    steamHeader(src.slice(9)).then(u => { if (me !== last) return; if (u) me.coverQ.unshift(u); nextCover(); });
    return;
  }
  const img = new Image(); img.alt = t('coverAlt', me.title);
  img.onload = () => {
    if (me !== last) return;
    if (img.naturalWidth <= 130) return nextCover();
    // Carátulas verticales/cuadradas o más alargadas que 16:9 (cabeceras de Steam): completas, sobre un fondo difuminado de la misma imagen
    if (fitWhole(img)) {
      c.classList.add('poster'); c.style.setProperty('--bgimg', `url("${src.replace(/"/g, '%22')}")`);
    }
    c.prepend(img); me.coverBusy = false;
  };
  img.onerror = () => { if (me === last) nextCover(); };
  img.src = src;
}
// La imagen de Wikipedia llega después: entra justo detrás de Steam en la cola
function setCover(src) { const q = last.coverQ ||= []; q.splice(q[0]?.startsWith('steamcmd:') ? 1 : 0, 0, src); if (!last.coverBusy) nextCover(); }
// Carátula de la ficha de Wikipedia (inglés primero: casi siempre tiene la portada oficial del juego)
async function loadWikiCover(e, my) {
  const src = await findWikiCover(e, my);
  await last.ready;
  if (my !== seq) return;
  if (src) setCover(src);
  last.coverQ.push(...(last.coverLater || [])); // después: imagen de Wikimedia y miniatura del tráiler
  if (!last.coverBusy) nextCover();
}
async function findWikiCover(e, my) {
  for (const wl of [...new Set(['en', lang])]) {
    const wt = e.sitelinks?.[wl + 'wiki']?.title; if (!wt) continue;
    try {
      const d = await getJSON(`https://${wl}.wikipedia.org/w/api.php?` + new URLSearchParams({action:'query', prop:'pageimages', piprop:'thumbnail', pithumbsize:800, pilicense:'any', redirects:1, titles:wt, format:'json', origin:'*', maxage:3600, smaxage:3600}));
      if (my !== seq) return;
      const src = Object.values(d.query?.pages || {})[0]?.thumbnail?.source;
      if (src) return src;
    } catch {}
  }
}

/* ---------- Multimedia: tráiler + capturas (carrusel + visor) ---------- */
// Fuentes con CORS y sin clave: capturas en HD de Microsoft Store (ID de Wikidata P5885) y PlayStation Store (P5944/P5971), las del artículo de Wikipedia (imágenes no libres, en
// horizontal y que no sean la carátula). El tráiler de YouTube va primero y se reproduce dentro del visor.
async function wikiShots(e) {
  const out = [], seen = new Set();
  for (const wl of [...new Set(['en', lang])]) {
    const wt = e.sitelinks?.[wl + 'wiki']?.title; if (!wt) continue;
    try {
      const base = {format:'json', origin:'*', maxage:3600, smaxage:3600, redirects:1};
      const [im, pi] = await Promise.all([
        getJSON(`https://${wl}.wikipedia.org/w/api.php?` + new URLSearchParams({...base, action:'query', generator:'images', titles:wt, gimlimit:50,
          prop:'imageinfo', iiprop:'url|size|mime|extmetadata', iiextmetadatafilter:'NonFree', iiurlwidth:1280})),
        getJSON(`https://${wl}.wikipedia.org/w/api.php?` + new URLSearchParams({...base, action:'query', prop:'pageimages', piprop:'name', titles:wt}))
      ]);
      const cover = Object.values(pi.query?.pages || {})[0]?.pageimage;
      for (const pg of Object.values(im.query?.pages || {})) {
        const ii = pg.imageinfo?.[0]; if (!ii) continue;
        const file = pg.title.replace(/^[^:]+:/, ''), key = file.toLowerCase();
        const r = ii.width / ii.height;
        const nonFree = /true/i.test(ii.extmetadata?.NonFree?.value || '');
        if (seen.has(key) || !/jpe?g|png|webp|gif/.test(ii.mime) || ii.width < 280 || r < 1.2 || r > 2.6) continue;
        if (file.replace(/ /g, '_') === cover || /logo|icon|cover|box ?art|poster|wordmark|map\b|chart|graph|sales/i.test(file)) continue;
        if (!nonFree && !/screen|gameplay|captura/i.test(file)) continue; // las fotos libres suelen ser de personas o eventos
        seen.add(key);
        out.push({src: ii.thumburl || ii.url, full: ii.thumburl || ii.url, w: Math.min(ii.width, 1280), link: ii.descriptionurl, from: 'Wikipedia'});
      }
    } catch {}
    if (out.length) break;
  }
  return out;
}
async function msShots(e) {
  const idsMs = claims(e, 'P5885').filter(v => typeof v === 'string').map(x => String(x).toUpperCase()).filter(x => /^[0-9A-Z]{12}$/.test(x)).slice(0, 3);
  if (!idsMs.length) return [];
  try {
    const d = await getJSON('https://displaycatalog.mp.microsoft.com/v7.0/products?' + new URLSearchParams({bigIds: idsMs.join(','), market: 'US', languages: 'en-us,neutral'}));
    const best = (d.Products || []).map(p => (p.LocalizedProperties?.[0]?.Images || []).filter(i => i.ImagePurpose === 'Screenshot'))
      .sort((a, b) => b.length - a.length)[0] || [];
    return best.map(i => {
      const u = (i.Uri.startsWith('//') ? 'https:' : '') + i.Uri;
      return {src: u + '?w=480', full: u + '?w=1600', w: Math.min(i.Width || 1600, 1600), link: `https://www.xbox.com/games/store/x/${encodeURIComponent(idsMs[0])}`, from: 'Microsoft Store'};
    });
  } catch { return []; }
}
// PlayStation Store: la API pública «chihiro» da las capturas del producto. La región sale del prefijo del ID.
const PS_REG = {UP:'US/en', EP:'GB/en', JP:'JP/ja', HP:'HK/en'};
async function psShots(e) {
  const list = [...claims(e, 'P5944'), ...claims(e, 'P5971')].filter(v => typeof v === 'string' && PS_REG[v.slice(0, 2)]).slice(0, 3);
  for (const id of list) {
    try {
      const d = await getJSON(`https://store.playstation.com/store/api/chihiro/00_09_000/container/${PS_REG[id.slice(0, 2)]}/999/${encodeURIComponent(id)}`);
      const sh = (d.mediaList?.screenshots || []).map(x => x.url).filter(u => /^https:\/\//.test(u));
      if (sh.length) return sh.map(u => ({src: u, full: u, w: 1920, link: `https://store.playstation.com/product/${encodeURIComponent(id)}`, from: 'PlayStation Store'}));
    } catch {}
  }
  return [];
}
async function loadShots(e, my) {
  const tr = pickTrailer(e);
  const [ms, ps, wiki] = await Promise.all([msShots(e), psShots(e), wikiShots(e)]);
  const vid = tr ? [{yt: tr.id, src: `https://i.ytimg.com/vi/${encodeURIComponent(tr.id)}/maxresdefault.jpg`, alt: `https://i.ytimg.com/vi/${encodeURIComponent(tr.id)}/hqdefault.jpg`,
    title: tr.title, link: `https://www.youtube.com/watch?v=${encodeURIComponent(tr.id)}`, from: 'YouTube'}] : [];
  const list = [...vid, ...ms, ...ps, ...wiki].slice(0, 16);
  await last.ready;
  if (my !== seq) return;
  const box = $('shots'); if (!box) return;
  last.shots = list;
  const search = `https://www.youtube.com/results?search_query=${encodeURIComponent((last.enTitle || last.title) + ' launch trailer')}`;
  box.innerHTML = `<div class="shots-h"><h3>${esc(t('shots'))}${list.length ? ` <span>${list.length}</span>` : ''}</h3>
      <div class="rail-nav"><button type="button" data-dir="-1" aria-label="${esc(t('shotPrev'))}">‹</button><button type="button" data-dir="1" aria-label="${esc(t('shotNext'))}">›</button></div></div>
    <div class="shots-track">${list.map((s, i) => s.yt
      ? `<button type="button" class="shot vid" data-i="${i}" aria-label="${esc(t('playTrailer'))}">
          <img src="${esc(s.src)}" alt="" data-imgfix="yt" data-fb="${esc(s.alt)}">
          <i class="play" aria-hidden="true">▶</i><em>${esc(t('tabVid'))}</em></button>`
      : `<button type="button" class="shot" data-i="${i}" aria-label="${esc(t('shotOpen', i + 1, list.length))}">
          <img src="${esc(s.src)}" alt="" loading="lazy" data-imgfix="shot"></button>`).join('')}
      ${vid.length ? '' : `<a class="shot nov" href="${esc(search)}" target="_blank" rel="noopener"><i class="play" aria-hidden="true">▶</i><b>${esc(t('vidNone'))}</b><u>${esc(t('vidSearch'))}</u></a>`}</div>`;
  box.hidden = false;
  const track = box.querySelector('.shots-track'), [prev, next] = box.querySelectorAll('.rail-nav button');
  const upd = () => { prev.disabled = track.scrollLeft < 4; next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4; };
  box.querySelectorAll('.rail-nav button').forEach(b => b.onclick = () => track.scrollBy({left: +b.dataset.dir * track.clientWidth * .85, behavior: 'smooth'}));
  track.addEventListener('scroll', upd, {passive: true}); upd(); setTimeout(upd, 400);
  track.addEventListener('click', ev => { const b = ev.target.closest('.shot'); if (b) openViewer(+b.dataset.i, b); });
}
// Visor a pantalla completa: flechas, teclado (← → Esc), deslizar en el celular y contador
let viewer, vIdx = 0, vBack = null;
function openViewer(i, from) {
  if (!viewer) {
    viewer = document.createElement('div');
    viewer.className = 'viewer'; viewer.hidden = true;
    viewer.setAttribute('role', 'dialog'); viewer.setAttribute('aria-modal', 'true');
    viewer.innerHTML = `<button type="button" class="v-x"></button>
      <button type="button" class="v-nav v-prev">‹</button>
      <figure><div class="v-media"><img alt=""></div><figcaption><span class="v-n"></span><a target="_blank" rel="noopener"></a></figcaption></figure>
      <button type="button" class="v-nav v-next">›</button>`;
    document.body.append(viewer);
    viewer.addEventListener('click', ev => {
      if (ev.target.closest('.v-prev')) return showShot(vIdx - 1);
      if (ev.target.closest('.v-next')) return showShot(vIdx + 1);
      if (ev.target.closest('.v-x') || ev.target === viewer) closeViewer();
    });
    document.addEventListener('keydown', ev => {
      if (viewer.hidden) return;
      if (ev.key === 'Escape') closeViewer();
      else if (ev.key === 'ArrowLeft') showShot(vIdx - 1);
      else if (ev.key === 'ArrowRight') showShot(vIdx + 1);
    });
    let x0 = null;
    viewer.addEventListener('pointerdown', ev => { if (ev.pointerType !== 'mouse') x0 = ev.clientX; });
    viewer.addEventListener('pointerup', ev => {
      if (x0 === null) return; const dx = ev.clientX - x0; x0 = null;
      if (Math.abs(dx) > 50) showShot(vIdx + (dx < 0 ? 1 : -1));
    });
  }
  viewer.querySelector('.v-x').setAttribute('aria-label', t('shotClose')); viewer.querySelector('.v-x').textContent = '✕';
  viewer.querySelector('.v-prev').setAttribute('aria-label', t('shotPrev'));
  viewer.querySelector('.v-next').setAttribute('aria-label', t('shotNext'));
  viewer.setAttribute('aria-label', t('shots'));
  vBack = from || null;
  viewer.hidden = false; document.body.classList.add('noscroll');
  showShot(i);
  viewer.querySelector('.v-x').focus();
}
function showShot(i) {
  const list = last.shots || []; if (!list.length) return;
  vIdx = (i + list.length) % list.length;
  const s = list[vIdx], img = viewer.querySelector('img');
  viewer.querySelector('.v-media iframe')?.remove(); // al cambiar de elemento, el vídeo se detiene
  viewer.classList.toggle('is-vid', !!s.yt);
  img.style.width = '';
  if (s.yt) {
    img.removeAttribute('src');
    const f = document.createElement('iframe');
    f.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(s.yt)}?autoplay=1&rel=0`;
    f.title = s.title || t('playTrailer'); f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true;
    f.referrerPolicy = 'strict-origin-when-cross-origin'; f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation allow-popups');
    viewer.querySelector('.v-media').append(f);
  } else {
    img.onload = () => { img.style.width = `min(${Math.round(img.naturalWidth * 2)}px, 100%)`; }; // las capturas pequeñas se amplían hasta 2×, no más
    img.src = s.full;
  }
  viewer.querySelector('.v-n').textContent = t('shotN', vIdx + 1, list.length);
  const a = viewer.querySelector('figcaption a'); a.href = safeUrl(s.link) || safeUrl(s.full) || '#'; a.textContent = s.from;
  viewer.querySelectorAll('.v-nav').forEach(b => b.hidden = list.length < 2);
}
function closeViewer() {
  viewer.hidden = true; document.body.classList.remove('noscroll');
  viewer.querySelector('img').removeAttribute('src');
  viewer.querySelector('.v-media iframe')?.remove();
  vBack?.focus?.();
}

/* ---------- Historia (Wikipedia) ---------- */
async function loadStory(e, my) {
  // Wikipedia en el idioma elegido; si no existe, en inglés
  const wl = [lang, 'en'].find(l => e.sitelinks?.[l + 'wiki']);
  const site = wl ? [wl, e.sitelinks[wl + 'wiki'].title] : null;
  const fallback = desc(e);
  try {
    if (!site) throw new Error('none');
    const [wlang, wt] = site;
    const d = await getJSON(`https://${wlang}.wikipedia.org/w/api.php?` + new URLSearchParams({action:'query', prop:'extracts|pageimages', exintro:1, explaintext:1, piprop:'original', redirects:1, titles:wt, format:'json', origin:'*', maxage:3600, smaxage:3600}));
    await last.ready;
    if (my !== seq) return;
    const box = $('story');
    const pg = Object.values(d.query.pages)[0];
    const paras = (pg.extract || '').split(/\n+/).map(s => s.trim()).filter(Boolean);
    const url = `https://${wlang}.wikipedia.org/wiki/${encodeURIComponent(wt.replace(/ /g,'_'))}`;
    box.innerHTML = `<h3>${esc(t('story'))}</h3>
      ${paras.slice(0,1).map(p => `<p>${esc(p)}</p>`).join('') || `<p>${esc(fallback || t('storyNone'))}</p>`}
      ${paras.length > 1 ? `<details><summary>${esc(t('readMore'))}</summary>${paras.slice(1).map(p => `<p>${esc(p)}</p>`).join('')}</details>` : ''}
      <p class="muted">${esc(t('source'))}: <a href="${esc(url)}" target="_blank" rel="noopener">Wikipedia${wlang !== lang ? esc(t('inEnglish')) : ''}</a></p>`;
  } catch {
    await last.ready;
    if (my !== seq) return;
    $('story').innerHTML = `<h3>${esc(t('story'))}</h3><p>${esc(fallback || t('storyNone'))}</p>`;
  }
}

/* ---------- Reseñas de la crítica ---------- */
// Wikidata guarda puntuaciones reales por medio (P444), con el medio (P447),
// nº de reseñas (P7887), plataforma (P400) y, a veces, el enlace a la reseña (P854).
const AGG = ['Q21039459', 'Q150248']; // OpenCritic, Metacritic: primero los agregadores
const VERDICT = [[90,'v90','yes'],[80,'v80','yes'],[70,'v70','maybe'],[60,'v60','maybe'],[0,'v0','bad']];
async function loadReviews(e, my) {
  let box;
  const qv = (c, p) => c.qualifiers?.[p]?.[0]?.datavalue?.value;
  try {
    const raw = (e.claims?.P444 || []).filter(c => c.rank !== 'deprecated').map(c => {
      const v = String(c.mainsnak?.datavalue?.value ?? '').trim(), m = v.match(/^([\d.,]+)\s*\/\s*([\d.,]+)$/);
      const url = (c.references || []).flatMap(r => r.snaks?.P854 || []).map(s => safeUrl(s.datavalue?.value)).find(Boolean);
      return {v, s: m ? parseFloat(m[1].replace(',', '.')) / parseFloat(m[2].replace(',', '.')) * 100 : null,
        by: qv(c,'P447')?.id, how: qv(c,'P459')?.id, n: qv(c,'P7887') ? +qv(c,'P7887').amount : 0, plat: qv(c,'P400')?.id, url};
    }).filter(r => r.by && r.s != null && r.s <= 100);
    if (!raw.length) throw new Error('none');
    const L = await labels(raw.flatMap(r => [r.by, r.how, r.plat]).filter(Boolean));
    await last.ready;
    if (my !== seq) return;
    box = $('reviews');
    const lab = q => (lbl(L[q],'en') || lbl(L[q],'mul') || '').toLowerCase();
    // Fuera las notas de usuarios: solo crítica
    const crit = raw.filter(r => !/user|player|usuario|jugador|audience/.test(lab(r.how)));
    const best = {};
    for (const r of crit) { const b = best[r.by]; if (!b || r.n > b.n || (r.n === b.n && !b.url && r.url)) best[r.by] = r; }
    const list = Object.values(best).sort((a,b) => (AGG.includes(b.by) - AGG.includes(a.by)) || b.n - a.n).slice(0, 5);
    if (!list.length) throw new Error('none');
    const avg = Math.round(list.reduce((t, r) => t + r.s, 0) / list.length);
    const [, vtxt, vcls] = VERDICT.find(([min]) => avg >= min);
    const ocId = first(e, 'P2864');
    box.innerHTML = `<h3>${esc(t('reviews'))}</h3>
      <div class="verdict"><span class="score ${vcls}">${avg}</span><div><b>${esc(t(vtxt))}</b><p class="muted">${esc(t('avgOf', list.length))}</p></div></div>
      <ul class="revs">${list.map(r => {
        const nm = name(L[r.by]), sub = [r.plat && short({en:lab(r.plat), es:name(L[r.plat])}), r.n && t('reviewsN', r.n)].filter(Boolean).join(' · ');
        return `<li>
          <div class="rv-h"><span class="rv-n">${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(nm)}</a>` : esc(nm)}</span>${sub ? `<span class="muted">${esc(sub)}</span>` : ''}<b>${esc(r.v)}</b></div>
          <span class="rv-bar" aria-hidden="true"><i class="${VERDICT.find(([min]) => r.s >= min)[2]}" style="width:${r.s.toFixed(0)}%"></i></span>
        </li>`; }).join('')}</ul>
      <p class="muted rv-more">${esc(t('readReviews'))} ${ocId ? `<a href="https://opencritic.com/game/${encodeURIComponent(ocId)}/x" target="_blank" rel="noopener">OpenCritic</a> · ` : ''}<a href="https://www.metacritic.com/search/${encodeURIComponent(last.enTitle)}/" target="_blank" rel="noopener">Metacritic</a></p>`;
  } catch {
    await last.ready;
    if (my !== seq) return;
    $('reviews').innerHTML = `<h3>${esc(t('reviews'))}</h3><p class="muted">${esc(t('noScores'))}</p>
      <p class="muted rv-more">${esc(t('findOn'))} <a href="https://opencritic.com/search?criteria=${encodeURIComponent(last.enTitle)}" target="_blank" rel="noopener">OpenCritic</a> · <a href="https://www.metacritic.com/search/${encodeURIComponent(last.enTitle)}/" target="_blank" rel="noopener">Metacritic</a></p>`;
  }
}

/* ---------- Nube ---------- */
let gfnList;
// La lista completa de GeForce NOW pesa varios MB: se descarga una vez al día y se guarda un índice pequeño
async function gfnIndex() {
  const key = 'wfg-gfn-' + new Date().toISOString().slice(0, 10);
  try { const c = JSON.parse(store.get(key) || 'null'); if (c) return c; } catch {}
  const list = await getJSON('https://static.nvidiagrid.net/supported-public-game-list/locales/gfnpc-en-US.json');
  const ix = {s:{}, t:{}}, add = (o, k, v) => { if (k && !(o[k] ||= []).includes(v)) o[k].push(v); };
  for (const g of list) { add(ix.s, g.steamUrl?.match(/\/app\/(\d+)/)?.[1], g.store); add(ix.t, norm(g.title), g.store); }
  try { Object.keys(localStorage).filter(k => k.startsWith('wfg-gfn-')).forEach(k => localStorage.removeItem(k)); } catch {}
  store.set(key, JSON.stringify(ix));
  return ix;
}
const norm = s => String(s || '').toLowerCase().replace(/[™®©:'’\-–—.,!?]/g, ' ').replace(/\s+/g, ' ').trim();
async function loadCloud(my) {
  const {has, steam, enTitle, title} = last;
  const rows = [];
  try {
    gfnList ||= gfnIndex();
    const ix = await gfnList;
    const stores = [...new Set([...(steam && ix.s[steam] || []), ...(ix.t[norm(enTitle)] || []), ...(ix.t[norm(title)] || [])])];
    rows.push(['GeForce NOW', stores.length ? t('cloudYes', stores.join(', ')) : t('no'), stores.length ? 'yes' : 'no']);
  } catch { rows.push(['GeForce NOW', t('cantVerify'), 'maybe']); }
  if (my !== seq) return;
  if (has(/xbox cloud/)) rows.push(['Xbox Cloud Gaming', t('yes'), 'yes']);
  else if (has(/xbox one|xbox series/)) rows.push(['Xbox Cloud Gaming', t('xcloudMaybe'), 'maybe']);
  if (has(/playstation [345]/)) rows.push(['PlayStation Plus Premium', t('psplusMaybe'), 'maybe']);
  if (has(/luna/)) rows.push(['Amazon Luna', t('yes'), 'yes']);
  if (has(/stadia/)) rows.push(['Google Stadia', t('stadiaClosed'), 'no']);
  const links = [
    has(/xbox one|xbox series|xbox cloud/) && ['Xbox Cloud', 'https://www.xbox.com/play'],
    has(/playstation [345]/) && [t('psCatalog'), `https://www.playstation.com/${locale()}/ps-plus/games/`],
    ['GeForce NOW', 'https://www.nvidia.com/es-la/geforce-now/games/']
  ].filter(Boolean);
  $('cloud').innerHTML = `<h3>${esc(t('cloud'))}</h3>
    <ul class="rows">${rows.map(([a,b,c]) => `<li><span>${esc(a)}</span><span class="${c}">${esc(b)}</span></li>`).join('')}</ul>
    <div class="consoles">${links.map(([n,u]) => `<a class="btn" href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>`).join('')}</div>`;
}

/* ---------- Precios ---------- */
const CS = 'https://www.cheapshark.com/api/1.0/';
let storesP;
async function loadPrices(my) {
  const me = last, {steam, enTitle} = last;
  try { await fetchPrices(my); } finally { me.pricesOk?.(); }   // libera la búsqueda de precios de los DLC
}
async function fetchPrices(my) {
  const {steam, enTitle} = last;
  storesP ||= getJSON(CS + 'stores').then(a => Object.fromEntries(a.map(s => [s.storeID, s])));
  try {
    let list = steam ? await getJSON(CS + 'games?' + new URLSearchParams({steamAppID: steam, limit: 5})) : [];
    if (!list.length) {
      list = await getJSON(CS + 'games?' + new URLSearchParams({title: enTitle, limit: 20}));
      const t = norm(enTitle);
      list = list.filter(g => norm(g.external) === t);
    }
    if (!list.length) throw new Error('none');
    const [g, stores] = await Promise.all([getJSON(CS + 'games?id=' + encodeURIComponent(list[0].gameID)), storesP, ratesReady]);
    if (my !== seq) return;
    last.deals = g.deals.map(d => ({...d, price:+d.price, retail:+d.retailPrice, off:Math.round(+d.savings), store:stores[d.storeID]}))
      .filter(d => d.store).sort((a,b) => a.price - b.price);
    last.cheapest = g.cheapestPriceEver;
  } catch { if (my !== seq) return; last.deals = []; await ratesReady; }
  await last.ready;
  if (my !== seq) return;
  renderPrices();
}
function renderShops() {
  const {has, enTitle, steam, gog} = last;
  const q = encodeURIComponent(enTitle), loc = locale();
  return [
    has(/playstation [45]/) && ['PlayStation Store', `https://store.playstation.com/${loc}/search/${q}`],
    has(/xbox one|xbox series/) && ['Xbox / Microsoft Store', `https://www.xbox.com/${loc}/search/results/games?q=${q}`],
    has(/nintendo switch/) && ['Nintendo eShop', `https://www.nintendo.com/${loc === 'en-us' ? 'us' : loc}/search/#q=${q}`],
    steam && ['Steam', `https://store.steampowered.com/app/${encodeURIComponent(steam)}`],
    gog ? ['GOG', `https://www.gog.com/game/${encodeURIComponent(gog.split('/').pop())}`] : has(/windows/) && ['GOG', `https://www.gog.com/en/games?query=${q}`],
    has(/windows/) && ['Epic Games Store', `https://store.epicgames.com/browse?q=${q}`]
  ].filter(Boolean);
}
function renderPrices() {
  const box = $('prices'); if (!box) return;
  const deals = last.deals || [];
  const shops = renderShops();
  const max = Math.max(...deals.map(d => d.retail), 1);
  const st = $('status');
  if (st) {
    const online = deals.length || shops.length;
    st.className = 'status' + (last.upcoming ? ' upc' : online ? '' : ' no');
    st.querySelector('span').textContent = last.upcoming
      ? (deals.length ? t('preorderPc', deals.length, money(deals[0].price)) : t('notOut'))
      : deals.length ? t('availNow', deals.length, money(deals[0].price))
      : shops.length ? t('consoleStores') : t('noStores');
  }
  box.innerHTML = `<h3>${esc(t('prices'))}</h3>
    ${deals.length ? `
      <div class="best"><span class="big">${esc(money(deals[0].price))}</span>
        <span>${t('bestToday', esc(deals[0].store.storeName))}</span>
        ${last.cheapest ? `<span class="muted">${esc(t('histLow', money(+last.cheapest.price)))}</span>` : ''}</div>
      <div class="stores">${deals.map(d => `
        <a class="store" href="https://www.cheapshark.com/redirect?dealID=${encodeURIComponent(d.dealID)}" target="_blank" rel="noopener">
          <img src="https://www.cheapshark.com${esc(d.store.images?.icon || '')}" alt="" loading="lazy">
          <span class="n">${esc(d.store.storeName)}${d.off > 0 ? `<span class="off">-${d.off}%</span>` : ''}</span>
          <span class="was">${d.off > 0 ? esc(money(d.retail)) : ''}</span>
          <span class="p">${esc(money(d.price))}</span>
          <span class="bar-w" aria-hidden="true"><i style="width:${(d.price / max * 100).toFixed(1)}%"></i></span>
        </a>`).join('')}</div>
      <p class="muted" style="margin-top:12px">${esc(t('pcNote', cur !== 'USD' ? cur : ''))}</p>`
    : `<p class="muted">${esc(t('noDeals'))}</p>`}
    ${shops.length ? `<h4 style="margin:18px 0 0">${esc(t('officialStores'))}</h4><div class="consoles">${shops.map(([n,u]) => `<a class="btn" href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>`).join('')}</div>
      <p class="muted" style="margin-top:8px">${esc(t('consoleNote'))}</p>` : ''}`;
}


/* ---------- Carruseles de la portada: lanzados en el último mes y próximos estrenos ---------- */
const DAY = 864e5;
const isoDay = d => d.toISOString().slice(0, 10) + 'T00:00:00Z';
// Juegos base cuya PRIMERA fecha de salida cae en [desde, hasta): así un port de un juego viejo no cuenta como novedad
const railQuery = (from, to) => `SELECT ?g ?d ?prec ?sl WHERE {
  ?g wdt:P31 wd:Q7889; p:P577 ?st; wikibase:sitelinks ?sl.
  ?st psv:P577 [wikibase:timeValue ?d; wikibase:timePrecision ?prec].
  FILTER(?d >= "${from}"^^xsd:dateTime && ?d < "${to}"^^xsd:dateTime)
  FILTER(?sl >= 2)
  FILTER NOT EXISTS { ?g wdt:P577 ?d0 FILTER(?d0 < "${from}"^^xsd:dateTime) }
  FILTER NOT EXISTS { ?g wdt:P8646 [] }
  FILTER NOT EXISTS { ?g wdt:P31 wd:Q61475894 }
  FILTER NOT EXISTS { ?g wdt:P31 wd:Q209163 }
  FILTER NOT EXISTS { ?g wdt:P31 wd:Q1066707 }
} ORDER BY DESC(?sl) LIMIT 120`;
// Fin del periodo para ordenar fechas imprecisas ("2027" va después de "26 ene 2027")
const periodEnd = (d, prec) => { const x = new Date(d); if (prec <= 9) return Date.UTC(x.getUTCFullYear(), 11, 31); if (prec === 10) return Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0); return +x; };
async function railIds(kind) {
  const key = `wfg-rail-${kind}-${isoDay(new Date()).slice(0,10)}`;
  try { const c = JSON.parse(store.get(key) || 'null'); if (c) return c; } catch {}
  // Si hay una lista de otro día, se muestra al instante y la nueva se prepara en segundo plano
  let old = null;
  try { const k = Object.keys(localStorage).find(k => k.startsWith(`wfg-rail-${kind}-`)); if (k) old = JSON.parse(localStorage.getItem(k)); } catch {}
  const fresh = fetchRail(kind, key);
  if (old) { fresh.catch(() => {}); return old; }
  return fresh;
}
async function fetchRail(kind, key) {
  const now = new Date();
  const [from, to] = kind === 'new' ? [isoDay(new Date(now - 30 * DAY)), isoDay(new Date(+now + DAY))] : [isoDay(new Date(+now + DAY)), isoDay(new Date(+now + 365 * DAY))];
  const j = await getJSON('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(railQuery(from, to)));
  const by = {};
  for (const b of j.results.bindings) {
    const id = b.g.value.split('/').pop(), d = b.d.value, prec = +b.prec.value, sl = +b.sl.value;
    // Fecha más temprana de cada juego (y la más precisa si empatan)
    if (!by[id] || d < by[id].d || (d === by[id].d && prec > by[id].prec)) by[id] = {id, d, prec, sl};
  }
  let list = Object.values(by).sort((a,b) => b.sl - a.sl).slice(0, 18);
  list.sort((a,b) => kind === 'new' ? b.d.localeCompare(a.d) : periodEnd(a.d, a.prec) - periodEnd(b.d, b.prec));
  try { Object.keys(localStorage).filter(k => k.startsWith(`wfg-rail-${kind}-`)).forEach(k => localStorage.removeItem(k)); } catch {}
  store.set(key, JSON.stringify(list));
  return list;
}
function railDate(g, kind) {
  const x = new Date(g.d), o = {timeZone:'UTC'};
  const txt = g.prec >= 11 ? x.toLocaleDateString(lang, {...o, day:'numeric', month:'short', year:'numeric'})
    : g.prec === 10 ? x.toLocaleDateString(lang, {...o, month:'long', year:'numeric'}) : String(x.getUTCFullYear());
  let rel = '';
  if (g.prec >= 11) {
    const days = Math.round((Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()) - Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())) / DAY);
    try {
      const rtf = new Intl.RelativeTimeFormat(lang, {numeric:'auto'});
      rel = Math.abs(days) < 60 ? rtf.format(days, 'day') : rtf.format(Math.round(days / 30), 'month');
    } catch {}
  }
  return {txt: (kind === 'soon' ? t('expected') + ': ' : '') + txt, rel};
}
let railsLang = '';
async function loadRails() {
  if (railsLang === lang) return;   // ya están en este idioma
  railsLang = lang;
  for (const kind of ['new', 'soon']) {
    const box = $(kind === 'new' ? 'railNew' : 'railSoon');
    const title = t(kind === 'new' ? 'railNew' : 'railSoon'), sub = t(kind === 'new' ? 'railNewSub' : 'railSoonSub');
    const saved = store.get(`wfg-railhtml-${kind}-${lang}`);
    if (saved) mountRail(box, title, sub, saved);
    else box.innerHTML = `<div class="rail-h"><div><h2>${esc(title)}</h2><p class="muted">${esc(sub)}</p></div></div>
      <div class="track">${'<div class="gcard skel-card"><div class="gimg skel"></div><div class="skel"></div><div class="skel" style="width:60%"></div></div>'.repeat(5)}</div>`;
    renderRail(kind, box, title, sub).catch(() => {
      if (railsLang !== lang || saved) return;
      box.querySelector('.track').outerHTML = `<p class="muted">${esc(t('railErr'))}</p>`;
      railsLang = '';   // reintentar en la próxima visita a la portada
    });
  }
}
async function renderRail(kind, box, title, sub) {
  const my = lang, list = await railIds(kind);
  if (!list.length) { box.querySelector('.track').outerHTML = `<p class="muted">${esc(t('railEmpty'))}</p>`; return; }
  const d = await wd({action:'wbgetentities', ids:list.map(g => g.id).join('|'), props:'labels|claims|sitelinks', languages:WDL()});
  const P = await labels(list.flatMap(g => ids(d.entities[g.id], 'P400')));
  // Carátulas de Wikipedia en inglés en una sola consulta (para los que no están en Steam)
  const wt = {}, need = list.map(g => d.entities[g.id]).filter(e => e?.sitelinks?.enwiki);
  if (need.length) {
    const r = await getJSON('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({action:'query', prop:'pageimages', piprop:'thumbnail', pithumbsize:500, pilicense:'any', redirects:1, titles:need.map(e => e.sitelinks.enwiki.title).join('|'), format:'json', origin:'*'})).catch(() => ({}));
    const alias = {}; for (const x of [...(r.query?.normalized || []), ...(r.query?.redirects || [])]) alias[x.to] = x.from;
    for (const pg of Object.values(r.query?.pages || {})) if (pg.thumbnail) { let k = pg.title; while (alias[k]) k = alias[k]; wt[k] = pg.thumbnail.source; }
  }
  if (my !== lang) return;
  const cards = list.map(g => {
    const e = d.entities[g.id]; if (!e) return '';
    const steam = first(e, 'P1733'), p18 = first(e, 'P18');
    // Varias fuentes en orden: si una falla (p. ej. Steam cambia la ruta en juegos nuevos), se prueba la siguiente
    const srcs = [steam && `https://cdn.akamai.steamstatic.com/steam/apps/${encodeURIComponent(steam)}/header.jpg`, steam && 'steamcmd:' + steam,
      wt[e.sitelinks?.enwiki?.title], p18 && `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(p18)}?width=500`,
      (tr => tr && `https://i.ytimg.com/vi/${tr.id}/hqdefault.jpg`)(pickTrailer(e))].filter(Boolean);
    const img = srcs.shift() || '';
    const plats = [...new Set(ids(e, 'P400').map(q => short({en:(lbl(P[q],'en') || lbl(P[q],'mul') || '').toLowerCase(), es:name(P[q])})))].slice(0, 4);
    const dt = railDate(g, kind), n = name(e);
    return `<a class="gcard" href="#game-${esc(g.id)}">
      <div class="gimg"><div class="ph"><b>${esc(n)}</b></div>${img ? `<img src="${esc(img)}" data-alt="${esc(JSON.stringify(srcs))}" alt="" loading="lazy">` : ''}</div>
      <b class="gt">${esc(n)}</b>
      <span class="gd g-${kind}">${esc(dt.txt)}${dt.rel ? ` <em>· ${esc(dt.rel)}</em>` : ''}</span>
      ${plats.length ? `<span class="gp">${plats.map(esc).join(' · ')}</span>` : ''}
    </a>`;
  }).join('');
  const key = `wfg-railhtml-${kind}-${my}`;
  if (store.get(key) === cards && box.querySelector('.gcard:not(.skel-card)')) return;   // ya se ve igual
  try { Object.keys(localStorage).filter(k => k.startsWith(`wfg-railhtml-${kind}-`)).forEach(k => localStorage.removeItem(k)); } catch {}
  store.set(key, cards);
  mountRail(box, title, sub, cards);
}
// Pinta un carrusel (también desde la copia guardada, para que la portada aparezca al instante)
function mountRail(box, title, sub, cards) {
  box.innerHTML = `<div class="rail-h"><div><h2>${esc(title)}</h2><p class="muted">${esc(sub)}</p></div>
    <div class="rail-nav"><button type="button" data-dir="-1" aria-label="${esc(t('prev'))}">‹</button><button type="button" data-dir="1" aria-label="${esc(t('next'))}">›</button></div></div>
    <div class="track" tabindex="0" aria-label="${esc(title)}">${cards}</div>`;
  const track = box.querySelector('.track');
  box.querySelectorAll('.rail-nav button').forEach(b => b.onclick = () => track.scrollBy({left: +b.dataset.dir * track.clientWidth * 0.9, behavior:'smooth'}));
  const nav = () => { const [p, n] = box.querySelectorAll('.rail-nav button'); p.disabled = track.scrollLeft < 8; n.disabled = track.scrollLeft + track.clientWidth > track.scrollWidth - 8; };
  track.addEventListener('scroll', nav, {passive:true}); nav();
  track.querySelectorAll('.gimg img').forEach(im => {
    const next = async () => {
      const alt = JSON.parse(im.dataset.alt || '[]');
      while (alt.length) {
        let s = alt.shift();
        if (s.startsWith('steamcmd:')) { s = await steamHeader(s.slice(9)); if (!s) continue; }
        im.dataset.alt = JSON.stringify(alt); im.src = s; return;
      }
      im.remove();
    };
    const ok = () => { if (im.naturalWidth < 130) return next(); if (fitWhole(im)) { im.parentNode.classList.add('poster'); im.parentNode.style.setProperty('--bgimg', `url("${im.src.replace(/"/g,'%22')}")`); } im.classList.add('on'); };
    im.onload = ok; im.onerror = next;
    if (im.complete) { if (im.naturalWidth) ok(); else if (im.src) next(); }
  });
}

/* ---------- Recomendador: ¿qué juego me conviene? ---------- */
// Preguntas -> consulta a Wikidata (plataforma, género, modo, tipo) -> 5 juegos en tarjetas horizontales para comparar.
// La ruta guarda las respuestas (#rec/ps5,pc/rpg/multi/top), así los resultados se pueden compartir o recargar.
const REC_PLATS = [
  ['ps5', 'PS5', ['Q63184502']], ['ps4', 'PS4', ['Q5014725']], ['xsx', 'Xbox Series X|S', ['Q98973368']], ['xone', 'Xbox One', ['Q13361286']],
  ['sw2', 'Switch 2', ['Q122761124']], ['sw', 'Switch', ['Q19610114']], ['pc', 'PC', ['Q1406']], ['mob', 'Android / iOS', ['Q94', 'Q48493']]
];
const REC_GENRES = [
  ['action', ['Q270948', 'Q343568', 'Q1163960', 'Q401831', 'Q858523']],
  ['adventure', ['Q23916', 'Q343568', 'Q2628513', 'Q11590806', 'Q19643088']],
  ['rpg', ['Q744038', 'Q1422746', 'Q1529437', 'Q175173']],
  ['shooter', ['Q185029', 'Q380266', 'Q1260861', 'Q1044478']],
  ['horror', ['Q333967', 'Q604725']],
  ['platform', ['Q828322', 'Q116790414', 'Q116790461', 'Q19643088']],
  ['fighting', ['Q846224', 'Q130270628', 'Q401831']],
  ['racing', ['Q860750', 'Q2070892']],
  ['sports', ['Q868217', 'Q1478420']],
  ['strategy', ['Q472055', 'Q208189', 'Q2176159', 'Q3139142', 'Q603555', 'Q2313710']],
  ['sim', ['Q1610017', 'Q1199309', 'Q588289', 'Q1036289', 'Q1198141', 'Q25397095']],
  ['survival', ['Q21030988', 'Q25397095']],
  ['puzzle', ['Q54767']],
  ['party', ['Q7888616', 'Q584105', 'Q2632782']]
];
const REC_MODES = ['any', 'single', 'multi', 'coop'];
// La nota de la crítica no decide: no hay opción «Aclamados» (muchos juegos no tienen nota en Wikidata y quedarían fuera)
const REC_KINDS = ['any', 'new', 'classic'];
const MULTI_Q = ['Q6895044', 'Q1758804', 'Q719798', 'Q61005756', 'Q3297989'];
const recParse = h => {
  const m = h.match(/^#rec(?:\/([\w,]*)\/([\w,]*)\/(\w+)\/(\w+))?$/); if (!m) return null;
  const pick = (s, list) => (s || '').split(',').filter(k => list.some(x => x[0] === k));
  return {plats: pick(m[1], REC_PLATS), genres: pick(m[2], REC_GENRES),
    mode: REC_MODES.includes(m[3]) ? m[3] : 'any', kind: REC_KINDS.includes(m[4]) ? m[4] : 'any', done: !!m[1]};
};
function showRecView() {
  seq++;
  $('hero').hidden = true; $('rails').hidden = true; $('miniForm').hidden = false;
  const R = $('result'); R.hidden = false; scrollTo(0, 0);
  return R;
}
function recForm(p) {
  const R = showRecView(), my = seq;
  document.title = t('recTitle') + ' · Waiting for game';
  const saved = (() => { try { return JSON.parse(store.get('wfg-rec') || 'null'); } catch { return null; } })();
  const a = p.plats.length || p.genres.length ? p : (saved || {plats:[], genres:[], mode:'any', kind:'any'});
  const chip = (group, val, label, on, type) => `<label class="rchip"><input type="${type}" name="${group}" value="${val}"${on ? ' checked' : ''}><span>${esc(label)}</span></label>`;
  R.innerHTML = `<section class="rec">
    <h2>${esc(t('recTitle'))}</h2><p class="muted">${esc(t('recSub'))}</p>
    <form id="recForm" class="rform">
      <fieldset><legend><b>1</b> ${esc(t('recQPlat'))}</legend><p class="muted">${esc(t('recMany'))}</p>
        <div class="rchips">${REC_PLATS.map(([k, n]) => chip('plat', k, n, a.plats.includes(k), 'checkbox')).join('')}</div></fieldset>
      <fieldset><legend><b>2</b> ${esc(t('recQKind'))}</legend>
        <div class="rchips">${REC_KINDS.map(k => chip('kind', k, t('recK_' + k), a.kind === k, 'radio')).join('')}</div></fieldset>
      <fieldset><legend><b>3</b> ${esc(t('recQMode'))}</legend>
        <div class="rchips">${REC_MODES.map(k => chip('mode', k, t('recM_' + k), a.mode === k, 'radio')).join('')}</div></fieldset>
      <fieldset><legend><b>4</b> ${esc(t('recQGenre'))}</legend><p class="muted">${esc(t('recUpTo3'))}</p>
        <div class="rchips">${REC_GENRES.map(([k]) => chip('genre', k, t('recG_' + k), a.genres.includes(k), 'checkbox')).join('')}</div></fieldset>
      <p class="rmsg" id="recMsg" role="alert"></p>
      <div class="rbtns"><button type="submit" class="rgo">${esc(t('recGo'))}</button>
        <button type="button" class="sbtn big" data-surprise="form">🎲 ${esc(t('surprise'))}</button></div>
      <p class="muted">${esc(t('surpriseHint'))}</p>
    </form></section>`;
  const f = $('recForm');
  // Máximo 3 géneros: al marcar el cuarto se desmarca el más antiguo
  const order = [...f.querySelectorAll('input[name=genre]:checked')];
  f.addEventListener('change', e => {
    const x = e.target; if (x.name !== 'genre') return;
    if (x.checked) { order.push(x); if (order.length > 3) order.shift().checked = false; }
    else order.splice(order.indexOf(x), 1);
  });
  f.addEventListener('submit', e => {
    e.preventDefault();
    const val = n => [...f.querySelectorAll(`input[name=${n}]:checked`)].map(x => x.value);
    const plats = val('plat'), genres = val('genre');
    if (!plats.length || !genres.length) { $('recMsg').textContent = t(!plats.length ? 'recNeedPlat' : 'recNeedGenre'); return; }
    const ans = {plats, genres, mode: val('mode')[0] || 'any', kind: val('kind')[0] || 'any'};
    store.set('wfg-rec', JSON.stringify(ans));
    location.hash = `rec/${plats.join(',')}/${genres.join(',')}/${ans.mode}/${ans.kind}`;
  });
  if (my !== seq) return;
}
// Fragmentos SPARQL de modo de juego y época (los usan el recomendador y los filtros de consola/género)
const modeClause = m => ({
  single: '?g wdt:P404 wd:Q208850.',
  multi: `?g wdt:P404 ?md. VALUES ?md { ${MULTI_Q.map(q => 'wd:' + q).join(' ')} }`,
  coop: '?g wdt:P404 wd:Q1758804.'}[m] || '');
const kindClause = k => { const y = new Date().getFullYear(); return {
  new: `?g wdt:P577 ?d. FILTER(?d >= "${y - 3}-01-01T00:00:00Z"^^xsd:dateTime && ?d <= NOW())`,
  classic: `FILTER NOT EXISTS { ?g wdt:P577 ?d0 FILTER(?d0 >= "${y - 12}-01-01T00:00:00Z"^^xsd:dateTime) }`,
  top: '?g wdt:P444 [].'}[k] || ''; };
const recQuery = (p, relax) => {
  const pv = p.plats.flatMap(k => REC_PLATS.find(x => x[0] === k)[2]).map(q => 'wd:' + q).join(' ');
  const gv = [...new Set(p.genres.flatMap(k => REC_GENRES.find(x => x[0] === k)[1]))].map(q => 'wd:' + q).join(' ');
  const mode = relax >= 2 ? '' : modeClause(p.mode);
  const kind = relax >= 1 ? '' : kindClause(p.kind);
  // Ya salidos: fuera los anunciados sin fecha o con fecha futura
  return `SELECT DISTINCT ?g ?sl WHERE {
    VALUES ?p { ${pv} } ${relax >= 3 ? '' : `VALUES ?ge { ${gv} } ?g wdt:P136 ?ge.`}
    ?g wdt:P400 ?p; wdt:P31 wd:Q7889; wikibase:sitelinks ?sl.
    ${mode} ${kind}
    ?g wdt:P577 ?rel. FILTER(?rel <= NOW())
    FILTER NOT EXISTS { ?g wdt:P8646 [] }
    FILTER NOT EXISTS { ?g wdt:P31 wd:Q209163 }
  } ORDER BY DESC(?sl) LIMIT 24`;
};
// Juegos que cumplen las respuestas, ordenados por popularidad. Con varios géneros, Wikidata tarda más de 60 s en la
// consulta combinada y la corta (error 500): se lanza una consulta por género en paralelo (1–2 s cada una) y se juntan.
async function recRows(p, relax, limit = 24) {
  const sparql = q => getJSON('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(recQuery(q, relax).replace('LIMIT 24', 'LIMIT ' + limit)))
    .then(j => j.results.bindings.map(b => ({id: b.g.value.split('/').pop(), sl: +b.sl.value})));
  if (relax >= 3 || p.genres.length < 2) return sparql(p);
  const res = await Promise.allSettled(p.genres.map(g => sparql({...p, genres: [g]})));
  if (res.every(r => r.status === 'rejected')) throw res[0].reason;
  const best = new Map();
  for (const r of res) if (r.status === 'fulfilled') for (const x of r.value) best.set(x.id, Math.max(best.get(x.id) || 0, x.sl));
  return [...best].map(([id, sl]) => ({id, sl})).sort((a, b) => b.sl - a.sl).slice(0, limit);
}
// Nota de la crítica (0-100) a partir de Metacritic/OpenCritic en Wikidata
function criticScore(e) {
  const list = (e.claims?.P444 || []).filter(c => c.rank !== 'deprecated').map(c => {
    const by = c.qualifiers?.P447?.[0]?.datavalue?.value?.id, v = String(c.mainsnak?.datavalue?.value ?? '');
    // Solo notas sobre 100 (Metascore, OpenCritic): las de usuarios van sobre 10
    const m = v.match(/^([\d.,]+)\s*\/\s*100$/); if (!m || !AGG.includes(by)) return null;
    const s = parseFloat(m[1].replace(',', '.'));
    return s > 0 && s <= 100 ? s : null;
  }).filter(v => v != null);
  return list.length ? Math.round(Math.max(...list)) : null;
}
async function recResults(p) {
  const R = showRecView(), my = seq;
  document.title = t('recResTitle') + ' · Waiting for game';
  const chosen = [...p.plats.map(k => REC_PLATS.find(x => x[0] === k)[1]), ...p.genres.map(k => t('recG_' + k)),
    p.mode !== 'any' && t('recM_' + p.mode), p.kind !== 'any' && t('recK_' + p.kind)].filter(Boolean);
  const head = `<div class="rec-h"><div><h2>${esc(t('recResTitle'))}</h2>
      <p class="rsel">${chosen.map(c => `<span>${esc(c)}</span>`).join('')}</p></div>
      <a class="btn" href="#rec">${esc(t('recEdit'))}</a></div>`;
  R.innerHTML = `<section class="rec">${head}<div class="loading"><div class="spin"></div>${esc(t('recLoading'))}</div></section>`;
  try {
    // Si hay pocas coincidencias se relajan filtros: primero el tipo, luego el modo y al final el género
    let rows = [], relax = 0;
    for (; relax < 4; relax++) {
      if (relax === 1 && p.kind === 'any') continue;
      if (relax === 2 && p.mode === 'any') continue;
      rows = await recRows(p, relax);
      if (rows.length >= 5) break;
    }
    if (my !== seq) return;
    if (!rows.length) throw new Error('none');
    const d = await wd({action:'wbgetentities', ids: rows.map(r => r.id).join('|'), props:'labels|descriptions|claims|sitelinks', languages: WDL()});
    if (my !== seq) return;
    const gq = new Set(p.genres.flatMap(k => REC_GENRES.find(x => x[0] === k)[1]));
    const pq = new Set(p.plats.flatMap(k => REC_PLATS.find(x => x[0] === k)[2]));
    const maxSl = Math.max(...rows.map(r => r.sl)) || 1;
    let cands = rows.map(r => {
      const e = d.entities[r.id]; if (!e?.claims) return null;
      const score = criticScore(e), modes = ids(e, 'P404'), genres = ids(e, 'P136');
      const gm = genres.filter(q => gq.has(q)).length;
      // Popularidad (enlaces de Wikipedia) + cuántos géneros elegidos cumple; la nota solo se muestra, no ordena
      const rank = r.sl / maxSl * 100 + gm * 8;
      return {e, sl: r.sl, score, modes, genres, rank, series: ids(e, 'P179'), rel: release(e)};
    }).filter(Boolean).sort((a, b) => b.rank - a.rank);
    // Variedad: como mucho un juego por saga
    const pick = [], seen = new Set();
    for (const c of cands) { if (c.series.some(s => seen.has(s))) continue; c.series.forEach(s => seen.add(s)); pick.push(c); if (pick.length === 5) break; }
    for (const c of cands) { if (pick.length >= 5) break; if (!pick.includes(c)) pick.push(c); }
    const cards = await rCards(pick, gq, pq, my);
    if (cards == null) return;
    R.innerHTML = `<section class="rec">${head}
      ${relax > 0 ? `<p class="rnote">${esc(t('recRelaxed'))}</p>` : ''}
      <div class="rlist">${cards}</div>
      <p class="muted rsrc">${esc(t('recSrc'))}</p></section>`;
    wireRImgs(R);
    recPrices(my);
  } catch (err) {
    if (my !== seq) return;
    R.innerHTML = `<section class="rec">${head}${failBox(err, 'recNone')}</section>`;
  }
}
// Tarjetas horizontales de juego (recomendador y pantalla de género): portada, nota, plataformas, géneros, modos y precio.
// gq / pq: géneros y plataformas que se resaltan en la tarjeta.
async function rCards(pick, gq, pq, my) {
    const L = await labels(pick.flatMap(c => [...ids(c.e, 'P400'), ...c.genres, ...c.modes, ...ids(c.e, 'P178').slice(0, 2)]));
    // Carátulas de Wikipedia en inglés en una sola consulta
    const wt = {}, withWiki = pick.filter(c => c.e.sitelinks?.enwiki);
    if (withWiki.length) {
      const r = await getJSON('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({action:'query', prop:'pageimages', piprop:'thumbnail', pithumbsize:500, pilicense:'any', redirects:1, titles: withWiki.map(c => c.e.sitelinks.enwiki.title).join('|'), format:'json', origin:'*'})).catch(() => ({}));
      const alias = {}; for (const x of [...(r.query?.normalized || []), ...(r.query?.redirects || [])]) alias[x.to] = x.from;
      for (const pg of Object.values(r.query?.pages || {})) if (pg.thumbnail) { let k = pg.title; while (alias[k]) k = alias[k]; wt[k] = pg.thumbnail.source; }
    }
    if (my !== seq) return null;
    const en = q => (lbl(L[q], 'en') || lbl(L[q], 'mul') || '').toLowerCase();
    // Destacados para comparar
    const best = Math.max(...pick.map(c => c.score ?? -1));
    const newest = Math.max(...pick.map(c => c.rel ? +c.rel.date : 0));
    return pick.map((c, i) => {
      const e = c.e, steam = first(e, 'P1733'), p18 = first(e, 'P18'), logo = first(e, 'P154');
      // La tarjeta es casi cuadrada: primero la carátula de Wikipedia (vertical), luego la cabecera de Steam,
      // la imagen de Commons y, como último recurso, el logotipo del juego
      const srcs = [wt[e.sitelinks?.enwiki?.title], steam && `https://cdn.akamai.steamstatic.com/steam/apps/${encodeURIComponent(steam)}/header.jpg`, steam && 'steamcmd:' + steam,
        p18 && `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(p18)}?width=500`,
        logo && `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(logo)}?width=500#logo`].filter(Boolean);
      const img = srcs.shift() || '';
      const pm = new Map();
      for (const q of ids(e, 'P400')) { const n = short({en: en(q), es: name(L[q])}), o = pm.get(n); pm.set(n, {on: o?.on || pq.has(q), q: o?.q || q}); }
      const plats = [...pm.entries()].map(([n, v]) => [n, v.on, v.q, famOf(en(v.q) + ' ' + name(L[v.q]).toLowerCase())[1]])
        .sort((a, b) => b[1] - a[1]).slice(0, 7);
      const gens = c.genres.slice(0, 4).map(q => [name(L[q]), gq.has(q), q]).filter(g => g[0]);
      const single = c.modes.includes('Q208850'), multi = c.modes.some(q => MULTI_Q.includes(q)), coop = c.modes.includes('Q1758804');
      const dev = ids(e, 'P178').slice(0, 2).map(q => name(L[q])).filter(Boolean).join(', ');
      const tags = [c.score != null && c.score === best && t('recBest'), c.rel && +c.rel.date === newest && pick.length > 1 && t('recNewest')].filter(Boolean);
      const yn = (ok, label) => `<li class="${ok ? 'yes' : 'no'}">${ok ? '✓' : '–'} ${esc(label)}</li>`;
      const cls = c.score == null ? ' none' : c.score >= 80 ? '' : c.score >= 60 ? ' maybe' : ' bad';
      return `<article class="rcard">
        <a class="rimg" href="#game-${esc(e.id)}" aria-label="${esc(name(e))}"><div class="ph"><b>${esc(name(e))}</b></div>${img ? `<img src="${esc(img)}" data-alt="${esc(JSON.stringify(srcs))}" alt="">` : ''}<span class="rnum">${i + 1}</span></a>
        <div class="rbody">
          <div class="rtop">
            <div><h3><a href="#game-${esc(e.id)}">${esc(name(e))}</a></h3>
              <p class="muted">${[c.rel?.y, dev].filter(Boolean).map(esc).join(' · ')}</p></div>
            <div class="rscore${cls}" title="${esc(t('recScoreTip'))}">${c.score != null ? c.score : '–'}<small>${esc(t('recCritic'))}</small></div>
          </div>
          ${tags.length ? `<p class="rtags">${tags.map(x => `<span>${esc(x)}</span>`).join('')}</p>` : ''}
          ${(d => d && !(d.length < 40 && /\b(19|20)\d\d\b/.test(d)) ? `<p class="rdesc">${esc(d)}</p>` : '')(desc(e))}
          <dl class="rfacts">
            <div><dt>${esc(t('recPlats'))}</dt><dd>${plats.map(([n, on, q, f]) => `<a class="rp${on ? ' on' : ''}${f ? ' pf-' + f : ''}" href="#plat-${esc(q)}">${esc(n)}</a>`).join('')}</dd></div>
            <div><dt>${esc(t('recGenres'))}</dt><dd>${gens.map(([n, on, q]) => `<a class="rp${on ? ' on' : ''}" href="#genre-${esc(q)}">${esc(n)}</a>`).join('') || '–'}</dd></div>
            <div><dt>${esc(t('recModes'))}</dt><dd><ul class="rmodes">${yn(single, t('single'))}${yn(multi, t('multi'))}${yn(coop, t('coop'))}</ul></dd></div>
          </dl>
          <p class="rprice" data-steam="${esc(steam || '')}" data-title="${esc(lbl(e, 'en') || name(e))}"></p>
          <a class="rmore" href="#game-${esc(e.id)}">${esc(t('fullSheet'))} →</a>
        </div>
      </article>`;
    }).join('');
}
// Carátulas de las tarjetas: prueba las alternativas en orden hasta que una cargue
function wireRImgs(R) {
    R.querySelectorAll('.rimg img').forEach(im => {
      const next = async () => {
        const alt = JSON.parse(im.dataset.alt || '[]');
        while (alt.length) { let s = alt.shift(); if (s.startsWith('steamcmd:')) { s = await steamHeader(s.slice(9)); if (!s) continue; } im.dataset.alt = JSON.stringify(alt); im.src = s; return; }
        im.remove();
      };
      const ok = () => { if (im.naturalWidth < 130) return next();
        if (im.src.endsWith('#logo')) { im.parentNode.classList.add('logo'); im.classList.add('on'); return; }
        if (fitWhole(im)) { im.parentNode.classList.add('poster'); im.parentNode.style.setProperty('--bgimg', `url("${im.src.replace(/"/g, '%22')}")`); } im.classList.add('on'); };
      im.onload = ok; im.onerror = next;
      if (im.complete) { if (im.naturalWidth) ok(); else next(); }
    });
}
// Mejor precio actual en tiendas de PC (CheapShark), cuando el juego está en Steam
async function recPrices(my) {
  await Promise.all([...document.querySelectorAll('.rprice[data-steam]')].filter(x => x.dataset.steam).map(async x => {
    const r = await getJSON(CS + 'games?' + new URLSearchParams({steamAppID: x.dataset.steam})).catch(() => []);
    if (my !== seq || !r[0]) return;
    x.innerHTML = `<span class="muted">${esc(t('recPcFrom'))}</span> <a class="price-s" href="https://www.cheapshark.com/redirect?dealID=${encodeURIComponent(r[0].cheapestDealID)}" target="_blank" rel="noopener">${esc(money(+r[0].cheapest))}</a>`;
  }));
}

/* ---------- Sorpréndeme: un juego al azar ---------- */
// Sin filtros: grupo de juegos conocidos (con artículo en 24+ Wikipedias), guardado una semana.
// Desde el cuestionario: al azar entre los que cumplen lo que ya se marcó.
let surpriseId = '', surpriseP = null, poolP = null;
const weekKey = () => 'wfg-pool-' + Math.floor(Date.now() / (7 * DAY));
function surprisePool() {
  try { const c = JSON.parse(store.get(weekKey()) || 'null'); if (c?.length) return Promise.resolve(c); } catch {}
  return poolP ||= getJSON('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(
    'SELECT ?g WHERE { ?g wdt:P31 wd:Q7889; wikibase:sitelinks ?sl. FILTER(?sl >= 24) } LIMIT 3000')).then(j => {
    const list = [...new Set(j.results.bindings.map(b => b.g.value.split('/').pop()))];
    try { Object.keys(localStorage).filter(k => k.startsWith('wfg-pool-')).forEach(k => localStorage.removeItem(k)); } catch {}
    store.set(weekKey(), JSON.stringify(list));
    return list;
  }).catch(e => { poolP = null; throw e; });
}
async function surprise(p, btn) {
  const label = btn?.innerHTML;
  if (btn) { btn.disabled = true; btn.textContent = t('surprising'); }
  try {
    let list;
    if (p && (p.plats.length || p.genres.length)) {
      const q = {plats: p.plats.length ? p.plats : REC_PLATS.map(x => x[0]), genres: p.genres, mode: p.mode, kind: p.kind};
      for (let relax = q.genres.length ? 0 : 3; relax < 4 && !(list?.length >= 3); relax++) {
        list = (await recRows(q, relax, 80)).map(r => r.id);
      }
    } else list = await surprisePool();
    if (!list?.length) throw new Error('none');
    // No repetir los últimos 15 que salieron
    const recent = (() => { try { return JSON.parse(store.get('wfg-recent') || '[]'); } catch { return []; } })();
    const fresh = list.filter(id => !recent.includes(id));
    const bag = (fresh.length ? fresh : list).slice();
    let id = '';
    // Se descartan expansiones y juegos que aún no salen
    for (let i = 0; i < 6 && bag.length; i++) {
      const cand = bag.splice(Math.floor(Math.random() * bag.length), 1)[0];
      const d = await wd({action:'wbgetentities', ids: cand, props:'claims'}).catch(() => null);
      const e = d?.entities?.[cand]; if (!e?.claims) continue;
      const rel = release(e);
      if (ids(e, 'P8646').length || ids(e, 'P31').includes('Q209163') || !rel || rel.date > new Date()) continue;
      id = cand; break;
    }
    if (!id) throw new Error('none');
    store.set('wfg-recent', JSON.stringify([id, ...recent].slice(0, 15)));
    surpriseId = id; surpriseP = p || null;
    location.hash = 'game-' + id;
  } catch {
    if (btn) { btn.textContent = t('surpriseErr'); setTimeout(() => { btn.innerHTML = label; btn.disabled = false; }, 2500); }
    return;
  }
  if (btn) { btn.innerHTML = label; btn.disabled = false; }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-surprise]'); if (!b) return;
  e.preventDefault();
  const f = $('recForm');
  if (b.dataset.surprise === 'form' && f) {
    const val = n => [...f.querySelectorAll(`input[name=${n}]:checked`)].map(x => x.value);
    return surprise({plats: val('plat'), genres: val('genre'), mode: val('mode')[0] || 'any', kind: val('kind')[0] || 'any'}, b);
  }
  surprise(b.dataset.surprise === 'again' ? surpriseP : null, b);
});

/* ---------- Explorar por género (#genre-Q…) o por consola (#plat-Q…): 10 juegos al azar entre los más conocidos ---------- */
// Consolas de la portada (familia → clase de color de los chips)
const EXPLORE_PLATS = [
  ['ps', [['Q63184502','PS5'], ['Q5014725','PS4'], ['Q10683','PS3'], ['Q10680','PS2'], ['Q10677','PlayStation'], ['Q170325','PSP'], ['Q188808','PS Vita']]],
  ['xb', [['Q98973368','Xbox Series X|S'], ['Q13361286','Xbox One'], ['Q48263','Xbox 360'], ['Q132020','Xbox']]],
  ['nin', [['Q122761124','Switch 2'], ['Q19610114','Switch'], ['Q56942','Wii U'], ['Q8079','Wii'], ['Q203597','3DS'], ['Q170323','DS'],
    ['Q182172','GameCube'], ['Q184839','Nintendo 64'], ['Q183259','Super Nintendo'], ['Q172742','NES'], ['Q188642','Game Boy Advance'], ['Q186437','Game Boy']]],
  ['pc', [['Q1406','PC (Windows)'], ['Q14116','Mac'], ['Q388','Linux']]],
  ['mob', [['Q94','Android'], ['Q48493','iOS']]]
];
const famCls = q => (EXPLORE_PLATS.find(([, list]) => list.some(x => x[0] === q)) || [''])[0];
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
// Filtros de la pantalla de consola/género. Van en la dirección (#plat-Q…/g=rpg&k=new…) para poder compartirla;
// cada valor se valida contra una lista cerrada y el texto se limita a 100 caracteres.
const XF_KINDS = ['any', 'new', 'classic'], XF_MODES = ['any', 'single', 'multi', 'coop'], XF_ORDER = ['rand', 'pop', 'score', 'new'];
function xfParse(str) {
  const u = new URLSearchParams(str || ''), one = (k, list) => list.includes(u.get(k)) ? u.get(k) : list[0];
  return {
    g: REC_GENRES.some(x => x[0] === u.get('g')) ? u.get('g') : '',
    p: REC_PLATS.some(x => x[0] === u.get('p')) ? u.get('p') : '',
    k: one('k', XF_KINDS), m: one('m', XF_MODES), o: one('o', XF_ORDER),
    s: (u.get('s') || '').replace(/\s+/g, ' ').trim().slice(0, 100)
  };
}
function xfHash(kind, q, f) {
  const u = new URLSearchParams();
  if (kind === 'plat' && f.g) u.set('g', f.g);
  if (kind === 'genre' && f.p) u.set('p', f.p);
  if (f.k !== 'any') u.set('k', f.k);
  if (f.m !== 'any') u.set('m', f.m);
  if (f.o !== 'rand') u.set('o', f.o);
  if (f.s) u.set('s', f.s);
  const qs = u.toString();
  return `#${kind}-${q}${qs ? '/' + qs : ''}`;
}
// Cambiar un filtro reemplaza la dirección (así «Volver» sigue llevando a la pantalla anterior) y vuelve a buscar
function xfApply(form) {
  const fd = new FormData(form), [kind, q] = form.dataset.xf.split('-');
  const f = xfParse(new URLSearchParams([...fd].map(([k, v]) => [k, String(v)])).toString());
  history.replaceState(null, '', xfHash(kind, q, f));
  route();
}
document.addEventListener('submit', e => { const f = e.target.closest('form[data-xf]'); if (!f) return; e.preventDefault(); xfApply(f); });
document.addEventListener('change', e => { const f = e.target.closest('form[data-xf]'); if (f && e.target.tagName === 'SELECT') xfApply(f); });
document.addEventListener('input', e => {
  const f = e.target.closest('form[data-xf]'); if (!f || e.target.name !== 's') return;
  const sel = f.querySelector('select[required]');
  f.querySelectorAll('[data-dep]').forEach(x => { x.disabled = !(sel?.value || e.target.value.trim()); });
});

async function exploreResults(kind, q, fstr) {
  const R = showRecView(), my = seq, f = xfParse(fstr);
  // Para filtrar hace falta el género (o la consola, en una pantalla de género) o un título: con todo en «Cualquiera»
  // sería lo mismo que los 10 al azar. Sin eso, el resto de filtros se ignora.
  const need = kind === 'plat' ? 'g' : 'p', ready = !!(f[need] || f.s);
  if (!ready) Object.assign(f, {k: 'any', m: 'any', o: 'rand'});
  const filtered = !!(f.g || f.p || f.k !== 'any' || f.m !== 'any' || f.s);
  const L0 = await labels([q]).catch(() => ({}));
  if (my !== seq) return;
  const known = EXPLORE_PLATS.flatMap(x => x[1]).find(x => x[0] === q);
  const title = kind === 'genre' ? shortGenre(name(L0[q]) || q) : (known?.[1] || name(L0[q]) || q);
  document.title = `${title} · Waiting for game`;
  const opt = (list, cur) => list.map(([v, txt]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(txt)}</option>`).join('');
  // 2º selector: en una consola se elige el género; en un género, la consola
  // Obligatorio: sin opción «Todos»; mientras no se elija, se resalta y los demás selectores quedan desactivados
  const pickTxt = t(kind === 'plat' ? 'xfPickGenre' : 'xfPickPlat');
  const ph = f[need] ? '' : `<option value="" selected disabled>${esc(pickTxt)}</option>`;
  const second = kind === 'plat'
    ? `<label class="${f.g ? '' : 'xf-need'}"><span>${esc(t('xfGenre'))} *</span><select name="g" required>${ph}${opt(REC_GENRES.map(([k]) => [k, t('recG_' + k)]), f.g)}</select></label>`
    : `<label class="${f.p ? '' : 'xf-need'}"><span>${esc(t('xfPlat'))} *</span><select name="p" required>${ph}${opt(REC_PLATS.map(([k, n]) => [k, n]), f.p)}</select></label>`;
  const dis = ready ? '' : ' disabled';
  const form = `<form class="xf" data-xf="${esc(kind + '-' + q)}" role="search" novalidate>
      <label class="xf-s"><span>${esc(t('xfSearch', title))}</span><span class="xf-in"><input type="search" name="s" maxlength="100" autocomplete="off" value="${esc(f.s)}" placeholder="${esc(t('xfPh'))}"><button type="submit" class="btn">${esc(t('xfGo'))}</button></span></label>
      ${second}
      <label><span>${esc(t('xfKind'))}</span><select name="k" data-dep${dis}>${opt(XF_KINDS.map(k => [k, t('recK_' + k)]), f.k)}</select></label>
      <label><span>${esc(t('xfMode'))}</span><select name="m" data-dep${dis}>${opt(XF_MODES.map(k => [k, t('recM_' + k)]), f.m)}</select></label>
      <label><span>${esc(t('xfOrder'))}</span><select name="o" data-dep${dis}>${opt(XF_ORDER.map(k => [k, t('xfO_' + k)]), f.o)}</select></label>
      ${ready ? '' : `<p class="xf-hint">${esc(t('xfHint', pickTxt))}</p>`}
      ${filtered ? `<a class="xf-clear" href="#${esc(kind + '-' + q)}">${esc(t('xfClear'))}</a>` : ''}
    </form>`;
  const head = (sub, btn) => `<div class="rec-h"><div><p class="g-kicker ${kind === 'plat' ? 'k-' + famCls(q) : ''}">${esc(t(kind === 'genre' ? 'genresLbl' : 'platLbl'))}</p><h2>${esc(title)}</h2>
      <p class="muted">${esc(sub)}</p></div>
      <div class="rec-btns"><button type="button" class="btn" data-shuffle hidden>${btn}</button>
      <button type="button" class="btn" data-back>${esc(t('genreBack'))}</button></div></div>${form}`;
  R.innerHTML = `<section class="rec">${head(t('exploreSub'), '')}<div class="loading"><div class="spin"></div>${esc(t('recLoading'))}</div></section>`;
  const prop = kind === 'genre' ? 'P136' : 'P400';
  const gq = f.g ? REC_GENRES.find(x => x[0] === f.g)[1] : [], pq = f.p ? REC_PLATS.find(x => x[0] === f.p)[2] : [];
  try {
    let rows;
    if (f.s) {
      // Búsqueda por título dentro de esta consola/género: el buscador de Wikidata con filtros por propiedad (haswbstatement)
      const or = (pr, list) => list.length ? ` haswbstatement:${list.map(x => `${pr}=${x}`).join('|')}` : '';
      const mq = f.m === 'single' ? ['Q208850'] : f.m === 'coop' ? ['Q1758804'] : f.m === 'multi' ? MULTI_Q : [];
      const r = await wd({action:'query', list:'search', srnamespace:0, srlimit:50,
        srsearch: `${f.s} haswbstatement:P31=Q7889 haswbstatement:${prop}=${q}${or('P136', gq)}${or('P400', pq)}${or('P404', mq)}`});
      rows = (r.query?.search || []).map(x => ({id: x.title})).filter(x => /^Q\d+$/.test(x.id));
    } else {
      // Juegos base ya lanzados; los 60 más conocidos (enlaces de Wikipedia) o, con «Más recientes», los últimos en salir
      const j = await getJSON('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(`SELECT DISTINCT ?g ?sl WHERE {
        ?g wdt:${prop} wd:${q}; wdt:P31 wd:Q7889; wikibase:sitelinks ?sl.
        ${gq.length ? `VALUES ?ge { ${gq.map(x => 'wd:' + x).join(' ')} } ?g wdt:P136 ?ge.` : ''}
        ${pq.length ? `VALUES ?pp { ${pq.map(x => 'wd:' + x).join(' ')} } ?g wdt:P400 ?pp.` : ''}
        ${modeClause(f.m)} ${kindClause(f.k)}
        ?g wdt:P577 ?rel. FILTER(?rel <= NOW())
        ${f.o === 'new' ? 'FILTER(?sl >= 5)' : ''}
        FILTER NOT EXISTS { ?g wdt:P8646 [] }
        FILTER NOT EXISTS { ?g wdt:P31 wd:Q209163 }
      } ORDER BY ${f.o === 'new' ? 'DESC(?rel)' : 'DESC(?sl)'} LIMIT ${f.o === 'new' ? 120 : 60}`));
      rows = [...new Map(j.results.bindings.map(b => [b.g.value.split('/').pop(), 1])).keys()].slice(0, 60).map(id => ({id}));
    }
    if (my !== seq) return;
    if (!rows.length) throw new Error('none');
    const ents = {};
    for (let i = 0; i < rows.length; i += 50) // wbgetentities acepta 50 por consulta
      Object.assign(ents, (await wd({action:'wbgetentities', ids: rows.slice(i, i + 50).map(r => r.id).join('|'), props:'labels|descriptions|claims|sitelinks', languages: WDL()})).entities);
    if (my !== seq) return;
    const y = new Date().getFullYear();
    let pool = rows.map(r => {
      const e = ents[r.id]; if (!e?.claims) return null;
      return {e, sl: Object.keys(e.sitelinks || {}).length, score: criticScore(e), modes: ids(e, 'P404'), genres: ids(e, 'P136'), series: ids(e, 'P179'), rel: release(e)};
    }).filter(Boolean);
    if (f.s) // en la búsqueda por texto la época y los DLC se filtran aquí
      pool = pool.filter(c => !ids(c.e, 'P8646').length && !ids(c.e, 'P31').includes('Q209163') && (
        f.k === 'new' ? c.rel && c.rel.date.getFullYear() >= y - 3 && c.rel.date <= new Date()
        : f.k === 'classic' ? c.rel && c.rel.date.getFullYear() < y - 12
        : true));
    if (!pool.length) throw new Error('none');
    const sorted = {pop: (a, b) => b.sl - a.sl, score: (a, b) => (b.score ?? -1) - (a.score ?? -1) || b.sl - a.sl,
      new: (a, b) => (b.rel ? +b.rel.date : 0) - (a.rel ? +a.rel.date : 0)}[f.o];
    if (sorted) pool.sort(sorted);
    else if (f.s) pool.sort((a, b) => b.sl - a.sl); // texto + «al azar»: primero lo más conocido
    const random = !sorted && !f.s;
    const sub = filtered ? t('xfCount', pool.length, !f.s && rows.length >= 60) : t('exploreSub');
    let shown = new Set(), page = 0;
    const draw = async () => {
      let pick;
      if (random) {
        // Al azar, sin repetir los de la tanda anterior si se puede, y como mucho un juego por saga
        const fresh = shuffle(pool.filter(c => !shown.has(c.e.id))), rest = shuffle(pool.filter(c => shown.has(c.e.id)));
        pick = []; const seen = new Set();
        for (const c of [...fresh, ...rest]) { if (c.series.some(x => seen.has(x))) continue; c.series.forEach(x => seen.add(x)); pick.push(c); if (pick.length === 10) break; }
        for (const c of [...fresh, ...rest]) { if (pick.length >= 10) break; if (!pick.includes(c)) pick.push(c); }
        shown = new Set(pick.map(c => c.e.id));
      } else {
        // En orden: de 10 en 10 («Siguientes 10» vuelve al principio al acabar)
        if (page * 10 >= pool.length) page = 0;
        pick = pool.slice(page * 10, page * 10 + 10);
      }
      const hiG = kind === 'genre' ? new Set([q]) : new Set(gq), hiP = kind === 'plat' ? new Set([q]) : new Set(pq);
      const cards = await rCards(pick, hiG, hiP, my);
      if (cards == null || my !== seq) return;
      const btn = random ? `🎲 ${esc(t('exploreAgain'))}` : `${esc(t('exploreNext'))} →`;
      R.innerHTML = `<section class="rec">${head(sub, btn)}<div class="rlist">${cards}</div><p class="muted rsrc">${esc(t('recSrc'))}</p></section>`;
      const sh = R.querySelector('[data-shuffle]'); sh.hidden = pool.length <= 10;
      sh.onclick = () => { sh.disabled = true; page++; scrollTo({top: 0, behavior: 'smooth'}); draw(); };
      wireRImgs(R);
      recPrices(my);
    };
    await draw();
  } catch (err) {
    if (my !== seq) return;
    R.innerHTML = `<section class="rec">${head(t('exploreSub'), '')}${failBox(err, filtered ? 'xfNone' : 'genreNone')}</section>`;
  }
}
// «Volver»: regresa a la ficha anterior; si se entró directo por el enlace, va a la portada
document.addEventListener('click', e => {
  if (!e.target.closest('[data-back]')) return;
  if (history.length > 1) history.back(); else location.hash = '';
});

/* ---------- Portada: paneles laterales para explorar por consola (izquierda) y por género (derecha) ---------- */
const SIDE_GENRES = [...new Set(REC_GENRES.flatMap(g => g[1]))];
function loadSidePlats() {
  const box = $('sidePlats'); if (!box) return;
  const famLbl = {ps: 'PlayStation', xb: 'Xbox', nin: 'Nintendo', pc: 'PC', mob: t('famMobile')};
  box.innerHTML = `<h3>${esc(t('sidePlats'))}</h3><p class="muted">${esc(t('sideSub'))}</p>
    ${EXPLORE_PLATS.map(([f, list]) => `<div class="side-g"><h4>${esc(famLbl[f])}</h4><div class="chips">${list.map(([q, n]) =>
      `<a class="chip ${f}" href="#plat-${q}" title="${esc(t('platSee', n))}">${esc(n)}</a>`).join('')}</div></div>`).join('')}`;
}
async function loadSideGenres() {
  const box = $('sideGenres'); if (!box) return;
  const L = await labels(SIDE_GENRES).catch(() => ({}));
  // Géneros al azar; se quitan los nombres repetidos tras acortarlos
  const seenN = new Set();
  const list = shuffle(SIDE_GENRES).map(q => [q, shortGenre(name(L[q]) || '')])
    .filter(([, n]) => n && n.length < 28 && !seenN.has(n.toLowerCase()) && seenN.add(n.toLowerCase())).slice(0, 14);
  box.innerHTML = `<h3>${esc(t('sideGenres'))}</h3><p class="muted">${esc(t('sideSub'))}</p>
    <div class="chips">${list.map(([q, n]) => `<a class="g-pill" href="#genre-${q}" title="${esc(t('genreSee', n))}">${esc(n)}</a>`).join('')}</div>
    <button type="button" class="side-more">🎲 ${esc(t('sideMore'))}</button>`;
  box.querySelector('.side-more').onclick = loadSideGenres;
}

/* ---------- Imágenes con alternativa (sin JavaScript en línea) ---------- */
// error/load no burbujean: se escuchan en fase de captura para todas las <img data-imgfix>
document.addEventListener('error', e => {
  const im = e.target; if (!(im instanceof HTMLImageElement) || !im.dataset.imgfix) return;
  const k = im.dataset.imgfix;
  if (k === 'dlc') dlcImgFail(im);
  else if (k === 'yt' && im.dataset.fb && im.src !== im.dataset.fb) im.src = im.dataset.fb;
  else if (k === 'shot') im.closest('.shot')?.remove();
}, true);
document.addEventListener('load', e => {
  const im = e.target; if (!(im instanceof HTMLImageElement) || !im.dataset.imgfix) return;
  const k = im.dataset.imgfix;
  if (k === 'dlc' && im.naturalWidth < 130) dlcImgFail(im);
  else if (k === 'yt' && im.naturalWidth < 200 && im.dataset.fb && im.src !== im.dataset.fb) im.src = im.dataset.fb;
}, true);

/* ---------- Rutas ---------- */
function route() {
  const m = location.hash.match(/^#game-(Q\d+)$/);
  if (m) return load(m[1]);
  const x = location.hash.match(/^#(genre|plat)-(Q\d+)(?:\/(.*))?$/);
  if (x) return exploreResults(x[1], x[2], x[3]);
  const rec = recParse(location.hash);
  if (rec) return rec.done && rec.plats.length && rec.genres.length ? recResults(rec) : recForm(rec);
  seq++;
  document.title = 'Waiting for game';
  $('result').hidden = true; $('result').innerHTML = '';
  $('hero').hidden = false; $('rails').hidden = false; $('miniForm').hidden = true;
  loadRails();
  loadSidePlats(); loadSideGenres();
  setTimeout(() => surprisePool().catch(() => {}), 3000);   // el grupo de "Sorpréndeme" se prepara en segundo plano
}
applyStatic();
$('home').addEventListener('click', e => { e.preventDefault(); history.pushState(null, '', location.pathname); route(); $('q').focus(); });
addEventListener('hashchange', route);
route();
}
