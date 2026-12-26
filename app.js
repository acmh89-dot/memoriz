{
const app = document.getElementById('app');
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLORS = ['#ff6b57', '#5aa9ff', '#ffc62e', '#5fcf8a', '#c79bff', '#ff9ac4'];
const MAX_BYTES = 240000; // a stored binder may not pass 256 KiB
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-'); };
const pl = (n, one, many) => n + ' ' + (n > 1 ? many : one);

// A binder: {name, color, created, cards:[{a,b}], known:"0101…", last:"2026-12-26", flip:false}
let binders = {}, S = { v: 'home' }, loaded = false, notice = '', coll = null;
// flip: column 2 is shown and column 1 is the one to find.
const col = (b, i) => (b.cols && b.cols[i] || '').trim() || 'Colonne ' + (i + 1);
const left = b => [...b.known].filter(k => k !== '1').length;

/* ---------- storage: one write at a time per binder ---------- */
const pending = {}, busy = {};
function save(id, patch) {
  binders[id] = { ...binders[id], ...patch };
  if (!coll) {
    try { localStorage.setItem('classeurs', JSON.stringify(binders)); }
    catch { notice = "La progression n'a pas pu être enregistrée sur cet appareil."; }
    return;
  }
  pending[id] = { ...pending[id], ...patch };
  flush(id);
}
async function flush(id) {
  if (busy[id] || !pending[id]) return;
  busy[id] = true;
  const patch = pending[id]; delete pending[id];
  try {
    if (patch.created) await coll.doc(id).set(patch); else await coll.doc(id).update(patch);
    if (!Object.keys(pending).length && notice.startsWith('Non enregistré')) { notice = ''; showNotice(); }
  } catch (e) {
    pending[id] = { ...patch, ...pending[id] };
    busy[id] = false;
    notice = 'Non enregistré pour le moment. Gardez cette page ouverte, nouvel essai dans quelques secondes.';
    showNotice();
    setTimeout(() => flush(id), 5000);
    return;
  }
  busy[id] = false;
  flush(id);
}
function remove(id) {
  delete binders[id]; delete pending[id];
  if (coll) coll.doc(id).delete().catch(() => { notice = "Le classeur n'a pas pu être supprimé. Rechargez la page et réessayez."; showNotice(); });
  else try { localStorage.setItem('classeurs', JSON.stringify(binders)); } catch {}
}
function local(why) {
  try { binders = JSON.parse(localStorage.getItem('classeurs')) || {}; } catch { binders = {}; }
  notice = why; loaded = true; render();
}
async function open() {
  const LOCAL = "Enregistrement sur cet appareil seulement : vos classeurs ne seront pas visibles ailleurs.";
  if (!window.claude?.use) return local(LOCAL);
  const slow = setTimeout(() => { if (!loaded) app.innerHTML = '<p class="soft">Vos classeurs mettent du temps à arriver. Vérifiez la connexion, la page continue d\'essayer.</p>'; }, 10000);
  const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
  const uid = db && user ? await user.id() : null;
  if (!uid) { clearTimeout(slow); return local(LOCAL); }
  coll = db.collection('data/users/' + uid);
  coll.onSnapshot(snap => {
    if (snap.empty && snap.metadata.fromCache && !loaded) return;
    clearTimeout(slow);
    const next = {};
    for (const d of snap.docs) { const x = d.data(); if (Array.isArray(x.cards)) next[d.id] = { ...x, ...pending[d.id] }; }
    for (const id in binders) if ((busy[id] || pending[id]) ) next[id] = binders[id];
    binders = next;
    const first = !loaded; loaded = true;
    if (first || S.v === 'home' || S.v === 'binder') render();
  }, () => {
    clearTimeout(slow);
    notice = "La connexion à vos classeurs est perdue. Rechargez la page avant de continuer.";
    if (loaded) showNotice(); else { loaded = true; render(); }
  });
}
function showNotice() {
  let n = $('notice');
  if (!notice) return n?.remove();
  if (!n) { n = document.createElement('p'); n.id = 'notice'; n.className = 'note'; n.setAttribute('role', 'status'); app.prepend(n); }
  n.textContent = notice;
}
function ask(text, yes, fn) {
  $('dlgt').textContent = text; $('dlgy').textContent = yes;
  $('dlgy').onclick = () => { $('dlg').close(); fn(); };
  $('dlgn').onclick = () => $('dlg').close();
  $('dlg').showModal();
}
const go = s => { S = s; render(); scrollTo(0, 0); };

/* ---------- views ---------- */
function render() {
  if (S.id && !binders[S.id]) S = { v: 'home' };
  app.className = S.v === 'review' ? 'rev' : '';
  ({ home, binder, edit, review, done })[S.v]();
  showNotice();
}

function home() {
  const list = Object.entries(binders).sort((p, q) => p[1].created - q[1].created);
  app.innerHTML = `<div class="top"><h1>Memoriz</h1></div>
  ${list.length ? '' : '<p style="margin-bottom:20px">Ajoutez un premier classeur avec le bouton +. Chaque ligne de votre PDF ou fichier Word deviendra une fiche.</p>'}
  <ul class="shelf">${list.map(([id, b]) => {
    const n = b.cards.length, l = left(b);
    return `<li><button data-id="${esc(id)}" style="--c:${COLORS[b.color % COLORS.length] || COLORS[0]}"><span class="spine"><i></i><i></i></span><span class="face"><span class="tag">${esc(b.name)}</span><span class="st"><span class="bar"><i style="width:${n ? 100 * (n - l) / n : 0}%"></i></span>${l ? `${l} à mémoriser sur ${n}` : `Tout est su (${n})`}<br>${b.last === today() ? "Révisé aujourd'hui" : "À réviser aujourd'hui"}</span></span></button></li>`;
  }).join('')}<li><button class="new" id="add"><b>+</b>Ajouter un classeur</button></li></ul>`;
  app.querySelectorAll('[data-id]').forEach(e => e.onclick = () => go({ v: 'binder', id: e.dataset.id }));
  $('add').onclick = () => go({ v: 'edit', name: '', rows: [], skipped: [] });
}

function binder() {
  const b = binders[S.id], l = left(b), n = b.cards.length;
  app.innerHTML = `<button class="link" id="back">Tous les classeurs</button><h1>${esc(b.name)}</h1>
  <div class="go"><button id="rest" class="main" ${l ? '' : 'disabled'}><b>${l}</b>Réviser les mots restants</button><button id="all" ${n ? '' : 'disabled'}><b>${n}</b>Réviser la liste complète</button></div>
  <div class="row"><b>Colonne à deviner</b><span class="seg"><button id="f1" aria-pressed="${!!b.flip}">${esc(col(b, 0))}</button><button id="f0" aria-pressed="${!b.flip}">${esc(col(b, 1))}</button></span><span class="soft">La fiche montre : ${esc(col(b, b.flip ? 1 : 0))}</span></div>
  <ul class="list" style="margin-top:28px">${b.cards.map((c, i) => `<li><span class="y">${b.known[i] === '1' ? '<span aria-label="su">✓</span>' : ''}</span><b>${esc(c.a)}</b><span>${esc(c.b)}</span></li>`).join('')}</ul>
  <div class="row"><button id="mod">Modifier ou ajouter des fiches</button><button id="reset" ${l === n ? 'disabled' : ''}>Tout remettre à mémoriser</button><button id="del">Supprimer le classeur</button></div>`;
  const id = S.id;
  $('back').onclick = () => go({ v: 'home' });
  $('rest').onclick = () => start(id, false);
  $('all').onclick = () => start(id, true);
  $('f0').onclick = () => { save(id, { flip: false }); render(); };
  $('f1').onclick = () => { save(id, { flip: true }); render(); };
  $('mod').onclick = () => go({ v: 'edit', id, name: b.name, rows: b.cards.map((c, i) => ({ a: c.a, b: c.b, k: b.known[i] })), skipped: [], cols: [...(b.cols || ['', ''])], flip: b.flip });
  $('reset').onclick = () => ask('Remettre toutes les fiches de ce classeur à mémoriser ?', 'Remettre', () => { save(id, { known: '0'.repeat(n) }); render(); });
  $('del').onclick = () => ask(`Supprimer « ${b.name} » et ses ${n} fiches ? C'est définitif.`, 'Supprimer', () => { remove(id); go({ v: 'home' }); });
}

/* ---------- create / edit ---------- */
function edit() {
  const isNew = !S.id;
  app.innerHTML = `<button class="link" id="back">Annuler</button><h1>${isNew ? 'Nouveau classeur' : 'Modifier les fiches'}</h1>
  <label class="f" for="name">Nom du classeur</label><input type="text" id="name" maxlength="80" placeholder="Anglais, unité 4" value="${esc(S.name)}">
  <label class="f" for="pdf">Liste en PDF ou Word, sur deux colonnes</label>
  <div class="row"><label class="file">Choisir un fichier<input type="file" id="pdf" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" style="position:absolute;opacity:0;width:1px;height:1px"></label><span id="msg" class="soft" role="status">${esc(S.msg || '')}</span></div>
  <details style="margin-top:14px" ${S.paste ? 'open' : ''} id="pd"><summary>Ou coller une liste</summary><textarea id="paste" rows="5" style="margin:10px 0" placeholder="dog : chien&#10;house : maison">${esc(S.paste || '')}</textarea><button id="pbtn">Créer les fiches</button></details>
  <fieldset style="border:0;padding:0;margin:20px 0 0"><legend style="font-weight:600;margin-bottom:6px">Nom des deux colonnes (facultatif)</legend><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><input type="text" id="c0" maxlength="30" aria-label="Nom de la colonne 1" placeholder="Anglais" value="${esc(S.cols?.[0])}"><input type="text" id="c1" maxlength="30" aria-label="Nom de la colonne 2" placeholder="Français" value="${esc(S.cols?.[1])}"></div></fieldset>
  <div id="rows" style="margin-top:24px"></div>
  <div class="stick row"><button class="main" id="ok"></button><button id="plus">Ajouter une fiche</button></div>`;
  $('back').onclick = () => go(isNew ? { v: 'home' } : { v: 'binder', id: S.id });
  $('name').oninput = e => { S.name = e.target.value; };
  S.cols = S.cols || ['', ''];
  $('c0').oninput = e => { S.cols[0] = e.target.value; }; $('c1').oninput = e => { S.cols[1] = e.target.value; };
  $('paste').oninput = e => { S.paste = e.target.value; };
  $('pdf').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) readPdf(f); };
  $('pbtn').onclick = () => { const r = Parse.fromText(S.paste || ''); if (r.rows.length) S.paste = ''; add(r, r.rows.length ? '' : 'Aucune fiche trouvée. Mettez un mot par ligne, séparé de sa traduction par « : ».'); };
  $('plus').onclick = () => { S.rows.push({ a: '', b: '', k: '0' }); rows(); app.querySelector('.er:last-of-type textarea')?.focus(); };
  $('ok').onclick = finish;
  rows();
}
function rows() {
  const box = $('rows');
  box.innerHTML = (S.rows.length ? `<p style="margin-bottom:12px"><b>${pl(S.rows.length, 'fiche', 'fiches')}.</b> Vérifiez et corrigez avant d'enregistrer. <button class="link" id="swap">Inverser les colonnes</button></p>` : '')
    + (S.skipped.length ? `<details style="margin-bottom:14px"><summary>${pl(S.skipped.length, 'ligne laissée', 'lignes laissées')} de côté, à vérifier</summary><ul>${S.skipped.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>` : '')
    + S.rows.map((r, i) => `<div class="er" data-i="${i}"><textarea rows="${Math.ceil((r.a.length + 1) / 24)}" aria-label="Fiche ${i + 1}, colonne 1">${esc(r.a)}</textarea><textarea rows="${Math.ceil((r.b.length + 1) / 28)}" aria-label="Fiche ${i + 1}, colonne 2">${esc(r.b)}</textarea><button aria-label="Retirer la fiche ${i + 1}">×</button></div>`).join('');
  box.oninput = e => { const d = e.target.closest('.er'); if (d) { S.rows[d.dataset.i][e.target === d.children[0] ? 'a' : 'b'] = e.target.value; label(); } };
  box.onclick = e => {
    if (e.target.id === 'swap') { S.rows.forEach(r => { [r.a, r.b] = [r.b, r.a]; }); S.cols.reverse(); S.flip = !S.flip; edit(); }
    else if (e.target.matches('.er button')) { S.rows.splice(e.target.parentNode.dataset.i, 1); rows(); }
  };
  label();
}
const full = () => S.rows.filter(r => r.a.trim() && r.b.trim());
function label() { const n = full().length; $('ok').textContent = n ? `Enregistrer ${pl(n, 'fiche', 'fiches')}` : 'Enregistrer'; $('ok').disabled = !n; }
function add(r, msg) {
  if (r.cols && !S.cols?.some(Boolean)) {
    S.cols = [...r.cols];
    if (!S.id) S.flip = /^fran[cç]ais$/i.test(r.cols[1]) && !/^fran[cç]ais$/i.test(r.cols[0]); // from French to the other language
  }
  const have = new Set(S.rows.map(x => x.a + '\n' + x.b));
  const fresh = r.rows.filter(x => !have.has(x.a + '\n' + x.b));
  S.rows.push(...fresh.map(x => ({ ...x, k: '0' }))); S.skipped = r.skipped; S.msg = msg || pl(fresh.length, 'fiche ajoutée', 'fiches ajoutées');
  if (S.v === 'edit') edit();
}
async function readPdf(f) {
  const mine = S, say = t => { mine.msg = t; if (S === mine && $('msg')) $('msg').textContent = t; };
  const word = /\.docx$/i.test(f.name);
  if (/\.doc$/i.test(f.name)) return say('Ancien format Word : enregistrez le fichier en .docx ou en PDF, puis réessayez.');
  say('Lecture du fichier…');
  try {
    if (!word && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
      let src = 'lib/pdf.worker.min.js';
      try { src = URL.createObjectURL(new Blob([await (await fetch(src)).text()], { type: 'text/javascript' })); } catch {}
      pdfjsLib.GlobalWorkerOptions.workerSrc = src;
    }
    const r = word ? await Parse.fromDocx(await f.arrayBuffer()) : await Parse.fromPdf(pdfjsLib, new Uint8Array(await f.arrayBuffer()), (n, t) => say(`Lecture de la page ${n} sur ${t}…`));
    if (S !== mine) return;
    if (r.scanned) return say("Ce PDF est une image (scan ou photo) : je ne peux pas y lire de texte. Collez la liste à la place.");
    if (!r.rows.length) return say("Je n'ai pas trouvé deux colonnes dans ce fichier. Collez la liste à la place.");
    if (!S.name.trim()) S.name = f.name.replace(/\.(pdf|docx)$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 80);
    add(r);
  } catch (e) {
    say(e?.name === 'PasswordException' ? 'Ce PDF est protégé par un mot de passe.' : "Ce fichier n'a pas pu être lu. Essayez un PDF ou un fichier .docx.");
  }
}
function finish() {
  const r = full(), cards = r.map(x => ({ a: x.a.trim(), b: x.b.trim() })), known = r.map(x => x.k === '1' ? '1' : '0').join('');
  if (new Blob([JSON.stringify(cards)]).size > MAX_BYTES) { S.msg = 'Liste trop longue pour un seul classeur : faites-en deux.'; $('msg').textContent = S.msg; $('msg').scrollIntoView({ block: 'center' }); return; }
  const name = S.name.trim() || 'Sans nom', cols = (S.cols || ['', '']).map(c => c.trim()), flip = !!S.flip;
  if (S.id) { save(S.id, { name, cards, known, cols, flip }); return go({ v: 'binder', id: S.id }); }
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  save(id, { name, cards, known, color: Object.keys(binders).length % COLORS.length, created: Date.now(), last: '', cols, flip });
  go({ v: 'binder', id });
}

