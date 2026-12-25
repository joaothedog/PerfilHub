'use strict';
// Abre e encerra os navegadores. Cada perfil usa a própria pasta de dados (--user-data-dir).
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');
const { startBridge, checkProxy, rotateProxyIp } = require('./proxy');
const { ValidationError } = require('./store');
const {
  OS_CATALOG,
  randomizeFingerprint,
  languagesForCountry,
  resolveScreenSize,
} = require('./fingerprint');
const { ProfileRuntime } = require('./cdp-runtime');
const { StartPageServer } = require('./start-page');

const WINDOWS = process.platform === 'win32';
const GEO_CACHE_MS = 15 * 60 * 1000;

const CANDIDATES = {
  linux: ['/opt/google/chrome/chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/brave-browser', '/usr/bin/microsoft-edge'],
  win32: [
    ...[process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)
      .map((d) => path.join(d, 'Google/Chrome/Application/chrome.exe')),
  ],
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'],
};
const CACHE_DIRS = ['Cache', 'Code Cache', 'GPUCache', 'DawnGraphiteCache', 'DawnWebGPUCache'];
const ROOT_CACHE_DIRS = ['ShaderCache', 'GrShaderCache', 'GraphiteDawnCache'];

// Porta fixa em 127.0.0.1 para canal CDP (sincronização, injeção de cookies e impressão digital).
function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); });
  });
}

function findBrowser(vendorDir, custom) {
  if (custom) return fs.existsSync(custom) ? custom : null;
  const bundled = path.join(vendorDir, 'chrome-linux64', 'chrome');
  // O navegador do sistema vem primeiro porque recebe atualizações; o de testes é só reserva.
  return [...(CANDIDATES[process.platform] || []), bundled].find((p) => fs.existsSync(p)) || null;
}

// 'chrome': Google Chrome normal, que ignora --load-extension. 'testing': Chrome for Testing.
function browserKind(file) {
  if (!file) return null;
  let real = file;
  try { real = fs.realpathSync(file); } catch { /* usa o caminho informado */ }
  if (/chrome-(linux64|win64|mac)/.test(real)) return 'testing';
  return /google[\\/ -]chrome/i.test(real) ? 'chrome' : 'other';
}

function merge(target, source) {
  for (const [key, value] of Object.entries(source)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      if (!target[key] || typeof target[key] !== 'object') target[key] = {};
      merge(target[key], value);
    } else target[key] = value;
  }
  return target;
}

function webrtcPolicyFor(profile, hasProxy = Boolean(profile.proxyId)) {
  const mode = profile.fingerprint?.webrtc;
  if (!mode) return hasProxy ? 'disable_non_proxied_udp' : 'default';
  if (mode === 'real') return 'default';
  return 'disable_non_proxied_udp';
}

function preferencesFor(profile, windows = WINDOWS, runtime = null) {
  const fp = runtime?.fp || profile.fingerprint;
  const browserCfg = runtime?.browserConfig || profile.advanced?.browserConfig || {};
  const restoreTabs = runtime?.managedRestore ? false : Boolean(runtime ? browserCfg.restoreTabs : profile.restoreTabs);
  const acceptLang = runtime?.acceptLanguage || profile.language || '';
  const hasProxy = runtime ? Boolean(runtime.hasProxy) : Boolean(profile.proxyId);

  const contentSettings = {};
  if (fp) {
    if (fp.locationMode === 'block' || fp.locationPermission === 'block') contentSettings.geolocation = 2;
    else if (fp.locationPermission === 'allow') contentSettings.geolocation = 1;
    else contentSettings.geolocation = 3;
  }
  if (browserCfg.blockNotifications) contentSettings.notifications = 2;
  if (browserCfg.blockPopups) contentSettings.popups = 2;
  if (browserCfg.disableImages) contentSettings.images = 2;

  const prefs = {
    profile: {
      name: profile.name,
      exit_type: 'Normal',
      ...(Object.keys(contentSettings).length && { default_content_setting_values: contentSettings }),
      ...(browserCfg.disablePasswordSave && { password_manager_enabled: false }),
    },
    // No Windows o Chrome protege esta preferência e descarta a alteração; lá, buildArgs usa uma opção de abertura.
    ...(!windows && { session: { restore_on_startup: restoreTabs ? 1 : 5 } }),
    ...(acceptLang && { intl: { accept_languages: acceptLang, selected_languages: acceptLang } }),
    webrtc: { ip_handling_policy: webrtcPolicyFor(profile, hasProxy) },
  };
  if (fp?.doNotTrack === 'open') prefs.enable_do_not_track = true;
  else if (fp?.doNotTrack === 'close') prefs.enable_do_not_track = false;
  if (browserCfg.disablePasswordSave) prefs.credentials_enable_service = false;
  return prefs;
}

