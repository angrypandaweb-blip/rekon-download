/* Rekon Accounting desktop app (Windows and Mac).
   Opens the same Rekon as the website, so sign-in, plans, free trials and sync all work exactly as online.
   Offline: Rekon's service worker keeps the app on this computer and Firestore keeps the books here (IndexedDB);
   changes upload by themselves when the internet is back. */
const { app, BrowserWindow, shell, session, Menu, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

const SITE = 'https://rekon-8f69c.web.app';
const HOME = SITE + '/app.html';
// Pages that may open inside Rekon's own windows: Rekon itself and the Google / Firebase sign-in screens.
const INSIDE = [
  /^https:\/\/rekon-8f69c\.web\.app(\/|$)/,
  /^https:\/\/rekon-8f69c\.firebaseapp\.com(\/|$)/,
  /^https:\/\/accounts\.google\.com(\/|$)/,
  /^https:\/\/accounts\.youtube\.com(\/|$)/,
  /^https:\/\/[a-z0-9-]+\.google\.(com|co\.za)\/(signin|accounts|o\/oauth2|CheckCookie|ServiceLogin)/,
  /^https:\/\/apis\.google\.com(\/|$)/
];
const inside = u => u === 'about:blank' || INSIDE.some(r => r.test(u));
const outsideOk = u => /^(https?:|mailto:|tel:)/i.test(u);

app.setAppUserModelId('za.anodeh.rekon');
// Google sign-in refuses browsers that call themselves "Electron": present as plain Chrome.
app.userAgentFallback = app.userAgentFallback.replace(/\s(Electron|rekon-desktop|Rekon Accounting)\/[^\s]+/gi, '');

if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null;
const stateFile = () => path.join(app.getPath('userData'), 'window.json');
function loadState() { try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch (e) { return { width: 1280, height: 860 }; } }
function saveState() {
  if (!win || win.isDestroyed()) return;
  try { fs.writeFileSync(stateFile(), JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized() })); } catch (e) { }
}

function openOutside(u) { if (outsideOk(u)) shell.openExternal(u).catch(() => { }); }

function guard(wc) {
  wc.setWindowOpenHandler(({ url }) => {
    if (inside(url)) {
      return { action: 'allow', overrideBrowserWindowOptions: {
        width: 520, height: 700, parent: win || undefined, autoHideMenuBar: true, backgroundColor: '#ffffff',
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
      } };
    }
    openOutside(url); // Pay now, PayFast, Yoco, WhatsApp, websites: the computer's own browser
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => { if (!inside(url) && !url.startsWith('file:')) { e.preventDefault(); openOutside(url); } });
}

function createWindow() {
  const st = loadState();
  win = new BrowserWindow({
    x: st.x, y: st.y, width: st.width || 1280, height: st.height || 860, minWidth: 380, minHeight: 500,
    title: 'Rekon Accounting', backgroundColor: '#0b1524', autoHideMenuBar: true, show: false,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true }
  });
  if (st.max) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('close', saveState);

  // No internet and nothing saved yet (first start): show a friendly page that retries by itself.
  win.webContents.on('did-fail-load', (e, code, desc, url, isMain) => {
    if (!isMain || code === -3 || String(url).startsWith('file:')) return;
    win.loadFile(path.join(__dirname, 'offline.html'), { query: { to: url && url.startsWith(SITE) ? url : HOME } });
  });
  win.webContents.on('page-title-updated', e => { e.preventDefault(); win.setTitle('Rekon Accounting'); });
  win.loadURL(HOME);
}

app.on('web-contents-created', (_e, wc) => { if (wc.getType() === 'window') guard(wc); });

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  const ses = session.defaultSession;
  // Notifications (new quote requests) are allowed for Rekon; everything else asks nothing and gets nothing.
  ses.setPermissionRequestHandler((wc, perm, cb, d) => {
    const from = (d && d.requestingUrl) || wc.getURL();
    cb(from.startsWith(SITE) && ['notifications', 'clipboard-sanitized-write', 'clipboard-read', 'fullscreen'].includes(perm));
  });
  // PDFs and CSV exports: ask where to save, starting in Downloads.
  ses.on('will-download', (_e, item) => {
    item.setSaveDialogOptions({ defaultPath: path.join(app.getPath('downloads'), item.getFilename() || 'Rekon file') });
    item.once('done', (_ev, state) => { if (state === 'completed' && process.platform === 'darwin') app.dock.downloadFinished(item.getSavePath()); });
  });

  const reload = { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => win && win.webContents.reload() };
  const home = { label: 'Rekon home', accelerator: 'CmdOrCtrl+Shift+H', click: () => win && win.loadURL(HOME) };
  const about = { label: 'About Rekon Accounting', click: () => dialog.showMessageBox(win, { type: 'info', title: 'Rekon Accounting', message: 'Rekon Accounting ' + app.getVersion(), detail: 'Powered by AnodeH. Owned by AnodeH Software Solutions.\nWorks offline and syncs your books when you are online.' }) };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ label: 'Rekon Accounting', submenu: [about, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] }] : []),
    { label: 'File', submenu: [home, reload, { type: 'separator' }, process.platform === 'darwin' ? { role: 'close' } : { role: 'quit' }] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools', visible: false }] },
    { role: 'windowMenu' },
    { label: 'Help', submenu: [{ label: 'Rekon on anodeh.com', click: () => shell.openExternal('https://www.anodeh.com/products/rekon') }, ...(process.platform === 'darwin' ? [] : [about])] }
  ]));

  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
