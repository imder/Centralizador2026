'use strict';
/* Centralizador de Notas — Secundaria. Datos locales (localStorage) + sincronización opcional con Firebase. */
const KEY = 'centralizador-notas-v1';
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const PAR = ['A', 'B', 'C', 'D', 'E', 'F'];
const TRIM = ['1', '2', '3'];

/* ---------- datos ---------- */
let db;
function defaultDB() { return { current: null, config: { unidad: '', gestion: String(new Date().getFullYear()) }, courses: [], tombstones: [] }; }
function normalizeDB(d) {
  const o = Object.assign(defaultDB(), d || {});
  o.config = Object.assign(defaultDB().config, o.config);
  o.courses = (o.courses || []).map(c => Object.assign(Core.newCourse(c.grado, c.paralelo), c));
  o.tombstones = o.tombstones || [];
  sortCourses(o);
  if (!o.courses.some(c => c.id === o.current)) o.current = o.courses[0] ? o.courses[0].id : null;
  return o;
}
function sortCourses(d) { d.courses.sort((a, b) => a.grado - b.grado || a.paralelo.localeCompare(b.paralelo)); }
function load() { try { return normalizeDB(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return defaultDB(); } }
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast('No se pudo guardar: almacenamiento lleno'); }
}
function save(course) {
  const c = course === undefined ? C() : course;
  if (c) c.updatedAt = Date.now();
  persist();
  if (c && Sync) Sync.queue();
}
const C = () => db.courses.find(c => c.id === db.current);
function ensureCourse(grado, paralelo) {
  let c = db.courses.find(x => x.id === Core.cursoId(grado, paralelo));
  if (!c) { c = Core.newCourse(grado, paralelo); db.courses.push(c); sortCourses(db); }
  return c;
}

/* ---------- sincronización (misma lógica que la app de asistencia) ---------- */
const Sync = {
  tr: null, user: null, state: 'off', msg: '', ready: false, remote: {}, t: null, sent: {},
  set(state, msg) {
    this.state = state; this.msg = msg || '';
    const b = document.getElementById('btnSync');
    if (b) { b.dataset.s = state; b.title = this.label(); }
  },
  label() {
    return ({ off: 'Sincronización sin configurar', signedout: 'Sin iniciar sesión', connecting: 'Conectando…', ok: 'Sincronizado',
      syncing: 'Sincronizando…', offline: 'Sin conexión: se subirá al volver', error: 'Error de sincronización' })[this.state] || '';
  },
  async init() {
    const cfg = window.FIREBASE_CONFIG;
    if (!cfg || !cfg.apiKey || /^PEGA/.test(cfg.apiKey) || !cfg.projectId) { this.set('off'); return; }
    try { const m = await import('./sync.js'); this.tr = m.createTransport(cfg); }
    catch (e) { this.set('error', 'No se pudo cargar Firebase. Abre la app una vez con internet.'); return; }
    this.set('signedout');
    this.tr.onAuth(user => {
      this.user = user; this.ready = false; this.remote = {}; this.sent = {};
      if (!user) { this.tr.unlisten(); this.set('signedout'); return; }
      this.set('connecting');
      this.tr.listen(user.uid, (docs, meta) => this.onRemote(docs, meta), err => this.set('error', err && err.message));
    });
  },
  onRemote(docs, meta) {
    this.remote = {};
    docs.forEach(r => { this.remote[r.id] = r; });
    if (Core.mergeRemote(db, docs)) { persist(); render(); }
    this.ready = true;
    this.flush();
    if (meta && meta.pending) this.set('syncing');
    else if (meta && meta.fromCache && !navigator.onLine) this.set('offline');
    else this.set('ok');
  },
  queue() { clearTimeout(this.t); this.t = setTimeout(() => this.flush(), 600); },
  flush() {
    if (!this.tr || !this.user || !this.ready) return;
    for (const j of Core.pendingWrites(db, this.remote)) {
      if (this.sent[j.id] === j.payload.updatedAt) continue;
      this.sent[j.id] = j.payload.updatedAt;
      this.set('syncing');
      this.tr.write(this.user.uid, j.id, j.payload).catch(e => { delete this.sent[j.id]; this.set('error', e && e.message); });
    }
    persist();
  },
  dialog() {
    const s = this.state, u = this.user;
    let body;
    if (s === 'off') body = '<p>La sincronización aún no está configurada. Edita <b>firebase-config.js</b> con los datos del mismo proyecto Firebase que usa la app de asistencia (ver <b>LEEME.md</b>).</p>';
    else if (!u) body = `<p>Inicia sesión con tu cuenta de Google para sincronizar. Usa la <b>misma cuenta</b> en el celular y la computadora.</p>${s === 'error' ? `<p class="stat">${esc(this.msg)}</p>` : ''}<div class="actions"><button type="button" class="btn" id="si">Iniciar sesión con Google</button></div>`;
    else body = `<p>Cuenta: <b>${esc(u.email || u.displayName || '')}</b><br>Estado: <b>${esc(this.label())}</b></p>${s === 'error' ? `<p class="stat">${esc(this.msg)}</p>` : ''}<div class="actions"><button type="button" class="btn sec" id="now">Sincronizar ahora</button><button type="button" class="btn sec" id="so">Cerrar sesión</button></div>`;
    openDlg(`<h3>Sincronización</h3>${body}<div class="actions"><button type="button" class="btn sec" id="cx">Cerrar</button></div>`, f => {
      f.querySelector('#cx').onclick = closeDlg;
      const si = f.querySelector('#si'); if (si) si.onclick = () => { closeDlg(); this.tr.signIn().catch(e => { this.set('error', e && e.message); toast('No se pudo iniciar sesión'); }); };
      const so = f.querySelector('#so'); if (so) so.onclick = () => { closeDlg(); this.tr.signOut(); };
      const now = f.querySelector('#now'); if (now) now.onclick = () => { this.sent = {}; this.flush(); closeDlg(); toast('Sincronizando…'); };
    });
  }
};

