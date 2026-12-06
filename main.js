'use strict';
const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const path = require('path');
const { crear } = require('./server');

// Puerto fijo: el origen (http://localhost:PUERTO) guarda los datos de la app, así que no debe cambiar nunca.
const PORT = 47831;
const URL_APP = `http://localhost:${PORT}/index.html`;
// Google rechaza el inicio de sesión desde navegadores con "Electron" en el agente de usuario.
app.userAgentFallback = app.userAgentFallback.replace(/\s*Electron\/\S+/i, '').replace(/\s*centralizador-notas\/\S+/i, '');

// Versión PORTABLE: los datos se guardan en la carpeta «Datos-Centralizador» junto al .exe (no en el equipo),
// así al copiar esa carpeta o llevar el USB a otra computadora se conservan los últimos datos guardados.
if (process.env.PORTABLE_EXECUTABLE_DIR) app.setPath('userData', path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'Datos-Centralizador'));

if (!app.requestSingleInstanceLock()) { app.quit(); }
let win = null;
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

const HOSTS_OK = /(^|\.)(firebaseapp\.com|web\.app|google\.com|googleapis\.com|gstatic\.com)$/i;

function crearVentana() {
  win = new BrowserWindow({
    width: 1366, height: 820, minWidth: 900, minHeight: 600, show: false, autoHideMenuBar: true,
    title: 'Centralizador de Notas', icon: path.join(__dirname, 'build', 'icon.png'), backgroundColor: '#ffffff',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.webContents.setWindowOpenHandler(({ url }) => {
    let host = '';
    try { host = new URL(url).hostname; } catch (e) { /* url inválida */ }
    if (HOSTS_OK.test(host)) return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 680, autoHideMenuBar: true, parent: win } };  // ventana de Google
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(`http://localhost:${PORT}/`)) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  win.on('closed', () => { win = null; });
  win.loadURL(URL_APP);
}

function menu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Ver', submenu: [
      { label: 'Recargar', accelerator: 'CmdOrCtrl+R', click: () => win && win.reload() },
      { type: 'separator' },
      { role: 'resetZoom', label: 'Tamaño normal' }, { role: 'zoomIn', label: 'Acercar' }, { role: 'zoomOut', label: 'Alejar' },
      { type: 'separator' },
      { role: 'togglefullscreen', label: 'Pantalla completa' }
    ] },
    { label: 'Ayuda', submenu: [{ label: 'Acerca de', click: () => dialog.showMessageBox({ type: 'info', title: 'Centralizador de Notas', message: 'Centralizador de Notas — Secundaria', detail: `Versión ${app.getVersion()}\nInstalada: los datos se guardan en este equipo. Portable: en la carpeta Datos-Centralizador junto al .exe. Usa «Copia de seguridad» del menú ⋮ para respaldarlos.` }) }] }
  ]));
}

app.whenReady().then(() => {
  const srv = crear(path.join(__dirname, 'app'));
  srv.once('error', err => {
    dialog.showErrorBox('Centralizador de Notas', err.code === 'EADDRINUSE'
      ? `El puerto ${PORT} está ocupado por otro programa. Ciérralo e inténtalo de nuevo.`
      : String(err.message || err));
    app.quit();
  });
  srv.listen(PORT, '127.0.0.1', () => { menu(); crearVentana(); });
  app.on('before-quit', () => srv.close());
});
app.on('window-all-closed', () => app.quit());
