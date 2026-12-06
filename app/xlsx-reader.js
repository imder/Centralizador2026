'use strict';
/* Lector de libros Excel (.xlsx / .xlsm) sin librerías: ZIP + DecompressionStream + XML.
   Devuelve las hojas con los valores (los de fórmulas son los calculados que guardó Excel). */
const XL = (() => {
  const pad2 = n => String(n).padStart(2, '0');
  const norm = t => String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
    /* ---------- ZIP ---------- */
  async function inflate(data) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador no puede leer archivos .xlsx. Actualiza Chrome o Edge.');
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function unzip(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let e = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('El archivo no es un .xlsx válido');
    const n = dv.getUint16(e + 10, true);
    let p = dv.getUint32(e + 16, true);
    const dec = new TextDecoder(), files = {};
    for (let k = 0; k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + el + cl;
      if (!/\.(xml|rels)$/i.test(name)) continue;
      const lnl = dv.getUint16(off + 26, true), lel = dv.getUint16(off + 28, true);
      const raw = u8.subarray(off + 30 + lnl + lel, off + 30 + lnl + lel + csize);
      files[name] = method === 0 ? raw : method === 8 ? await inflate(raw) : null;
    }
    return { text: n => files[n] ? dec.decode(files[n]) : null };
  }

  /* ---------- XML (expresiones regulares: el XML de Excel es muy regular) ---------- */
  const unesc = s => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const attrs = str => { const o = {}; String(str).replace(/([\w:.-]+)\s*=\s*"([^"]*)"/g, (_, k, v) => { o[k] = unesc(v); return ''; }); return o; };
  const colNum = L => L.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0);
  const tText = x => { let s = ''; x.replace(/<t\b[^>]*>([\s\S]*?)<\/t>/g, (_, t) => { s += t; return ''; }); return unesc(s); };

  function sharedStrings(xml) {
    if (!xml) return [];
    const out = [];
    xml.replace(/<si\b[^>]*>([\s\S]*?)<\/si>/g, (_, si) => { out.push(tText(si.replace(/<rPh\b[\s\S]*?<\/rPh>/g, ''))); return ''; });
    return out;
  }
  const BUILTIN_DATE = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
  function dateStyles(xml) {
    const flags = [];
    if (!xml) return flags;
    const fmts = {};
    xml.replace(/<numFmt\b([^>]*)\/?>/g, (_, a) => { const o = attrs(a); fmts[o.numFmtId] = o.formatCode || ''; return ''; });
    const cx = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml);
    if (!cx) return flags;
    cx[1].replace(/<xf\b([^>]*)>/g, (_, a) => {
      const id = Number(attrs(a).numFmtId || 0);
      let isDate = BUILTIN_DATE.has(id);
      if (!isDate && fmts[id]) isDate = /[dmyhs]/i.test(fmts[id].replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, ''));
      flags.push(isDate);
      return '';
    });
    return flags;
  }
  const serialToISO = n => {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000);
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  };

  async function readWorkbook(buf) {
    const z = await unzip(buf);
    const wb = z.text('xl/workbook.xml');
    if (!wb) throw new Error('El archivo no parece un libro de Excel');
    const rels = {};
    (z.text('xl/_rels/workbook.xml.rels') || '').replace(/<Relationship\b([^>]*)\/?>/g, (_, a) => { const o = attrs(a); rels[o.Id] = o.Target; return ''; });
    const sst = sharedStrings(z.text('xl/sharedStrings.xml')), dstyle = dateStyles(z.text('xl/styles.xml'));
    const sheets = [];
    const list = [];
    wb.replace(/<sheet\b([^>]*)\/?>/g, (_, a) => { list.push(attrs(a)); return ''; });
    for (const sh of list) {
      let target = rels[sh['r:id']] || '';
      target = target.startsWith('/') ? target.slice(1) : 'xl/' + target;
      const xml = z.text(target);
      if (!xml) continue;
      const cells = {};     // cells[fila][columna] = valor
      let maxR = 0, maxC = 0;
      xml.replace(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, (_, a, inner) => {
        if (inner === undefined) return '';
        const o = attrs(a), m = /^([A-Z]+)(\d+)$/.exec(o.r || ''); if (!m) return '';
        const r = +m[2], c = colNum(m[1]);
        const v = /<v>([\s\S]*?)<\/v>/.exec(inner), t = o.t;
        let val = null;
        if (t === 'inlineStr') val = tText(inner);
        else if (v) {
          const raw = unesc(v[1]);
          if (t === 's') val = sst[+raw];
          else if (t === 'str') val = raw;
          else if (t === 'b') val = raw === '1';
          else if (t === 'e') val = null;
          else if (/^-?\d{16,}$/.test(raw)) val = raw;   // códigos largos (RUDE): no perder dígitos
          else { const num = parseFloat(raw); val = isNaN(num) ? null : (dstyle[+o.s] ? { date: serialToISO(num) } : num); }
        }
        if (val === null || val === undefined || val === '') return '';
        (cells[r] = cells[r] || {})[c] = val;
        if (r > maxR) maxR = r; if (c > maxC) maxC = c;
        return '';
      });
      const merges = [];
      xml.replace(/<mergeCell\b([^>]*)\/?>/g, (_, a) => {
        const m = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(attrs(a).ref || '');
        if (m) merges.push({ r1: +m[2], c1: colNum(m[1]), r2: +m[4], c2: colNum(m[3]) });
        return '';
      });
      sheets.push({ name: sh.name, cells, merges, maxR, maxC });
    }
    return sheets;
  }

  return { readWorkbook, norm, unzip };
})();
if (typeof module !== 'undefined') module.exports = XL;
