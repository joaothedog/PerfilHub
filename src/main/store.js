'use strict';
// Persistência dos dados do aplicativo. Não depende do Electron: a criptografia é injetada.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const {
  BROWSER_KERNELS,
  OS_CATALOG,
  defaultFingerprint,
  parseCookies,
  resolveScreenSize,
} = require('./fingerprint');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PROXY_TYPES = ['http', 'https', 'socks5'];
const PROXY_MODES = ['none', 'custom', 'saved', 'rotating'];
const IP_CHECKERS = ['ip2location', 'ipapi', 'ipinfo', 'ipify'];
const WEBRTC_MODES = ['forward', 'replace', 'real', 'disabled', 'udp_via_proxy'];
const COLORS = ['#3b6ef5', '#0f9f8f', '#d9772b', '#c2417c', '#7a5af0', '#5b8c2a', '#c43d3d', '#64748b'];

const DEFAULT_DATA_SYNC = {
  bookmarks: true,
  history: true,
  passwords: true,
  extensions: true,
  cookies: true,
  localStorage: true,
  clearCacheOnClose: false,
};

const DEFAULT_BROWSER_CONFIG = {
  restoreTabs: true,
  showStartPage: true,
  blockNotifications: false,
  blockPopups: false,
  muteAudio: false,
  disableImages: false,
  disablePasswordSave: false,
  extraArgs: '',
};

const DEFAULT_PROFILE_DEFAULTS = {
  kernel: 'sunbrowser',
  kernelVersion: '136',
  os: 'windows',
  osVersion: 'Windows 10',
  webrtc: 'udp_via_proxy',
  timezoneMode: 'ip',
  locationMode: 'ip',
  locationPermission: 'ask',
  languageMode: 'ip',
  displayLanguageMode: 'based_on_language',
  screenMode: 'preset',
  screenPreset: 'ua',
  fontsMode: 'default',
  canvas: 'real',
  webglImage: 'real',
  audioContext: 'real',
  mediaDevices: 'noise',
  clientRects: 'noise',
  speechVoices: 'noise',
  webglMetadata: 'custom',
  webgpu: 'based_on_webgl',
  doNotTrack: 'default',
  portScanProtection: true,
  hardwareAcceleration: 'default',
  checker: 'ip2location',
};

const EMPTY = {
  version: 3,
  nextNumber: 1,
  profiles: [],
  groups: [],
  proxies: [],
  extensions: [],
  log: [],
  settings: {
    theme: 'system',
    browserPath: '',
    profileDefaults: structuredClone(DEFAULT_PROFILE_DEFAULTS),
    globalDataSync: structuredClone(DEFAULT_DATA_SYNC),
    globalBrowserConfig: structuredClone(DEFAULT_BROWSER_CONFIG),
  },
};

class ValidationError extends Error {}

function text(value, label, { max = 200, required = false } = {}) {
  const out = String(value ?? '').trim();
  if (required && !out) throw new ValidationError(`Informe ${label}.`);
  if (out.length > max) throw new ValidationError(`${label}: use no máximo ${max} caracteres.`);
  return out;
}

function parseUrls(value) {
  const lines = (Array.isArray(value) ? value : String(value ?? '').split('\n')).map((l) => String(l).trim()).filter(Boolean);
  if (lines.length > 20) throw new ValidationError('Use no máximo 20 páginas iniciais.');
  return lines.map((line) => {
    let url;
    try {
      url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(line) ? line : `https://${line}`);
    } catch {
      throw new ValidationError(`Endereço inválido: ${line}`);
    }
    if (!['http:', 'https:'].includes(url.protocol)) throw new ValidationError(`Só são aceitos endereços http e https: ${line}`);
    return url.href;
  });
}

function validateHttpUrl(value, label) {
  const clean = text(value, label, { max: 500 });
  if (!clean) return '';
  let url;
  try {
    url = new URL(clean);
  } catch {
    throw new ValidationError(`${label}: informe um endereço válido (http:// ou https://).`);
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new ValidationError(`${label}: só são aceitos endereços http e https.`);
  return url.href;
}

// Aceita "host:porta", "host:porta:usuario:senha" e "tipo://usuario:senha@host:porta".
function parseProxyLine(line, defaultType = 'http') {
  const raw = line.trim();
  if (/^[a-z0-9]+:\/\//i.test(raw)) {
    let url;
    try {
      url = new URL(raw);
    } catch {
      throw new ValidationError('formato inválido');
    }
    const type = url.protocol.slice(0, -1).toLowerCase();
    const implied = { http: '80', https: '443' }[type];
    return {
      type,
      host: url.hostname.replace(/^\[|\]$/g, ''),
      port: Number(url.port || implied),
      username: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
    };
  }
  const [host, port, username = '', ...rest] = raw.split(':');
  return { type: defaultType, host, port: Number(port), username, password: rest.join(':') };
}

function oneOf(value, list, fallback) {
  return list.includes(value) ? value : fallback;
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}

function sanitizeExtraArgs(raw) {
  const clean = text(raw, 'Argumentos extras do navegador', { max: 500 });
  if (!clean) return '';
  const tokens = clean.split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    if (!tok.startsWith('--')) throw new ValidationError(`Argumento inválido: "${tok}". Use opções começando com "--".`);
    if (/^--(no-sandbox|user-data-dir|remote-debugging-port|proxy-server)/i.test(tok)) {
      throw new ValidationError(`O argumento "${tok}" é controlado pelo PerfilHub e não pode ser definido manualmente.`);
    }
  }
  return tokens.join(' ');
}

