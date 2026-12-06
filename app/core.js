'use strict';
/* Lógica pura del centralizador (sin DOM): catálogo de áreas, lectura de los .xlsm de los profesores,
   lectura de centralizadores existentes y cálculos. Se prueba también desde Node. */
const Core = (() => {
  const norm = t => String(t == null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const PASA = 50.4;                       // reprobada si es menor a 50,4 (igual que el centralizador)
  const isLow = n => typeof n === 'number' && n < PASA;

  /* ---------- catálogo ---------- */
  // prom:false → no entra en promedios ni reprobadas (Computación, igual que en los modelos)
  const AREAS = [
    { key: 'LE', nombre: 'COMUNICACIÓN Y LENGUAJES', corto: 'Comunicación', prom: true },
    { key: 'EX', nombre: 'LENGUA EXTRANJERA', corto: 'L. Extranjera', prom: true },
    { key: 'SO', nombre: 'CIENCIAS SOCIALES', corto: 'C. Sociales', prom: true },
    { key: 'EF', nombre: 'EDUCACIÓN FÍSICA Y DEPORTES', corto: 'Ed. Física', prom: true },
    { key: 'MU', nombre: 'EDUCACIÓN MUSICAL', corto: 'Ed. Musical', prom: true },
    { key: 'AP', nombre: 'ARTES PLÁSTICAS Y VISUALES', corto: 'Artes Plásticas', prom: true },
    { key: 'MA', nombre: 'MATEMÁTICA', corto: 'Matemática', prom: true },
    { key: 'TE', nombre: 'TÉCNICA TECNOLÓGICA GENERAL', corto: 'Téc. Tecnológica', prom: true },
    { key: 'CN', nombre: 'CIENCIAS NATURALES', corto: 'C. Naturales', prom: true },
    { key: 'FI', nombre: 'FÍSICA', corto: 'Física', prom: true },
    { key: 'QU', nombre: 'QUÍMICA', corto: 'Química', prom: true },
    { key: 'PF', nombre: 'COSMOVISIONES, FILOSOFÍA Y PSICOLOGÍA', corto: 'Cosmov. y Filos.', prom: true },
    { key: 'RE', nombre: 'VALORES, ESPIRITUALIDAD Y RELIGIONES', corto: 'Valores y Relig.', prom: true },
    { key: 'CO', nombre: 'COMPUTACIÓN', corto: 'Computación', prom: false }
  ];
  const AREA = Object.fromEntries(AREAS.map(a => [a.key, a]));
  // Modelo 1: 1.º y 2.º · Modelo 2: 3.º a 6.º (mismo orden que los centralizadores)
  const MODELOS = {
    1: ['LE', 'EX', 'SO', 'EF', 'MU', 'AP', 'MA', 'TE', 'CN', 'PF', 'RE', 'CO'],
    2: ['LE', 'EX', 'SO', 'EF', 'MU', 'AP', 'MA', 'CN', 'FI', 'QU', 'PF', 'RE', 'CO']
  };
  const modeloDe = grado => (grado <= 2 ? 1 : 2);
  const areasDe = grado => MODELOS[modeloDe(grado)].map(k => AREA[k]);

  // reconoce el área a partir del texto del archivo (varias formas de escribirla)
  const AREA_RX = [
    ['EF', /EDUCACION FISICA|FISICA Y DEPORTE|DEPORTES?/],
    ['EX', /EXTRANJERA|INGLES|FRANCES/],
    ['LE', /COMUNICACION|LENGUAJE|LENGUAS? (CASTELLANA|ORIGINARIA)/],
    ['SO', /SOCIALES|HISTORIA|GEOGRAFIA/],
    ['MU', /MUSIC/],
    ['AP', /ARTES? PLASTICA|ARTES VISUALES|DIBUJO/],
    ['MA', /MATEMATICA/],
    ['TE', /TECNICA TECNOLOG|TECNOLOGICA GENERAL/],
    ['CN', /CIENCIAS NATURALES|BIOLOGIA|GEOGRAFIA/],
    ['FI', /^FISICA$|^FISICA | FISICA$/],
    ['QU', /QUIMICA/],
    ['PF', /COSMOVISION|FILOSOFIA|PSICOLOGIA/],
    ['RE', /VALORES|ESPIRITUALIDAD|RELIGION/],
    ['CO', /COMPUTACION|INFORMATICA|TIC\b/]
  ];
  function detectArea(txt) {
    const n = norm(txt);
    if (!n) return null;
    for (const [k, rx] of AREA_RX) if (rx.test(n)) return k;
    return null;
  }

  /* ---------- curso ---------- */
  const ORD = { PRIMERO: 1, PRIMER: 1, SEGUNDO: 2, TERCERO: 3, TERCER: 3, CUARTO: 4, QUINTO: 5, SEXTO: 6 };
  function detectCurso(txt) {
    const n = norm(txt);
    if (!n) return null;
    let grado = null, rest = n;
    const m = /^(PRIMERO|PRIMER|SEGUNDO|TERCERO|TERCER|CUARTO|QUINTO|SEXTO)\b\s*(.*)$/.exec(n);
    if (m) { grado = ORD[m[1]]; rest = m[2]; }
    else {
      const d = /^(\d)\s*(?:[ºO°]|\b)\s*(.*)$/.exec(n);
      if (d && +d[1] >= 1 && +d[1] <= 6) { grado = +d[1]; rest = d[2]; }
    }
    if (!grado) return null;
    const p = /^([A-F])\b/.exec(rest.replace(/^(PARALELO|SEC|SECUNDARIA)\s+/, ''));
    return { grado, paralelo: p ? p[1] : '' };
  }
  const cursoId = (g, p) => `${g}${p}`;
  const cursoLabel = c => `${c.grado}° ${c.paralelo} Sec`;

  /* ---------- hojas ---------- */
  const cell = (sh, r, c) => (sh.cells[r] && sh.cells[r][c] !== undefined ? sh.cells[r][c] : null);
  const txt = v => (v == null ? '' : typeof v === 'object' ? '' : String(v).trim());
  const findSheet = (sheets, rx) => sheets.find(s => rx.test(norm(s.name)));
  function numVal(v) {
    if (typeof v === 'number') return v;
    if (typeof v === 'string' && /^\d+([.,]\d+)?$/.test(v.trim())) return parseFloat(v.replace(',', '.'));
    return null;
  }

  /* ---------- archivo del profesor (.xlsm) ---------- */
  function parseProfesor(sheets) {
    const ini = findSheet(sheets, /^INICIO$/);
    if (!ini) throw new Error('No encuentro la hoja "Inicio": no parece un libro de notas de profesor.');
    const f = {};
    for (let r = 1; r <= 25; r++) {   // más abajo hay listas de opciones, no datos
      const lab = norm(cell(ini, r, 3));
      const val = txt(cell(ini, r, 4));
      if (!lab || !val) continue;
      if (/^MAESTR/.test(lab)) f.docente = f.docente || val;
      else if (lab === 'CURSO') f.cursoTxt = f.cursoTxt || val;
      else if (lab === 'AREA') f.areaTxt = f.areaTxt || val;
      else if (lab === 'NIVEL') f.nivel = f.nivel || val;
      else if (lab === 'GESTION') f.gestion = f.gestion || val;
      else if (/^UNIDAD EDUCATIVA/.test(lab)) f.unidad = f.unidad || val;
    }
    const curso = detectCurso(f.cursoTxt), area = detectArea(f.areaTxt);

    // estudiantes: hoja Filiacion (RUDE, nombre, género)
    const fil = findSheet(sheets, /^FILIACION$/);
    if (!fil) throw new Error('No encuentro la hoja "Filiacion" con la lista de estudiantes.');
    let hr = 0, cN = 3, cR = 6, cG = 5;
    for (let r = 1; r <= 20 && !hr; r++) for (let c = 1; c <= 20; c++) {
      if (norm(cell(fil, r, c)) === 'RUDE') {
        hr = r; cR = c;
        for (let k = 1; k <= 20; k++) {
          const h = norm(cell(fil, r, k));
          if (/^APELLIDOS/.test(h)) cN = k;
          if (/^GENERO/.test(h)) cG = k;
        }
        break;
      }
    }
    if (!hr) throw new Error('La hoja "Filiacion" no tiene la columna Rude.');
    const alumnos = [], filaDe = {};
    for (let r = hr + 1; r <= hr + 60; r++) {
      const nombre = txt(cell(fil, r, cN));
      if (!nombre || nombre === '0') continue;
      const rude = txt(cell(fil, r, cR));
      alumnos.push({ rude: rude === '0' ? '' : rude, nombre, genero: txt(cell(fil, r, cG)), retirado: false, notas: {}, _row: r });
      filaDe[r] = alumnos[alumnos.length - 1];
    }
    // notas: promedio trimestral de cada hoja "n°Trimestre"
    const trimestres = { 1: 0, 2: 0, 3: 0 };
    for (let t = 1; t <= 3; t++) {
      const sh = sheets.find(s => new RegExp(`^${t} TRIMESTRE$`).test(norm(s.name)));
      if (!sh) continue;
      let cP = 56;
      for (let c = 1; c <= 80; c++) if (/PROMEDIO/.test(norm(cell(sh, 1, c)))) { cP = c; break; }
      for (const r in filaDe) {
        const a = filaDe[r];
        const v = numVal(cell(sh, +r, cP));
        if (v != null && v > 0) { a.notas[t] = Math.round(v); trimestres[t]++; }
        for (let c = cP + 1; c <= cP + 4; c++) if (norm(cell(sh, +r, c)) === 'RETIRADO') a.retirado = true;
      }
    }
    alumnos.forEach(a => delete a._row);
    return { docente: f.docente || '', unidad: f.unidad || '', nivel: f.nivel || '', gestion: f.gestion || '',
      cursoTxt: f.cursoTxt || '', areaTxt: f.areaTxt || '', curso, area, alumnos, trimestres };
  }

  /* ---------- centralizador existente (.xlsx de los modelos 1 y 2) ---------- */
  function parseCentralizador(sheets) {
    const out = [];
    for (const sh of sheets) {
      const curso = detectCurso(txt(cell(sh, 2, 3))) || detectCurso(sh.name);
      if (!curso || !curso.paralelo) continue;
      // áreas: fila 6 (nombre), fila 7 (docente); cada área ocupa 4 columnas 1T 2T 3T PROM
      const bloques = [];
      for (let c = 5; c <= 80; c++) {
        const k = detectArea(txt(cell(sh, 6, c)));
        const h = norm(cell(sh, 8, c));
        if (k && /^1 ?T$/.test(h)) bloques.push({ key: k, col: c, docente: txt(cell(sh, 7, c)) });
      }
      const alumnos = [];
      for (let r = 10; r <= 60; r++) {
        const nombre = txt(cell(sh, r, 3));
        if (!nombre || /^[=#]/.test(nombre)) continue;
        if (!/^\d+$/.test(txt(cell(sh, r, 1)))) continue;
        alumnos.push({ rude: txt(cell(sh, r, 2)), nombre, obs: txt(cell(sh, r, 75)), row: r });
      }
      const areas = {};
      for (const b of bloques) {
        const a = { docente: b.docente, t: { 1: {}, 2: {}, 3: {} } };
        alumnos.forEach((al, i) => {
          for (let t = 1; t <= 3; t++) {
            const v = numVal(cell(sh, al.row, b.col + t - 1));
            if (v != null && v > 0) a.t[t][i] = Math.round(v);
          }
        });
        areas[b.key] = a;
      }
      out.push({ curso, sheet: sh.name, alumnos: alumnos.map(a => ({ rude: a.rude, nombre: a.nombre, obs: a.obs })), areas });
    }
    return out;
  }


  /* docentes por curso y área: hoja BD_PROF del centralizador original (CURSO | MATERIA | PROFESOR) */
  function parseDocentes(sheets) {
    const sh = findSheet(sheets, /^BD PROF$/);
    if (!sh) return [];
    const out = [];
    for (let r = 1; r <= sh.maxR; r++) {
      const curso = detectCurso(txt(cell(sh, r, 2))), key = detectArea(txt(cell(sh, r, 3))), d = txt(cell(sh, r, 4)).replace(/\s+/g, ' ');
      if (curso && curso.paralelo && key) out.push({ curso, key, docente: d });
    }
    return out;
  }

  /* ---------- estudiantes y notas ---------- */
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  function findStudent(course, rude, nombre) {
    if (rude) { const s = course.students.find(x => x.rude && x.rude === rude); if (s) return s; }
    const n = norm(nombre);
    return n ? course.students.find(x => norm(x.nombre) === n) || null : null;
  }
  const newCourse = (grado, paralelo) => ({ id: cursoId(grado, paralelo), grado, paralelo, students: [], notas: {}, updatedAt: 0 });

  /* Un estudiante retirado no tiene notas: se eliminan todas (de todas las áreas y trimestres) */
  function borrarNotas(course, sid) {
    let n = 0;
    for (const a of Object.values(course.notas)) for (const t of [1, 2, 3]) if (a.t[t] && sid in a.t[t]) { delete a.t[t][sid]; n++; }
    return n;
  }
  const esRetiroObs = o => norm(o) === 'RETIRADO';
  const getNota = (course, key, t, sid) => { const a = course.notas[key]; return a && a.t[t] ? a.t[t][sid] : undefined; };
  function setNota(course, key, t, sid, v) {
    const a = course.notas[key] = course.notas[key] || { docente: '', archivo: '', fecha: 0, t: { 1: {}, 2: {}, 3: {} } };
    if (v == null) delete a.t[t][sid]; else a.t[t][sid] = v;
  }
  const hasTrim = (course, key, t) => { const a = course.notas[key]; return !!(a && a.t[t] && Object.keys(a.t[t]).length); };
  // promedio anual de un área: promedio de los 3 trimestres (solo si están los tres)
  function promAnualArea(course, key, sid) {
    const v = [1, 2, 3].map(t => getNota(course, key, t, sid));
    return v.every(x => typeof x === 'number') ? Math.round((v[0] + v[1] + v[2]) / 3) : undefined;
  }
  // valor de un área para un estudiante en el periodo t = 1 | 2 | 3 | 'A' (anual)
  const valor = (course, key, t, sid) => (t === 'A' ? promAnualArea(course, key, sid) : getNota(course, key, t, sid));

  function resumenEst(course, t, sid) {
    const keys = areasDe(course.grado).filter(a => a.prom).map(a => a.key);
    const vals = keys.map(k => valor(course, k, t, sid)).filter(v => typeof v === 'number');
    return { prom: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, repro: vals.filter(isLow).length, n: vals.length };
  }
  // puestos (destacados): por promedio, desempata el orden de la lista; los retirados no entran
  function puestos(course, t) {
    const rows = course.students.map((s, i) => ({ s, i, p: resumenEst(course, t, s.id).prom })).filter(r => r.p != null && !r.s.retirado);
    rows.sort((a, b) => b.p - a.p || a.i - b.i);
    const m = {};
    rows.forEach((r, k) => { m[r.s.id] = k + 1; });
    return m;
  }
  function statsArea(course, key, t) {
    const vals = course.students.filter(s => !s.retirado).map(s => valor(course, key, t, s.id)).filter(v => typeof v === 'number');
    return { n: vals.length, prom: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, repro: vals.filter(isLow).length };
  }


  const ensureCourse = (d, grado, paralelo) => {
    let c = d.courses.find(x => x.id === cursoId(grado, paralelo));
    if (!c) { c = newCourse(grado, paralelo); d.courses.push(c); d.courses.sort((a, b) => a.grado - b.grado || a.paralelo.localeCompare(b.paralelo)); }
    return c;
  };
  const emptyArea = () => ({ docente: '', archivo: '', fecha: 0, t: { 1: {}, 2: {}, 3: {} } });
  const hasData = (course, key) => [1, 2, 3].some(t => hasTrim(course, key, t));
  /* Vuelca un centralizador leído (parseCentralizador + parseDocentes) en la base. Devuelve resumen. */
  function importarCentral(d, lista, docentes, archivo) {
    let notas = 0, ultimo = '1';
    const tocados = new Set();
    for (const x of lista) {
      const c = ensureCourse(d, x.curso.grado, x.curso.paralelo), sids = [];
      tocados.add(c);
      for (const a of x.alumnos) {
        let s = findStudent(c, a.rude, a.nombre);
        if (!s) { s = { id: uid(), rude: a.rude, nombre: a.nombre.toUpperCase(), genero: '', retirado: false }; c.students.push(s); }
        if (a.obs) { s.obs = a.obs; if (esRetiroObs(a.obs)) s.retirado = true; }
        sids.push(s.id);
      }
      for (const [key, ar] of Object.entries(x.areas)) {
        const dst = c.notas[key] = c.notas[key] || emptyArea();
        for (const t of [1, 2, 3]) {
          if (!Object.keys(ar.t[t]).length) continue;
          if (t > +ultimo) ultimo = String(t);
          dst.t[t] = {};
          for (const [i, v] of Object.entries(ar.t[t])) { dst.t[t][sids[i]] = v; notas++; }
        }
        dst.docente = ar.docente || dst.docente; dst.archivo = archivo; dst.fecha = Date.now();
      }
      c.students.forEach(s => { if (s.retirado) borrarNotas(c, s.id); });   // los retirados no tienen notas
    }
    // docentes de BD_PROF (también crea los cursos que solo figuran ahí, p. ej. 6.º, sin notas)
    for (const x of docentes || []) {
      if (!areasDe(x.curso.grado).some(a => a.key === x.key)) continue;
      const c = ensureCourse(d, x.curso.grado, x.curso.paralelo);
      tocados.add(c);
      const a = c.notas[x.key] = c.notas[x.key] || emptyArea();
      if (x.docente) a.docente = x.docente;
    }
    return { notas, ultimo, cursos: [...tocados] };
  }

  /* ---------- nube: fusión por curso (gana el más reciente) ---------- */
  function mergeRemote(d, docs) {
    let changed = false;
    const tomb = new Map((d.tombstones || []).map(t => [t.id, t.updatedAt || 0]));
    for (const r of docs) {
      const local = d.courses.find(c => c.id === r.id);
      const localTime = local ? (local.updatedAt || 0) : (tomb.get(r.id) || 0);
      if (!(r.updatedAt > localTime)) continue;
      if (r.deleted) { if (local) { d.courses = d.courses.filter(c => c.id !== r.id); changed = true; } continue; }
      let parsed; try { parsed = JSON.parse(r.data); } catch (e) { continue; }
      const c = Object.assign(newCourse(parsed.grado, parsed.paralelo), parsed, { id: r.id, updatedAt: r.updatedAt });
      if (local) d.courses[d.courses.indexOf(local)] = c; else d.courses.push(c);
      changed = true;
    }
    if (changed) {
      d.courses.sort((a, b) => a.grado - b.grado || a.paralelo.localeCompare(b.paralelo));
      if (d.current && !d.courses.some(c => c.id === d.current)) d.current = d.courses[0] ? d.courses[0].id : null;
      if (!d.current && d.courses.length) d.current = d.courses[0].id;
    }
    return changed;
  }
  function pendingWrites(d, remote) {
    const out = [];
    for (const c of d.courses) {
      if (!c.updatedAt) c.updatedAt = Date.now();
      const r = remote[c.id];
      if (!r || c.updatedAt > r.updatedAt) out.push({ id: c.id, payload: { data: JSON.stringify(c), updatedAt: c.updatedAt, deleted: false } });
    }
    for (const t of d.tombstones || []) {
      const r = remote[t.id];
      if (!d.courses.some(c => c.id === t.id) && (!r || t.updatedAt > r.updatedAt)) out.push({ id: t.id, payload: { data: '', updatedAt: t.updatedAt, deleted: true } });
    }
    return out;
  }

  return { norm, PASA, isLow, AREAS, AREA, MODELOS, modeloDe, areasDe, detectArea, detectCurso, cursoId, cursoLabel,
    parseProfesor, parseCentralizador, parseDocentes, importarCentral, borrarNotas, esRetiroObs, ensureCourse, hasData, uid, findStudent, newCourse, getNota, setNota, hasTrim, promAnualArea, valor,
    resumenEst, puestos, statsArea, mergeRemote, pendingWrites };
})();
if (typeof module !== 'undefined') module.exports = Core;