/* ---------- interfaz base ---------- */
let tab = 'cent';
let locked = false;            // edición de notas bloqueada
try { locked = localStorage.getItem('centralizador-bloqueo') === '1'; } catch (e) { /* sin almacenamiento */ }
const lockBtn = () => `<button class="btn sec lockbtn ${locked ? 'on' : ''}" id="bLock" title="${locked ? 'Desbloquear edición de notas' : 'Bloquear edición de notas'}">${locked ? '🔒 Bloqueado' : '🔓 Editable'}</button>`;
function bindLock() {
  const b = $('#bLock'); if (!b) return;
  b.onclick = () => {
    locked = !locked;
    try { localStorage.setItem('centralizador-bloqueo', locked ? '1' : '0'); } catch (e) { /* sin almacenamiento */ }
    toast(locked ? 'Edición de notas bloqueada' : 'Edición de notas desbloqueada');
    render();
  };
}
function tryEdit(c, sid, key, t) {
  const st = c.students.find(x => x.id === sid);
  if (st && st.retirado) { toast('Estudiante retirado: no tiene notas'); return; }
  if (locked) { toast('Edición bloqueada: toca 🔒 para desbloquear'); return; }
  editNota(c, sid, key, t);
}
let per = '1';                 // periodo visible: '1' | '2' | '3' | 'A'
const dlg = () => $('#dlg');
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 3200);
}
function openDlg(html, bind, onEnter) {
  const d = dlg(), f = $('#dlgForm');
  d.classList.remove('wide');
  f.innerHTML = html;
  f.onsubmit = e => { e.preventDefault(); if (onEnter) onEnter(f); };
  if (bind) bind(f);
  if (!d.open) d.showModal();
  return f;
}
function closeDlg() { if (dlg().open) dlg().close(); }
function confirmDlg(titulo, msg, okLabel, danger) {
  return new Promise(res => {
    let done = false; const end = v => { if (done) return; done = true; res(v); closeDlg(); };
    openDlg(`<h3>${esc(titulo)}</h3><p>${msg}</p><div class="actions"><button type="button" class="btn sec" id="n">Cancelar</button><button type="button" class="btn ${danger ? 'danger' : ''}" id="y">${esc(okLabel || 'Aceptar')}</button></div>`,
      f => { f.querySelector('#n').onclick = () => end(false); f.querySelector('#y').onclick = () => end(true); });
    dlg().addEventListener('close', () => end(false), { once: true });
  });
}
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
/* Puestos: solo se muestran los 5 primeros */
const puestoTxt = p => (p && p <= 5 ? String(p) : '');
const fmt1 = n => (n == null ? '' : (Math.round(n * 10) / 10).toFixed(1));
const perLabel = p => (p === 'A' ? 'Anual' : p === 'G' ? 'General' : p + 'T');
/* Resaltado de notas (orden de prioridad): >100 verde · <35 amarillo · =50 gris · <51 rojo */
function noteClass(v) {
  if (typeof v !== 'number' || isNaN(v)) return '';
  if (v > 100) return 'n-v';
  if (v < 35) return 'n-y';
  if (v === 50) return 'n-g';
  if (v < 51) return 'n-r';
  return '';
}

/* ---------- render ---------- */
function render() {
  const c = C();
  $('#courseSel').textContent = c ? `${Core.cursoLabel(c)} ▾` : 'Elegir curso ▾';
  $('#hdrAct').textContent = c ? `Modelo ${Core.modeloDe(c.grado)}` : '';
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  const main = $('#main');
  const keep = main.querySelector('.grid-wrap');
  const pos = keep ? [keep.scrollTop, keep.scrollLeft] : null;
  if (!c) { main.innerHTML = emptyHtml(); bindEmpty(); return; }
  if (tab !== 'cent' && per === 'G') per = 'A';
  ({ cent: renderCent, areas: renderAreas, resumen: renderResumen, est: renderEst })[tab](c, main);
  const w = main.querySelector('.grid-wrap');
  if (w && pos) { w.scrollTop = pos[0]; w.scrollLeft = pos[1]; }
}
function emptyHtml() {
  return `<div class="empty"><h2>Centralizador de notas</h2><p>Aún no hay cursos. Sube el archivo de notas (.xlsm) de un profesor: la app te pedirá el curso y el área para validar y creará el curso con sus estudiantes.</p>
  <div class="actions" style="justify-content:center"><button class="btn" id="eUp">Subir notas (.xlsm)</button><button class="btn sec" id="eNew">Nuevo curso</button><button class="btn sec" id="eImp">Importar centralizador (.xlsx)</button></div></div>`;
}
function bindEmpty() {
  $('#eUp').onclick = () => pickFiles('#fileXlsm'); $('#eNew').onclick = newCourseDlg; $('#eImp').onclick = () => pickFiles('#fileCent');
}
const pickFiles = sel => { const i = $(sel); i.value = ''; i.click(); };

function perBar(c, extra, conGeneral) {
  return `<div class="toolbar"><div class="seg" id="perSeg">${(conGeneral ? ['1', '2', '3', 'A', 'G'] : ['1', '2', '3', 'A']).map(p => `<button data-p="${p}" class="${per === p ? 'on' : ''}">${perLabel(p)}</button>`).join('')}</div><span class="grow"></span>${extra || ''}</div>`;
}
function bindPer() {
  document.querySelectorAll('#perSeg button').forEach(b => b.onclick = () => { per = b.dataset.p; render(); });
}