function normalizeLegacyProfile(p) {
  const fp = defaultFingerprint({
    ...(p.fingerprint || {}),
    ...(p.fingerprint ? {} : {
      timezoneMode: p.timezone ? 'custom' : 'real',
      languageMode: p.language ? 'custom' : 'ip',
      languages: p.language ? [p.language] : ['pt-BR', 'pt', 'en-US'],
      displayLanguageMode: p.language ? 'based_on_language' : 'real',
      displayLanguage: p.language || '',
      screenMode: p.windowSize ? 'preset' : 'preset',
      screenPreset: p.windowSize || 'ua',
      webrtc: p.proxyId ? 'udp_via_proxy' : 'real',
    }),
  });
  const proxy = p.proxy ? {
    mode: oneOf(p.proxy.mode, PROXY_MODES, p.proxyId ? 'saved' : 'none'),
    type: p.proxy.type || 'socks5',
    checker: oneOf(p.proxy.checker, IP_CHECKERS, 'ip2location'),
    host: p.proxy.host || '',
    port: p.proxy.port || null,
    username: p.proxy.username || '',
    secret: p.proxy.secret || '',
    changeIpUrl: p.proxy.changeIpUrl || '',
    autoRotate: Boolean(p.proxy.autoRotate),
    check: p.proxy.check || null,
  } : {
    mode: p.proxyId ? 'saved' : 'none',
    type: 'socks5',
    checker: 'ip2location',
    host: '',
    port: null,
    username: '',
    secret: '',
    changeIpUrl: '',
    autoRotate: false,
    check: null,
  };
  const advanced = {
    extensionsMode: oneOf(p.advanced?.extensionsMode, ['team', 'custom', 'disabled'], 'custom'),
    dataSyncMode: oneOf(p.advanced?.dataSyncMode, ['global', 'custom'], 'global'),
    dataSync: { ...DEFAULT_DATA_SYNC, ...(p.advanced?.dataSync || {}) },
    browserConfigMode: oneOf(p.advanced?.browserConfigMode, ['global', 'custom'], p.restoreTabs ? 'custom' : 'global'),
    browserConfig: {
      ...DEFAULT_BROWSER_CONFIG,
      ...(p.advanced?.browserConfig || {}),
      restoreTabs: Boolean(p.advanced?.browserConfig?.restoreTabs ?? p.restoreTabs ?? DEFAULT_BROWSER_CONFIG.restoreTabs),
      showStartPage: p.advanced?.browserConfig?.showStartPage !== undefined
        ? Boolean(p.advanced.browserConfig.showStartPage)
        : DEFAULT_BROWSER_CONFIG.showStartPage,
    },
  };
  return {
    ...p,
    proxy,
    platforms: Array.isArray(p.platforms) ? p.platforms : [],
    lastTabs: Array.isArray(p.lastTabs) ? p.lastTabs : [],
    cookiesSecret: p.cookiesSecret || '',
    cookiesCount: Number(p.cookiesCount || 0),
    cookiesUpdatedAt: p.cookiesUpdatedAt || null,
    cookiesImportedAt: p.cookiesImportedAt || null,
    fingerprint: fp,
    advanced,
  };
}

class Store {
  constructor(dir, vault) {
    this.dir = dir;
    this.vault = vault;
    this.file = path.join(dir, 'dados.json');
    this.profilesDir = path.join(dir, 'perfis');
    fs.mkdirSync(this.profilesDir, { recursive: true, mode: 0o700 });
    this.data = this.#load();
  }

