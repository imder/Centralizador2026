'use strict';
/* Servidor local mínimo (solo 127.0.0.1) que entrega los archivos de la carpeta app/.
   Se usa http://localhost en vez de file:// para que funcionen los módulos ES (sincronización) y el inicio de sesión de Google. */
const http = require('http'), fs = require('fs'), path = require('path');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };
function crear(root) {
  const base = path.resolve(root);
  return http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(req.url.split('?')[0].split('#')[0]); } catch (e) { res.writeHead(400); res.end(); return; }
    if (p === '/' || p === '') p = '/index.html';
    const file = path.resolve(path.join(base, p));
    if (file !== base && !file.startsWith(base + path.sep)) { res.writeHead(403); res.end('403'); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('404'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(data);
    });
  });
}
module.exports = { crear };
