'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, nativeTheme, safeStorage, screen, session, shell } = require('electron');
const { Store, ValidationError } = require('./store');
const { Launcher, browserKind } = require('./launcher');
const { Synchronizer } = require('./sync');
const { capacity } = require('./layout');
const { checkProxy, rotateProxyIp, IP_CHECKERS } = require('./proxy');
const {
  BROWSER_KERNELS,
  KERNEL_VERSIONS,
  OS_CATALOG,
  WEBGL_CATALOG,
  SCREEN_PRESETS,
  DEFAULT_FONTS,
  PLATFORMS_CATALOG,
  LANGUAGES_LIST,
  defaultFingerprint,
  randomizeFingerprint,
  generateUserAgent,
  parseCookies,
  mergeCookies,
  generateTotp,
  parseQuickImport,
} = require('./fingerprint');

const CATALOG = {
  kernels: BROWSER_KERNELS,
  kernelVersions: KERNEL_VERSIONS,
  os: OS_CATALOG,
  webgl: WEBGL_CATALOG,
  screens: SCREEN_PRESETS,
  fonts: DEFAULT_FONTS,
  platforms: PLATFORMS_CATALOG,
  languages: LANGUAGES_LIST,
  ipCheckers: IP_CHECKERS,
};

const ROOT = path.join(__dirname, '../..');
const UI = path.join(ROOT, 'src/renderer/index.html');
// Só para testes automatizados com páginas locais; nunca é ligado pela interface.
const TEST = process.env.PERFILHUB_TEST === '1';

app.setName('PerfilHub');
if (process.platform === 'win32') app.setAppUserModelId('PerfilHub');
if (process.env.PERFILHUB_DATA) app.setPath('userData', path.resolve(process.env.PERFILHUB_DATA));

let win;
let store;
let launcher;
let sync;
let quitting = false;

const vault = {
  encrypt(value) {
    if (!safeStorage.isEncryptionAvailable()) throw new ValidationError('O cofre de senhas do sistema não está disponível, então a senha não foi salva.');
    return safeStorage.encryptString(value).toString('base64');
  },
  decrypt(value) {
    try {
      return safeStorage.decryptString(Buffer.from(value, 'base64'));
    } catch {
      throw new ValidationError('Não foi possível ler a senha do proxy no cofre do sistema. Digite a senha novamente.');
    }
  },
};

function vaultStatus() {
  if (!safeStorage.isEncryptionAvailable()) return 'unavailable';
  return process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text' ? 'weak' : 'ok';
}

// Monitor principal primeiro: é onde fica a janela principal da sincronização.
function workAreas() {
  if (TEST && process.env.PERFILHUB_TEST_MONITORS) return JSON.parse(process.env.PERFILHUB_TEST_MONITORS);
  const primary = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().sort((a, b) => (b.id === primary) - (a.id === primary) || a.workArea.x - b.workArea.x)
    .map((d) => ({ ...d.workArea, id: String(d.id), size: `${Math.round(d.size.width * d.scaleFactor)}×${Math.round(d.size.height * d.scaleFactor)}` }));
}

// Numerados da esquerda para a direita, como estão na mesa.
function monitors() {
  const areas = workAreas();
  return areas.map((a) => ({ id: a.id, x: a.x, y: a.y, size: a.size, primary: a === areas[0], capacity: capacity(a) })).sort((a, b) => a.x - b.x || a.y - b.y);
}

function snapshot() {
  return {
    ...store.view(),
    running: launcher.states(),
    monitors: monitors(),
    sync: sync.view() && { ...sync.view(), shortcuts },
    catalog: CATALOG,
    env: { browser: launcher.browser(), browserKind: browserKind(launcher.browser()), dataDir: store.dir, vault: vaultStatus(), version: app.getVersion() },
  };
}

function push() {
  if (win && !win.isDestroyed()) win.webContents.send('state', snapshot());
}

const idList = (ids) => {
  if (!Array.isArray(ids) || !ids.length || ids.some((x) => typeof x !== 'string')) throw new ValidationError('Selecione ao menos um perfil.');
  return ids;
};

// Um perfil com problema não impede os outros.
async function each(ids, action) {
  const errors = [];
  for (const id of idList(ids)) {
    try {
      await action(id);
    } catch (e) {
      errors.push(e.message);
    }
  }
  if (errors.length) throw new ValidationError(errors.join('\n'));
}

function checkText(value) {
  const out = String(value ?? '');
  if (out.length > 20000) throw new ValidationError('O texto é longo demais.');
  return out;
}
function sameForAll(value) {
  if (!value) throw new ValidationError('Digite um texto.');
  const { masterId, followerIds } = sync.view() || { followerIds: [] };
  return Object.fromEntries([masterId, ...followerIds].map((id) => [id, value]));
}

