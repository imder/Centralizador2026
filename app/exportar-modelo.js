'use strict';
/* Exporta los cursos con el formato del archivo CENTRALIZADORES_MODELOS.xlsx:
   cada curso = una copia de la hoja MODELO1 (1.º–2.º) o MODELO2 (3.º–6.º) con sus fórmulas, formatos condicionales y columnas originales.
   Se rellenan nombres, RUDE, docentes, notas y observaciones; y en cada celda con fórmula se guarda también el valor calculado
   (para que se vea bien aunque el programa no recalcule). Al abrir en Excel se recalcula todo. */
const ModeloXlsx = (() => {
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  // primera columna (1T) de cada área en cada modelo
  const COLS = {
    1: { LE: 5, EX: 9, SO: 13, EF: 17, MU: 21, AP: 25, MA: 29, TE: 33, CN: 37, PF: 49, RE: 53, CO: 57 },
    2: { LE: 5, EX: 9, SO: 13, EF: 17, MU: 21, AP: 25, MA: 29, CN: 37, FI: 41, QU: 45, PF: 49, RE: 53, CO: 57 }
  };
  const BLOQUES = []; for (let c = 5; c <= 57; c += 4) BLOQUES.push(c);
  const F0 = 10, MAXF = 40;                       // filas 10 a 49
  const PASA = Core.PASA;
  const L = XW.colL;
  const ERR = m => ({ err: m });
  const ESTADOS_BAJA = ['RETIRADO', 'NO INCORPORADO', 'CAMBIO PARALELO'];   // los cuenta la fórmula B55 de la plantilla

  let plantilla = null;
  async function cargar() {
    if (plantilla) return plantilla;
    const bin = atob(PLANTILLA_B64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const z = await XL.unzip(u8.buffer);
    plantilla = {};
    for (const n of ['xl/workbook.xml', 'xl/styles.xml', 'xl/theme/theme1.xml', 'xl/sharedStrings.xml', 'xl/metadata.xml', 'docProps/core.xml', 'xl/worksheets/modelo1.xml', 'xl/worksheets/modelo2.xml'])
      plantilla[n] = z.text(n);
    return plantilla;
  }

  /* ---------- edición de celdas ---------- */
  function limpiar(el, tambienF) {
    for (const ch of [...el.childNodes]) { const n = ch.localName; if (n === 'v' || n === 'is' || (tambienF && n === 'f')) el.removeChild(ch); }
  }
  function nuevo(doc, name, text) { const e = doc.createElementNS(NS, name); if (text != null) e.textContent = text; return e; }
  function setTexto(doc, el, txt) {                  // celda sin fórmula
    limpiar(el);
    if (txt === '' || txt == null) { el.removeAttribute('t'); return; }
    el.setAttribute('t', 'inlineStr');
    const is = nuevo(doc, 'is'), t = nuevo(doc, 't', txt); t.setAttribute('xml:space', 'preserve'); is.appendChild(t); el.appendChild(is);
  }
  function setNumero(doc, el, n) { limpiar(el); el.removeAttribute('t'); el.appendChild(nuevo(doc, 'v', String(n))); }
  function setCache(doc, el, val) {                  // celda con fórmula: se conserva <f> y se pone el valor calculado
    limpiar(el);
    if (val !== null && typeof val === 'object') { el.setAttribute('t', 'e'); el.appendChild(nuevo(doc, 'v', val.err)); }
    else if (typeof val === 'number') { el.removeAttribute('t'); el.appendChild(nuevo(doc, 'v', String(val))); }
    else { el.setAttribute('t', 'str'); el.appendChild(nuevo(doc, 'v', val == null ? '' : String(val))); }
  }

  /* ---------- una hoja ---------- */
  function trimestreTxt(c) {
    for (const [t, txt] of [[3, '3er TRIMESTRE'], [2, '2do TRIMESTRE']]) if (Object.keys(c.notas).some(k => Core.hasTrim(c, k, t))) return txt;
    return '1er TRIMESTRE';
  }
  function hoja(xml, c, cfg) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('La plantilla no se pudo leer');
    const mapa = new Map();
    for (const el of doc.getElementsByTagNameNS(NS, 'c')) mapa.set(el.getAttribute('r'), el);
    const E = ref => mapa.get(ref);
    const txt = (ref, v) => { const e = E(ref); if (e) setTexto(doc, e, v); };
    const num = (ref, v) => { const e = E(ref); if (e) setNumero(doc, e, v); };
    const cache = (ref, v) => { const e = E(ref); if (e) setCache(doc, e, v); };

    const modelo = Core.modeloDe(c.grado), cols = COLS[modelo];
    const areas = Core.areasDe(c.grado), prom = areas.filter(a => a.prom).map(a => a.key);
    const est = c.students.slice(0, MAXF);
    const etiqueta = `${c.grado}° ${c.paralelo} SECUNDARIA`;

    // encabezado
    txt('C2', etiqueta);
    txt('E2', `CENTRALIZADOR DE NOTAS ${cfg.gestion} - ${trimestreTxt(c)}`);
    txt('A6', `UNIDAD EDUCATIVA \n"${cfg.unidad || 'LOS ANDES MAÑANA'}" \nGESTION - ${cfg.gestion}`);
    for (const a of areas) txt(`${L(cols[a.key])}7`, (c.notas[a.key] && c.notas[a.key].docente || '').trim());

    // matriz de notas de cada fila: nota[key][t][i]
    const N = (key, t, i) => (i < est.length ? Core.getNota(c, key, String(t), est[i].id) : undefined);
    const hVal = (key, i) => {                          // =IF(G="",0,ROUND((E+F+G)/3,0))
      const g = N(key, 3, i); if (g == null) return 0;
      return Math.round(((N(key, 1, i) || 0) + (N(key, 2, i) || 0) + g) / 3);
    };
    const prom3 = [1, 2, 3].map(t => Array.from({ length: MAXF }, (_, i) => {
      const v = prom.map(k => N(k, t, i)).filter(x => typeof x === 'number');
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    }));
    const bs = Array.from({ length: MAXF }, (_, i) => prom.reduce((a, k) => a + hVal(k, i), 0) / prom.length);
    const rango = (arr, i) => {                         // RANK.EQ(x,rango,0)+COUNTIF(prefijo,x)-1
      const v = arr[i]; let mayores = 0, iguales = 0;
      for (let j = 0; j < MAXF; j++) { if (typeof arr[j] === 'number' && arr[j] > v) mayores++; if (j <= i && arr[j] === v) iguales++; }
      return mayores + iguales;
    };

    for (let i = 0; i < MAXF; i++) {
      const r = F0 + i, s = est[i];
      if (s) {
        txt(`B${r}`, s.rude || ''); txt(`C${r}`, s.nombre);
        for (const a of areas) for (let t = 1; t <= 3; t++) { const v = N(a.key, t, i); if (typeof v === 'number') num(`${L(cols[a.key] + t - 1)}${r}`, v); }
        let obs = (s.obs || '').trim(); if (s.retirado && !obs) obs = 'RETIRADO';
        txt(`BW${r}`, obs);
      }
      cache(`D${r}`, etiqueta);
      for (const b of BLOQUES) { const k = Object.keys(cols).find(x => cols[x] === b); cache(`${L(b + 3)}${r}`, k ? hVal(k, i) : 0); }
      for (let t = 1; t <= 3; t++) cache(`${L(60 + t)}${r}`, prom.filter(k => { const v = N(k, t, i); return typeof v === 'number' && v < PASA; }).length);       // BI BJ BK
      cache(`BL${r}`, prom.filter(k => { const h = hVal(k, i); return h > 0 && h < PASA; }).length);
      [1, 2, 3].forEach((t, j) => {                       // BM/BN, BO/BP, BQ/BR
        const v = prom3[j][i], cm = L(65 + 2 * j), cr = L(66 + 2 * j);
        cache(`${cm}${r}`, v == null ? '' : v);
        cache(`${cr}${r}`, v == null ? ERR('#VALUE!') : rango(prom3[j], i));
      });
      cache(`BS${r}`, bs[i]); cache(`BT${r}`, rango(bs, i));
      const a = prom3[0][i], b = prom3[1][i], av = [a, b].filter(x => x != null);
      cache(`BV${r}`, av.length ? av.reduce((x, y) => x + y, 0) / av.length : ERR('#DIV/0!'));
    }
    // fila 50: marca 1 si la columna tiene algún valor distinto de 0
    for (let col = 5; col <= 60; col++) {
      const vals = [];
      for (let i = 0; i < MAXF; i++) {
        const esH = (col - 5) % 4 === 3, k = Object.keys(cols).find(x => cols[x] === col - ((col - 5) % 4));
        if (esH) vals.push(k ? hVal(k, i) : 0);
        else if (k) { const v = N(k, ((col - 5) % 4) + 1, i); if (typeof v === 'number') vals.push(v); }
      }
      cache(`${L(col)}50`, vals.length && vals.reduce((a, b) => a + b, 0) / vals.length !== 0 ? 1 : '');
    }
    const bajas = est.filter(s => ESTADOS_BAJA.includes(((s.obs || '').trim() || (s.retirado ? 'RETIRADO' : '')).toUpperCase())).length;
    cache('C51', etiqueta); cache('C55', est.length); cache('B55', bajas); cache('BW51', est.length - bajas);
    return { xml: new XMLSerializer().serializeToString(doc), excedente: Math.max(0, c.students.length - MAXF) };
  }

  /* ---------- libro completo ---------- */
  const escXml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  async function construir(cursos, cfg) {
    const T = await cargar(), avisos = [], hojas = [];
    for (const c of cursos) {
      const r = hoja(T[`xl/worksheets/modelo${Core.modeloDe(c.grado)}.xml`], c, cfg);
      if (r.excedente) avisos.push(`${c.grado}° ${c.paralelo}: ${r.excedente} estudiante(s) no caben (el modelo tiene 40 filas)`);
      hojas.push({ name: `${c.grado}°${c.paralelo} SEC`, xml: r.xml });
    }
    if (!hojas.length) throw new Error('No hay cursos para exportar');
    hojas[0].xml = hojas[0].xml.replace('<sheetView ', '<sheetView tabSelected="1" ');
    let wb = T['xl/workbook.xml']
      .replace(/<sheets>[\s\S]*?<\/sheets>/, `<sheets>${hojas.map((h, i) => `<sheet name="${escXml(h.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>`)
      .replace(/<definedNames>[\s\S]*?<\/definedNames>/, `<definedNames>${hojas.map((h, i) => `<definedName name="_xlnm.Print_Area" localSheetId="${i}">'${escXml(h.name)}'!$A$2:$BW$51</definedName>`).join('')}</definedNames>`)
      .replace(/<calcPr[^>]*\/>/, '<calcPr calcId="191029" fullCalcOnLoad="1"/>');
    const n = hojas.length, R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const ct = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/><Override PartName="/xl/metadata.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheetMetadata+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
    const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${n + 1}" Type="${R}/theme" Target="theme/theme1.xml"/><Relationship Id="rId${n + 2}" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rId${n + 3}" Type="${R}/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId${n + 4}" Type="${R}/sheetMetadata" Target="metadata.xml"/></Relationships>`;
    const root = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;
    const files = [
      ['[Content_Types].xml', ct], ['_rels/.rels', root], ['docProps/core.xml', T['docProps/core.xml']],
      ['xl/workbook.xml', wb], ['xl/_rels/workbook.xml.rels', rels], ['xl/styles.xml', T['xl/styles.xml']],
      ['xl/theme/theme1.xml', T['xl/theme/theme1.xml']], ['xl/sharedStrings.xml', T['xl/sharedStrings.xml']], ['xl/metadata.xml', T['xl/metadata.xml']],
      ...hojas.map((h, i) => [`xl/worksheets/sheet${i + 1}.xml`, h.xml])
    ];
    const blob = await XW.zipAsync(files, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    return { blob, avisos };
  }
  return { construir, COLS };
})();
