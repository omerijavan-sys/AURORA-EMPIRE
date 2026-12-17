'use strict';
// Aurora Browser for Windows. It opens the live Aurora Browser web app (so web updates reach the PC without a new
// download) and adds what a web page cannot do: it opens every website in a built-in site view, blocks ads and
// trackers, and lets Aurora use the microphone.
const { app, BrowserWindow, WebContentsView, Menu, ipcMain, session, shell, dialog, screen } = require('electron');
const fs = require('fs');
const path = require('path');
const { listed } = require('./adblock');

const TEST = process.env.AURORA_TEST === '1';
const START = process.env.AURORA_START_URL || 'https://auroraprime.co.ke/browser/';
// Pages on these hosts stay in the app window (Sign in with Primegram finishes at primegramx.co.ke). Everything else
// opens in the site view.
const INSIDE = new Set(['auroraprime.co.ke', 'www.auroraprime.co.ke', 'aurora-empire.vercel.app', 'primegramx.co.ke', 'www.primegramx.co.ke']);
if (TEST && process.env.AURORA_ALLOW_HOSTS) process.env.AURORA_ALLOW_HOSTS.split(',').forEach(h => INSIDE.add(h));
const BAR = 46;

// Sites treat "Electron" and unknown app names as a bot, so the app presents itself as plain Chrome.
app.userAgentFallback = app.userAgentFallback.replace(/\sElectron\/\S+/, '').replace(/\s(aurora-browser|AuroraBrowser)\/\S+/i, '');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

let win = null, bar = null, site = null;
let adblock = true, blocked = 0, siteOpen = false;
const stateFile = () => path.join(app.getPath('userData'), 'window.json');
const prefsFile = () => path.join(app.getPath('userData'), 'prefs.json');

function readJson(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } }
function writeJson(file, value) { try { fs.writeFileSync(file, JSON.stringify(value)); } catch { /* not worth stopping for */ } }

function inside(url) {
  try { const u = new URL(url); return (u.protocol === 'https:' || u.protocol === 'http:' && TEST) && INSIDE.has(u.hostname) || u.protocol === 'file:'; }
  catch { return false; }
}
function web(url) { try { const u = new URL(url); return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null; } catch { return null; } }
function senderIsAurora(e) { try { return inside(e.senderFrame.url) && e.senderFrame.url.startsWith('http'); } catch { return false; } }

// ---------- window ----------
function createWindow() {
  const saved = readJson(stateFile(), {});
  const area = screen.getPrimaryDisplay().workArea;
  win = new BrowserWindow({
    width: Math.min(saved.width || 1280, area.width), height: Math.min(saved.height || 820, area.height),
    x: saved.x, y: saved.y, minWidth: 420, minHeight: 520,
    title: 'Aurora Browser', backgroundColor: '#070b16', autoHideMenuBar: true, show: false,
    icon: path.join(__dirname, '..', 'installer', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true },
  });
  Menu.setApplicationMenu(null);
  if (saved.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  const remember = () => {
    if (win.isDestroyed()) return;
    const b = win.getNormalBounds();
    writeJson(stateFile(), { ...b, maximized: win.isMaximized() });
  };
  win.on('close', remember);
  win.on('resize', layout);
  win.on('maximize', layout); win.on('unmaximize', layout);
  win.on('enter-full-screen', layout); win.on('leave-full-screen', layout);
  win.on('closed', () => { win = null; bar = null; site = null; });

  const wc = win.webContents;
  wc.setWindowOpenHandler(({ url }) => { route(url, true); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (!inside(url)) { e.preventDefault(); route(url, false); } });
  wc.on('did-fail-load', (_e, code, _d, url, isMain) => { if (isMain && code !== -3 && inside(url) && !url.startsWith('file:')) offline(url); });
  shortcuts(wc);
  wc.loadURL(START);
}

function offline(url) {
  if (!win) return;
  win.loadFile(path.join(__dirname, 'offline.html'), { query: { to: url } });
}

// A link or window.open: keep Aurora pages in the app, show anything else in the site view.
function route(url, fromWindowOpen) {
  const target = web(url);
  if (target) {
    if (inside(target)) { if (fromWindowOpen && win) win.webContents.loadURL(target); return; }
    openSite(target);
  } else if (/^(mailto|tel):/i.test(url)) shell.openExternal(url);
}

function shortcuts(wc) {
  wc.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown' || !win) return;
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    else if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) { wc.reload(); e.preventDefault(); }
    else if (input.key === 'F12' && TEST) wc.openDevTools({ mode: 'detach' });
  });
}

// ---------- site view ----------
function ensureSite() {
  if (site) return;
  bar = new WebContentsView({ webPreferences: { preload: path.join(__dirname, 'sitebar-preload.js'), contextIsolation: true, sandbox: true } });
  site = new WebContentsView({ webPreferences: { partition: 'persist:sites', contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true } });
  bar.webContents.loadFile(path.join(__dirname, 'sitebar.html'));
  const wc = site.webContents;
  wc.setWindowOpenHandler(({ url }) => { const t = web(url); if (t) wc.loadURL(t); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (!web(url)) { e.preventDefault(); if (/^(mailto|tel):/i.test(url)) shell.openExternal(url); } });
  wc.on('did-start-navigation', (_e, _u, _isSame, isMain) => { if (isMain) blocked = 0; push(); });
  for (const ev of ['did-navigate', 'did-navigate-in-page', 'page-title-updated', 'did-start-loading', 'did-stop-loading']) wc.on(ev, push);
  wc.on('did-finish-load', () => { if (adblock) wc.insertCSS(require('./adblock').COSMETIC).catch(() => {}); push(); });
  wc.on('did-fail-load', (_e, code, desc, url, isMain) => {
    if (!isMain || code === -3) return;
    wc.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(failPage(url, desc)));
  });
  shortcuts(wc);
}