/* ---------- review ---------- */
function start(id, all) {
  const b = binders[id], q = b.cards.map((_, i) => i).filter(i => all || b.known[i] !== '1');
  for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; }
  if (q.length) go({ v: 'review', id, q, at: 0, shown: false, given: null, log: [] });
}
function review() {
  const b = binders[S.id], c = b.cards[S.q[S.at]];
  if (!c) return go({ v: 'binder', id: S.id });
  const [q, r] = b.flip ? [c.b, c.a] : [c.a, c.b];
  app.innerHTML = `<div class="top"><button class="link" id="stop">Arrêter</button><b>${S.at + 1} / ${S.q.length}</b><button class="link" id="undo" ${S.at ? '' : 'disabled'}>Fiche précédente</button></div>
  <button class="card" id="card" aria-live="polite"><span class="sheet ${q.length > 90 ? 'long' : ''}"><span class="q">${esc(q)}</span>${S.shown ? `<span class="r ${r.length > 120 ? 'lg' : ''}">${esc(r)}</span>` : `<span class="soft">Trouver : ${esc(col(b, b.flip ? 0 : 1))}<br>Toucher pour voir la réponse</span>`}</span></button>
  ${S.given != null ? `<div class="after"><button class="main" id="next">${S.at + 1 < S.q.length ? 'Fiche suivante' : 'Terminer'}</button><p><b class="${S.given === '1' ? 'k' : 'x'}">${S.given === '1' ? '✓ Comptée comme sue' : '✗ Gardée à revoir'}</b> <button class="link" id="flipk">${S.given === '1' ? 'Non, à revoir' : 'Non, je savais'}</button></p></div>` : `<div class="yn"><button id="no"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>À revoir</button><button id="yes"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13l5 6L20 5"/></svg>Je sais</button></div>`}`;
  $('stop').onclick = () => go({ v: 'binder', id: S.id });
  $('card').onclick = () => { if (S.given != null) return; S.shown = !S.shown; render(); $('card').focus({ preventScroll: true }); };
  if (S.given != null) {
    $('next').onclick = next; $('next').focus({ preventScroll: true });
    $('flipk').onclick = () => { S.given = S.given === '1' ? '0' : '1'; mark(S.q[S.at], S.given); render(); };
  } else { $('no').onclick = () => answer('0'); $('yes').onclick = () => answer('1'); }
  $('undo').onclick = () => { for (let n = S.given != null ? 2 : 1; n > 0; n--) mark(...S.log.pop()); S.at--; S.shown = false; S.given = null; render(); };
}
function mark(i, k) { const s = binders[S.id].known; save(S.id, { known: s.slice(0, i) + k + s.slice(i + 1), last: today() }); }
function answer(k) {
  const i = S.q[S.at];
  S.log.push([i, binders[S.id].known[i]]); mark(i, k);
  if (S.shown) return next(); // the answer was already on screen
  S.shown = true; S.given = k; S.since = Date.now(); render();
}
function next() {
  if (S.given != null && Date.now() - S.since < 350) return; // a double tap must not skip the answer
  S.at++; S.shown = false; S.given = null;
  if (S.at < S.q.length) render(); else go({ v: 'done', id: S.id });
}
function done() {
  const b = binders[S.id], l = left(b), n = b.cards.length;
  app.innerHTML = `<div class="done"><p class="big">${l}</p><h1>${l ? (l > 1 ? 'fiches encore à mémoriser' : 'fiche encore à mémoriser') : 'Toutes les fiches sont sues'}</h1><p class="soft">${n - l} sur ${n} ${n - l > 1 ? 'sues' : 'sue'}</p><div class="row" style="justify-content:center">${l ? `<button class="main" id="again">Revoir ${l > 1 ? `les ${l} restantes` : 'la dernière'}</button>` : '<button class="main" id="full">Refaire la liste complète</button>'}<button id="end">Retour au classeur</button></div></div>`;
  if (l) $('again').onclick = () => start(S.id, false); else $('full').onclick = () => start(S.id, true);
  $('end').onclick = () => go({ v: 'binder', id: S.id });
}
addEventListener('keydown', e => {
  if (S.v !== 'review' || $('dlg').open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (S.given != null) { if (e.key === 'ArrowRight') { e.preventDefault(); if (!e.repeat) next(); } return; }
  if (e.repeat) return;
  if (e.key === 'ArrowRight') { e.preventDefault(); answer('1'); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); answer('0'); }
  else if (e.key === ' ' && !e.target.closest('button')) { e.preventDefault(); $('card').click(); }
});

/* a new version of the page reloads it: keep the current screen and unsaved rows */
const hot = window.claude?.hot;
hot?.snapshot?.(() => S);
const boot = d => { if (d?.v) S = d; open(); };
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
}