  #load() {
    if (!fs.existsSync(this.file)) return structuredClone(EMPTY);
    // Arquivo ilegível deve interromper: seguir com dados vazios apagaria tudo no próximo salvamento.
    const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    const prevVersion = Number(data.version || 1);
    const globalBrowserConfig = { ...DEFAULT_BROWSER_CONFIG, ...(data.settings?.globalBrowserConfig || {}) };
    if (prevVersion < 3) {
      globalBrowserConfig.restoreTabs = true;
      globalBrowserConfig.showStartPage = true;
    }
    const settings = {
      ...structuredClone(EMPTY.settings),
      ...(data.settings || {}),
      profileDefaults: { ...DEFAULT_PROFILE_DEFAULTS, ...(data.settings?.profileDefaults || {}) },
      globalDataSync: { ...DEFAULT_DATA_SYNC, ...(data.settings?.globalDataSync || {}) },
      globalBrowserConfig,
    };
    const profiles = (data.profiles || []).map(normalizeLegacyProfile);
    const extensions = (data.extensions || []).map((e) => ({ enabledForTeam: false, ...e }));
    const proxies = (data.proxies || []).map((x) => ({ changeIpUrl: '', checker: 'ip2location', ...x }));
    return { ...structuredClone(EMPTY), ...data, version: 3, profiles, extensions, proxies, settings };
  }

  save() {
    const tmp = `${this.file}.tmp`;
    const fd = fs.openSync(tmp, 'w', 0o600);
    try {
      fs.writeFileSync(fd, JSON.stringify(this.data, null, 2));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, this.file);
  }

  #find(list, id, label) {
    const item = this.data[list].find((x) => x.id === id);
    if (!item) throw new ValidationError(`${label} não encontrado.`);
    return item;
  }

  profile(id) { return this.#find('profiles', id, 'Perfil'); }
  proxy(id) { return this.#find('proxies', id, 'Proxy'); }

  profileDir(id) {
    if (!UUID.test(id)) throw new ValidationError('Identificador de perfil inválido.');
    return path.join(this.profilesDir, id);
  }

  log(message, level = 'info') {
    this.data.log.unshift({ at: Date.now(), level, message });
    this.data.log.length = Math.min(this.data.log.length, 500);
    this.save();
  }

  // Visão enviada à interface: nunca inclui senhas, chaves 2FA ou cookies, nem cifrados.
  view() {
    const { proxies, profiles, ...rest } = this.data;
    return structuredClone({
      ...rest,
      proxies: proxies.map(({ secret, ...p }) => ({ ...p, hasPassword: Boolean(secret) })),
      profiles: profiles.map((p) => {
        const { cookiesSecret, proxy, platforms, ...safe } = p;
        const { secret: proxySecret, ...safeProxy } = proxy || {};
        return {
          ...safe,
          proxy: { ...safeProxy, hasPassword: Boolean(proxySecret) },
          platforms: (platforms || []).map(({ passwordSecret, twoFactorSecret, ...acc }) => ({
            ...acc,
            hasPassword: Boolean(passwordSecret),
            hasTwoFactor: Boolean(twoFactorSecret),
          })),
          hasCookies: Boolean(cookiesSecret),
        };
      }),
    });
  }

  // Dados completos descriptografados sob demanda para o formulário de edição.
  profileForEdit(id) {
    const p = this.profile(id);
    const { cookiesSecret, proxy, platforms, ...rest } = p;
    const { secret: proxySecret, ...safeProxy } = proxy || {};
    let cookies = '';
    if (cookiesSecret) {
      try { cookies = this.vault.decrypt(cookiesSecret); } catch { cookies = ''; }
    }
    return structuredClone({
      ...rest,
      proxy: {
        ...safeProxy,
        hasPassword: Boolean(proxySecret),
        password: proxySecret ? this.vault.decrypt(proxySecret) : '',
      },
      platforms: (platforms || []).map(({ passwordSecret, twoFactorSecret, ...acc }) => ({
        ...acc,
        password: passwordSecret ? this.vault.decrypt(passwordSecret) : '',
        twoFactorKey: twoFactorSecret ? this.vault.decrypt(twoFactorSecret) : '',
      })),
      cookies,
    });
  }

  // Cookies descriptografados e normalizados para injeção no lançamento do perfil.
  profileCookies(id) {
    const p = this.profile(id);
    if (!p.cookiesSecret) return [];
    const raw = this.vault.decrypt(p.cookiesSecret);
    return raw ? parseCookies(raw) : [];
  }

  // Credenciais de 2FA descriptografadas sob demanda para gerar o código TOTP ao vivo.
  profileTwoFactorKey(profileId, accountId) {
    const p = this.profile(profileId);
    const acc = (p.platforms || []).find((a) => a.id === accountId);
    if (!acc || !acc.twoFactorSecret) return '';
    return this.vault.decrypt(acc.twoFactorSecret);
  }

  // Configuração efetiva de proxy de um perfil (salvo, personalizado ou rotativo).
  profileProxyConfig(id) {
    const p = this.profile(id);
    const mode = p.proxy?.mode || (p.proxyId ? 'saved' : 'none');
    if (mode === 'none') return null;
    if (mode === 'saved') {
      if (!p.proxyId) return null;
      const saved = this.proxyConfig(p.proxyId);
      return { ...saved, checker: p.proxy?.checker || saved.checker || 'ip2location', autoRotate: Boolean(p.proxy?.autoRotate) };
    }
    if (!p.proxy?.host || !p.proxy?.port || p.proxy?.type === 'none') return null;
    return {
      type: p.proxy.type,
      host: p.proxy.host,
      port: p.proxy.port,
      username: p.proxy.username || '',
      password: p.proxy.secret ? this.vault.decrypt(p.proxy.secret) : '',
      changeIpUrl: p.proxy.changeIpUrl || '',
      checker: p.proxy.checker || 'ip2location',
      autoRotate: Boolean(p.proxy.autoRotate),
    };
  }

  #normalizeFingerprint(input, existingFp, legacy) {
    const base = existingFp || defaultFingerprint(this.data.settings.profileDefaults);
    const raw = input.fingerprint || {};
    const os = OS_CATALOG[raw.os] ? raw.os : base.os;
    const osVersion = raw.osVersion && OS_CATALOG[os].versions.includes(raw.osVersion)
      ? raw.osVersion
      : (OS_CATALOG[os].versions.includes(base.osVersion) ? base.osVersion : OS_CATALOG[os].versions[0]);
    const kernel = BROWSER_KERNELS.some((k) => k.id === raw.kernel) ? raw.kernel : base.kernel;
    const kernelVersion = text(raw.kernelVersion ?? base.kernelVersion, 'Versão do kernel', { max: 20 }) || '136';
    const uaVersion = text(raw.uaVersion ?? base.uaVersion, 'Versão do User-Agent', { max: 20 }) || 'all';
    const userAgent = text(raw.userAgent ?? base.userAgent, 'User-Agent', { max: 600 });

    const webrtc = oneOf(raw.webrtc ?? base.webrtc, WEBRTC_MODES, 'udp_via_proxy');
    const webrtcCustomIp = text(raw.webrtcCustomIp ?? base.webrtcCustomIp, 'IP WebRTC', { max: 64 });

    // Compatibilidade com chamadas legadas que passam timezone/language/windowSize no topo do objeto.
    const hasExplicitFp = Boolean(input.fingerprint);
    const timezoneMode = oneOf(
      raw.timezoneMode ?? (!hasExplicitFp && legacy.timezone ? 'custom' : base.timezoneMode),
      ['ip', 'real', 'custom'],
      'ip',
    );

    const locationMode = oneOf(raw.locationMode ?? base.locationMode, ['ip', 'custom', 'block'], 'ip');
    const locationPermission = oneOf(raw.locationPermission ?? base.locationPermission, ['ask', 'allow', 'block'], 'ask');
    let latitude = '';
    let longitude = '';
    if (locationMode === 'custom') {
      const latRaw = String(raw.latitude ?? base.latitude ?? '').trim();
      const lonRaw = String(raw.longitude ?? base.longitude ?? '').trim();
      if (latRaw !== '' || lonRaw !== '') {
        const lat = Number(latRaw);
        const lon = Number(lonRaw);
        if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new ValidationError('Latitude inválida (use um número entre -90 e 90).');
        if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new ValidationError('Longitude inválida (use um número entre -180 e 180).');
        latitude = String(lat);
        longitude = String(lon);
      }
    }
    const accuracy = clampInt(raw.accuracy ?? base.accuracy, 1, 100000, 100);

    const languageMode = oneOf(
      raw.languageMode ?? (!hasExplicitFp && legacy.language ? 'custom' : base.languageMode),
      ['ip', 'custom'],
      'ip',
    );
    const rawLangs = Array.isArray(raw.languages)
      ? raw.languages
      : (typeof raw.languages === 'string' ? raw.languages.split(',').map((x) => x.trim()).filter(Boolean) : null);
    let languages = rawLangs && rawLangs.length ? rawLangs : (legacy.language ? [legacy.language] : base.languages);
    languages = [...new Set(languages.map((l) => String(l).trim()).filter(Boolean))].slice(0, 10);
    for (const l of languages) {
      if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(l)) throw new ValidationError(`Idioma inválido: ${l}`);
    }

    const displayLanguageMode = oneOf(
      raw.displayLanguageMode ?? (!hasExplicitFp && legacy.language ? 'based_on_language' : base.displayLanguageMode),
      ['based_on_language', 'real', 'custom'],
      'based_on_language',
    );
    const displayLanguage = text(raw.displayLanguage ?? (!hasExplicitFp ? legacy.language : base.displayLanguage), 'Idioma de exibição', { max: 20 });
    if (displayLanguage && !/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(displayLanguage)) {
      throw new ValidationError(`Idioma de exibição inválido: ${displayLanguage}`);
    }

    const screenMode = oneOf(raw.screenMode ?? base.screenMode, ['preset', 'custom'], 'preset');
    const screenPreset = text(raw.screenPreset ?? (!hasExplicitFp && legacy.windowSize ? legacy.windowSize : base.screenPreset), 'Resolução', { max: 20 }) || 'ua';
    const screenWidth = clampInt(raw.screenWidth ?? base.screenWidth, 320, 7680, 1920);
    const screenHeight = clampInt(raw.screenHeight ?? base.screenHeight, 240, 4320, 1080);

    const fontsMode = oneOf(raw.fontsMode ?? base.fontsMode, ['default', 'custom'], 'default');
    const fonts = Array.isArray(raw.fonts)
      ? [...new Set(raw.fonts.map((f) => String(f).trim()).filter(Boolean))].slice(0, 200)
      : (base.fonts || []);

    const mediaCfg = raw.mediaDevicesConfig || base.mediaDevicesConfig || {};
    const seeds = { ...(base.seeds || {}), ...(raw.seeds || {}) };

    return defaultFingerprint({
      ...base,
      kernel,
      kernelVersion,
      os,
      osVersion,
      uaVersion,
      userAgent: userAgent || base.userAgent,
      webrtc,
      webrtcCustomIp,
      timezoneMode,
      locationMode,
      locationPermission,
      latitude,
      longitude,
      accuracy,
      languageMode,
      languages: languages.length ? languages : ['pt-BR'],
      displayLanguageMode,
      displayLanguage,
      screenMode,
      screenPreset,
      screenWidth,
      screenHeight,
      fontsMode,
      fonts,
      canvas: oneOf(raw.canvas ?? base.canvas, ['real', 'noise'], 'real'),
      webglImage: oneOf(raw.webglImage ?? base.webglImage, ['real', 'noise'], 'real'),
      audioContext: oneOf(raw.audioContext ?? base.audioContext, ['real', 'noise'], 'real'),
      mediaDevices: oneOf(raw.mediaDevices ?? base.mediaDevices, ['real', 'noise'], 'noise'),
      mediaDevicesMode: oneOf(raw.mediaDevicesMode ?? base.mediaDevicesMode, ['auto', 'custom'], 'auto'),
      mediaDevicesConfig: {
        microphones: clampInt(mediaCfg.microphones, 0, 8, 1),
        speakers: clampInt(mediaCfg.speakers, 0, 8, 1),
        cameras: clampInt(mediaCfg.cameras, 0, 8, 1),
      },
      clientRects: oneOf(raw.clientRects ?? base.clientRects, ['real', 'noise'], 'noise'),
      speechVoices: oneOf(raw.speechVoices ?? base.speechVoices, ['real', 'noise'], 'noise'),
      webglMetadata: oneOf(raw.webglMetadata ?? base.webglMetadata, ['real', 'custom'], 'custom'),
      webglVendor: text(raw.webglVendor ?? base.webglVendor, 'Fornecedor WebGL', { max: 120 }),
      webglRenderer: text(raw.webglRenderer ?? base.webglRenderer, 'Renderizador WebGL', { max: 300 }),
      webgpu: oneOf(raw.webgpu ?? base.webgpu, ['based_on_webgl', 'real', 'disabled'], 'based_on_webgl'),
      cpuMode: oneOf(raw.cpuMode ?? base.cpuMode, ['real', 'custom'], 'real'),
      cpuCores: clampInt(raw.cpuCores ?? base.cpuCores, 1, 64, 8),
      memoryMode: oneOf(raw.memoryMode ?? base.memoryMode, ['real', 'custom'], 'real'),
      deviceMemory: clampInt(raw.deviceMemory ?? base.deviceMemory, 1, 128, 8),
      deviceName: text(raw.deviceName ?? base.deviceName, 'Nome do dispositivo', { max: 64 }),
      macAddress: text(raw.macAddress ?? base.macAddress, 'Endereço MAC', { max: 32 }),
      doNotTrack: oneOf(raw.doNotTrack ?? base.doNotTrack, ['default', 'open', 'close'], 'default'),
      portScanProtection: Boolean(raw.portScanProtection ?? base.portScanProtection),
      portScanAllowList: text(raw.portScanAllowList ?? base.portScanAllowList, 'Portas liberadas', { max: 200 }),
      hardwareAcceleration: oneOf(raw.hardwareAcceleration ?? base.hardwareAcceleration, ['default', 'enabled', 'disabled'], 'default'),
      randomOnLaunch: Boolean(raw.randomOnLaunch ?? base.randomOnLaunch),
      seeds,
    });
  }

  #normalizeProfileProxy(input, existing) {
    const raw = input.proxy;
    const prev = existing?.proxy || { mode: existing?.proxyId ? 'saved' : 'none', type: 'socks5', checker: 'ip2location', host: '', port: null, username: '', secret: '', changeIpUrl: '', autoRotate: false, check: null };
    let mode;
    if (raw && raw.mode) mode = oneOf(raw.mode, PROXY_MODES, 'none');
    else if (input.proxyId) mode = 'saved';
    else if (input.proxyId === '' || input.proxyId === null) mode = 'none';
    else mode = prev.mode;

    const checker = oneOf(raw?.checker ?? prev.checker, IP_CHECKERS, this.data.settings.profileDefaults.checker || 'ip2location');
    if (mode === 'none') {
      return { proxyId: null, proxy: { mode: 'none', type: 'none', checker, host: '', port: null, username: '', secret: '', changeIpUrl: '', autoRotate: false, check: null } };
    }
    if (mode === 'saved') {
      const proxyId = input.proxyId || null;
      if (proxyId) this.proxy(proxyId);
      return {
        proxyId,
        proxy: {
          mode: proxyId ? 'saved' : 'none',
          type: 'socks5',
          checker,
          host: '',
          port: null,
          username: '',
          secret: '',
          changeIpUrl: '',
          autoRotate: Boolean(raw?.autoRotate),
          check: null,
        },
      };
    }
    // custom ou rotating
    const type = String(raw?.type ?? prev.type ?? 'socks5').toLowerCase();
    if (type === 'none') {
      return { proxyId: null, proxy: { mode: 'none', type: 'none', checker, host: '', port: null, username: '', secret: '', changeIpUrl: '', autoRotate: false, check: null } };
    }
    if (!PROXY_TYPES.includes(type)) throw new ValidationError(`Tipo de proxy não suportado: ${type}`);
    const host = text(raw?.host ?? prev.host, 'o endereço do proxy', { max: 253, required: true });
    if (!/^[A-Za-z0-9._:-]+$/.test(host)) throw new ValidationError(`Endereço de proxy inválido: ${host}`);
    const port = Number(raw?.port ?? prev.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new ValidationError('A porta do proxy deve estar entre 1 e 65535.');
    const username = text(raw?.username ?? prev.username, 'Usuário do proxy', { max: 255 });
    const changeIpUrl = validateHttpUrl(raw?.changeIpUrl ?? prev.changeIpUrl, 'Mudar o URL IP');

    let secret = prev.secret || '';
    if (raw && raw.password !== undefined) {
      secret = raw.password ? this.vault.encrypt(text(raw.password, 'Senha do proxy', { max: 255 })) : '';
    }
    const unchanged = host === prev.host && port === prev.port && type === prev.type && username === prev.username;
    return {
      proxyId: null,
      proxy: {
        mode,
        type,
        checker,
        host,
        port,
        username,
        secret,
        changeIpUrl,
        autoRotate: Boolean(raw?.autoRotate ?? (mode === 'rotating')),
        check: raw?.check !== undefined ? raw.check : (unchanged ? prev.check : null),
      },
    };
  }

  #normalizePlatforms(input, existing) {
    if (input.platforms === undefined) return existing?.platforms || [];
    if (!Array.isArray(input.platforms)) throw new ValidationError('Lista de plataformas inválida.');
    if (input.platforms.length > 20) throw new ValidationError('Use no máximo 20 contas de plataforma por perfil.');
    const prevById = new Map((existing?.platforms || []).map((a) => [a.id, a]));
    const out = [];
    for (const item of input.platforms) {
      const platform = text(item.platform, 'Plataforma', { max: 80 });
      const customUrl = item.customUrl ? validateHttpUrl(item.customUrl, 'URL da plataforma') : '';
      const username = text(item.username, 'Nome do utilizador', { max: 255 });
      const prev = item.id ? prevById.get(item.id) : null;
      const hasPassInput = item.password !== undefined;
      const has2faInput = item.twoFactorKey !== undefined;
      // Ignora cartão sem credenciais nem URL personalizada.
      if (!username && !item.password && !item.twoFactorKey && !prev?.passwordSecret && !prev?.twoFactorSecret && !customUrl) continue;
      let passwordSecret = prev?.passwordSecret || '';
      if (hasPassInput) {
        passwordSecret = item.password ? this.vault.encrypt(text(item.password, 'Senha da plataforma', { max: 255 })) : '';
      }
      let twoFactorSecret = prev?.twoFactorSecret || '';
      if (has2faInput) {
        const clean2fa = text(item.twoFactorKey, 'Chave 2FA', { max: 255 });
        twoFactorSecret = clean2fa ? this.vault.encrypt(clean2fa) : '';
      }
      out.push({
        id: prev?.id || randomUUID(),
        platform: platform || 'facebook.com',
        customUrl,
        username,
        passwordSecret,
        twoFactorSecret,
      });
    }
    return out;
  }

  #normalizeCookies(input, existing) {
    if (input.cookies === undefined) {
      return {
        cookiesSecret: existing?.cookiesSecret || '',
        cookiesCount: existing?.cookiesCount || 0,
        cookiesUpdatedAt: existing?.cookiesUpdatedAt || null,
        cookiesImportedAt: existing?.cookiesImportedAt || null,
      };
    }
    const raw = String(input.cookies ?? '').trim();
    if (!raw) {
      return { cookiesSecret: '', cookiesCount: 0, cookiesUpdatedAt: null, cookiesImportedAt: null };
    }
    let parsed;
    try {
      parsed = parseCookies(raw);
    } catch (e) {
      throw new ValidationError(e.message);
    }
    const normalizedJson = JSON.stringify(parsed);
    let prevJson = '';
    if (existing?.cookiesSecret) {
      try { prevJson = this.vault.decrypt(existing.cookiesSecret); } catch { prevJson = ''; }
    }
    if (existing && prevJson === normalizedJson) {
      return {
        cookiesSecret: existing.cookiesSecret,
        cookiesCount: parsed.length,
        cookiesUpdatedAt: existing.cookiesUpdatedAt,
        cookiesImportedAt: existing.cookiesImportedAt,
      };
    }
    return {
      cookiesSecret: this.vault.encrypt(normalizedJson),
      cookiesCount: parsed.length,
      cookiesUpdatedAt: Date.now(),
      cookiesImportedAt: null,
    };
  }

  #normalizeAdvanced(input, existing, { restoreTabs, extensionIds }) {
    const prev = existing?.advanced || {
      extensionsMode: 'custom',
      dataSyncMode: 'global',
      dataSync: { ...DEFAULT_DATA_SYNC },
      browserConfigMode: 'global',
      browserConfig: { ...DEFAULT_BROWSER_CONFIG },
    };
    const raw = input.advanced || {};
    const extensionsMode = oneOf(
      raw.extensionsMode ?? (extensionIds.length ? 'custom' : prev.extensionsMode),
      ['team', 'custom', 'disabled'],
      'custom',
    );
    const dataSyncMode = oneOf(raw.dataSyncMode ?? prev.dataSyncMode, ['global', 'custom'], 'global');
    const ds = raw.dataSync || prev.dataSync || DEFAULT_DATA_SYNC;
    const dataSync = {
      bookmarks: Boolean(ds.bookmarks),
      history: Boolean(ds.history),
      passwords: Boolean(ds.passwords),
      extensions: Boolean(ds.extensions),
      cookies: Boolean(ds.cookies),
      localStorage: Boolean(ds.localStorage),
      clearCacheOnClose: Boolean(ds.clearCacheOnClose),
    };
    const browserConfigMode = oneOf(
      raw.browserConfigMode ?? (input.advanced ? prev.browserConfigMode : (restoreTabs ? 'custom' : prev.browserConfigMode)),
      ['global', 'custom'],
      'global',
    );
    const bc = raw.browserConfig || prev.browserConfig || DEFAULT_BROWSER_CONFIG;
    const browserConfig = {
      restoreTabs: Boolean(input.advanced?.browserConfig ? bc.restoreTabs : restoreTabs),
      showStartPage: bc.showStartPage !== undefined ? Boolean(bc.showStartPage) : DEFAULT_BROWSER_CONFIG.showStartPage,
      blockNotifications: Boolean(bc.blockNotifications),
      blockPopups: Boolean(bc.blockPopups),
      muteAudio: Boolean(bc.muteAudio),
      disableImages: Boolean(bc.disableImages),
      disablePasswordSave: Boolean(bc.disablePasswordSave),
      extraArgs: sanitizeExtraArgs(bc.extraArgs || ''),
    };
    return { extensionsMode, dataSyncMode, dataSync, browserConfigMode, browserConfig };
  }

  saveProfile(input) {
    const existing = input.id ? this.profile(input.id) : null;
    const timezone = text(input.timezone ?? existing?.timezone ?? '', 'Fuso horário', { max: 60 });
    if (timezone) {
      try {
        new Intl.DateTimeFormat('en', { timeZone: timezone });
      } catch {
        throw new ValidationError(`Fuso horário inválido: ${timezone}`);
      }
    }
    const language = text(input.language ?? existing?.language ?? '', 'Idioma', { max: 20 });
    if (language && !/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(language)) throw new ValidationError(`Idioma inválido: ${language}`);
    const size = text(input.windowSize ?? existing?.windowSize ?? '', 'Tamanho da janela', { max: 11 });
    if (size && !/^\d{3,4}x\d{3,4}$/.test(size)) throw new ValidationError('Tamanho da janela deve ser como 1280x800.');
    if (input.groupId) this.#find('groups', input.groupId, 'Grupo');
    const extensionIds = [...new Set(input.extensionIds ?? existing?.extensionIds ?? [])];
    extensionIds.forEach((id) => this.#find('extensions', id, 'Extensão'));

    const { proxyId, proxy } = this.#normalizeProfileProxy(input, existing);
    const fingerprint = this.#normalizeFingerprint(input, existing?.fingerprint, { timezone, language, windowSize: size });
    const platforms = this.#normalizePlatforms(input, existing);
    const cookies = this.#normalizeCookies(input, existing);
    const restoreTabs = Boolean(
      input.advanced?.browserConfigMode === 'custom'
        ? input.advanced.browserConfig?.restoreTabs
        : (input.restoreTabs ?? existing?.restoreTabs ?? false),
    );
    const advanced = this.#normalizeAdvanced(input, existing, { restoreTabs, extensionIds });

    // Sincroniza campos legados (language, timezone, windowSize) a partir do fingerprint para manter compatibilidade.
    const effectiveTimezone = fingerprint.timezoneMode === 'custom' ? timezone : '';
    const effectiveLanguage = fingerprint.languageMode === 'custom'
      ? (fingerprint.languages[0] || language)
      : (fingerprint.displayLanguageMode === 'custom' ? fingerprint.displayLanguage : '');
    let effectiveSize = size;
    if (input.fingerprint) {
      if (fingerprint.screenMode === 'custom') effectiveSize = `${fingerprint.screenWidth}x${fingerprint.screenHeight}`;
      else if (fingerprint.screenPreset && fingerprint.screenPreset !== 'ua') effectiveSize = fingerprint.screenPreset;
      else effectiveSize = '';
    } else if (size) {
      const parsed = resolveScreenSize(fingerprint, size);
      fingerprint.screenWidth = parsed.width;
      fingerprint.screenHeight = parsed.height;
    }

    const fields = {
      name: text(input.name, 'o nome do perfil', { max: 100, required: true }),
      color: COLORS.includes(input.color) ? input.color : (existing?.color || COLORS[0]),
      groupId: input.groupId !== undefined ? (input.groupId || null) : (existing?.groupId || null),
      proxyId,
      proxy,
      platforms,
      ...cookies,
      fingerprint,
      advanced,
      extensionIds,
      startUrls: parseUrls(input.startUrls ?? existing?.startUrls ?? []),
      lastTabs: existing?.lastTabs || [],
      restoreTabs: advanced.browserConfigMode === 'custom'
        ? advanced.browserConfig.restoreTabs
        : Boolean(this.data.settings.globalBrowserConfig.restoreTabs),
      language: effectiveLanguage,
      timezone: effectiveTimezone,
      windowSize: effectiveSize,
      notes: text(input.notes ?? existing?.notes ?? '', 'Observações', { max: 2000 }),
    };

    if (existing) {
      Object.assign(existing, fields);
      this.save();
      return existing;
    }
    const profile = {
      id: randomUUID(), number: this.data.nextNumber++, ...fields,
      createdAt: Date.now(), lastOpenedAt: null, deletedAt: null,
    };
    this.data.profiles.push(profile);
    this.log(`Perfil "${profile.name}" criado`);
    return profile;
  }

  // Salva as abas abertas atualmente no perfil para restaurar na próxima abertura.
  saveLastTabs(id, urls) {
    const p = this.data.profiles.find((x) => x.id === id);
    if (!p) return;
    const clean = (Array.isArray(urls) ? urls : [])
      .map((u) => String(u || '').trim())
      .filter((u) => /^https?:\/\//i.test(u))
      .slice(0, 50);
    if (JSON.stringify(p.lastTabs || []) === JSON.stringify(clean)) return;
    p.lastTabs = clean;
    this.save();
  }

  // Marca que os cookies cadastrados já foram injetados na sessão do navegador.
  markCookiesImported(id) {
    const p = this.profile(id);
    p.cookiesImportedAt = Date.now();
    this.save();
  }

  // Salva cookies capturados de volta (ex.: ao encerrar ou sincronizar).
  updateProfileCookies(id, cookiesList) {
    const p = this.profile(id);
    if (!Array.isArray(cookiesList) || !cookiesList.length) return;
    const json = JSON.stringify(cookiesList);
    p.cookiesSecret = this.vault.encrypt(json);
    p.cookiesCount = cookiesList.length;
    p.cookiesUpdatedAt = Date.now();
    p.cookiesImportedAt = p.cookiesUpdatedAt;
    this.save();
  }

  // Copia só a configuração. Cookies e histórico não são copiados: cada perfil começa isolado.
  duplicateProfile(id) {
    const orig = this.profile(id);
    const copyName = `${orig.name.slice(0, 90)} (cópia)`;
    const proxyCopy = structuredClone(orig.proxy);
    const platformsCopy = (orig.platforms || []).map((a) => ({
      ...a,
      id: randomUUID(),
    }));
    const profile = {
      id: randomUUID(),
      number: this.data.nextNumber++,
      name: copyName,
      color: orig.color,
      groupId: orig.groupId,
      proxyId: orig.proxyId,
      proxy: proxyCopy,
      platforms: platformsCopy,
      cookiesSecret: '',
      cookiesCount: 0,
      cookiesUpdatedAt: null,
      cookiesImportedAt: null,
      fingerprint: structuredClone(orig.fingerprint),
      advanced: structuredClone(orig.advanced),
      extensionIds: [...orig.extensionIds],
      startUrls: [...orig.startUrls],
      lastTabs: [],
      restoreTabs: orig.restoreTabs,
      language: orig.language,
      timezone: orig.timezone,
      windowSize: orig.windowSize,
      notes: orig.notes,
      createdAt: Date.now(),
      lastOpenedAt: null,
      deletedAt: null,
    };
    this.data.profiles.push(profile);
    this.log(`Perfil "${profile.name}" criado`);
    return profile;
  }

  setGroup(ids, groupId) {
    if (groupId) this.#find('groups', groupId, 'Grupo');
    ids.map((id) => this.profile(id)).forEach((p) => { p.groupId = groupId || null; });
    this.save();
  }

  trash(ids) {
    ids.map((id) => this.profile(id)).forEach((p) => { p.deletedAt = Date.now(); });
    this.log(`${ids.length} perfil(is) movido(s) para a lixeira`);
  }

  restore(ids) {
    ids.map((id) => this.profile(id)).forEach((p) => { p.deletedAt = null; });
    this.log(`${ids.length} perfil(is) restaurado(s)`);
  }

  async purge(ids) {
    for (const p of ids.map((id) => this.profile(id))) {
      if (!p.deletedAt) throw new ValidationError('Só é possível excluir de vez perfis que estão na lixeira.');
      await fs.promises.rm(this.profileDir(p.id), { recursive: true, force: true });
      this.data.profiles = this.data.profiles.filter((x) => x !== p);
      this.log(`Perfil "${p.name}" excluído definitivamente`, 'warn');
    }
  }

  saveGroup({ id, name }) {
    const clean = text(name, 'o nome do grupo', { max: 40, required: true });
    if (this.data.groups.some((g) => g.id !== id && g.name.toLowerCase() === clean.toLowerCase())) {
      throw new ValidationError(`Já existe um grupo chamado "${clean}".`);
    }
    let group;
    if (id) {
      group = this.#find('groups', id, 'Grupo');
      group.name = clean;
    } else {
      group = { id: randomUUID(), name: clean };
      this.data.groups.push(group);
    }
    this.save();
    return group;
  }

  deleteGroup(id) {
    this.#find('groups', id, 'Grupo');
    this.data.groups = this.data.groups.filter((g) => g.id !== id);
    this.data.profiles.forEach((p) => { if (p.groupId === id) p.groupId = null; });
    this.save();
  }

  #proxyFields(input) {
    const type = String(input.type);
    if (!PROXY_TYPES.includes(type)) throw new ValidationError(`Tipo de proxy não suportado: ${type}`);
    const host = text(input.host, 'o endereço do proxy', { max: 253, required: true });
    if (!/^[A-Za-z0-9._:-]+$/.test(host)) throw new ValidationError(`Endereço de proxy inválido: ${host}`);
    const port = Number(input.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new ValidationError('A porta deve estar entre 1 e 65535.');
    const username = text(input.username, 'Usuário', { max: 255 });
    const changeIpUrl = validateHttpUrl(input.changeIpUrl || '', 'Mudar o URL IP');
    const checker = oneOf(input.checker, IP_CHECKERS, 'ip2location');
    return { name: text(input.name, 'Nome', { max: 80 }) || `${host}:${port}`, type, host, port, username, changeIpUrl, checker };
  }

  // password: undefined mantém a atual; '' remove; texto substitui.
  saveProxy(input) {
    const fields = this.#proxyFields(input);
    const secret = input.password ? this.vault.encrypt(text(input.password, 'Senha', { max: 255 })) : '';
    let proxy;
    if (input.id) {
      proxy = this.proxy(input.id);
      Object.assign(proxy, fields, { check: null });
      if (input.password !== undefined) proxy.secret = secret;
    } else {
      proxy = { id: randomUUID(), ...fields, secret, check: null };
      this.data.proxies.push(proxy);
    }
    this.save();
    return proxy;
  }

  // Tudo ou nada: uma linha errada não deixa a importação pela metade.
  importProxies(lines, type) {
    const parsed = [];
    const errors = [];
    String(lines).split('\n').forEach((line, i) => {
      if (!line.trim()) return;
      try {
        const p = parseProxyLine(line, type);
        this.#proxyFields(p);
        parsed.push(p);
      } catch (e) {
        errors.push(`Linha ${i + 1}: ${e.message}`);
      }
    });
    if (errors.length) throw new ValidationError(errors.slice(0, 5).join('\n'));
    if (!parsed.length) throw new ValidationError('Cole ao menos um proxy.');
    parsed.forEach((p) => this.saveProxy(p));
    return parsed.length;
  }

  deleteProxy(id) {
    const proxy = this.proxy(id);
    // Remover o vínculo em silêncio faria o perfil abrir com a conexão real do usuário.
    const users = this.data.profiles.filter((p) => p.proxyId === id);
    if (users.length) {
      throw new ValidationError(`"${proxy.name}" está em uso por: ${users.slice(0, 5).map((p) => p.name).join(', ')}. Troque o proxy desses perfis antes.`);
    }
    this.data.proxies = this.data.proxies.filter((p) => p.id !== id);
    this.save();
  }

  proxyConfig(id) {
    const { type, host, port, username, secret, changeIpUrl, checker } = this.proxy(id);
    return {
      type,
      host,
      port,
      username,
      password: secret ? this.vault.decrypt(secret) : '',
      changeIpUrl: changeIpUrl || '',
      checker: checker || 'ip2location',
    };
  }

  addExtension(dir) {
    let manifest;
    try {
      manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8').replace(/^\uFEFF/, ''));
    } catch {
      throw new ValidationError('A pasta escolhida não tem um manifest.json válido.');
    }
    if (dir.includes(',')) throw new ValidationError('O caminho da extensão não pode conter vírgula.');
    if (this.data.extensions.some((e) => e.dir === dir)) throw new ValidationError('Essa extensão já foi adicionada.');
    const named = typeof manifest.name === 'string' && !manifest.name.startsWith('__MSG_') ? manifest.name : path.basename(dir);
    const ext = { id: randomUUID(), name: named.slice(0, 80), version: String(manifest.version || ''), dir, enabledForTeam: true };
    this.data.extensions.push(ext);
    this.log(`Extensão "${ext.name}" adicionada`);
    return ext;
  }

  toggleTeamExtension(id, enabled) {
    const ext = this.#find('extensions', id, 'Extensão');
    ext.enabledForTeam = Boolean(enabled);
    this.save();
  }

  deleteExtension(id) {
    this.#find('extensions', id, 'Extensão');
    this.data.extensions = this.data.extensions.filter((e) => e.id !== id);
    this.data.profiles.forEach((p) => { p.extensionIds = p.extensionIds.filter((e) => e !== id); });
    this.save();
  }

  saveSettings({ theme, browserPath, profileDefaults, globalDataSync, globalBrowserConfig }) {
    if (theme !== undefined) {
      if (!['system', 'light', 'dark'].includes(theme)) throw new ValidationError('Tema inválido.');
      this.data.settings.theme = theme;
    }
    if (browserPath !== undefined) this.data.settings.browserPath = browserPath;
    if (profileDefaults !== undefined) {
      this.data.settings.profileDefaults = { ...this.data.settings.profileDefaults, ...profileDefaults };
    }
    if (globalDataSync !== undefined) {
      this.data.settings.globalDataSync = { ...this.data.settings.globalDataSync, ...globalDataSync };
    }
    if (globalBrowserConfig !== undefined) {
      const next = { ...this.data.settings.globalBrowserConfig, ...globalBrowserConfig };
      next.extraArgs = sanitizeExtraArgs(next.extraArgs || '');
      this.data.settings.globalBrowserConfig = next;
    }
    this.save();
  }
}

module.exports = {
  Store,
  ValidationError,
  parseProxyLine,
  parseUrls,
  COLORS,
  DEFAULT_PROFILE_DEFAULTS,
  DEFAULT_DATA_SYNC,
  DEFAULT_BROWSER_CONFIG,
};
