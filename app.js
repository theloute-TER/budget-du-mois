{
const KEY = 'budget-v1';
const NF = new Intl.NumberFormat('fr-CH', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const chf = n => NF.format(Math.round(n * 100) / 100 || 0);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const MOIS = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const mName = k => MOIS[+k.slice(5, 7) - 1] + ' ' + k.slice(0, 4);
const shiftK = (k, d) => { const dt = new Date(+k.slice(0, 4), +k.slice(5, 7) - 1 + d, 1); return dt.getFullYear() + '-' + pad(dt.getMonth() + 1); };
const dim = k => new Date(+k.slice(0, 4), +k.slice(5, 7), 0).getDate();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const KL = {fixe: 'Prélèvement', prov: 'Provision', env: 'Enveloppe', ep: 'Épargne', t13: '13e'};
const $ = s => document.querySelector(s);

let S, K = today().slice(0, 7), V = 'mois', lastCat = null, undo = null;
try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
if (!S || !S.lines) S = {ver: 'actuel', lines: structuredClone(DEFAULT_LINES), incomes: structuredClone(DEFAULT_INCOMES), months: {}};
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Impossible d’enregistrer sur cet appareil'); } };

const eff = (l, ver = S.ver) => ver === 'opt' && l.opt != null ? l.opt : l.m;
const snapshot = () => ({
  lines: S.lines.map(l => ({id: l.id, cat: l.cat, name: l.name, k: l.k, v: eff(l)})),
  incomes: S.incomes.map(i => ({id: i.id, name: i.name, v: eff(i)}))
});
function getM(k, create) {
  if (S.months[k]) return S.months[k];
  const m = {snap: snapshot(), exp: [], inc: [], paid: {}};
  if (create) S.months[k] = m;
  return m;
}

function calc(k) {
  const m = getM(k), L = m.snap.lines;
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const by = kind => sum(L.filter(l => l.k === kind), l => l.v);
  const kindOf = id => (L.find(l => l.id === id) || {k: 'env'}).k;
  const revFix = sum(m.snap.incomes, i => i.v), revPlus = sum(m.inc, i => i.a);
  const fixe = by('fixe'), prov = by('prov'), ep = by('ep'), env = by('env');
  const envExp = m.exp.filter(e => ['env'].includes(kindOf(e.c)) || e.c === 'autre');
  const provExp = m.exp.filter(e => e.c !== 'autre' && ['prov', 't13', 'fixe', 'ep'].includes(kindOf(e.c)));
  const spent = sum(envExp, e => e.a);
  const per = {}; envExp.forEach(e => per[e.c] = (per[e.c] || 0) + e.a);
  const rev = revFix + revPlus, committed = fixe + prov + ep;
  const t = today(), n = dim(k);
  const day = t.slice(0, 7) === k ? +t.slice(8) : (k < t.slice(0, 7) ? n : 0);
  // fin de mois estimée : déjà dépensé + budget des enveloppes au prorata des jours restants
  const proj = day ? rev - committed - (spent + Math.max(0, env * (n - day) / n)) : null;
  return {m, L, revFix, revPlus, rev, fixe, prov, ep, env, committed, spent, per, envExp, provExp,
    reste: rev - committed - spent, prevu: revFix - committed - env, day, n, proj,
    closed: k < t.slice(0, 7), envLines: L.filter(l => l.k === 'env')};
}

/* ---------- views ---------- */
function vMois() {
  if (!S.lines.length) return `<section class="hero"><div class="big" style="font-size:34px">Bienvenue</div><p class="lab" style="font-size:16px">L’app est vide. Importe ton fichier de budget (.json) pour retrouver tous tes postes, ou crée-les un par un dans l’onglet Budget.</p>
    <label class="btn pk" style="display:grid;place-items:center;margin-top:14px">Importer mon budget<input type="file" id="imp" accept="application/json,.json" hidden></label></section>
    <p class="note" style="margin-top:16px">Tes données restent sur ce téléphone. Rien n’est envoyé sur internet.</p>`;
  const c = calc(K);
  const pct = c.env ? Math.min(100, c.spent / c.env * 100) : 0;
  const envRows = c.envLines.map(l => envRow(l.id, l.name, c.per[l.id] || 0, l.v)).join('')
    + (c.per.autre ? envRow('autre', 'Autre / imprévu', c.per.autre, 0) : '');
  const exp = [...c.m.exp, ...c.m.inc.map(i => ({...i, rev: 1}))].sort((a, b) => b.d.localeCompare(a.d) || b.id.localeCompare(a.id));
  return `<section class="hero">
    <div class="lab">Reste à dépenser ce mois${c.closed ? ' (mois clos)' : ''}</div>
    <div class="big num ${c.reste < 0 ? 'neg' : ''}">${chf(c.reste)}</div>
    <div class="lab">Prévu au budget : <span class="num ${c.prevu < 0 ? 'neg' : ''}">${chf(c.prevu)}</span>${c.proj != null && !c.closed ? ` · fin de mois estimée : <span class="num ${c.proj < 0 ? 'neg' : ''}">${chf(c.proj)}</span>` : ''}</div>
    <div class="gauge" title="Enveloppes dépensées"><i class="${c.spent > c.env ? 'over' : ''}" style="width:${pct}%"></i>${c.day && !c.closed ? `<u style="left:${c.day / c.n * 100}%"></u>` : ''}</div>
    <div class="lab" style="margin-top:6px">Enveloppes : <span class="num">${chf(c.spent)}</span> sur <span class="num">${chf(c.env)}</span>${c.day && !c.closed ? ' · le trait blanc = où tu devrais être aujourd’hui' : ''}</div>
    <div class="row"><div><b class="num">${chf(c.rev)}</b><span>Revenus</span></div><div><b class="num">${chf(c.committed)}</b><span>Fixes + provisions + épargne</span></div><div><b class="num">${chf(c.spent)}</b><span>Dépenses saisies</span></div></div>
  </section>
  <div class="card"><h3>Enveloppes du mois</h3>${envRows || '<div class="empty">Aucune enveloppe dans le budget.</div>'}</div>
  <div class="card"><h3>Dépenses du mois</h3>${exp.length ? exp.map(txRow).join('') : '<div class="empty">Rien de saisi pour l’instant. Touche + pour ajouter une dépense.</div>'}</div>
  ${c.provExp.length ? `<div class="card"><h3>Déjà couvert (provision ou compte commun)</h3><p class="note">Ces montants sont couverts par une provision ou un virement déjà compté : ils ne réduisent pas le reste du mois.</p>${c.provExp.map(txRow).join('')}</div>` : ''}
  <div class="card"><h3>Frais fixes déduits ce mois</h3>
    <div class="tx"><div class="t">Frais fixes<small>loyer, garde, assurances, impôts…</small></div><span class="num">${chf(c.fixe)}</span></div>
    <div class="tx"><div class="t">Épargne<small>3e pilier et comptes épargne</small></div><span class="num">${chf(c.ep)}</span></div>
    <div class="tx"><div class="t">Provisions<small>frais annuels lissés : RC, service voiture, dentiste…</small></div><span class="num">${chf(c.prov)}</span></div>
    <div class="tx"><div class="t"><b>Total</b></div><b class="num">${chf(c.committed)}</b></div>
  </div>`;
}
function envRow(id, name, s, b) {
  const p = b ? s / b : (s ? 1.2 : 0);
  return `<div class="env" data-cat="${esc(id)}" role="button" tabindex="0"><span>${esc(name)}</span><span class="num">${chf(s)} <small>/ ${chf(b)}</small></span>
    <div class="bar"><i class="${p > 1 ? 'o' : p > .85 ? 'w' : ''}" style="width:${Math.min(100, p * 100)}%"></i></div></div>`;
}
function catName(id, L) { return id === 'autre' ? 'Autre / imprévu' : ((L || calc(K).L).find(l => l.id === id) || {name: 'Catégorie supprimée'}).name; }
function txRow(e) {
  const d = e.d.slice(8) + '.' + e.d.slice(5, 7);
  return `<div class="tx"><div class="t">${esc(e.l || (e.rev ? 'Revenu' : catName(e.c)))}<small>${d} · ${e.rev ? 'revenu en plus' : esc(catName(e.c))}</small></div>
    <span class="num" style="${e.rev ? 'color:var(--ok)' : ''}">${e.rev ? '+' : '−'}${chf(e.a)}</span><button data-del="${esc(e.id)}" aria-label="Supprimer">×</button></div>`;
}

function vStats() {
  const c = calc(K);
  const big = [...c.envExp].sort((a, b) => b.a - a.a)[0];
  const avg = c.day ? c.spent / c.day : 0;
  const rows = c.envLines.map(l => ({n: l.name, s: c.per[l.id] || 0, b: l.v})).concat(c.per.autre ? [{n: 'Autre / imprévu', s: c.per.autre, b: 0}] : []);
  const mx = Math.max(1, ...rows.map(r => Math.max(r.s, r.b)));
  const groups = {};
  c.L.filter(l => l.k !== 't13').forEach(l => groups[l.cat] = (groups[l.cat] || 0) + (l.k === 'env' ? Math.max(l.v, c.per[l.id] || 0) : l.v));
  const g = Object.entries(groups).sort((a, b) => b[1] - a[1]), gm = Math.max(1, ...g.map(x => x[1]));
  const hist = [];
  for (let i = 5; i >= 0; i--) { const k = shiftK(K, -i); if (S.months[k]) hist.push([k, calc(k).reste]); }
  const hm = Math.max(1, ...hist.map(h => Math.abs(h[1])));
  return `<h2>Statistiques de ${mName(K)}</h2>
  <div class="kpi">
    <div><b class="num">${chf(c.spent)}</b><span>dépensé dans les enveloppes</span></div>
    <div><b class="num">${chf(avg)}</b><span>par jour en moyenne</span></div>
    <div><b class="num ${c.proj != null && c.proj < 0 ? 'neg' : ''}">${c.proj != null ? chf(c.proj) : '–'}</b><span>${c.closed ? 'solde final' : 'fin de mois estimée'}</span></div>
    <div><b class="num">${big ? chf(big.a) : '–'}</b><span>${big ? 'plus grosse : ' + esc(big.l || catName(big.c)) : 'plus grosse dépense'}</span></div>
  </div>
  <div class="card"><h3>Dépenses cumulées</h3><p class="note">Trait plein : ce que tu as dépensé. Pointillé : le rythme qui tient le budget des enveloppes.</p><div class="fig"><svg id="cum"></svg></div></div>
  <div class="card"><h3>Par enveloppe</h3><p class="note">Le trait rose marque le budget.</p>
    ${rows.map(r => `<div class="hb"><span>${esc(r.n)}</span><div class="tr"><i style="width:${r.s / mx * 100}%;${r.s > r.b ? 'background:var(--pink);opacity:1' : ''}"></i>${r.b ? `<u style="left:${r.b / mx * 100}%"></u>` : ''}</div><span class="num">${Math.round(r.s)} / ${Math.round(r.b)}</span></div>`).join('')}</div>
  <div class="card"><h3>Où part l’argent chaque mois</h3><p class="note">Tout le budget mensuel par rubrique, en % des revenus (${chf(c.rev)}).</p>
    ${g.map(([n, v]) => `<div class="hb"><span>${esc(n)}</span><div class="tr"><i style="width:${v / gm * 100}%"></i></div><span class="num">${Math.round(v / c.rev * 100)} %</span></div>`).join('')}</div>
  ${hist.length > 1 ? `<div class="card"><h3>Solde des derniers mois</h3>${hist.map(([k, v]) => `<div class="hb"><span>${mName(k)}</span><div class="tr"><i style="width:${Math.abs(v) / hm * 100}%;${v < 0 ? 'background:var(--pink);opacity:1' : 'background:var(--ok);opacity:1'}"></i></div><span class="num">${chf(v)}</span></div>`).join('')}</div>` : ''}`;
}
let cumRO;
function drawCum() {
  const s = $('#cum'); if (!s) return;
  const c = calc(K), W = s.clientWidth, H = s.clientHeight, P = {l: 46, r: 10, t: 10, b: 24};
  const daily = Array(c.n + 1).fill(0);
  c.envExp.forEach(e => { const d = +e.d.slice(8); if (d <= c.n) daily[d] += e.a; });
  const upto = c.closed ? c.n : c.day;
  let acc = 0; const pts = [[0, 0]];
  for (let d = 1; d <= upto; d++) { acc += daily[d]; pts.push([d, acc]); }
  const ymax = Math.max(c.env, acc, 1) * 1.08;
  const x = d => P.l + d / c.n * (W - P.l - P.r), y = v => H - P.b - v / ymax * (H - P.t - P.b);
  const ticks = [0, .5, 1].map(f => Math.round(ymax * f / 100) * 100);
  s.innerHTML = ticks.map(t => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)"/><text x="${P.l - 6}" y="${y(t) + 4}" text-anchor="end" font-size="11" fill="var(--mut)">${t}</text>`).join('')
    + [1, Math.ceil(c.n / 2), c.n].map(d => `<text x="${x(d)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="var(--mut)">${d}</text>`).join('')
    + `<line x1="${x(0)}" y1="${y(0)}" x2="${x(c.n)}" y2="${y(c.env)}" stroke="var(--mut)" stroke-dasharray="5 5" stroke-width="1.5"/>`
    + (pts.length > 1 ? `<polyline fill="none" stroke="${acc > c.env * (upto / c.n) ? '#ff2e7e' : 'var(--ink)'}" stroke-width="2.5" stroke-linejoin="round" points="${pts.map(p => x(p[0]) + ',' + y(p[1])).join(' ')}"/>` : '');
}

function vBilan() {
  const c = calc(K);
  const prev = S.months[shiftK(K, -1)] ? calc(shiftK(K, -1)) : null;
  const env = c.envLines.map(l => ({id: l.id, n: l.name, b: l.v, s: c.per[l.id] || 0})).concat(c.per.autre ? [{id: 'autre', n: 'Autre / imprévu', b: 0, s: c.per.autre}] : []);
  const over = env.filter(r => r.s > r.b).sort((a, b) => (b.s - b.b) - (a.s - a.b));
  const under = env.filter(r => r.s < r.b).sort((a, b) => (b.b - b.s) - (a.b - a.s));
  const fin = c.closed || c.proj == null ? c.reste : c.proj, diff = fin - c.prevu;
  const line = (n, p, r, sign = -1) => `<tr><td>${n}</td><td class="r num">${p == null ? '' : chf(sign * p)}</td><td class="r num">${chf(sign * r)}</td></tr>`;
  const byCat = {};
  c.m.exp.forEach(e => (byCat[catName(e.c, c.L)] ||= []).push(e));
  return `<h2>Bilan de ${mName(K)} <span class="tag">${c.closed ? 'mois clos' : 'provisoire, jour ' + c.day + '/' + c.n}</span></h2>
  <div class="card">
    <p style="margin:0 0 6px;font-size:17px">${c.closed ? 'Tu as fini' : 'Si tu tiens tes enveloppes jusqu’à la fin du mois, tu finis'} à <b class="num ${fin < 0 ? 'neg' : ''}">${chf(fin)}</b>, soit <b class="num ${diff < 0 ? 'neg' : ''}">${diff >= 0 ? '+' : ''}${chf(diff)}</b> par rapport au budget prévu (${chf(c.prevu)}).</p>
    ${!c.closed && c.spent < c.env ? `<p class="note">Il reste ${chf(c.env - c.spent)} dans les enveloppes. Chaque franc pas dépensé améliore le solde final.</p>` : ''}
    <table><thead><tr><th></th><th class="r">Prévu</th><th class="r">Réel</th></tr></thead><tbody>
      ${line('Revenus fixes', c.revFix, c.revFix, 1)}${line('Revenus en plus', 0, c.revPlus, 1)}
      ${line('Prélèvements fixes', c.fixe, c.fixe)}${line('Provisions mises de côté', c.prov, c.prov)}${line('Épargne', c.ep, c.ep)}
      ${line('Dépenses variables', c.env, c.spent)}
      <tr><th>Solde</th><th class="r num ${c.prevu < 0 ? 'neg' : ''}">${chf(c.prevu)}</th><th class="r num ${c.reste < 0 ? 'neg' : ''}">${chf(c.reste)}</th></tr>
    </tbody></table></div>
  ${over.length ? `<div class="card"><h3>Ce qui a dépassé</h3>${over.map(r => `<div class="tx"><div class="t">${esc(r.n)}<small>${chf(r.s)} dépensés pour ${chf(r.b)} prévus</small></div><span class="num neg">+${chf(r.s - r.b)}</span></div>`).join('')}</div>` : ''}
  ${under.length ? `<div class="card"><h3>${c.closed ? 'Économisé' : 'Encore disponible'}</h3>${under.slice(0, 6).map(r => `<div class="tx"><div class="t">${esc(r.n)}<small>${chf(r.s)} sur ${chf(r.b)}</small></div><span class="num" style="color:var(--ok)">${chf(r.b - r.s)}</span></div>`).join('')}</div>` : ''}
  <div class="card"><h3>Enveloppes en détail</h3><table class="stack"><thead><tr><th>Enveloppe</th><th class="r">Prévu</th><th class="r">Réel</th><th class="r">Écart</th></tr></thead><tbody>
    ${env.map(r => `<tr><td>${esc(r.n)}</td><td class="r num">${chf(r.b)}</td><td class="r num">${chf(r.s)}</td><td class="r num ${r.s > r.b ? 'neg' : ''}">${chf(r.b - r.s)}</td></tr>`).join('')}</tbody></table></div>
  ${c.provExp.length ? `<div class="card"><h3>Déjà couvert (provision ou compte commun)</h3>${c.provExp.map(txRow).join('')}<p class="note">Total : ${chf(c.provExp.reduce((s, e) => s + e.a, 0))}. Provisions mises de côté ce mois : ${chf(c.prov)}.</p></div>` : ''}
  ${prev ? `<div class="card"><h3>Par rapport à ${mName(shiftK(K, -1))}</h3><table><tbody>
      <tr><td>Solde</td><td class="r num">${chf(prev.reste)}</td><td class="r num">${chf(c.reste)}</td><td class="r num ${c.reste < prev.reste ? 'neg' : ''}">${c.reste >= prev.reste ? '+' : ''}${chf(c.reste - prev.reste)}</td></tr>
      <tr><td>Dépenses variables</td><td class="r num">${chf(prev.spent)}</td><td class="r num">${chf(c.spent)}</td><td class="r num ${c.spent > prev.spent ? 'neg' : ''}">${c.spent >= prev.spent ? '+' : ''}${chf(c.spent - prev.spent)}</td></tr></tbody></table></div>` : ''}
  <div class="card"><details><summary>Toutes les dépenses (${c.m.exp.length})</summary>
    ${Object.entries(byCat).map(([n, a]) => `<h3 style="margin-top:12px">${esc(n)} · <span class="num">${chf(a.reduce((s, e) => s + e.a, 0))}</span></h3>${a.sort((x, y) => x.d.localeCompare(y.d)).map(txRow).join('')}`).join('') || '<div class="empty">Aucune dépense.</div>'}
  </details></div>
  <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn" id="copyB">Copier le bilan</button><button class="btn gh" id="resnap">Recalculer avec le budget actuel</button></div>
  <p class="note">« Recalculer » remplace les montants prévus de ce mois par ceux de l’onglet Budget. Les dépenses saisies restent.</p>`;
}
function bilanText() {
  const c = calc(K);
  const env = c.envLines.map(l => `- ${l.name} : ${chf(c.per[l.id] || 0)} / ${chf(l.v)}`).join('\n');
  return `Bilan ${mName(K)}${c.closed ? '' : ' (provisoire)'}\nRevenus : ${chf(c.rev)}\nPrélèvements fixes : ${chf(c.fixe)}\nProvisions : ${chf(c.prov)}\nÉpargne : ${chf(c.ep)}\nDépenses variables : ${chf(c.spent)} (prévu ${chf(c.env)})\nSolde : ${chf(c.reste)} (prévu ${chf(c.prevu)})\n\nEnveloppes\n${env}${c.per.autre ? `\n- Autre / imprévu : ${chf(c.per.autre)}` : ''}`;
}

function totals(ver) {
  const rev = S.incomes.reduce((s, i) => s + eff(i, ver), 0);
  const dep = S.lines.filter(l => l.k !== 't13').reduce((s, l) => s + eff(l, ver), 0);
  return {rev, dep, diff: rev - dep};
}
function vBudget() {
  const a = totals('actuel'), o = totals('opt');
  const cats = [...new Set([...S.lines.map(l => l.cat), 'Foyer', 'Voiture', 'Enfants', 'Santé', 'Mobilité', 'Loisirs', 'Épargne', 'Autres'])];
  const opt = S.ver === 'opt';
  const row = (l, isInc) => `<div class="bl"><div>${esc(l.name)} ${isInc ? '' : `<select class="tag" data-kind="${esc(l.id)}" aria-label="Type de poste">${Object.entries(KL).map(([k, v]) => `<option value="${k}"${k === l.k ? ' selected' : ''}>${v}</option>`).join('')}</select>`}${!isInc && l.k === 't13' ? '<small>montant annuel</small>' : ''}${opt && l.opt != null ? `<small>actuel : ${chf(l.m)}</small>` : ''}</div>
    <div style="display:flex;gap:4px;align-items:center"><input inputmode="decimal" data-edit="${esc(l.id)}" data-inc="${isInc ? 1 : ''}" value="${eff(l).toFixed(2)}" aria-label="${esc(l.name)}">${String(l.id).startsWith('c') ? `<button class="btn gh" style="min-height:40px;padding:0 10px" data-rm="${esc(l.id)}" aria-label="Supprimer le poste">×</button>` : ''}</div>
    ${opt && l.why ? `<div class="why">${esc(l.why)}</div>` : ''}</div>`;
  return `<h2>Budget mensuel</h2>
  <div class="seg" id="ver"><button data-ver="actuel" aria-pressed="${!opt}">Actuel</button><button data-ver="opt" aria-pressed="${opt}">Optimisé</button></div>
  <div class="card"><table><thead><tr><th></th><th class="r">Actuel</th><th class="r">Optimisé</th></tr></thead><tbody>
    <tr><td>Revenus / mois</td><td class="r num">${chf(a.rev)}</td><td class="r num">${chf(o.rev)}</td></tr>
    <tr><td>Dépenses / mois</td><td class="r num">${chf(a.dep)}</td><td class="r num">${chf(o.dep)}</td></tr>
    <tr><th>Différence</th><th class="r num ${a.diff < 0 ? 'neg' : ''}">${chf(a.diff)}</th><th class="r num ${o.diff < 0 ? 'neg' : ''}">${chf(o.diff)}</th></tr></tbody></table>
    <p class="note">La version optimisée gagne <b>${chf(o.diff - a.diff)}</b> par mois. ${opt ? 'Les lignes modifiées sont expliquées en rose.' : 'Passe sur « Optimisé » pour voir chaque changement expliqué.'} Le mois en cours utilise la version choisie ici.</p>
    <button class="btn pk" id="apply" style="width:100%">Appliquer à ${mName(K)}</button></div>
  ${S.note ? `<div class="card"><h3>Ce qui reste à trancher</h3><p class="note" style="color:var(--ink)">${esc(S.note)}</p></div>` : ''}
  <h2>Revenus</h2><div class="card">${S.incomes.map(i => row(i, true)).join('')}</div>
  ${cats.map(cat => { const ls = S.lines.filter(l => l.cat === cat && l.k !== 't13'); return ls.length ? `<h2>${esc(cat)} <span class="note num">${chf(ls.reduce((s, l) => s + eff(l), 0))}</span></h2><div class="card">${ls.map(l => row(l)).join('')}</div>` : ''; }).join('')}
  <h2>Payé avec le 13e</h2><div class="card">${S.lines.filter(l => l.k === 't13').map(l => row(l)).join('')}<p class="note">Total : ${chf(S.lines.filter(l => l.k === 't13').reduce((s, l) => s + eff(l), 0))}.</p></div>
  <h2>Ajouter un poste</h2><div class="card" style="display:grid;gap:8px">
    <input class="in" id="nName" placeholder="Nom du poste"><select class="in" id="nCat">${cats.map(c => `<option>${esc(c)}</option>`).join('')}</select>
    <select class="in" id="nK">${Object.entries(KL).map(([k, v]) => `<option value="${k}">${v}${k === 'env' ? ' (dépenses variables)' : ''}</option>`).join('')}</select>
    <input class="in" id="nAmt" inputmode="decimal" placeholder="Montant par mois (par an si 13e)"><button class="btn" id="nAdd">Ajouter</button></div>
  <h2>Sauvegarde</h2><div class="card" style="display:grid;gap:8px">
    <p class="note" style="margin:0">Les données restent sur ce téléphone. Exporte une sauvegarde de temps en temps (iCloud Drive par exemple).</p>
    <button class="btn" id="exp">Exporter une sauvegarde</button><label class="btn gh" style="display:grid;place-items:center">Importer une sauvegarde<input type="file" id="imp" accept="application/json,.json" hidden></label>
    <button class="btn gh" id="reset">Tout réinitialiser…</button></div>`;
}

/* ---------- render & events ---------- */
const TITLES = {mois: 'Mon mois', stats: 'Statistiques', bilan: 'Bilan', budget: 'Budget'};
function render() {
  $('#mlab').textContent = mName(K);
  $('#ttl').textContent = TITLES[V];
  $('#view').innerHTML = {mois: vMois, stats: vStats, bilan: vBilan, budget: vBudget}[V]();
  document.querySelectorAll('#nav [data-v]').forEach(b => b.setAttribute('aria-current', b.dataset.v === V ? 'page' : 'false'));
  if (cumRO) cumRO.disconnect();
  const s = $('#cum'); if (s) { cumRO = new ResizeObserver(drawCum); cumRO.observe(s); }
}
function go(v) { V = v; if (location.hash.slice(1) !== v) history.replaceState(null, '', '#' + v); render(); scrollTo(0, 0); }
function toast(msg, act) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  if (act) { const b = document.createElement('button'); b.textContent = 'Annuler'; b.onclick = () => { act(); t.remove(); }; t.append(b); }
  document.body.append(t); setTimeout(() => t.remove(), 4500);
}

/* add sheet */
let tType = 'dep', sel = null;
function openAdd(cat) {
  tType = 'dep'; sel = cat || lastCat;
  const c = calc(K);
  if (!sel || (sel !== 'autre' && !c.L.find(l => l.id === sel))) sel = c.envLines[0]?.id || 'autre';
  $('#amt').value = ''; $('#lbl').value = '';
  const t = today(); $('#dt').value = t.slice(0, 7) === K ? t : K + '-01';
  sheet(); $('#dlg').showModal(); setTimeout(() => $('#amt').focus(), 50);
}
function sheet() {
  const c = calc(K);
  document.querySelectorAll('#tsel button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === tType));
  $('#catw').hidden = tType === 'rev';
  const chip = (id, n, pv) => `<button type="button" class="${pv ? 'pv' : ''}" data-c="${esc(id)}" aria-pressed="${sel === id}">${esc(n)}</button>`;
  $('#chips').innerHTML = c.envLines.map(l => chip(l.id, l.name)).join('') + chip('autre', 'Autre / imprévu')
    + c.L.filter(l => l.k === 'prov' || l.k === 't13').map(l => chip(l.id, l.name, 1)).join('');
}
$('#tsel').onclick = e => { const b = e.target.closest('[data-t]'); if (b) { tType = b.dataset.t; sheet(); } };
$('#chips').onclick = e => { const b = e.target.closest('[data-c]'); if (b) { sel = b.dataset.c; sheet(); } };
$('#cancel').onclick = () => $('#dlg').close();
$('#frm').onsubmit = e => {
  e.preventDefault();
  const a = parseFloat($('#amt').value.replace(/[’' ]/g, '').replace(',', '.'));
  if (!(a > 0)) { $('#amt').focus(); toast('Indique un montant'); return; }
  const d = $('#dt').value || today(), m = getM(d.slice(0, 7), true);
  if (tType === 'rev') m.inc.push({id: uid(), d, a, l: $('#lbl').value.trim()});
  else { m.exp.push({id: uid(), d, a, c: sel, l: $('#lbl').value.trim()}); lastCat = sel; }
  save(); $('#dlg').close(); K = d.slice(0, 7); render(); toast('Enregistré : ' + chf(a));
};
$('#addb').onclick = () => openAdd();
$('#nav').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) go(b.dataset.v); });
$('#prev').onclick = () => { K = shiftK(K, -1); render(); };
$('#next').onclick = () => { K = shiftK(K, 1); render(); };

$('#view').addEventListener('click', e => {
  const t = e.target;
  const env = t.closest('.env'); if (env) return openAdd(env.dataset.cat);
  const del = t.closest('[data-del]');
  if (del) {
    const m = getM(K, true), id = del.dataset.del;
    for (const arr of [m.exp, m.inc]) { const i = arr.findIndex(x => x.id === id); if (i > -1) { const [x] = arr.splice(i, 1); save(); render(); toast('Supprimé', () => { arr.splice(i, 0, x); save(); render(); }); return; } }
  }
  const vb = t.closest('[data-ver]'); if (vb) { S.ver = vb.dataset.ver; save(); render(); return; }
  if (t.id === 'apply' || t.id === 'resnap') { getM(K, true).snap = snapshot(); save(); render(); toast('Budget appliqué à ' + mName(K)); return; }
  if (t.id === 'copyB') { navigator.clipboard.writeText(bilanText()).then(() => toast('Bilan copié'), () => toast('Copie refusée par le navigateur')); return; }
  const rm = t.closest('[data-rm]'); if (rm) { S.lines = S.lines.filter(l => l.id !== rm.dataset.rm); save(); render(); return; }
  if (t.id === 'nAdd') {
    const n = $('#nName').value.trim(), a = parseFloat($('#nAmt').value.replace(',', '.'));
    if (!n || !(a >= 0)) { toast('Nom et montant requis'); return; }
    S.lines.push({id: 'c' + uid(), cat: $('#nCat').value, name: n, m: a, k: $('#nK').value}); save(); render(); toast('Poste ajouté'); return;
  }
  if (t.id === 'exp') {
    const b = new Blob([JSON.stringify(S, null, 1)], {type: 'application/json'}), a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = 'budget-' + today() + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); return;
  }
  if (t.id === 'reset') {
    if (t.dataset.sure) { localStorage.removeItem(KEY); location.reload(); }
    else { t.dataset.sure = 1; t.textContent = 'Toucher encore pour tout effacer'; t.classList.add('pk'); setTimeout(() => render(), 4000); }
  }
});
$('#view').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest('.env')) openAdd(e.target.closest('.env').dataset.cat); });
$('#view').addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.paid) { const m = getM(K, true); m.paid[t.dataset.paid] = t.checked; save(); render(); return; }
  if (t.dataset.kind) {
    const o = S.lines.find(x => x.id === t.dataset.kind); o.k = t.value;
    const now = today().slice(0, 7);
    for (const [k, m] of Object.entries(S.months)) if (k >= now) m.snap.lines.forEach(l => { if (l.id === o.id) l.k = o.k; });
    save(); render(); toast(o.name + ' : ' + KL[o.k]); return;
  }
  if (t.dataset.edit) {
    const v = parseFloat(t.value.replace(/[’' ]/g, '').replace(',', '.')); if (!(v >= 0)) { render(); return; }
    const o = (t.dataset.inc ? S.incomes : S.lines).find(x => x.id === t.dataset.edit);
    if (S.ver === 'opt' && o.opt != null) o.opt = v; else if (S.ver === 'opt' && v !== o.m) o.opt = v; else o.m = v;
    save(); render(); return;
  }
  if (t.id === 'imp' && t.files[0]) {
    t.files[0].text().then(txt => { const d = JSON.parse(txt); if (!d.lines || !d.months) throw 0; S = d; save(); render(); toast('Sauvegarde importée'); }).catch(() => toast('Fichier non reconnu'));
  }
});

const h = location.hash.slice(1); if (TITLES[h]) V = h;
addEventListener('hashchange', () => { const x = location.hash.slice(1); if (TITLES[x] && x !== V) { V = x; render(); } });
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