/* --- Centralizador --- */
const LEYENDA = '<span class="lg n-r">&lt;51</span> <span class="lg n-g">50</span> <span class="lg n-y">&lt;35</span> <span class="lg n-v">&gt;100</span>';
function renderGeneral(c, main) {
  const areas = Core.areasDe(c.grado), P = ['1', '2', '3', 'A'];
  const pus = {}; P.forEach(t => { pus[t] = Core.puestos(c, t); });
  const ca = i => (i % 2 === 0 ? 'ca' : 'cb');          // columnas de áreas intercaladas: celeste / blanco
  const h1 = areas.map((a, i) => `<th colspan="4" class="g1 ${ca(i)}">${esc(a.nombre)}${a.prom ? '' : ' *'}</th>`).join('');
  const h2 = areas.map((a, i) => `<th colspan="4" class="g2 ${ca(i)}">${esc((c.notas[a.key] && c.notas[a.key].docente) || '—')}</th>`).join('');
  const h3 = areas.map((a, i) => ['1T', '2T', '3T', 'PROM'].map(x => `<th class="g3 ${ca(i)}${x === 'PROM' ? ' pr' : ''}">${x}</th>`).join('')).join('');
  const SUM = ['Reprobadas anual', 'Promedio anual', 'Puesto anual'];
  const hs = SUM.map(x => `<th rowspan="3" class="gs"><span>${x}</span></th>`).join('') + '<th rowspan="3" class="gs gobs">Observaciones</th>';
  const rows = c.students.map((s, i) => {
    const cells = areas.map((a, i) => P.map(t => {
      const v = Core.valor(c, a.key, t, s.id);
      return `<td class="cell ${ca(i)} ${noteClass(v)}${t === 'A' ? ' pr' : ''}" ${t === 'A' ? '' : `data-s="${s.id}" data-k="${a.key}" data-t="${t}"`}>${v == null ? '' : v}</td>`;
    }).join('')).join('');
    const R = {}; P.forEach(t => { R[t] = Core.resumenEst(c, t, s.id); });
    const RA = R.A;   // solo el resumen anual; sin ceros
    const sum = `<td class="sum ${RA.repro ? 'low' : ''}">${RA.repro ? RA.repro : ''}</td><td class="sum ${noteClass(RA.prom)}">${fmt1(RA.prom)}</td><td class="sum">${puestoTxt(pus.A[s.id])}</td><td class="obsg vernom" data-v="${s.id}" title="${esc(s.obs || '')}">${esc(s.obs || (s.retirado ? 'RETIRADO' : ''))}</td>`;
    return `<tr class="${s.retirado ? 'retirado' : ''}"><td class="c-n">${i + 1}</td><td class="c-name vernom" data-v="${s.id}" title="Ver notas de los tres trimestres">${esc(s.nombre)}${s.retirado ? ' <span class="rt">(R)</span>' : ''}</td>${cells}${sum}</tr>`;
  }).join('');
  main.innerHTML = perBar(c, lockBtn() + '<button class="btn sec" id="bPdf">📄 PDF</button><button class="btn" id="bUp">⬆ Subir notas</button>', true) +
    (c.students.length ? `<div class="grid-wrap${locked ? ' locked' : ''}"><table class="grid gen"><thead>
      <tr><th rowspan="3" class="corner c-n">N°</th><th rowspan="3" class="corner c-name">Apellidos y nombres</th>${h1}${hs}</tr>
      <tr>${h2}</tr><tr>${h3}</tr></thead><tbody>${rows}</tbody></table></div>
      <div class="legend">${LEYENDA} · Toca el nombre para ver sus tres trimestres · Toca una nota de 1T, 2T o 3T para corregirla (con 🔒 no se edita)</div>`
      : '<div class="empty"><p>Este curso aún no tiene estudiantes.</p></div>');
  bindPer();
  $('#bUp').onclick = () => pickFiles('#fileXlsm');
  bindLock();
  $('#bPdf').onclick = () => exportPdfGeneral(c);
  main.querySelectorAll('td.cell[data-t]').forEach(td => td.onclick = () => tryEdit(c, td.dataset.s, td.dataset.k, td.dataset.t));
  main.querySelectorAll('td.vernom').forEach(td => td.onclick = () => estudianteDlg(c, td.dataset.v));
}
/* Ventana con las notas de los tres trimestres de un estudiante (mismas reglas de color) */
function estudianteDlg(c, sid) {
  const i = c.students.findIndex(x => x.id === sid), s = c.students[i];
  const areas = Core.areasDe(c.grado).filter(a => a.prom), P = ['1', '2', '3', 'A'];   // Computación no se muestra
  const cel = (v, extra) => `<td class="${noteClass(v)} ${extra || ''}">${v == null ? '' : v}</td>`;
  const filas = areas.map(a => `<tr><td class="l">${esc(a.nombre)}<small>${esc((c.notas[a.key] && c.notas[a.key].docente) || '')}</small></td>${P.map(t => cel(Core.valor(c, a.key, t, sid), t === 'A' ? 'pr' : '')).join('')}</tr>`).join('');
  const R = {}; P.forEach(t => { R[t] = Core.resumenEst(c, t, sid); });
  const pie = `<tr class="tot"><td class="l">Reprobadas</td>${P.map(t => `<td class="${R[t].repro ? 'low' : ''}${t === 'A' ? ' pr' : ''}">${R[t].n ? R[t].repro : ''}</td>`).join('')}</tr>`;
  openDlg(`<div class="gb-top"><h3 style="margin:0;flex:1">${esc(s.nombre)}${s.retirado ? ' (R)' : ''}</h3></div>
    <p class="stat">${esc(Core.cursoLabel(c))} · N° ${i + 1}${s.rude ? ' · RUDE ' + esc(s.rude) : ''}</p>
    <div class="tw modw"><table class="mini hlt"><thead><tr><th class="l">Área</th><th>1T</th><th>2T</th><th>3T</th><th>Anual</th></tr></thead><tbody>${filas}${pie}</tbody></table></div>
    <label class="obsl">Observaciones<textarea id="ob" rows="2" placeholder="Escribe una observación…">${esc(s.obs || '')}</textarea></label>
    <div class="actions"><button type="button" class="btn sec" id="pv" ${i === 0 ? 'disabled' : ''}>◀</button><button type="button" class="btn sec" id="nx" ${i === c.students.length - 1 ? 'disabled' : ''}>▶</button><span class="grow"></span><button type="button" class="btn" id="x">Cerrar</button></div>`, f => {
    const ob = f.querySelector('#ob');
    const guardarObs = () => { const v = ob.value.trim(); if (v !== (s.obs || '')) { s.obs = v; save(c); } };
    ob.onchange = guardarObs;
    const nav = j => () => { guardarObs(); estudianteDlg(c, c.students[j].id); };
    f.querySelector('#x').onclick = () => { guardarObs(); closeDlg(); };
    f.querySelector('#pv').onclick = nav(i - 1);
    f.querySelector('#nx').onclick = nav(i + 1);
    dlg().addEventListener('close', () => { guardarObs(); if (tab === 'cent') render(); }, { once: true });
  });
  dlg().classList.add('wide');
}

function renderCent(c, main) {
  if (per === 'G') { renderGeneral(c, main); return; }
  const areas = Core.areasDe(c.grado), pu = Core.puestos(c, per);
  const head = areas.map(a => {
    const d = c.notas[a.key], hd = Core.hasData(c, a.key);
    return `<th class="col${hd ? '' : ' inv'}" title="${esc(a.nombre)}${d && d.docente ? ' — ' + esc(d.docente) : ''}"><span>${esc(a.corto)}${a.prom ? '' : ' *'}</span></th>`;
  }).join('') + '<th class="col sumh"><span>Reprobadas</span></th><th class="col sumh"><span>Promedio</span></th><th class="col sumh"><span>Puesto</span></th>';
  const rows = c.students.map((s, i) => {
    const r = Core.resumenEst(c, per, s.id);
    const cells = areas.map(a => {
      const v = Core.valor(c, a.key, per, s.id);
      const cls = 'cell' + (v == null ? (Core.hasData(c, a.key) ? '' : ' pend') : ' ' + noteClass(v));
      return `<td class="${cls}" data-s="${s.id}" data-k="${a.key}">${v == null ? '' : v}</td>`;
    }).join('');
    return `<tr class="${s.retirado ? 'retirado' : ''}"><td class="c-n">${i + 1}</td><td class="c-name">${esc(s.nombre)}${s.retirado ? ' <span class="rt">(R)</span>' : ''}</td>${cells}
      <td class="sum ${r.repro ? 'low' : ''}">${r.repro ? r.repro : ''}</td><td class="sum ${noteClass(r.prom)}">${fmt1(r.prom)}</td><td class="sum">${puestoTxt(pu[s.id])}</td></tr>`;
  }).join('');
  main.innerHTML = perBar(c, lockBtn() + '<button class="btn" id="bUp">⬆ Subir notas</button>', true) +
    (c.students.length ? `<div class="grid-wrap${locked ? ' locked' : ''}"><table class="grid"><thead><tr><th class="corner c-n">N°</th><th class="corner c-name">Apellidos y nombres</th>${head}</tr></thead><tbody>${rows}</tbody></table></div>
    <div class="legend">${LEYENDA} · Gris claro = área sin notas · * Computación no entra en promedios · Toca una nota para corregirla${per === 'A' ? ' (en Anual no se edita)' : ''}</div>`
      : `<div class="empty"><p>Este curso aún no tiene estudiantes. Sube las notas de un profesor (se cargan solos) o agrégalos en la pestaña Estudiantes.</p></div>`);
  bindPer();
  $('#bUp').onclick = () => pickFiles('#fileXlsm');
  bindLock();
  main.querySelectorAll('td.cell').forEach(td => td.onclick = () => { if (per !== 'A') tryEdit(c, td.dataset.s, td.dataset.k, per); });
}
function editNota(c, sid, key, t) {
  t = t || per;
  const s = c.students.find(x => x.id === sid), a = Core.AREA[key], cur = Core.getNota(c, key, t, sid);
  openDlg(`<h3>${esc(a.corto)} · ${perLabel(t)}</h3><p class="stat">${esc(s.nombre)}</p><label>Nota (0 a 100)<input id="nv" inputmode="numeric" value="${cur == null ? '' : cur}"></label>
    <div class="actions"><button type="button" class="btn sec" id="x">Cancelar</button><button type="button" class="btn sec" id="d">Borrar</button><button class="btn" id="o">Guardar</button></div>`, f => {
    f.querySelector('#x').onclick = closeDlg;
    f.querySelector('#d').onclick = () => { Core.setNota(c, key, t, sid, null); save(c); closeDlg(); render(); };
    f.querySelector('#o').onclick = () => f.requestSubmit();
    setTimeout(() => { const i = f.querySelector('#nv'); i.focus(); i.select(); }, 30);
  }, f => {
    const raw = f.querySelector('#nv').value.trim();
    if (raw === '') { Core.setNota(c, key, t, sid, null); }
    else { const n = Math.round(parseFloat(raw.replace(',', '.'))); if (isNaN(n) || n < 0 || n > 100) { toast('Escribe una nota entre 0 y 100'); return; } Core.setNota(c, key, t, sid, n); }
    save(c); closeDlg(); render();
  });
}

