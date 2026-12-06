'use strict';
/* Generador mínimo de PDF (sin librerías): texto Helvetica, rectángulos y líneas, varias páginas.
   Coordenadas con origen arriba a la izquierda (en puntos). Texto en WinAnsi (acentos y ñ). */
const PDFW = (() => {
  const WN = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,761,222,556,333,1000,556,556,333,1000,667,333,1000,761,611,761,761,222,222,333,333,350,556,1000,333,1000,500,333,944,761,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500];
  const WB = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,761,278,556,500,1000,556,556,333,1000,667,333,1000,761,611,761,761,278,278,500,500,350,556,1000,333,1000,556,333,944,761,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];
  const SPECIAL = { '…': 0x85, '–': 0x96, '—': 0x97, '’': 0x92, '‘': 0x91, '“': 0x93, '”': 0x94, '•': 0x95, '€': 0x80 };
  const toWin = s => { let o = ''; for (const ch of String(s == null ? '' : s)) { const c = ch.codePointAt(0); o += String.fromCharCode(c < 256 ? c : (SPECIAL[ch] || 63)); } return o; };
  const width = (s, size, bold) => { const T = bold ? WB : WN; let w = 0; for (let i = 0; i < s.length; i++) w += T[s.charCodeAt(i)] || 556; return w * size / 1000; };
  const num = n => (Math.round(n * 100) / 100).toString();
  const col = hex => { const h = hex.replace('#', ''); return [0, 2, 4].map(i => num(parseInt(h.substr(i, 2), 16) / 255)).join(' '); };
  const esc = s => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  class Page {
    constructor(w, h) { this.w = w; this.h = h; this.ops = []; }
    rect(x, y, w, h, fill, stroke, lw) {                 // x,y = esquina superior izquierda
      let o = '';
      if (fill) o += `${col(fill)} rg `;
      if (stroke) o += `${col(stroke)} RG ${num(lw || 0.4)} w `;
      o += `${num(x)} ${num(this.h - y - h)} ${num(w)} ${num(h)} re ${fill && stroke ? 'B' : fill ? 'f' : 'S'}`;
      this.ops.push(o);
    }
    text(str, x, y, size, o) {                          // y = línea base
      o = o || {};
      const s = toWin(str), w = width(s, size, o.bold);
      let px = x; if (o.align === 'center') px = x - w / 2; else if (o.align === 'right') px = x - w;
      this.ops.push(`BT ${col(o.color || '#000000')} rg /${o.bold ? 'F2' : 'F1'} ${num(size)} Tf ${num(px)} ${num(this.h - y)} Td (${esc(s)}) Tj ET`);
    }
    // texto girado 90° (se lee de abajo hacia arriba), centrado en (cx, cy); se achica si excede maxLen
    vtext(str, cx, cy, maxLen, size, o) {
      o = o || {};
      const s = toWin(str); let sz = size;
      while (width(s, sz, o.bold) > maxLen && sz > 4) sz -= 0.25;
      const w = width(s, sz, o.bold);
      this.ops.push(`BT ${col(o.color || '#000000')} rg /${o.bold ? 'F2' : 'F1'} ${num(sz)} Tf 0 1 -1 0 ${num(cx + sz * 0.35)} ${num(this.h - cy - w / 2)} Tm (${esc(s)}) Tj ET`);
    }
    // parte el texto en líneas que caben en maxW
    wrap(str, size, maxW, bold) {
      const words = toWin(str).split(/\s+/).filter(Boolean), lines = []; let cur = '';
      for (const w of words) {
        const t = cur ? cur + ' ' + w : w;
        if (width(t, size, bold) <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; }
      }
      if (cur) lines.push(cur);
      return lines;
    }
    // texto centrado en una caja, en varias líneas, ajustando el tamaño si no cabe
    box(str, x, y, w, h, size, o) {
      o = o || {};
      let sz = size, lines;
      for (;;) {
        lines = this.wrap(str, sz, w - 2, o.bold);
        const lh = sz * 1.12;
        if ((lines.length * lh <= h - 1 && lines.every(l => width(l, sz, o.bold) <= w - 1)) || sz <= 3.6) break;
        sz -= 0.25;
      }
      const lh = sz * 1.12, top = y + (h - lines.length * lh) / 2 + sz * 0.88;
      lines.forEach((l, i) => this.text(l, o.align === 'left' ? x + 2 : x + w / 2, top + i * lh, sz, { bold: o.bold, color: o.color, align: o.align === 'left' ? 'left' : 'center' }));
    }
    // una línea que se achica si no cabe
    fit(str, x, y, w, size, o) {
      o = o || {}; let sz = size; const s = toWin(str);
      while (width(s, sz, o.bold) > w && sz > 4) sz -= 0.25;
      this.text(str, o.align === 'center' ? x + w / 2 : x, y, sz, o);
    }
  }

  function build(pages) {
    const parts = []; const offs = []; let len = 0;
    const add = s => { parts.push(s); len += s.length; };
    const obj = (n, body) => { offs[n] = len; add(`${n} 0 obj\n${body}\nendobj\n`); };
    const kids = pages.map((_, i) => 5 + i * 2);
    add('%PDF-1.4\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${pages.length} >>`);
    obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    pages.forEach((p, i) => {
      const n = 5 + i * 2, content = p.ops.join('\n');
      obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(p.w)} ${num(p.h)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${n + 1} 0 R >>`);
      obj(n + 1, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    });
    const total = 5 + pages.length * 2, xref = len;
    let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
    for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
    add(x + `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    const all = parts.join(''), u8 = new Uint8Array(all.length);
    for (let i = 0; i < all.length; i++) u8[i] = all.charCodeAt(i) & 255;
    return new Blob([u8], { type: 'application/pdf' });
  }
  return { Page, build, width, toWin };
})();
if (typeof module !== 'undefined') module.exports = PDFW;