// Atalhos globais existem só durante a sincronização, quando o foco está na janela do navegador.
const SHORTCUTS = { 'Control+Alt+P': () => sync.setPaused(!sync.active.paused), 'Control+Alt+D': () => { sync.close().catch(console.error); } };
let shortcuts = [];
function updateShortcuts() {
  const wanted = sync.active?.state === 'running';
  if (wanted && !shortcuts.length) shortcuts = Object.keys(SHORTCUTS).filter((k) => globalShortcut.register(k, () => { if (sync.active) SHORTCUTS[k](); }));
  if (!wanted && shortcuts.length) { shortcuts.forEach((k) => globalShortcut.unregister(k)); shortcuts = []; }
}

const api = {
  state: () => {},
  saveProfile: (p) => {
    if (p.id && launcher.running.has(p.id)) throw new ValidationError('Feche o perfil antes de editar.');
    store.saveProfile(p);
  },
  getProfileForEdit: (id) => store.profileForEdit(id),
  newDefaultFingerprint: (overrides) => defaultFingerprint({ ...store.data.settings.profileDefaults, ...(overrides || {}) }),
  generateFingerprint: (current) => randomizeFingerprint(current || store.data.settings.profileDefaults),
  generateUserAgent: (opts) => generateUserAgent(opts || {}),
  async checkProxyInline(cfg) {
    let proxyCfg;
    const checker = cfg?.checker || 'ip2location';
    if (cfg?.proxyId) {
      proxyCfg = store.proxyConfig(cfg.proxyId);
    } else {
      const type = String(cfg?.type || '').toLowerCase();
      if (!['http', 'https', 'socks5'].includes(type)) throw new ValidationError('Escolha um tipo de proxy (HTTP, HTTPS ou SOCKS5).');
      const host = String(cfg?.host || '').trim();
      const port = Number(cfg?.port);
      if (!host) throw new ValidationError('Informe o host do proxy.');
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new ValidationError('Informe uma porta válida (1 a 65535).');
      proxyCfg = { type, host, port, username: String(cfg?.username || '').trim(), password: String(cfg?.password || '') };
    }
    try {
      return { ok: true, at: Date.now(), ...await checkProxy(proxyCfg, { checker }) };
    } catch (e) {
      return { ok: false, at: Date.now(), error: e.message };
    }
  },
  rotateProxyIp: (url) => rotateProxyIp(url),
  mergeCookies({ existing, incoming }) {
    try {
      const list = mergeCookies(existing, incoming);
      return { json: JSON.stringify(list), count: list.length };
    } catch (e) {
      throw new ValidationError(e.message);
    }
  },
  validateCookies(raw) {
    try {
      const list = parseCookies(raw);
      return { count: list.length };
    } catch (e) {
      throw new ValidationError(e.message);
    }
  },
  async exportProfileCookies(id) {
    const list = await launcher.exportCookies(id);
    return { json: JSON.stringify(list), count: list.length };
  },
  getTotp(arg) {
    const secret = typeof arg === 'string'
      ? arg
      : store.profileTwoFactorKey(arg?.profileId, arg?.accountId);
    const res = generateTotp(secret);
    if (!res) throw new ValidationError('Chave 2FA inválida ou vazia.');
    return res;
  },
  parseQuickImport: (raw) => parseQuickImport(raw),
  copyText: (value) => { clipboard.writeText(String(value ?? '')); },
  toggleTeamExtension: ({ id, enabled }) => store.toggleTeamExtension(id, enabled),
  savePreferences: (prefs) => store.saveSettings(prefs || {}),
  duplicateProfile: (id) => { store.duplicateProfile(id); },
  start: (ids) => each(ids, (id) => launcher.start(id)),
  stop: (ids) => Promise.all(idList(ids).map((id) => launcher.stop(id))),
  startSync: (o) => sync.start({ ...o, ids: idList(o?.ids) }),
  stopSync: () => sync.close(),
  pauseSync: (paused) => sync.setPaused(paused),
  setSyncOptions: (o) => sync.setOptions(o),
  arrangeSync: () => sync.arrange(),
  setSyncMonitor: (id) => sync.setMonitor(id),
  typeSame: (value) => sync.type(sameForAll(checkText(value))),
  typeEach: (values) => {
    const clean = Object.fromEntries(Object.entries(values || {}).map(([id, v]) => [id, checkText(v)]).filter(([, v]) => v));
    if (!Object.keys(clean).length) throw new ValidationError('Preencha o texto de ao menos um perfil.');
    return sync.type(clean);
  },
  typeRandom: (range) => sync.typeRandom(range || {}),
  typeClear: () => sync.type({}, { clear: true }),
  typePaste: () => {
    const value = clipboard.readText();
    if (!value) throw new ValidationError('A área de transferência não tem texto.');
    return sync.type(sameForAll(checkText(value)));
  },
  setGroup: ({ ids, groupId }) => store.setGroup(idList(ids), groupId),
  trash: (ids) => { launcher.assertStopped(idList(ids)); store.trash(ids); },
  restore: (ids) => store.restore(idList(ids)),
  purge: (ids) => { launcher.assertStopped(idList(ids)); return store.purge(ids); },
  clearCache: (ids) => launcher.clearCache(idList(ids)),
  saveGroup: (g) => { store.saveGroup(g); },
  deleteGroup: (id) => store.deleteGroup(id),
  saveProxy: (p) => { store.saveProxy(p); },
  importProxies: ({ lines, type }) => { store.importProxies(lines, type); },
  deleteProxy: (id) => store.deleteProxy(id),
  async checkProxy(id) {
    const proxy = store.proxy(id);
    try {
      proxy.check = { ok: true, at: Date.now(), ...await checkProxy(store.proxyConfig(id), { checker: proxy.checker || 'ip2location' }) };
    } catch (e) {
      proxy.check = { ok: false, at: Date.now(), error: e.message };
    }
    store.save();
  },
  async addExtension() {
    const r = await dialog.showOpenDialog(win, { title: 'Pasta da extensão (com manifest.json)', properties: ['openDirectory'] });
    if (!r.canceled) store.addExtension(r.filePaths[0]);
  },
  deleteExtension: (id) => store.deleteExtension(id),
  setTheme(theme) { store.saveSettings({ theme }); nativeTheme.themeSource = theme; },
  async pickBrowser() {
    const r = await dialog.showOpenDialog(win, { title: 'Executável do navegador (base Chromium)', properties: ['openFile'] });
    if (r.canceled) return;
    fs.accessSync(r.filePaths[0], fs.constants.X_OK);
    store.saveSettings({ browserPath: r.filePaths[0] });
  },
  resetBrowser: () => store.saveSettings({ browserPath: '' }),
  openDataDir: () => { shell.openPath(store.dir); },
};

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 940, minHeight: 600, show: false,
    icon: path.join(ROOT, 'src/icone.png'),
    title: 'PerfilHub', autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#12161d' : '#f5f7fa',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.removeMenu();
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', async (event) => {
    if (quitting || !launcher.running.size) return;
    event.preventDefault();
    if (!TEST) {
      const { response } = await dialog.showMessageBox(win, {
        type: 'question', buttons: ['Fechar tudo', 'Cancelar'], defaultId: 0, cancelId: 1,
        message: `Há ${launcher.running.size} perfil(is) aberto(s).`,
        detail: 'Ao sair, os navegadores também serão fechados.',
      });
      if (response !== 0) return;
    }
    await launcher.stopAll();
    quitting = true;
    app.quit();
  });
  win.loadFile(UI);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => { launcher?.startPage?.close(); });
  app.whenReady().then(() => {
    // Os testes não tocam no cofre de senhas real do usuário.
    if (TEST && process.platform === 'linux') safeStorage.setUsePlainTextEncryption(true);
    try {
      store = new Store(app.getPath('userData'), vault);
    } catch (e) {
      dialog.showErrorBox('PerfilHub não pôde abrir os dados', `O arquivo dados.json está ilegível e não foi alterado.\n\n${e.message}`);
      app.exit(1);
      return;
    }
    launcher = new Launcher(store, {
      vendorDir: path.join(ROOT, 'vendor'),
      systemScale: () => screen.getPrimaryDisplay().scaleFactor,
      extraArgs: TEST ? ['--password-store=basic', ...(process.env.PERFILHUB_TEST_ARGS ?? '--headless=new').split(' ').filter(Boolean), ...(app.commandLine.hasSwitch('disable-namespace-sandbox') ? ['--disable-namespace-sandbox'] : [])] : [],
    });
    launcher.on('change', push);
    sync = new Synchronizer(launcher, store, workAreas);
    for (const e of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(e, push);
    sync.on('change', () => { updateShortcuts(); push(); });
    nativeTheme.themeSource = store.data.settings.theme;
    session.defaultSession.setPermissionRequestHandler((_wc, _p, done) => done(false));

    ipcMain.handle('call', async (event, method, arg) => {
      if (event.sender !== win?.webContents || !Object.hasOwn(api, method)) return { error: 'Operação não permitida.' };
      try {
        const result = await api[method](arg);
        return { state: snapshot(), result };
      } catch (e) {
        if (!(e instanceof ValidationError)) console.error(e);
        return { error: e.message, state: snapshot() };
      }
    });
    createWindow();
  });
}