/* --- Áreas --- */
function renderAreas(c, main) {
  const cards = Core.areasDe(c.grado).map(a => {
    const d = c.notas[a.key], hd = Core.hasData(c, a.key);
    const chips = TRIM.map(t => `<span class="chip ${Core.hasTrim(c, a.key, t) ? 'ok' : ''}">${t}T ${Core.hasTrim(c, a.key, t) ? '✓' : '—'}</span>`).join('');
    return `<div class="acard"><div class="atop"><b>${esc(a.nombre)}</b>${a.prom ? '' : ' <small>(no promedia)</small>'}</div>
      <div class="adoc">${d && d.docente ? '👤 ' + esc(d.docente) : '<i>Sin docente registrado</i>'}</div>
      <div class="chips">${chips}</div>
      ${hd && d.archivo ? `<div class="stat">📄 ${esc(d.archivo)} · ${new Date(d.fecha).toLocaleDateString('es-BO')}</div>` : ''}
      <div class="actions" style="justify-content:flex-start"><button class="btn" data-up="${a.key}">${hd ? 'Actualizar 3T' : 'Subir 3T'} (.xlsm)</button>${hd ? `<button class="btn sec" data-del="${a.key}">Quitar notas</button>` : ''}</div></div>`;
  }).join('');
  main.innerHTML = `<div class="list">${cards}</div>`;
  main.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { upPreset = { grado: c.grado, paralelo: c.paralelo, area: b.dataset.up }; pickFiles('#fileXlsm'); });
  main.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const a = Core.AREA[b.dataset.del];
    if (!await confirmDlg('Quitar notas', `Se borrarán todas las notas de <b>${esc(a.nombre)}</b> de ${esc(Core.cursoLabel(c))}.`, 'Quitar', true)) return;
    const dd = c.notas[a.key].docente; c.notas[a.key] = { docente: dd, archivo: '', fecha: 0, t: { 1: {}, 2: {}, 3: {} } }; save(c); render();
  });
}