// Pinta a moldura do perfil principal. O tema que o usuário tinha é guardado e devolvido na próxima abertura comum.
const THEME_KEYS = [['extensions', 'theme'], ['autogenerated', 'theme']];
function applyTheme(prefs, dir, color) {
  const file = path.join(dir, 'tema-original.json');
  if (color) {
    if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify(THEME_KEYS.map(([a, b]) => prefs[a]?.[b] ?? null)), { mode: 0o600 });
    // O Chrome guarda a cor como inteiro de 32 bits com sinal (ARGB).
    const argb = (0xff000000 | parseInt(color.slice(1), 16)) | 0;
    // Este tipo de tema usa a cor cheia na moldura; o mais novo (user_color) a deixa quase cinza.
    merge(prefs, { extensions: { theme: { id: 'autogenerated_theme_id', system_theme: 0 } }, autogenerated: { theme: { color: argb } } });
  } else if (fs.existsSync(file)) {
    JSON.parse(fs.readFileSync(file, 'utf8')).forEach((value, i) => {
      const [a, b] = THEME_KEYS[i];
      if (value === null) delete prefs[a]?.[b]; else (prefs[a] ??= {})[b] = value;
    });
  }
  return () => { if (!color) fs.rmSync(file, { force: true }); };
}

function writePreferences(dir, profile, color, runtime) {
  const file = path.join(dir, 'Default', 'Preferences');
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  let current = {};
  try {
    current = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw new Error('As preferências deste perfil estão ilegíveis. Nada foi alterado.');
  }
  const done = applyTheme(current, dir, color);
  const tmp = `${file}.perfilhub`;
  fs.writeFileSync(tmp, JSON.stringify(merge(current, preferencesFor(profile, WINDOWS, runtime))), { mode: 0o600 });
  fs.renameSync(tmp, file);
  done();
}