function failPage(url, why) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<!doctype html><meta charset=utf-8><title>Can't open this page</title><body style="margin:0;display:grid;place-items:center;height:100vh;background:#0b1020;color:#e8eefc;font:15px Segoe UI,system-ui,sans-serif"><div style="max-width:420px;padding:24px;text-align:center"><h1 style="font-size:20px;font-weight:600">Can't open this page</h1><p style="color:#9fb0d0">${esc(url)}<br>${esc(why)}</p><p style="color:#9fb0d0">Check your internet connection, then press F5 to try again.</p></div>`;
}

function layout() {
  if (!win || !siteOpen) return;
  const [w, h] = win.getContentSize();
  bar.setBounds({ x: 0, y: 0, width: w, height: BAR });
  site.setBounds({ x: 0, y: BAR, width: w, height: Math.max(0, h - BAR) });
}

function openSite(url) {
  if (!win) return;
  ensureSite();
  if (!siteOpen) {
    win.contentView.addChildView(site);
    win.contentView.addChildView(bar);
    siteOpen = true;
  }
  layout();
  blocked = 0;
  site.webContents.loadURL(url).catch(() => {});
  site.webContents.focus();
  push();
}

function closeSite() {
  if (!siteOpen || !win) return;
  win.contentView.removeChildView(bar);
  win.contentView.removeChildView(site);
  siteOpen = false;
  site.webContents.loadURL('about:blank').catch(() => {});
  win.webContents.focus();
}

function push() {
  if (!bar || bar.webContents.isDestroyed() || !site || site.webContents.isDestroyed()) return;
  const wc = site.webContents;
  bar.webContents.send('state', {
    title: wc.getTitle() || '', url: wc.getURL(), loading: wc.isLoading(),
    canBack: wc.navigationHistory.canGoBack(), blocked, adblock,
  });
}

ipcMain.on('bar:action', (e, action) => {
  if (!bar || e.sender !== bar.webContents || !site) return;
  const wc = site.webContents;
  if (action === 'close') closeSite();
  else if (action === 'back') { if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); else closeSite(); }
  else if (action === 'reload') wc.reload();
  else if (action === 'shield') { adblock = !adblock; writeJson(prefsFile(), { adblock }); wc.reload(); push(); }
  else if (action === 'external') { const u = web(wc.getURL()); if (u) shell.openExternal(u); }
});

// The bridge the Aurora Browser web app looks for (the Android app offers the same one).
ipcMain.on('native:openSite', (e, url) => { if (senderIsAurora(e)) { const u = web(String(url)); if (u) openSite(u); } });
ipcMain.on('native:adblockOn', e => { e.returnValue = adblock; });
ipcMain.on('native:setAdblock', (e, v) => { if (senderIsAurora(e)) { adblock = !!v; writeJson(prefsFile(), { adblock }); } });
ipcMain.on('native:adsBlocked', e => { e.returnValue = blocked; });

// ---------- permissions, ad blocking ----------
function setupSession() {
  adblock = readJson(prefsFile(), {}).adblock !== false;
  const allow = new Set(['media', 'clipboard-sanitized-write', 'fullscreen']);
  const asked = new Map();
  const handler = (wc, permission, callback, details) => {
    const url = details.requestingUrl || wc.getURL();
    if (inside(url) && url.startsWith('http')) return callback(allow.has(permission));
    if (permission === 'fullscreen' || permission === 'clipboard-sanitized-write') return callback(true);
    if (permission === 'media' || permission === 'geolocation') {
      let host = ''; try { host = new URL(url).hostname; } catch { /* keep blank */ }
      const key = host + '|' + permission;
      if (asked.has(key)) return callback(asked.get(key));
      const what = permission === 'media' ? 'use your microphone or camera' : 'know your location';
      const reply = dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Allow', 'Block'], defaultId: 1, cancelId: 1, message: `${host || 'This site'} wants to ${what}.`, noLink: true }) === 0;
      asked.set(key, reply);
      return callback(reply);
    }
    callback(false);
  };
  for (const s of [session.defaultSession, session.fromPartition('persist:sites')]) {
    s.setPermissionRequestHandler(handler);
    s.setPermissionCheckHandler((wc, permission, origin) => {
      try { return inside(origin) && origin.startsWith('http') && allow.has(permission); } catch { return false; }
    });
    // Only the site view is filtered; Aurora's own page is left alone.
    s.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (details, callback) => {
      if (adblock && site && !site.webContents.isDestroyed() && details.webContentsId === site.webContents.id) {
        try { if (listed(new URL(details.url))) { blocked++; if (blocked <= 3 || blocked % 5 === 0) push(); return callback({ cancel: true }); } } catch { /* let it through */ }
      }
      callback({});
    });
  }
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('web-contents-created', (_e, wc) => {
  // Windows never open on their own and nothing runs outside the two views.
  wc.on('will-attach-webview', e => e.preventDefault());
});
app.whenReady().then(() => {
  setupSession();
  createWindow();
  if (TEST) global.__aurora = { openSite, closeSite, state: () => ({ siteOpen, adblock, blocked, siteUrl: site ? site.webContents.getURL() : '', title: win ? win.webContents.getURL() : '' }), site: () => site, bar: () => bar, win: () => win };
});
app.on('window-all-closed', () => app.quit());