/* --- Resumen --- */
function renderResumen(c, main) {
  const areas = Core.areasDe(c.grado);
  const efect = c.students.filter(s => !s.retirado);
  const filas = areas.map(a => {
    const st = Core.statsArea(c, a.key, per), d = c.notas[a.key];
    return `<tr><td class="l">${esc(a.corto)}</td><td class="l small">${d && d.docente ? esc(d.docente) : ''}</td><td>${st.n}/${efect.length}</td><td>${fmt1(st.prom)}</td><td class="${st.repro ? 'low' : ''}">${st.n ? st.repro : ''}</td><td>${st.n ? Math.round(st.repro * 100 / st.n) + '%' : ''}</td></tr>`;
  }).join('');
  const rs = efect.map(s => ({ s, r: Core.resumenEst(c, per, s.id) })).filter(x => x.r.prom != null);
  const gen = rs.length ? rs.reduce((a, x) => a + x.r.prom, 0) / rs.length : null;
  const conRep = rs.filter(x => x.r.repro > 0).length;
  const pu = Core.puestos(c, per);
  const top = rs.filter(x => pu[x.s.id] <= 5).sort((a, b) => pu[a.s.id] - pu[b.s.id]);
  main.innerHTML = perBar(c) + `<div class="list">
    <div class="acard"><div class="atop"><b>${esc(Core.cursoLabel(c))} · ${perLabel(per)}</b></div>
      <div class="kpis"><div><span>${c.students.length}</span>Matrícula</div><div><span>${efect.length}</span>Efectivos</div><div><span>${fmt1(gen) || '—'}</span>Promedio</div><div><span>${rs.length ? conRep : '—'}</span>Con reprobadas</div></div></div>
    <div class="acard"><div class="atop"><b>Por área</b></div><div class="tw"><table class="mini"><thead><tr><th class="l">Área</th><th class="l">Docente</th><th>Notas</th><th>Prom.</th><th>Repr.</th><th>%</th></tr></thead><tbody>${filas}</tbody></table></div></div>
    <div class="acard"><div class="atop"><b>Destacados (5 primeros)</b></div>${top.length ? `<div class="tw"><table class="mini"><tbody>${top.map(x => `<tr><td>${pu[x.s.id]}</td><td class="l">${esc(x.s.nombre)}</td><td>${fmt1(x.r.prom)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="stat">Aún no hay notas para este periodo.</p>'}</div></div>`;
  bindPer();
}

/* --- Estudiantes --- */
function renderEst(c, main) {
  main.innerHTML = `<div class="toolbar"><button class="btn" id="eAdd">+ Estudiante</button><button class="btn sec" id="ePaste">Pegar lista</button><span class="grow"></span><span class="stat">${c.students.length} estudiantes</span></div>
  <div class="list">${c.students.length ? c.students.map((s, i) => `<div class="stu ${s.retirado ? 'ret' : ''}"><span class="n">${i + 1}</span><span class="nm">${esc(s.nombre)}${s.retirado ? ' (R)' : ''}<small class="rude">${esc(s.rude || 'sin RUDE')}</small></span><button data-e="${s.id}">Editar</button></div>`).join('') : '<div class="empty"><p>Sin estudiantes todavía.</p></div>'}</div>`;
  $('#eAdd').onclick = () => editEst(c, null);
  $('#ePaste').onclick = () => pasteEst(c);
  main.querySelectorAll('[data-e]').forEach(b => b.onclick = () => editEst(c, c.students.find(s => s.id === b.dataset.e)));
}
function editEst(c, s) {
  openDlg(`<h3>${s ? 'Editar estudiante' : 'Nuevo estudiante'}</h3><label>Apellidos y nombres<input id="en" value="${esc(s ? s.nombre : '')}"></label><label>RUDE<input id="er" inputmode="numeric" value="${esc(s ? s.rude : '')}"></label>
    <label class="chk"><input type="checkbox" id="et" ${s && s.retirado ? 'checked' : ''}> Retirado</label>
    <div class="actions">${s ? '<button type="button" class="btn danger" id="ed">Eliminar</button>' : ''}<button type="button" class="btn sec" id="x">Cancelar</button><button class="btn">Guardar</button></div>`, f => {
    f.querySelector('#x').onclick = closeDlg;
    const ed = f.querySelector('#ed');
    if (ed) ed.onclick = async () => {
      if (!await confirmDlg('Eliminar estudiante', `Se eliminará a <b>${esc(s.nombre)}</b> y todas sus notas.`, 'Eliminar', true)) return;
      c.students = c.students.filter(x => x !== s);
      Object.values(c.notas).forEach(a => TRIM.forEach(t => delete a.t[t][s.id]));
      save(c); closeDlg(); render();
    };
  }, f => {
    const nombre = f.querySelector('#en').value.trim().toUpperCase();
    if (!nombre) { toast('Escribe el nombre'); return; }
    const o = s || { id: Core.uid(), genero: '' };
    const ret = f.querySelector('#et').checked, antes = !!o.retirado;
    const rude = f.querySelector('#er').value.trim();
    const hay = ret && !antes && Object.values(c.notas).some(a => TRIM.some(t => a.t[t] && a.t[t][o.id] != null));
    const fin = () => {
      o.nombre = nombre; o.rude = rude; o.retirado = ret;
      if (ret && !antes) { Core.borrarNotas(c, o.id); if (!(o.obs || '').trim()) o.obs = 'RETIRADO'; }
      if (!ret && antes && Core.esRetiroObs(o.obs)) o.obs = '';
      if (!s) c.students.push(o);
      save(c); closeDlg(); render();
    };
    if (hay) confirmDlg('Marcar como retirado', `Se <b>borrarán todas las notas</b> de ${esc(nombre)} en todas las áreas y trimestres.`, 'Retirar', true).then(ok => { if (ok) fin(); });
    else fin();
  });
}
function pasteEst(c) {
  openDlg(`<h3>Pegar lista</h3><p class="stat">Una línea por estudiante: <b>Apellidos y nombres</b> o <b>RUDE [tab] Apellidos y nombres</b> (copia desde Excel).</p><textarea id="pt"></textarea>
    <div class="actions"><button type="button" class="btn sec" id="x">Cancelar</button><button type="button" class="btn" id="o">Agregar</button></div>`, f => {
    f.querySelector('#x').onclick = closeDlg;
    f.querySelector('#o').onclick = () => {
      let n = 0;
      f.querySelector('#pt').value.split(/\r?\n/).forEach(line => {
        line = line.trim(); if (!line) return;
        let rude = '', nombre = line; const m = /^(\d{10,})\s+(.+)$/.exec(line.replace(/\t/g, ' '));
        if (m) { rude = m[1]; nombre = m[2]; } else if (line.includes('\t')) { const p = line.split('\t').map(x => x.trim()).filter(Boolean); if (p.length > 1 && /^\d+$/.test(p[0])) { rude = p[0]; nombre = p.slice(1).join(' '); } }
        nombre = nombre.trim().toUpperCase();
        if (Core.findStudent(c, rude, nombre)) return;
        c.students.push({ id: Core.uid(), rude, nombre, genero: '', retirado: false }); n++;
      });
      save(c); closeDlg(); render(); toast(`${n} estudiantes agregados`);
    };
  });
}

/* ---------- cursos ---------- */
function courseListDlg() {
  openDlg(`<h3>Cursos</h3><div class="clist">${db.courses.map(c => `<button type="button" class="${c.id === db.current ? 'cur' : ''}" data-id="${c.id}">${esc(Core.cursoLabel(c))}<small>Modelo ${Core.modeloDe(c.grado)} · ${c.students.length} est. · ${Object.keys(c.notas).filter(k => Core.hasData(c, k)).length} áreas con notas</small></button>`).join('') || '<p class="stat">Aún no hay cursos.</p>'}</div>
    <div class="actions"><button type="button" class="btn sec" id="x">Cerrar</button><button type="button" class="btn" id="n">+ Nuevo curso</button></div>`, f => {
    f.querySelector('#x').onclick = closeDlg; f.querySelector('#n').onclick = newCourseDlg;
    f.querySelectorAll('[data-id]').forEach(b => b.onclick = () => { db.current = b.dataset.id; persist(); closeDlg(); render(); });
  });
}
function newCourseDlg() {
  openDlg(`<h3>Nuevo curso</h3><div class="row"><label>Curso<select id="g">${[1, 2, 3, 4, 5, 6].map(g => `<option value="${g}">${g}° Secundaria</option>`).join('')}</select></label><label>Paralelo<select id="p">${PAR.map(p => `<option>${p}</option>`).join('')}</select></label></div>
    <p class="stat" id="mod"></p><div class="actions"><button type="button" class="btn sec" id="x">Cancelar</button><button class="btn">Crear</button></div>`, f => {
    f.querySelector('#x').onclick = closeDlg;
    const upd = () => { f.querySelector('#mod').textContent = `Usará el Modelo ${Core.modeloDe(+f.querySelector('#g').value)} (${Core.areasDe(+f.querySelector('#g').value).length} áreas).`; };
    f.querySelector('#g').onchange = upd; upd();
  }, f => {
    const c = ensureCourse(+f.querySelector('#g').value, f.querySelector('#p').value);
    db.current = c.id; save(c); closeDlg(); render();
  });
}
function generalDlg() {
  openDlg(`<h3>Datos generales</h3><label>Unidad educativa<input id="u" value="${esc(db.config.unidad)}"></label><label>Gestión<input id="y" inputmode="numeric" value="${esc(db.config.gestion)}"></label>
    <div class="actions"><button type="button" class="btn sec" id="x">Cancelar</button><button class="btn">Guardar</button></div>`, f => { f.querySelector('#x').onclick = closeDlg; }, f => {
    db.config.unidad = f.querySelector('#u').value.trim().toUpperCase(); db.config.gestion = f.querySelector('#y').value.trim() || db.config.gestion;
    persist(); closeDlg(); render();
  });
}

/* ---------- subir notas de un profesor (.xlsm) con validación ---------- */
let upPreset = null;
async function handleXlsm(files) {
  const preset = upPreset; upPreset = null;
  for (const file of files) {
    let p;
    try { p = Core.parseProfesor(await XL.readWorkbook(await file.arrayBuffer())); }
    catch (e) { toast(`${file.name}: ${e.message || 'no se pudo leer'}`); continue; }
    await uploadDlg(file.name, p, preset);
  }
}
function validar(p, g, par, key) {
  const errs = [], warns = [];
  if (!g || !par || !key) return { pend: true, errs, warns };
  const cur = p.curso;
  if (!cur) warns.push(`El archivo no indica un curso reconocible (dice «${esc(p.cursoTxt)}»).`);
  else if (cur.grado !== g || (cur.paralelo && cur.paralelo !== par)) errs.push(`El archivo es de <b>${cur.grado}° ${esc(cur.paralelo)}</b> (dice «${esc(p.cursoTxt)}») y elegiste <b>${g}° ${par}</b>.`);
  if (!p.area) warns.push(`No reconozco el área del archivo (dice «${esc(p.areaTxt)}»).`);
  else if (p.area !== key) errs.push(`El archivo es del área <b>${esc(Core.AREA[p.area].nombre)}</b> (dice «${esc(p.areaTxt)}») y elegiste <b>${esc(Core.AREA[key].nombre)}</b>.`);
  if (/PRIMARIA/.test(Core.norm(p.nivel))) errs.push('El archivo es de nivel Primaria.');
  if (p.gestion && db.config.gestion && String(p.gestion) !== String(db.config.gestion)) warns.push(`La gestión del archivo es ${esc(p.gestion)} y la app trabaja con ${esc(db.config.gestion)}.`);
  const c = db.courses.find(x => x.id === Core.cursoId(g, par));
  if (c && c.students.length) {
    const m = p.alumnos.filter(a => Core.findStudent(c, a.rude, a.nombre)).length;
    if (p.alumnos.length && m < p.alumnos.length * 0.5) errs.push(`Solo <b>${m} de ${p.alumnos.length}</b> estudiantes del archivo están en ${g}° ${par}: la lista no coincide con el curso.`);
  }
  return { pend: false, errs, warns };
}
function uploadDlg(fileName, p, preset) {
  return new Promise(resolve => {
    let done = false; const end = () => { if (done) return; done = true; resolve(); closeDlg(); };
    const tInfo = TRIM.map(t => `${t}T ${p.trimestres[t] ? '✓ ' + p.trimestres[t] : '—'}`).join(' · ');
    const opts = (arr, sel, ph) => `<option value="">${ph}</option>` + arr.map(([v, l]) => `<option value="${v}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(l)}</option>`).join('');
    openDlg(`<h3>Subir notas de profesor</h3>
      <p class="stat">📄 <b>${esc(fileName)}</b><br>${p.alumnos.length} estudiantes · notas: ${tInfo}</p>
      <p class="hint2">Indica a qué curso y área corresponde este archivo. La app lo compara con lo que dice el archivo antes de guardar. <b>Solo se importa el 3T</b> (el 1T y 2T ya están en el centralizador).</p>
      <div class="row"><label>Curso<select id="ug">${opts([1, 2, 3, 4, 5, 6].map(g => [g, g + '° Secundaria']), preset && preset.grado, 'Elegir…')}</select></label><label>Paralelo<select id="up">${opts(PAR.map(x => [x, x]), preset && preset.paralelo, 'Elegir…')}</select></label></div>
      <label>Área<select id="ua"></select></label>
      <div id="val" class="val pend"></div>
      <label class="chk hidden" id="ovw"><input type="checkbox" id="ov"> Es correcto, importar de todos modos</label>
      <label class="chk hidden" id="addw"><input type="checkbox" id="add"> <span id="addt"></span></label>
      <div class="actions"><button type="button" class="btn sec" id="x">Cancelar</button><button type="button" class="btn" id="o" disabled>Importar</button></div>`, f => {
      const ug = f.querySelector('#ug'), up = f.querySelector('#up'), ua = f.querySelector('#ua'), box = f.querySelector('#val'), btn = f.querySelector('#o');
      const fillAreas = (keep) => {
        const g = +ug.value, lista = g ? Core.areasDe(g) : Core.AREAS;
        ua.innerHTML = opts(lista.map(a => [a.key, a.nombre]), keep, 'Elegir…');
      };
      fillAreas(preset && preset.area);
      const refresh = () => {
        const g = +ug.value || 0, par = up.value, key = ua.value;
        const v = validar(p, g, par, key);
        const c = g && par ? db.courses.find(x => x.id === Core.cursoId(g, par)) : null;
        let h = '';
        const sin3 = !p.trimestres['3'];
        if (sin3) h += '<div class="e">⛔ El archivo todavía no tiene notas del 3T: no hay nada que importar.</div>';
        if (v.pend) h = 'Elige curso, paralelo y área para validar el archivo.';
        else {
          v.errs.forEach(e => { h += `<div class="e">⛔ ${e}</div>`; });
          v.warns.forEach(e => { h += `<div class="w">⚠ ${e}</div>`; });
          if (!v.errs.length && !v.warns.length) h += `<div class="o">✓ Coincide: ${g}° ${esc(par)} · ${esc(Core.AREA[key].nombre)}${p.docente ? ' · ' + esc(p.docente) : ''}</div>`;
          if (!sin3 && c && Core.hasTrim(c, key, '3')) h += '<div class="w">Esta área ya tiene notas del 3T: se reemplazarán.</div>';
          const faltan = c && c.students.length ? p.alumnos.filter(a => !Core.findStudent(c, a.rude, a.nombre)) : [];
          const nuevos = faltan.length;
          if (nuevos) h += `<div class="w">No están en el curso: ${faltan.slice(0, 3).map(a => esc(a.nombre)).join('; ')}${nuevos > 3 ? '…' : ''}. Sus notas no se guardarán salvo que marques agregarlos.</div>`;
          f.querySelector('#addw').classList.toggle('hidden', !nuevos);
          f.querySelector('#addt').textContent = `Agregar ${nuevos} estudiante(s) del archivo que no están en el curso`;
        }
        box.className = 'val ' + (v.pend ? 'pend' : v.errs.length ? 'err' : v.warns.length ? 'warn' : 'ok');
        box.innerHTML = h;
        const needOv = !v.pend && (v.errs.length > 0);
        f.querySelector('#ovw').classList.toggle('hidden', !needOv);
        if (!needOv) f.querySelector('#ov').checked = false;
        btn.disabled = v.pend || sin3 || (needOv && !f.querySelector('#ov').checked);
      };
      ug.onchange = () => { fillAreas(ua.value); refresh(); };
      up.onchange = ua.onchange = refresh;
      f.querySelector('#ov').onchange = refresh;
      f.querySelector('#x').onclick = end;
      btn.onclick = () => {
        const g = +ug.value, par = up.value, key = ua.value;
        const sel = ['3'];
        const r = aplicarProfesor(p, fileName, g, par, key, sel, f.querySelector('#add').checked || !(db.courses.find(x => x.id === Core.cursoId(g, par)) || { students: [] }).students.length);
        toast(`${Core.AREA[key].corto} · ${Core.cursoLabel({ grado: g, paralelo: par })}: ${r.notas} notas del 3T${r.nuevos ? ` · ${r.nuevos} estudiantes nuevos` : ''}`);
        end();
      };
      refresh();
    });
    dlg().addEventListener('close', end, { once: true });
  });
}
function aplicarProfesor(p, fileName, g, par, key, trims, addNew) {
  const c = ensureCourse(g, par);
  let nuevos = 0, notas = 0;
  const sidDe = new Map();
  for (const a of p.alumnos) {
    let s = Core.findStudent(c, a.rude, a.nombre);
    if (!s && addNew) { s = { id: Core.uid(), rude: a.rude, nombre: a.nombre.toUpperCase(), genero: a.genero, retirado: false }; c.students.push(s); nuevos++; }
    if (!s) continue;
    if (!s.rude && a.rude) s.rude = a.rude;
    if (a.retirado && !s.retirado) { s.retirado = true; if (!(s.obs || '').trim()) s.obs = 'RETIRADO'; }
    if (!s.retirado) sidDe.set(a, s);
  }
  const area = c.notas[key] = c.notas[key] || { docente: '', archivo: '', fecha: 0, t: { 1: {}, 2: {}, 3: {} } };
  for (const t of trims) {
    area.t[t] = {};
    for (const [a, s] of sidDe) if (typeof a.notas[t] === 'number') { area.t[t][s.id] = a.notas[t]; notas++; }
  }
  c.students.forEach(s => { if (s.retirado) Core.borrarNotas(c, s.id); });
  area.docente = area.docente || p.docente; area.archivo = fileName; area.fecha = Date.now();
  if (!db.config.unidad && p.unidad) db.config.unidad = p.unidad.toUpperCase();
  db.current = c.id; per = trims[trims.length - 1] || per;
  save(c); render();
  return { notas, nuevos };
}

/* ---------- importar centralizador existente (.xlsx) ---------- */
async function handleCent(files) {
  for (const file of files) {
    let lista, docentes;
    try { const hojas = await XL.readWorkbook(await file.arrayBuffer()); lista = Core.parseCentralizador(hojas); docentes = Core.parseDocentes(hojas); }
    catch (e) { toast(`${file.name}: no se pudo leer`); continue; }
    if (!lista.length) { toast(`${file.name}: no reconozco hojas de centralizador (curso en C2 y áreas en la fila 6)`); continue; }
    const ok = await confirmDlg('Importar centralizador', `Se importarán <b>${lista.length} curso(s)</b> (${lista.map(x => `${x.curso.grado}°${x.curso.paralelo}`).join(', ')}) con sus estudiantes, notas por área${docentes.length ? ' y docentes de la hoja BD_PROF' : ''}. Las notas que traiga el archivo reemplazarán a las actuales de esos trimestres.`, 'Importar');
    if (!ok) continue;
    const r = Core.importarCentral(db, lista, docentes, file.name);
    r.cursos.forEach(c => { c.updatedAt = Date.now(); });
    if (!db.config.unidad) db.config.unidad = 'LOS ANDES MAÑANA';
    if (!db.courses.some(c => c.id === db.current)) db.current = db.courses[0].id;
    persist(); Sync.queue();
    per = r.ultimo; render(); toast(`Centralizador importado: ${r.cursos.length} cursos · ${r.notas} notas`);
  }
}

/* ---------- exportar ---------- */
async function exportCurso(all) {
  const list = all ? db.courses : [C()].filter(Boolean);
  if (!list.length) { toast('No hay cursos para exportar'); return; }
  try {
    toast('Generando Excel…');
    const { blob, avisos } = await ModeloXlsx.construir(list, db.config);
    download(blob, all ? `Centralizador ${db.config.gestion} todos los cursos.xlsx` : `Centralizador ${db.config.gestion} ${list[0].grado}${list[0].paralelo} Sec.xlsx`);
    toast(avisos.length ? 'Excel listo. Aviso: ' + avisos.join('; ') : `Excel listo: ${list.length} hoja(s) en formato del modelo`);
  } catch (e) { console.error(e); toast('No se pudo exportar: ' + e.message); }
}
/* PDF de la vista general: título + tabla completa (N°, nombres, áreas con docente y 1T/2T/3T/PROM,
   y al final Reprobadas / Promedio / Puesto anuales). Oficio horizontal, mismos colores de la pantalla. */
const NOTA_COL = { 'n-r': ['#FF7D7D', '#FFFFFF'], 'n-y': ['#FFFF00', '#000000'], 'n-g': ['#595959', '#FFFFFF'], 'n-v': ['#66FF66', '#000000'] };
function pdfPaginaCurso(c) {
  const areas = Core.areasDe(c.grado), nA = areas.length, n = c.students.length, P = ['1', '2', '3', 'A'];
  const W = 936, H = 612, M = 18, TOP = 44;
  const wN = 16, wName = 130, wS = 22, wO = 70, cw = (W - 2 * M - wN - wName - 3 * wS - wO) / (nA * 4);
  const h1 = 34, h2 = 22, h3 = 10, head = h1 + h2 + h3;
  const rowH = Math.min(14.5, (H - M - 6 - TOP - head) / n), fs = Math.min(7.4, rowH * 0.52);
  const pg = new PDFW.Page(W, H), LN = '#8f8f8f';
  pg.text(`${c.grado}° ${c.paralelo} SECUNDARIA  ·  CENTRALIZADOR DE NOTAS ${db.config.gestion}`, W / 2, 28, 15, { bold: true, align: 'center' });
  let x = M; const y0 = TOP;
  // encabezados fijos
  pg.rect(x, y0, wN, head, '#4E7D2E', LN); pg.box('N°', x, y0, wN, head, 6.5, { bold: true, color: '#FFFFFF' }); x += wN;
  pg.rect(x, y0, wName, head, '#4E7D2E', LN); pg.box('APELLIDOS Y NOMBRES', x, y0, wName, head, 7.5, { bold: true, color: '#FFFFFF' }); x += wName;
  const xAreas = x;
  areas.forEach((a, i) => {
    const bg = i % 2 === 0 ? '#BDFFFF' : '#FFFFFF', ax = xAreas + i * 4 * cw, docente = (c.notas[a.key] && c.notas[a.key].docente) || '';
    pg.rect(ax, y0, 4 * cw, h1, bg, LN); pg.box(a.nombre + (a.prom ? '' : ' *'), ax, y0, 4 * cw, h1, 6.2, { bold: true });
    pg.rect(ax, y0 + h1, 4 * cw, h2, bg, LN); pg.box(docente, ax, y0 + h1, 4 * cw, h2, 5.4);
    ['1T', '2T', '3T', 'PROM'].forEach((t, k) => { pg.rect(ax + k * cw, y0 + h1 + h2, cw, h3, bg, LN); pg.box(t, ax + k * cw, y0 + h1 + h2, cw, h3, 5.2, { bold: true, color: '#1D5FA8' }); });
  });
  const xS = xAreas + nA * 4 * cw;
  ['REPROBADAS ANUAL', 'PROMEDIO ANUAL', 'PUESTO ANUAL'].forEach((t, k) => { pg.rect(xS + k * wS, y0, wS, head, '#E2EFD9', LN); pg.vtext(t, xS + k * wS + wS / 2, y0 + head / 2, head - 6, 7.5, { bold: true }); });
  pg.rect(xS + 3 * wS, y0, wO, head, '#E2EFD9', LN); pg.box('OBSERVACIONES', xS + 3 * wS, y0, wO, head, 7, { bold: true });
  // filas
  const pu = Core.puestos(c, 'A');
  c.students.forEach((s, r) => {
    const y = y0 + head + r * rowH, base = s.retirado ? '#E49EDD' : '#FFFFFF', ty = y + rowH / 2 + fs * 0.35;
    pg.rect(M, y, wN, rowH, base, LN); pg.text(String(r + 1), M + wN / 2, ty, fs, { align: 'center' });
    pg.rect(M + wN, y, wName, rowH, base, LN); pg.fit(s.nombre + (s.retirado ? ' (R)' : ''), M + wN + 2, ty, wName - 4, fs + 0.4, { bold: !!s.retirado });
    areas.forEach((a, i) => P.forEach((t, k) => {
      const v = Core.valor(c, a.key, t, s.id), nc = NOTA_COL[noteClass(v)];
      const bg = nc ? nc[0] : (s.retirado ? '#E49EDD' : (i % 2 === 0 ? '#BDFFFF' : '#FFFFFF'));
      const cx = xAreas + (i * 4 + k) * cw;
      pg.rect(cx, y, cw, rowH, bg, LN);
      if (v != null) pg.text(String(v), cx + cw / 2, ty, fs, { align: 'center', bold: t === 'A', color: nc ? nc[1] : '#000000' });
    }));
    const R = Core.resumenEst(c, 'A', s.id), pn = NOTA_COL[noteClass(R.prom)];
    const vals = [[R.repro ? String(R.repro) : '', R.repro ? '#B3261E' : '#000000', null], [fmt1(R.prom), pn ? pn[1] : '#000000', pn ? pn[0] : null], [puestoTxt(pu[s.id]), '#000000', null]];
    vals.forEach(([t, fc, bgc], k) => {
      pg.rect(xS + k * wS, y, wS, rowH, bgc || (s.retirado ? '#E49EDD' : '#EEF2FF'), LN);
      if (t) pg.text(t, xS + k * wS + wS / 2, ty, fs + 0.2, { align: 'center', bold: true, color: fc });
    });
    pg.rect(xS + 3 * wS, y, wO, rowH, s.retirado ? '#E49EDD' : '#FFFFFF', LN);
    const ot = (s.obs || '').replace(/\s+/g, ' ').trim() || (s.retirado ? 'RETIRADO' : '');
    if (ot) pg.fit(ot, xS + 3 * wS + 2, ty, wO - 4, fs, {});
  });
  const yEnd = y0 + head + n * rowH + 8;
  pg.text('Colores: menor a 51 rojo · 50 gris · menor a 35 amarillo · mayor a 100 verde · (R) retirado' + (areas.some(a => !a.prom) ? ' · * no entra en promedios' : ''), M, yEnd, 5.6, { color: '#555555' });
  pg.text(new Date().toLocaleDateString('es-BO'), W - M, yEnd, 5.6, { align: 'right', color: '#555555' });
  return pg;
}
function exportPdfGeneral(c) {
  if (!c.students.length) { toast('Este curso aún no tiene estudiantes'); return; }
  download(PDFW.build([pdfPaginaCurso(c)]), `Centralizador ${db.config.gestion} ${c.grado}${c.paralelo} Sec.pdf`);
}
function exportPdfTodos() {
  const lista = db.courses.filter(c => c.students.length);
  if (!lista.length) { toast('No hay cursos con estudiantes para exportar'); return; }
  download(PDFW.build(lista.map(pdfPaginaCurso)), `Centralizador ${db.config.gestion} todos los cursos.pdf`);
  toast(`PDF con ${lista.length} curso(s)` + (db.courses.length > lista.length ? ` (se omitieron ${db.courses.length - lista.length} sin estudiantes)` : ''));
}
function exportJson() { download(new Blob([JSON.stringify(db)], { type: 'application/json' }), `centralizador-respaldo-${new Date().toISOString().slice(0, 10)}.json`); }

/* ---------- menú y arranque ---------- */
const MENU = {
  async general() { generalDlg(); },
  nuevo() { newCourseDlg(); },
  subir() { pickFiles('#fileXlsm'); },
  'imp-cent'() { pickFiles('#fileCent'); },
  'exp-curso'() { exportCurso(false); },
  'exp-pdf-todos'() { exportPdfTodos(); },
  'exp-pdf'() { const c = C(); if (c) exportPdfGeneral(c); else toast('Elige un curso'); },
  'exp-todos'() { exportCurso(true); },
  'exp-json'() { exportJson(); },
  'imp-json'() { pickFiles('#fileJson'); },
  async borrar() {
    const c = C(); if (!c) return;
    if (!await confirmDlg('Eliminar curso', `Se eliminará <b>${esc(Core.cursoLabel(c))}</b> con todos sus estudiantes y notas (también en la nube).`, 'Eliminar', true)) return;
    db.tombstones = (db.tombstones || []).filter(t => t.id !== c.id).concat({ id: c.id, updatedAt: Date.now() });
    db.courses = db.courses.filter(x => x !== c); db.current = db.courses[0] ? db.courses[0].id : null;
    persist(); Sync.queue(); render();
  }
};
function init() {
  db = load();
  document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); });
  $('#courseSel').onclick = courseListDlg;
  $('#btnSync').onclick = () => Sync.dialog();
  const menu = $('#menu');
  $('#btnMenu').onclick = e => { e.stopPropagation(); menu.classList.toggle('hidden'); };
  document.addEventListener('click', () => menu.classList.add('hidden'));
  menu.querySelectorAll('button').forEach(b => b.onclick = () => { menu.classList.add('hidden'); MENU[b.dataset.act](); });
  $('#fileXlsm').onchange = e => { const f = [...e.target.files]; if (f.length) handleXlsm(f); };
  $('#fileCent').onchange = e => { const f = [...e.target.files]; if (f.length) handleCent(f); };
  $('#fileJson').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const d = normalizeDB(JSON.parse(await f.text())); if (!await confirmDlg('Restaurar copia', 'Se reemplazarán los datos de este dispositivo.', 'Restaurar', true)) return; d.courses.forEach(c => { c.updatedAt = Date.now(); }); db = d; persist(); Sync.queue(); render(); toast('Copia restaurada'); }
    catch (err) { toast('El archivo no es una copia válida'); }
  };
  render();
  Sync.init();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
window.addEventListener('DOMContentLoaded', init);