function buildArgs(profile, {
  dir,
  proxyPort,
  extensionDirs = [],
  debugPort,
  isSync = false,
  windowName,
  scale,
  extra = [],
  windows = WINDOWS,
  runtime = null,
  deferUrls = false,
  launchUrls = null,
}) {
  const args = [`--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--disable-background-mode'];
  const fp = runtime?.fp;
  const browserCfg = runtime?.browserConfig || {};
  const displayLang = runtime ? runtime.displayLanguage : profile.language;
  const windowSize = runtime ? runtime.windowSize : profile.windowSize;
  const restoreTabs = runtime?.managedRestore ? false : (runtime ? Boolean(browserCfg.restoreTabs) : Boolean(profile.restoreTabs));

  if (displayLang) args.push(`--lang=${displayLang}`);
  if (fp?.userAgent) args.push(`--user-agent=${fp.userAgent}`);
  if (windowSize) args.push(`--window-size=${windowSize.replace('x', ',')}`);
  if (windows && restoreTabs) args.push('--restore-last-session');
  if (proxyPort) args.push(`--proxy-server=http://127.0.0.1:${proxyPort}`);
  if (fp && fp.webrtc && fp.webrtc !== 'real') {
    args.push('--force-webrtc-ip-handling-policy=disable_non_proxied_udp');
  }
  if (fp?.hardwareAcceleration === 'disabled') args.push('--disable-gpu');
  if (browserCfg.muteAudio) args.push('--mute-audio');
  if (extensionDirs.length) args.push(`--load-extension=${extensionDirs.join(',')}`);
  if (scale && scale !== 1) args.push(`--force-device-scale-factor=${scale}`);
  if (windowName) args.push(`--window-name=${windowName}`);
  if (debugPort) {
    args.push(`--remote-debugging-port=${debugPort}`);
    if (isSync) args.push('--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding');
  }
  const userExtra = browserCfg.extraArgs ? browserCfg.extraArgs.split(/\s+/).filter(Boolean) : [];
  const urls = deferUrls ? ['about:blank'] : (launchUrls || profile.startUrls || []);
  return [...args, ...userExtra, ...extra, ...urls];
}

// O Chromium grava "máquina-PID" em SingletonLock enquanto usa a pasta.
function lockedBy(dir) {
  if (WINDOWS) {
    // No Windows ele mantém "lockfile" aberto com exclusividade.
    try {
      fs.closeSync(fs.openSync(path.join(dir, 'lockfile'), 'r+'));
      return null;
    } catch (e) {
      return e.code === 'ENOENT' ? null : true;
    }
  }
  try {
    const pid = Number(fs.readlinkSync(path.join(dir, 'SingletonLock')).split('-').pop());
    process.kill(pid, 0);
    return pid;
  } catch {
    return null;
  }
}

// Sem /F, pede para as janelas fecharem, e o navegador grava os dados. Com /T o Windows recusaria o pedido.
function taskkill(pid, force) {
  spawn('taskkill', ['/PID', String(pid), ...(force ? ['/T', '/F'] : [])], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
}

function explainExit(stderr, code) {
  if (/No usable sandbox|setuid sandbox/i.test(stderr)) {
    return 'O Linux bloqueou a área de proteção (sandbox) do navegador. Rode scripts/ativar-sandbox.sh uma vez e tente de novo.';
  }
  return `O navegador fechou logo ao abrir (código ${code}). ${stderr.trim().split('\n').pop().slice(0, 200)}`;
}

async function clearDirCache(dir) {
  const targets = [...CACHE_DIRS.map((d) => path.join(dir, 'Default', d)), ...ROOT_CACHE_DIRS.map((d) => path.join(dir, d))];
  await Promise.all(targets.map((t) => fs.promises.rm(t, { recursive: true, force: true })));
}

class Launcher extends EventEmitter {
  constructor(store, { vendorDir, extraArgs = [], stopTimeout = 10000, systemScale = () => 1 }) {
    super();
    Object.assign(this, { store, vendorDir, extraArgs, stopTimeout, systemScale });
    this.running = new Map();
    this.startPage = new StartPageServer(store);
  }

  browser() { return findBrowser(this.vendorDir, this.store.data.settings.browserPath); }

  states() { return Object.fromEntries([...this.running].map(([id, r]) => [id, { state: r.state, since: r.since, sync: Boolean(r.sync) }])); }

  #set(id, entry, state) {
    entry.state = state;
    this.emit('change');
  }

  // Endereço do canal de controle, anunciado pelo próprio navegador que abrimos.
  async debugUrl(id, timeout = 15000) {
    const entry = this.running.get(id);
    for (let i = 0; entry && i < timeout / 100; i++) {
      if (entry.debugUrl) return entry.debugUrl;
      if (this.running.get(id) !== entry) break;
      await new Promise((r) => { setTimeout(r, 100); });
    }
    throw new Error(`O perfil "${this.store.profile(id).name}" não aceitou a conexão de controle`);
  }

  async #resolveGeo(profile, proxyConfig) {
    const fp = profile.fingerprint;
    if (!fp) return null;
    const needsIp = fp.timezoneMode === 'ip'
      || fp.locationMode === 'ip'
      || fp.languageMode === 'ip'
      || fp.webrtc === 'replace'
      || fp.webrtc === 'forward';
    if (!needsIp) return null;

    // Reaproveita verificação recente de proxy salvo ou inline para abertura instantânea.
    const cached = profile.proxyId
      ? this.store.data.proxies.find((x) => x.id === profile.proxyId)?.check
      : profile.proxy?.check;
    if (cached?.ok && cached.ip && cached.at && (Date.now() - cached.at < GEO_CACHE_MS) && (cached.timezone || cached.countryCode)) {
      return cached;
    }

    // Sem proxy em ambiente de teste automatizado, não consulta rede externa.
    if (!proxyConfig && process.env.PERFILHUB_TEST === '1') return null;

    try {
      const checker = proxyConfig?.checker || profile.proxy?.checker || 'ip2location';
      const geo = await Promise.race([
        checkProxy(proxyConfig, { checker }),
        new Promise((_, reject) => { setTimeout(() => reject(new Error('timeout')), 6000); }),
      ]);
      return geo;
    } catch {
      return null;
    }
  }

  #buildRuntimePlan(profile, proxyConfig, geo) {
    const fp = profile.fingerprint?.randomOnLaunch
      ? randomizeFingerprint(profile.fingerprint)
      : profile.fingerprint;
    const browserConfig = profile.advanced?.browserConfigMode === 'custom'
      ? profile.advanced.browserConfig
      : { ...this.store.data.settings.globalBrowserConfig, restoreTabs: profile.restoreTabs || this.store.data.settings.globalBrowserConfig.restoreTabs };
    const dataSync = profile.advanced?.dataSyncMode === 'custom'
      ? profile.advanced.dataSync
      : this.store.data.settings.globalDataSync;

    let timezone = '';
    if (fp?.timezoneMode === 'custom') timezone = profile.timezone || '';
    else if (fp?.timezoneMode === 'ip') timezone = geo?.timezone || '';
    else if (!fp && profile.timezone) timezone = profile.timezone;

    let languages = [];
    if (fp?.languageMode === 'custom') languages = fp.languages?.length ? fp.languages : (profile.language ? [profile.language] : []);
    else if (fp?.languageMode === 'ip') languages = geo?.countryCode ? languagesForCountry(geo.countryCode) : (profile.language ? [profile.language] : []);
    else if (profile.language) languages = [profile.language];

    let displayLanguage = '';
    if (fp?.displayLanguageMode === 'custom') displayLanguage = fp.displayLanguage || '';
    else if (fp?.displayLanguageMode === 'based_on_language') displayLanguage = languages[0] || '';
    else if (!fp && profile.language) displayLanguage = profile.language;

    let geolocation = null;
    if (fp && fp.locationMode !== 'block' && fp.locationPermission !== 'block') {
      if (fp.locationMode === 'custom' && fp.latitude !== '' && fp.longitude !== '') {
        geolocation = { latitude: Number(fp.latitude), longitude: Number(fp.longitude), accuracy: fp.accuracy || 100 };
      } else if (fp.locationMode === 'ip' && geo && Number.isFinite(geo.latitude) && Number.isFinite(geo.longitude)) {
        geolocation = { latitude: geo.latitude, longitude: geo.longitude, accuracy: fp.accuracy || 100 };
      }
    }

    const screen = fp ? resolveScreenSize(fp, profile.windowSize) : null;
    let windowSize = profile.windowSize || '';
    if (fp) {
      if (fp.screenMode === 'custom') windowSize = `${fp.screenWidth}x${fp.screenHeight}`;
      else if (fp.screenPreset && fp.screenPreset !== 'ua') windowSize = fp.screenPreset;
    }

    const osInfo = OS_CATALOG[fp?.os || 'windows'] || OS_CATALOG.windows;
    const webrtcIp = fp?.webrtcCustomIp || geo?.ip || '';

    return {
      fp,
      hasProxy: Boolean(proxyConfig),
      browserConfig,
      dataSync,
      timezone,
      languages,
      acceptLanguage: languages.join(','),
      displayLanguage,
      locale: languages[0] || displayLanguage || '',
      geolocation,
      windowSize,
      cdpConfig: fp ? {
        userAgent: fp.userAgent || '',
        acceptLanguage: languages.join(','),
        platform: osInfo.platform,
        os: fp.os || 'windows',
        osVersion: fp.osVersion || 'Windows 10',
        timezone,
        locale: languages[0] || displayLanguage || '',
        geolocation,
        cpuCores: fp.cpuMode === 'custom' ? fp.cpuCores : null,
        scriptConfig: {
          languages,
          cpuCores: fp.cpuMode === 'custom' ? fp.cpuCores : null,
          deviceMemory: fp.memoryMode === 'custom' ? fp.deviceMemory : null,
          doNotTrack: fp.doNotTrack,
          screen,
          mobile: fp.os === 'android' || fp.os === 'ios',
          canvas: fp.canvas,
          webglImage: fp.webglImage,
          webglMetadata: fp.webglMetadata,
          webglVendor: fp.webglVendor,
          webglRenderer: fp.webglRenderer,
          webgpu: fp.webgpu,
          audioContext: fp.audioContext,
          clientRects: fp.clientRects,
          mediaDevices: fp.mediaDevices,
          mediaDevicesConfig: fp.mediaDevicesMode === 'custom'
            ? fp.mediaDevicesConfig
            : { microphones: 1, speakers: 1, cameras: 1 },
          speechVoices: fp.speechVoices,
          webrtc: fp.webrtc,
          webrtcIp,
          fontsMode: fp.fontsMode,
          fonts: fp.fonts,
          portScanProtection: fp.portScanProtection,
          portScanAllowList: fp.portScanAllowList,
          seeds: fp.seeds,
        },
      } : null,
    };
  }

  #resolveExtensions(profile, browser) {
    if (browserKind(browser) === 'chrome') return [];
    const mode = profile.advanced?.extensionsMode || 'custom';
    if (mode === 'disabled') return [];
    if (mode === 'team') {
      return this.store.data.extensions.filter((e) => e.enabledForTeam).map((e) => e.dir);
    }
    return (profile.extensionIds || [])
      .map((x) => this.store.data.extensions.find((e) => e.id === x)?.dir)
      .filter(Boolean);
  }

  async exportCookies(id) {
    const entry = this.running.get(id);
    if (entry?.runtime) return entry.runtime.exportCookies();
    return this.store.profileCookies(id);
  }

  async start(id, { sync = null } = {}) {
    const profile = this.store.profile(id);
    if (profile.deletedAt) throw new ValidationError('Restaure o perfil antes de abrir.');
    if (this.running.has(id)) return;
    const browser = this.browser();
    if (!browser) throw new ValidationError('Nenhum navegador encontrado. Escolha um em Configurações.');
    const dir = this.store.profileDir(id);
    if (lockedBy(dir)) throw new ValidationError(`"${profile.name}" já está aberto em uma janela de uma sessão anterior. Feche essa janela e tente de novo.`);

    const entry = { state: 'starting', since: Date.now(), sync, debugUrl: null, child: null, bridge: null, runtime: null, startPageToken: null, exited: null };
    this.running.set(id, entry);
    this.emit('change');
    try {
      const proxyConfig = this.store.profileProxyConfig(id);
      if (proxyConfig?.autoRotate && proxyConfig.changeIpUrl) {
        try {
          await rotateProxyIp(proxyConfig.changeIpUrl);
          this.store.log(`"${profile.name}": IP rotacionado antes da abertura`);
          await new Promise((r) => { setTimeout(r, 800); });
        } catch (e) {
          this.store.log(`"${profile.name}": falha ao rotacionar IP: ${e.message}`, 'error');
        }
      }

      const geo = await this.#resolveGeo(profile, proxyConfig);
      const plan = this.#buildRuntimePlan(profile, proxyConfig, geo);
      const pendingCookies = profile.cookiesSecret && profile.cookiesUpdatedAt && profile.cookiesUpdatedAt !== profile.cookiesImportedAt
        ? this.store.profileCookies(id)
        : [];
      const hasPendingCookies = pendingCookies.length > 0;

      // Página inicial estilo AdsPower (IP, conta, 2FA ao vivo e fingerprint) na 1ª aba.
      const openStartPage = !sync
        && plan.browserConfig.showStartPage !== false
        && (process.env.PERFILHUB_TEST !== '1' || process.env.PERFILHUB_START_PAGE === '1');
      let startPageInfo = null;
      if (openStartPage) {
        startPageInfo = await this.startPage.register({ profileId: id, plan, proxyConfig, geo });
        entry.startPageToken = startPageInfo.token;
      }

      // Restaura as abas abertas quando o perfil foi fechado; na primeira abertura usa startUrls.
      const restoredTabs = !sync && plan.browserConfig.restoreTabs && Array.isArray(profile.lastTabs) && profile.lastTabs.length > 0
        ? profile.lastTabs
        : (profile.startUrls || []);
      const launchUrls = [...(startPageInfo ? [startPageInfo.url] : []), ...restoredTabs];

      // O PerfilHub gerencia a restauração de abas pelo CDP (evita duplicação e abas mortas da Start Page).
      plan.managedRestore = Boolean(plan.browserConfig.restoreTabs);
      const needsCdp = Boolean(sync || plan.cdpConfig || hasPendingCookies || plan.browserConfig.restoreTabs);

      writePreferences(dir, profile, sync?.master ? sync.color : null, plan);

      if (proxyConfig) {
        let reported = 0;
        entry.bridge = await startBridge(proxyConfig, (e) => {
          if (Date.now() - reported < 30000) return;
          reported = Date.now();
          this.store.log(`"${profile.name}": falha no proxy: ${e.message}`, 'error');
          this.emit('change');
        });
      }

      const extensionDirs = this.#resolveExtensions(profile, browser);
      const missing = extensionDirs.find((d) => !fs.existsSync(path.join(d, 'manifest.json')));
      if (missing) throw new ValidationError(`A pasta desta extensão não existe mais: ${missing}`);

      const env = { ...process.env };
      delete env.ELECTRON_RUN_AS_NODE;
      if (plan.timezone) env.TZ = plan.timezone;
      if (plan.displayLanguage) env.LANGUAGE = plan.displayLanguage.replace('-', '_');

      const debugPort = needsCdp ? await freePort() : undefined;
      const cliUrls = !hasPendingCookies && needsCdp && launchUrls.length > 1 ? [launchUrls[0]] : launchUrls;
      const extraTabs = !hasPendingCookies && needsCdp && launchUrls.length > 1 ? launchUrls.slice(1) : [];
      const child = spawn(browser, buildArgs(profile, {
        dir,
        proxyPort: entry.bridge?.port,
        extensionDirs,
        debugPort,
        isSync: Boolean(sync),
        scale: sync ? sync.scale * this.systemScale() : undefined,
        windowName: `${sync?.master ? 'PRINCIPAL · ' : ''}${profile.name}`,
        extra: this.extraArgs,
        runtime: plan,
        deferUrls: hasPendingCookies,
        launchUrls: cliUrls,
      }), { env, detached: !WINDOWS, stdio: ['ignore', 'ignore', 'pipe'] });
      entry.child = child;
      let stderr = '';
      child.stderr.on('data', (d) => {
        stderr = (stderr + d).slice(-8000);
        if (debugPort && !entry.debugUrl) entry.debugUrl = /DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/\S+)/.exec(stderr)?.[1] || null;
      });
      entry.exited = new Promise((resolve) => {
        child.once('exit', (code, signal) => {
          entry.runtime?.close();
          entry.bridge?.close();
          this.startPage.unregister(entry.startPageToken);
          this.running.delete(id);
          if (plan.dataSync?.clearCacheOnClose) {
            clearDirCache(dir).catch(() => {});
          }
          this.emit('change');
          resolve({ code, signal });
        });
      });
      await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
      const early = await Promise.race([entry.exited, new Promise((r) => { setTimeout(r, 1500); })]);
      if (early && entry.state !== 'stopping' && early.code !== 0) throw new Error(explainExit(stderr, early.code ?? early.signal));
      if (early) return;

      // Conecta o controlador CDP para impressão digital, injeção de cookies e rastreamento de abas.
      if (needsCdp) {
        try {
          const url = await this.debugUrl(id, 8000);
          entry.runtime = await ProfileRuntime.attach(url, {
            ...(plan.cdpConfig || { scriptConfig: {} }),
            pendingCookies,
            deferredStartUrls: hasPendingCookies ? launchUrls : [],
            extraTabs,
            ignoreUrl: (u) => this.startPage.isStartPageUrl(u),
            onTabsChange: (urls) => { this.store.saveLastTabs(id, urls); },
          });
          if (hasPendingCookies) {
            this.store.markCookiesImported(id);
            this.store.log(`"${profile.name}": ${pendingCookies.length} cookie(s) importado(s)`);
          }
        } catch (e) {
          this.store.log(`"${profile.name}": aviso na impressão digital/cookies (${e.message})`, 'error');
        }
      }

      profile.lastOpenedAt = Date.now();
      this.store.log(`Perfil "${profile.name}" aberto`);
      if (entry.state === 'starting') this.#set(id, entry, 'running');
      entry.exited.then(({ code, signal }) => {
        const crashed = entry.state !== 'stopping' && code !== 0;
        this.store.log(`Perfil "${profile.name}" ${crashed ? `fechou de forma inesperada (${code ?? signal})` : 'encerrado'}`, crashed ? 'error' : 'info');
        this.emit('change');
      });
    } catch (e) {
      entry.runtime?.close();
      entry.bridge?.close();
      this.startPage.unregister(entry.startPageToken);
      this.running.delete(id);
      this.store.log(`"${profile.name}" não abriu: ${e.message}`, 'error');
      this.emit('change');
      throw e;
    }
  }

  async stop(id) {
    const entry = this.running.get(id);
    if (!entry?.child) return;
    // Um segundo sinal faria o navegador fechar à força, sem gravar os dados.
    if (entry.state === 'stopping') { await entry.exited; return; }
    this.#set(id, entry, 'stopping');
    // Captura a lista exata de abas abertas antes de encerrar o navegador.
    if (entry.runtime) {
      try {
        const urls = await entry.runtime.getOpenTabUrls();
        if (urls.length) this.store.saveLastTabs(id, urls);
      } catch { /* mantém último snapshot salvo */ }
      entry.runtime.close();
    }
    // Encerramento normal primeiro, para o navegador gravar cookies e abas.
    if (WINDOWS) taskkill(entry.child.pid);
    else entry.child.kill('SIGTERM');
    const timer = setTimeout(() => {
      if (WINDOWS) taskkill(entry.child.pid, true);
      else try { process.kill(-entry.child.pid, 'SIGKILL'); } catch { /* já encerrou */ }
    }, this.stopTimeout);
    await entry.exited;
    clearTimeout(timer);
  }

  async stopAll() {
    await Promise.all([...this.running.keys()].map((id) => this.stop(id)));
    this.startPage.close();
  }

  assertStopped(ids) {
    const open = ids.find((id) => this.running.has(id) || lockedBy(this.store.profileDir(id)));
    if (open) throw new ValidationError(`Feche o perfil "${this.store.profile(open).name}" primeiro.`);
  }

  // Remove só arquivos temporários; cookies, histórico e logins ficam.
  async clearCache(ids) {
    this.assertStopped(ids);
    for (const id of ids) await clearDirCache(this.store.profileDir(id));
    this.store.log(`Cache limpo em ${ids.length} perfil(is)`);
  }
}

module.exports = { Launcher, buildArgs, preferencesFor, findBrowser, browserKind, lockedBy };
