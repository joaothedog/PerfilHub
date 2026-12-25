'use strict';
// Motor de impressão digital (fingerprint), cookies, 2FA (TOTP) e presets estilo AdsPower.
// Sem dependências externas: usa apenas módulos nativos do Node.js.
const crypto = require('node:crypto');

const BROWSER_KERNELS = [
  { id: 'chrome', label: 'Chrome (Chromium)' },
  { id: 'sunbrowser', label: 'SunBrowser (Chrome)' },
];

const KERNEL_VERSIONS = ['156', '145', '138', '136', '135', '134', '133', '132', '131', '130', '128', '126'];

const OS_CATALOG = {
  windows: { label: 'Windows', platform: 'Win32', chPlatform: 'Windows', versions: ['Windows 11', 'Windows 10', 'Windows 8.1', 'Windows 7'] },
  macos: { label: 'macOS', platform: 'MacIntel', chPlatform: 'macOS', versions: ['macOS 15', 'macOS 14', 'macOS 13', 'macOS 12'] },
  linux: { label: 'Linux', platform: 'Linux x86_64', chPlatform: 'Linux', versions: ['Linux x86_64', 'Ubuntu', 'Debian'] },
  android: { label: 'Android', platform: 'Linux armv81', chPlatform: 'Android', versions: ['Android 15', 'Android 14', 'Android 13', 'Android 12'] },
  ios: { label: 'iOS', platform: 'iPhone', chPlatform: 'iOS', versions: ['iOS 18', 'iOS 17', 'iOS 16'] },
};

const WEBGL_CATALOG = {
  'Google Inc. (AMD)': [
    'ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (AMD, AMD Radeon RX 6600 (0x000073FF) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (AMD, AMD Radeon RX 6700 XT (0x000073DF) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (AMD, AMD Radeon RX 7600 (0x00007480) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (AMD, Radeon RX 580 Series (0x000067DF) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (AMD, AMD Radeon RX 5700 XT (0x0000731F) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  ],
  'Google Inc. (NVIDIA)': [
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 (0x00002484) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 (0x00002882) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 SUPER (0x000021C4) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 (0x00001F82) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 2060 (0x00001F08) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  ],
  'Google Inc. (Intel)': [
    'ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E92) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (Intel, Intel(R) UHD Graphics 770 (0x00004680) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (Intel, Intel(R) HD Graphics 620 (0x00005916) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (Intel, Intel(R) Iris(R) Plus Graphics (0x00008A52) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  ],
  'Google Inc. (Apple)': [
    'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)',
    'ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)',
    'ANGLE (Apple, ANGLE Metal Renderer: Apple M3, Unspecified Version)',
    'ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Pro, Unspecified Version)',
  ],
  'Apple Inc.': [
    'Apple GPU',
  ],
  'Google Inc. (Qualcomm)': [
    'ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2)',
    'ANGLE (Qualcomm, Adreno (TM) 730, OpenGL ES 3.2)',
    'ANGLE (Qualcomm, Adreno (TM) 660, OpenGL ES 3.2)',
  ],
  'Google Inc. (Mesa)': [
    'ANGLE (Intel, Mesa Intel(R) UHD Graphics 630 (CFL GT2), OpenGL 4.6)',
    'ANGLE (AMD, AMD Radeon Graphics (radeonsi, renoir, LLVM 15.0.7), OpenGL 4.6)',
  ],
};

const SCREEN_PRESETS = {
  desktop: ['1920x1080', '1600x900', '1536x864', '1440x900', '1366x768', '1280x800', '1280x720', '2560x1440', '2560x1600'],
  macos: ['1440x900', '1512x982', '1680x1050', '1728x1117', '1920x1080', '2560x1600'],
  mobile: ['390x844', '393x852', '412x915', '430x932', '360x800'],
};

const DEFAULT_FONTS = {
  windows: ['Arial', 'Calibri', 'Cambria', 'Comic Sans MS', 'Consolas', 'Courier New', 'Georgia', 'Impact', 'Lucida Console', 'Microsoft Sans Serif', 'Segoe UI', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'],
  macos: ['Arial', 'Avenir', 'Courier New', 'Geneva', 'Georgia', 'Helvetica', 'Helvetica Neue', 'Lucida Grande', 'Menlo', 'Monaco', 'Optima', 'Palatino', 'SF Pro Display', 'Times New Roman', 'Verdana'],
  linux: ['Arial', 'Cantarell', 'Courier New', 'DejaVu Sans', 'DejaVu Sans Mono', 'DejaVu Serif', 'Droid Sans', 'Liberation Mono', 'Liberation Sans', 'Liberation Serif', 'Noto Sans', 'Ubuntu', 'Ubuntu Mono'],
  android: ['Droid Sans', 'Droid Serif', 'Noto Color Emoji', 'Noto Sans', 'Noto Serif', 'Roboto', 'Roboto Condensed', 'Roboto Mono'],
  ios: ['Arial', 'Avenir', 'Courier New', 'Georgia', 'Helvetica', 'Helvetica Neue', 'Menlo', 'San Francisco', 'Times New Roman', 'Verdana'],
};

const PLATFORMS_CATALOG = [
  { id: 'facebook.com', label: 'facebook.com', url: 'https://www.facebook.com/' },
  { id: 'outlook.com', label: 'outlook.com', url: 'https://outlook.live.com/' },
  { id: 'google.com', label: 'google.com', url: 'https://accounts.google.com/' },
  { id: 'instagram.com', label: 'instagram.com', url: 'https://www.instagram.com/' },
  { id: 'tiktok.com', label: 'tiktok.com', url: 'https://www.tiktok.com/' },
  { id: 'amazon.com', label: 'amazon.com', url: 'https://www.amazon.com/' },
  { id: 'x.com', label: 'x.com', url: 'https://x.com/' },
  { id: 'linkedin.com', label: 'linkedin.com', url: 'https://www.linkedin.com/' },
  { id: 'mercadolivre.com.br', label: 'mercadolivre.com.br', url: 'https://www.mercadolivre.com.br/' },
  { id: 'shopee.com.br', label: 'shopee.com.br', url: 'https://shopee.com.br/' },
  { id: 'kwai.com', label: 'kwai.com', url: 'https://www.kwai.com/' },
  { id: 'custom', label: 'Outro / Personalizado', url: '' },
];

const COUNTRY_LANGUAGES = {
  BR: ['pt-BR', 'pt', 'en-US', 'en'],
  PT: ['pt-PT', 'pt', 'en-US', 'en'],
  US: ['en-US', 'en'],
  GB: ['en-GB', 'en-US', 'en'],
  CA: ['en-CA', 'en-US', 'fr-CA', 'en'],
  AU: ['en-AU', 'en-GB', 'en'],
  NZ: ['en-NZ', 'en-GB', 'en'],
  IE: ['en-IE', 'en-GB', 'en'],
  ES: ['es-ES', 'es', 'en-US', 'en'],
  MX: ['es-MX', 'es', 'en-US', 'en'],
  AR: ['es-AR', 'es', 'en-US', 'en'],
  CO: ['es-CO', 'es', 'en-US', 'en'],
  CL: ['es-CL', 'es', 'en-US', 'en'],
  PE: ['es-PE', 'es', 'en-US', 'en'],
  UY: ['es-UY', 'es', 'en-US', 'en'],
  PY: ['es-PY', 'es', 'en-US', 'en'],
  FR: ['fr-FR', 'fr', 'en-US', 'en'],
  DE: ['de-DE', 'de', 'en-US', 'en'],
  AT: ['de-AT', 'de', 'en-US', 'en'],
  CH: ['de-CH', 'fr-CH', 'en-US', 'en'],
  IT: ['it-IT', 'it', 'en-US', 'en'],
  NL: ['nl-NL', 'nl', 'en-US', 'en'],
  BE: ['nl-BE', 'fr-BE', 'en-US', 'en'],
  PL: ['pl-PL', 'pl', 'en-US', 'en'],
  RU: ['ru-RU', 'ru', 'en-US', 'en'],
  UA: ['uk-UA', 'uk', 'en-US', 'en'],
  JP: ['ja-JP', 'ja', 'en-US', 'en'],
  KR: ['ko-KR', 'ko', 'en-US', 'en'],
  CN: ['zh-CN', 'zh', 'en-US', 'en'],
  TW: ['zh-TW', 'zh', 'en-US', 'en'],
  HK: ['zh-HK', 'zh', 'en-GB', 'en'],
  IN: ['en-IN', 'hi-IN', 'en'],
  TR: ['tr-TR', 'tr', 'en-US', 'en'],
  SE: ['sv-SE', 'sv', 'en-US', 'en'],
  NO: ['nb-NO', 'no', 'en-US', 'en'],
  DK: ['da-DK', 'da', 'en-US', 'en'],
  FI: ['fi-FI', 'fi', 'en-US', 'en'],
  SG: ['en-SG', 'zh-SG', 'en'],
  ID: ['id-ID', 'id', 'en-US', 'en'],
  TH: ['th-TH', 'th', 'en-US', 'en'],
  VN: ['vi-VN', 'vi', 'en-US', 'en'],
  PH: ['en-PH', 'fil-PH', 'en'],
  ZA: ['en-ZA', 'en'],
  IL: ['he-IL', 'he', 'en-US', 'en'],
  AE: ['ar-AE', 'ar', 'en-US', 'en'],
  SA: ['ar-SA', 'ar', 'en-US', 'en'],
};

const LANGUAGES_LIST = [
  ['pt-BR', 'Português (Brasil)'],
  ['pt-PT', 'Português (Portugal)'],
  ['en-US', 'Inglês (EUA)'],
  ['en-GB', 'Inglês (Reino Unido)'],
  ['es-ES', 'Espanhol (Espanha)'],
  ['es-MX', 'Espanhol (México)'],
  ['es-AR', 'Espanhol (Argentina)'],
  ['fr-FR', 'Francês (França)'],
  ['de-DE', 'Alemão (Alemanha)'],
  ['it-IT', 'Italiano (Itália)'],
  ['nl-NL', 'Holandês (Países Baixos)'],
  ['pl-PL', 'Polonês'],
  ['ru-RU', 'Russo'],
  ['ja-JP', 'Japonês'],
  ['ko-KR', 'Coreano'],
  ['zh-CN', 'Chinês (Simplificado)'],
  ['zh-TW', 'Chinês (Tradicional)'],
  ['tr-TR', 'Turco'],
  ['ar-SA', 'Árabe'],
];

const CHROME_BUILDS = {
  156: '156.0.8078.79',
  145: '145.0.7521.64',
  138: '138.0.7204.97',
  136: '136.0.7103.93',
  135: '135.0.7049.115',
  134: '134.0.6998.166',
  133: '133.0.6943.142',
  132: '132.0.6834.160',
  131: '131.0.6778.205',
  130: '130.0.6723.117',
  128: '128.0.6613.138',
  126: '126.0.6478.183',
};

function randomHex(bytes = 4) {
  return crypto.randomBytes(bytes).toString('hex').toUpperCase();
}

function pick(list) {
  return list[crypto.randomInt(0, list.length)];
}

function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function randomMac() {
  const bytes = crypto.randomBytes(6);
  bytes[0] = (bytes[0] & 0xfe) | 0x02; // unicast, localmente administrado
  return [...bytes].map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join('-');
}

function randomDeviceName(os = 'windows') {
  const suffix = randomHex(4).slice(0, 7);
  if (os === 'macos') return `MacBook-Pro-${suffix.slice(0, 4)}`;
  if (os === 'linux') return `ubuntu-${suffix.slice(0, 5).toLowerCase()}`;
  if (os === 'android') return `Pixel-${suffix.slice(0, 4)}`;
  if (os === 'ios') return `iPhone-${suffix.slice(0, 4)}`;
  return `DESKTOP-${suffix}`;
}

function generateUserAgent({ os = 'windows', osVersion, kernelVersion = '136', uaVersion = 'all' } = {}) {
  const major = (uaVersion && uaVersion !== 'all' ? uaVersion : kernelVersion) || '136';
  const full = CHROME_BUILDS[major] || `${major}.0.${crypto.randomInt(6500, 8100)}.${crypto.randomInt(20, 190)}`;
  if (os === 'macos') {
    const macToken = { 'macOS 15': '10_15_7', 'macOS 14': '10_15_7', 'macOS 13': '10_15_7', 'macOS 12': '10_15_7' }[osVersion] || '10_15_7';
    return `Mozilla/5.0 (Macintosh; Intel Mac OS X ${macToken}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${full} Safari/537.36`;
  }
  if (os === 'linux') {
    return `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${full} Safari/537.36`;
  }
  if (os === 'android') {
    const ver = (osVersion || 'Android 14').replace(/\D+/g, '') || '14';
    const models = ['Pixel 8', 'SM-S918B', 'SM-S921B', 'SM-A546E', 'Pixel 7 Pro'];
    return `Mozilla/5.0 (Linux; Android ${ver}; ${pick(models)}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${full} Mobile Safari/537.36`;
  }
  if (os === 'ios') {
    const iosVer = { 'iOS 18': '18_1', 'iOS 17': '17_6', 'iOS 16': '16_6' }[osVersion] || '18_1';
    return `Mozilla/5.0 (iPhone; CPU iPhone OS ${iosVer} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/${full} Mobile/15E148 Safari/604.1`;
  }
  const winToken = { 'Windows 11': '10.0', 'Windows 10': '10.0', 'Windows 8.1': '6.3', 'Windows 7': '6.1' }[osVersion] || '10.0';
  return `Mozilla/5.0 (Windows NT ${winToken}; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${full} Safari/537.36`;
}

function pickWebglForOs(os = 'windows') {
  const vendorsByOs = {
    windows: ['Google Inc. (AMD)', 'Google Inc. (NVIDIA)', 'Google Inc. (Intel)'],
    macos: ['Google Inc. (Apple)'],
    linux: ['Google Inc. (Mesa)'],
    android: ['Google Inc. (Qualcomm)'],
    ios: ['Apple Inc.'],
  };
  const vendor = pick(vendorsByOs[os] || vendorsByOs.windows);
  const renderer = pick(WEBGL_CATALOG[vendor]);
  return { webglVendor: vendor, webglRenderer: renderer };
}

function buildUserAgentMetadata(ua, os = 'windows', osVersion = 'Windows 10') {
  const m = /(?:Chrome|CriOS)\/(\d+)\.(\d+\.\d+\.\d+)/.exec(ua || '');
  const major = m ? m[1] : '136';
  const fullVersion = m ? `${m[1]}.${m[2]}` : '136.0.7103.93';
  const mobile = os === 'android' || os === 'ios';
  const info = OS_CATALOG[os] || OS_CATALOG.windows;
  const platformVersion = {
    'Windows 11': '15.0.0',
    'Windows 10': '10.0.0',
    'Windows 8.1': '6.3.0',
    'Windows 7': '6.1.0',
    'macOS 15': '15.1.0',
    'macOS 14': '14.6.0',
    'macOS 13': '13.6.0',
    'macOS 12': '12.7.0',
    'Android 15': '15.0.0',
    'Android 14': '14.0.0',
    'Android 13': '13.0.0',
    'Android 12': '12.0.0',
    'iOS 18': '18.1.0',
    'iOS 17': '17.6.0',
    'iOS 16': '16.6.0',
  }[osVersion] || '10.0.0';
  const modelMatch = /Android \d+; ([^)]+)\)/.exec(ua || '');
  return {
    brands: [
      { brand: 'Chromium', version: major },
      { brand: 'Google Chrome', version: major },
      { brand: 'Not-A.Brand', version: '99' },
    ],
    fullVersionList: [
      { brand: 'Chromium', version: fullVersion },
      { brand: 'Google Chrome', version: fullVersion },
      { brand: 'Not-A.Brand', version: '99.0.0.0' },
    ],
    fullVersion,
    platform: info.chPlatform,
    platformVersion,
    architecture: mobile ? 'arm' : (os === 'macos' ? 'arm' : 'x86'),
    model: mobile ? (modelMatch ? modelMatch[1] : (os === 'ios' ? 'iPhone' : 'Pixel 8')) : '',
    mobile,
    bitness: '64',
    wow64: false,
  };
}

function defaultFingerprint(overrides = {}) {
  const os = OS_CATALOG[overrides.os] ? overrides.os : 'windows';
  const osVersion = overrides.osVersion && OS_CATALOG[os].versions.includes(overrides.osVersion)
    ? overrides.osVersion
    : OS_CATALOG[os].versions[os === 'windows' ? 1 : 0];
  const kernel = BROWSER_KERNELS.some((k) => k.id === overrides.kernel) ? overrides.kernel : 'sunbrowser';
  const kernelVersion = overrides.kernelVersion || '136';
  const uaVersion = overrides.uaVersion || 'all';
  const gpu = pickWebglForOs(os);
  const base = {
    kernel,
    kernelVersion,
    os,
    osVersion,
    uaVersion,
    userAgent: generateUserAgent({ os, osVersion, kernelVersion, uaVersion }),
    webrtc: 'udp_via_proxy', // forward | replace | real | disabled | udp_via_proxy
    webrtcCustomIp: '',
    timezoneMode: 'ip', // ip | real | custom
    locationMode: 'ip', // ip | custom | block
    locationPermission: 'ask', // ask | allow | block
    latitude: '',
    longitude: '',
    accuracy: 100,
    languageMode: 'ip', // ip | custom
    languages: ['pt-BR', 'pt', 'en-US'],
    displayLanguageMode: 'based_on_language', // based_on_language | real | custom
    displayLanguage: '',
    screenMode: 'preset', // preset | custom
    screenPreset: 'ua', // ua | 1920x1080 | ...
    screenWidth: 1920,
    screenHeight: 1080,
    fontsMode: 'default', // default | custom
    fonts: [...(DEFAULT_FONTS[os] || DEFAULT_FONTS.windows)],
    canvas: 'real', // real | noise
    webglImage: 'real', // real | noise
    audioContext: 'real', // real | noise
    mediaDevices: 'noise', // real | noise
    mediaDevicesMode: 'auto', // auto | custom
    mediaDevicesConfig: { microphones: 1, speakers: 1, cameras: 1 },
    clientRects: 'noise', // real | noise
    speechVoices: 'noise', // real | noise
    webglMetadata: 'custom', // real | custom
    webglVendor: gpu.webglVendor,
    webglRenderer: gpu.webglRenderer,
    webgpu: 'based_on_webgl', // based_on_webgl | real | disabled
    cpuMode: 'real', // real | custom
    cpuCores: pick([4, 6, 8, 12, 16]),
    memoryMode: 'real', // real | custom
    deviceMemory: pick([4, 8, 16]),
    deviceName: randomDeviceName(os),
    macAddress: randomMac(),
    doNotTrack: 'default', // default | open | close
    portScanProtection: true,
    portScanAllowList: '',
    hardwareAcceleration: 'default', // default | enabled | disabled
    randomOnLaunch: false,
    seeds: {
      canvas: randomHex(4),
      webgl: randomHex(4),
      audio: randomHex(4),
      clientRects: randomHex(4),
      media: randomHex(4),
      speech: randomHex(4),
    },
  };
  const merged = {
    ...base,
    ...overrides,
    mediaDevicesConfig: { ...base.mediaDevicesConfig, ...(overrides.mediaDevicesConfig || {}) },
    seeds: { ...base.seeds, ...(overrides.seeds || {}) },
  };
  if (overrides.userAgent !== undefined) merged.userAgent = overrides.userAgent;
  return merged;
}

function randomizeFingerprint(current = {}) {
  const os = OS_CATALOG[current.os] ? current.os : 'windows';
  const osVersion = current.osVersion && OS_CATALOG[os].versions.includes(current.osVersion)
    ? current.osVersion
    : pick(OS_CATALOG[os].versions);
  const kernelVersion = current.kernelVersion || '136';
  const uaVersion = current.uaVersion || 'all';
  const gpu = pickWebglForOs(os);
  return defaultFingerprint({
    ...current,
    os,
    osVersion,
    userAgent: generateUserAgent({ os, osVersion, kernelVersion, uaVersion }),
    webglVendor: gpu.webglVendor,
    webglRenderer: gpu.webglRenderer,
    cpuCores: pick([4, 6, 8, 12, 16]),
    deviceMemory: pick([4, 8, 16]),
    deviceName: randomDeviceName(os),
    macAddress: randomMac(),
    seeds: {
      canvas: randomHex(4),
      webgl: randomHex(4),
      audio: randomHex(4),
      clientRects: randomHex(4),
      media: randomHex(4),
      speech: randomHex(4),
    },
  });
}

function languagesForCountry(countryCode) {
  const code = String(countryCode || '').trim().toUpperCase();
  return COUNTRY_LANGUAGES[code] ? [...COUNTRY_LANGUAGES[code]] : ['en-US', 'en'];
}

function resolveScreenSize(fp, fallbackWindowSize = '') {
  if (fp?.screenMode === 'custom') {
    const w = Number(fp.screenWidth);
    const h = Number(fp.screenHeight);
    if (w >= 320 && w <= 7680 && h >= 240 && h <= 4320) return { width: Math.round(w), height: Math.round(h) };
  }
  if (fp?.screenMode === 'preset' && fp.screenPreset && fp.screenPreset !== 'ua') {
    const m = /^(\d{3,4})x(\d{3,4})$/.exec(fp.screenPreset);
    if (m) return { width: Number(m[1]), height: Number(m[2]) };
  }
  if (fallbackWindowSize) {
    const m = /^(\d{3,4})x(\d{3,4})$/.exec(fallbackWindowSize);
    if (m) return { width: Number(m[1]), height: Number(m[2]) };
  }
  const os = fp?.os || 'windows';
  const pool = os === 'android' || os === 'ios' ? SCREEN_PRESETS.mobile : (os === 'macos' ? SCREEN_PRESETS.macos : SCREEN_PRESETS.desktop);
  const idx = hashSeed(fp?.seeds?.clientRects || fp?.userAgent || 'default') % pool.length;
  const [width, height] = pool[idx].split('x').map(Number);
  return { width, height };
}

/* ---------- Cookies (JSON & Netscape) ---------- */
function normalizeSameSite(value) {
  if (!value) return undefined;
  const v = String(value).toLowerCase();
  if (v === 'no_restriction' || v === 'none') return 'None';
  if (v === 'lax') return 'Lax';
  if (v === 'strict') return 'Strict';
  return undefined;
}

function normalizeCookie(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name ?? '').trim();
  if (!name) return null;
  const value = String(raw.value ?? '');
  let domain = String(raw.domain ?? '').trim();
  const url = String(raw.url ?? '').trim();
  if (!domain && url) {
    try { domain = new URL(url).hostname; } catch { /* ignora */ }
  }
  if (!domain) return null;
  const path = String(raw.path || '/');
  const exp = raw.expirationDate ?? raw.expires ?? raw.expiry;
  const expirationDate = exp !== undefined && exp !== null && exp !== '' && Number.isFinite(Number(exp)) && Number(exp) > 0
    ? Number(exp)
    : undefined;
  const sameSite = normalizeSameSite(raw.sameSite);
  const secure = Boolean(raw.secure || sameSite === 'None');
  const out = {
    name,
    value,
    domain,
    path,
    secure,
    httpOnly: Boolean(raw.httpOnly),
  };
  if (sameSite) out.sameSite = sameSite;
  if (expirationDate !== undefined) out.expirationDate = expirationDate;
  return out;
}

function parseNetscapeCookies(text) {
  const cookies = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || (line.startsWith('#') && !line.startsWith('#HttpOnly_'))) continue;
    const httpOnly = line.startsWith('#HttpOnly_');
    const clean = httpOnly ? line.slice('#HttpOnly_'.length) : line;
    const parts = clean.split('\t');
    if (parts.length < 7) continue;
    const [domain, _sub, path, secure, exp, name, ...rest] = parts;
    const c = normalizeCookie({
      domain,
      path,
      secure: secure.toUpperCase() === 'TRUE',
      httpOnly,
      expirationDate: Number(exp) > 0 ? Number(exp) : undefined,
      name,
      value: rest.join('\t'),
    });
    if (c) cookies.push(c);
  }
  return cookies;
}

function parseCookies(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return [];
  if (text.startsWith('[') || text.startsWith('{')) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('Formato de Cookie JSON inválido. Verifique colchetes e aspas.');
    }
    const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.cookies) ? parsed.cookies : null);
    if (!list) throw new Error('O JSON de cookies deve ser uma lista ([{...}]).');
    const cookies = list.map(normalizeCookie).filter(Boolean);
    if (list.length > 0 && !cookies.length) throw new Error('Nenhum cookie válido encontrado (cada item precisa de name e domain).');
    return cookies;
  }
  const netscape = parseNetscapeCookies(text);
  if (netscape.length) return netscape;
  throw new Error('Formato de cookies não reconhecido. Cole em formato JSON (EditThisCookie / AdsPower) ou Netscape.');
}

function mergeCookies(existingRaw, incomingRaw) {
  const current = String(existingRaw ?? '').trim() ? parseCookies(existingRaw) : [];
  const incoming = parseCookies(incomingRaw);
  const map = new Map();
  const key = (c) => `${c.domain.toLowerCase()}|${c.path}|${c.name}`;
  current.forEach((c) => map.set(key(c), c));
  incoming.forEach((c) => map.set(key(c), c));
  return [...map.values()];
}

function toCdpCookies(cookies) {
  return cookies.map((c) => {
    const cleanDomain = c.domain.replace(/^\./, '');
    const param = {
      name: c.name,
      value: c.value,
      domain: c.domain,
      path: c.path || '/',
      secure: Boolean(c.secure),
      httpOnly: Boolean(c.httpOnly),
      url: `${c.secure ? 'https' : 'http'}://${cleanDomain}${c.path || '/'}`,
    };
    if (c.sameSite) param.sameSite = c.sameSite;
    if (c.expirationDate && c.expirationDate > 0) param.expires = c.expirationDate;
    return param;
  });
}

/* ---------- 2FA TOTP (RFC 6238, SHA-1, 6 dígitos, 30s) ---------- */
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function decodeBase32(input) {
  const clean = String(input || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  if (!clean) return null;
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = BASE32.indexOf(ch);
    if (idx < 0) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return out.length ? Buffer.from(out) : null;
}

function generateTotp(secret, nowMs = Date.now(), step = 30, digits = 6) {
  const key = decodeBase32(secret);
  if (!key) return null;
  const sec = Math.floor(nowMs / 1000);
  const counter = Math.floor(sec / step);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin = ((hmac[offset] & 0x7f) << 24)
    | ((hmac[offset + 1] & 0xff) << 16)
    | ((hmac[offset + 2] & 0xff) << 8)
    | (hmac[offset + 3] & 0xff);
  const code = String(bin % (10 ** digits)).padStart(digits, '0');
  return { code, remaining: step - (sec % step), step };
}

/* ---------- Script injetado via CDP antes de qualquer script da página ---------- */
function injectFingerprint(C) {
  if (window.__perfilhubFpApplied) return;
  Object.defineProperty(window, '__perfilhubFpApplied', { value: true, enumerable: false });

    // Mantém Function.prototype.toString com aparência nativa para funções alteradas.
    const nativeStrings = new WeakMap();
    const origToString = Function.prototype.toString;
    const markNative = (fn, name) => {
      nativeStrings.set(fn, 'function ' + (name || fn.name || '') + '() { [native code] }');
      return fn;
    };
    const patchedToString = markNative(function toString() {
      return nativeStrings.has(this) ? nativeStrings.get(this) : origToString.call(this);
    }, 'toString');
    Object.defineProperty(Function.prototype, 'toString', { value: patchedToString, writable: true, configurable: true });

    const defineGetter = (obj, prop, getter) => {
      if (!obj) return;
      try {
        const fn = markNative(getter, 'get ' + prop);
        Object.defineProperty(obj, prop, { get: fn, configurable: true, enumerable: true });
      } catch {}
    };

    // PRNG determinístico (Mulberry32) para ruídos estáveis por perfil.
    const makeRng = (seedStr) => {
      let h = 2166136261 >>> 0;
      const s = String(seedStr || '1');
      for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
      let a = h || 1;
      return () => {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    };

    // 1. Navigator básico (languages, deviceMemory, doNotTrack, hardwareConcurrency, platform)
    if (Array.isArray(C.languages) && C.languages.length) {
      const langs = Object.freeze([...C.languages]);
      defineGetter(Navigator.prototype, 'language', () => langs[0]);
      defineGetter(Navigator.prototype, 'languages', () => langs);
    }
    if (C.deviceMemory) defineGetter(Navigator.prototype, 'deviceMemory', () => C.deviceMemory);
    if (C.cpuCores) defineGetter(Navigator.prototype, 'hardwareConcurrency', () => C.cpuCores);
    if (C.doNotTrack === 'open') defineGetter(Navigator.prototype, 'doNotTrack', () => '1');
    else if (C.doNotTrack === 'close') defineGetter(Navigator.prototype, 'doNotTrack', () => '0');

    // 2. Resolução de tela (Screen)
    if (C.screen && C.screen.width && C.screen.height) {
      const { width, height } = C.screen;
      const taskbar = C.mobile ? 0 : 40;
      defineGetter(Screen.prototype, 'width', () => width);
      defineGetter(Screen.prototype, 'height', () => height);
      defineGetter(Screen.prototype, 'availWidth', () => width);
      defineGetter(Screen.prototype, 'availHeight', () => Math.max(200, height - taskbar));
      defineGetter(Screen.prototype, 'colorDepth', () => 24);
      defineGetter(Screen.prototype, 'pixelDepth', () => 24);
    }

    // 3. Canvas noise (perturbação determinística mínima imperceptível)
    if (C.canvas === 'noise') {
      const rng = makeRng(C.seeds.canvas);
      const shift = [Math.floor(rng() * 3) - 1 || 1, Math.floor(rng() * 3) - 1, Math.floor(rng() * 3) - 1];
      const perturb = (ctx, w, h) => {
        try {
          if (!ctx || !w || !h) return;
          const origGet = CanvasRenderingContext2D.prototype.getImageData;
          const img = origGet.call(ctx, 0, 0, Math.min(w, 64), Math.min(h, 64));
          const d = img.data;
          for (let i = 0; i < d.length; i += 16) {
            if (d[i + 3] > 0) {
              d[i] = Math.min(255, Math.max(0, d[i] + shift[0]));
              d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + shift[1]));
              d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + shift[2]));
            }
          }
          ctx.putImageData(img, 0, 0);
        } catch {}
      };
      const origToDataURL = HTMLCanvasElement.prototype.toDataURL;
      HTMLCanvasElement.prototype.toDataURL = markNative(function toDataURL(...args) {
        const ctx = this.getContext('2d');
        if (ctx) perturb(ctx, this.width, this.height);
        return origToDataURL.apply(this, args);
      }, 'toDataURL');
      const origToBlob = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = markNative(function toBlob(...args) {
        const ctx = this.getContext('2d');
        if (ctx) perturb(ctx, this.width, this.height);
        return origToBlob.apply(this, args);
      }, 'toBlob');
      const origGetImageData = CanvasRenderingContext2D.prototype.getImageData;
      CanvasRenderingContext2D.prototype.getImageData = markNative(function getImageData(...args) {
        const img = origGetImageData.apply(this, args);
        const d = img.data;
        for (let i = 0; i < Math.min(d.length, 4096); i += 16) {
          if (d[i + 3] > 0) d[i] = Math.min(255, Math.max(0, d[i] + shift[0]));
        }
        return img;
      }, 'getImageData');
    }

    // 4. WebGL Metadados & WebGL Image Noise
    const patchWebGL = (Proto) => {
      if (!Proto) return;
      if (C.webglMetadata === 'custom' && (C.webglVendor || C.webglRenderer)) {
        const origGetParam = Proto.getParameter;
        Proto.getParameter = markNative(function getParameter(param) {
          if (param === 37445 && C.webglVendor) return C.webglVendor;
          if (param === 37446 && C.webglRenderer) return C.webglRenderer;
          return origGetParam.call(this, param);
        }, 'getParameter');
      }
      if (C.webglImage === 'noise') {
        const rng = makeRng(C.seeds.webgl);
        const delta = Math.floor(rng() * 2) === 0 ? 1 : -1;
        const origReadPixels = Proto.readPixels;
        Proto.readPixels = markNative(function readPixels(...args) {
          const r = origReadPixels.apply(this, args);
          const pixels = args[6];
          if (pixels && pixels.length > 4) {
            for (let i = 0; i < Math.min(pixels.length, 256); i += 16) {
              if (pixels[i] > 1 && pixels[i] < 254) pixels[i] += delta;
            }
          }
          return r;
        }, 'readPixels');
      }
    };
    patchWebGL(window.WebGLRenderingContext && WebGLRenderingContext.prototype);
    patchWebGL(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype);

    // 5. WebGPU
    if (C.webgpu === 'disabled') {
      defineGetter(Navigator.prototype, 'gpu', () => undefined);
    } else if (C.webgpu === 'based_on_webgl' && navigator.gpu && C.webglRenderer) {
      const origRequestAdapter = navigator.gpu.requestAdapter?.bind(navigator.gpu);
      if (origRequestAdapter) {
        const vendor = /nvidia/i.test(C.webglVendor + C.webglRenderer) ? 'nvidia'
          : /amd|radeon/i.test(C.webglVendor + C.webglRenderer) ? 'amd'
          : /apple/i.test(C.webglVendor + C.webglRenderer) ? 'apple'
          : /qualcomm|adreno/i.test(C.webglVendor + C.webglRenderer) ? 'qualcomm' : 'intel';
        navigator.gpu.requestAdapter = markNative(async function requestAdapter(...args) {
          const adapter = await origRequestAdapter(...args);
          if (!adapter) return adapter;
          const fakeInfo = Object.freeze({ vendor, architecture: '', device: '', description: C.webglRenderer });
          try {
            Object.defineProperty(adapter, 'info', { get: markNative(() => fakeInfo, 'get info'), configurable: true });
          } catch {}
          return adapter;
        }, 'requestAdapter');
      }
    }

    // 6. AudioContext noise
    if (C.audioContext === 'noise') {
      const rng = makeRng(C.seeds.audio);
      const eps = (rng() - 0.5) * 1e-6;
      if (window.AudioBuffer) {
        const origGetChannelData = AudioBuffer.prototype.getChannelData;
        AudioBuffer.prototype.getChannelData = markNative(function getChannelData(...args) {
          const data = origGetChannelData.apply(this, args);
          for (let i = 0; i < Math.min(data.length, 512); i += 32) data[i] += eps;
          return data;
        }, 'getChannelData');
      }
      if (window.AnalyserNode) {
        const origFloat = AnalyserNode.prototype.getFloatFrequencyData;
        AnalyserNode.prototype.getFloatFrequencyData = markNative(function getFloatFrequencyData(arr) {
          const r = origFloat.call(this, arr);
          for (let i = 0; i < Math.min(arr.length, 64); i += 8) arr[i] += eps * 100;
          return r;
        }, 'getFloatFrequencyData');
      }
    }

    // 7. ClientRects noise
    if (C.clientRects === 'noise') {
      const rng = makeRng(C.seeds.clientRects);
      const dx = (rng() - 0.5) * 0.0004;
      const dy = (rng() - 0.5) * 0.0004;
      const shiftRect = (rect) => {
        if (!rect) return rect;
        try {
          return new DOMRect(rect.x + dx, rect.y + dy, rect.width + dx, rect.height + dy);
        } catch {
          return rect;
        }
      };
      const origElRect = Element.prototype.getBoundingClientRect;
      Element.prototype.getBoundingClientRect = markNative(function getBoundingClientRect() {
        return shiftRect(origElRect.call(this));
      }, 'getBoundingClientRect');
      const origElRects = Element.prototype.getClientRects;
      Element.prototype.getClientRects = markNative(function getClientRects() {
        const list = origElRects.call(this);
        const out = [];
        for (let i = 0; i < list.length; i++) out.push(shiftRect(list[i]));
        out.item = (idx) => out[idx] || null;
        return out;
      }, 'getClientRects');
      if (window.Range) {
        const origRangeRect = Range.prototype.getBoundingClientRect;
        Range.prototype.getBoundingClientRect = markNative(function getBoundingClientRect() {
          return shiftRect(origRangeRect.call(this));
        }, 'getBoundingClientRect');
      }
    }

    // 8. Dispositivos Multimídia (MediaDevices)
    if (C.mediaDevices === 'noise' && navigator.mediaDevices) {
      const rng = makeRng(C.seeds.media);
      const hex64 = () => Array.from({ length: 64 }, () => Math.floor(rng() * 16).toString(16)).join('');
      const cfg = C.mediaDevicesConfig || { microphones: 1, speakers: 1, cameras: 1 };
      const list = [];
      const add = (kind, count, prefix) => {
        for (let i = 0; i < count; i++) {
          const item = { deviceId: i === 0 ? 'default' : hex64(), groupId: hex64(), kind, label: '' };
          item.toJSON = () => ({ deviceId: item.deviceId, groupId: item.groupId, kind: item.kind, label: item.label });
          list.push(Object.freeze(item));
        }
      };
      add('audioinput', Math.min(8, Math.max(0, Number(cfg.microphones) || 0)), 'Microphone');
      add('audiooutput', Math.min(8, Math.max(0, Number(cfg.speakers) || 0)), 'Speaker');
      add('videoinput', Math.min(8, Math.max(0, Number(cfg.cameras) || 0)), 'Camera');
      navigator.mediaDevices.enumerateDevices = markNative(async function enumerateDevices() {
        return list.map((x) => ({ ...x }));
      }, 'enumerateDevices');
    }

    // 9. SpeechVoices
    if (C.speechVoices === 'noise' && window.speechSynthesis) {
      const rng = makeRng(C.seeds.speech);
      const origVoices = speechSynthesis.getVoices.bind(speechSynthesis);
      speechSynthesis.getVoices = markNative(function getVoices() {
        const voices = origVoices();
        if (!voices || voices.length < 2) return voices;
        const copy = voices.slice();
        const dropCount = Math.min(Math.floor(rng() * 3), Math.max(0, copy.length - 2));
        for (let i = 0; i < dropCount; i++) {
          copy.splice(Math.floor(rng() * copy.length), 1);
        }
        return copy;
      }, 'getVoices');
    }

    // 10. WebRTC (desativado ou substituição de IP)
    if (C.webrtc === 'disabled') {
      const blocked = markNative(function RTCPeerConnection() {
        throw new DOMException('WebRTC disabled', 'NotAllowedError');
      }, 'RTCPeerConnection');
      try { window.RTCPeerConnection = blocked; } catch {}
      try { window.webkitRTCPeerConnection = blocked; } catch {}
      try { window.RTCDataChannel = undefined; } catch {}
    } else if ((C.webrtc === 'replace' || C.webrtc === 'forward') && C.webrtcIp && window.RTCPeerConnection) {
      const OrigRTC = window.RTCPeerConnection;
      const fakeIp = C.webrtcIp;
      const rewriteSdp = (sdp) => typeof sdp === 'string'
        ? sdp.replace(/(a=candidate:[^\r\n]*\s)(\d+\.\d+\.\d+\.\d+)(\s\d+\styp\s)/g, '$1' + fakeIp + '$3')
        : sdp;
      const PatchedRTC = markNative(function RTCPeerConnection(config, constraints) {
        const pc = new OrigRTC(config, constraints);
        const origCreateOffer = pc.createOffer.bind(pc);
        pc.createOffer = markNative(async function createOffer(...a) {
          const offer = await origCreateOffer(...a);
          if (offer && offer.sdp) offer.sdp = rewriteSdp(offer.sdp);
          return offer;
        }, 'createOffer');
        return pc;
      }, 'RTCPeerConnection');
      PatchedRTC.prototype = OrigRTC.prototype;
      window.RTCPeerConnection = PatchedRTC;
      if (window.webkitRTCPeerConnection) window.webkitRTCPeerConnection = PatchedRTC;
    }

    // 11. Tipos de Letra (Fonts) personalizados
    if (C.fontsMode === 'custom' && Array.isArray(C.fonts) && C.fonts.length && document.fonts && document.fonts.check) {
      const allowed = new Set(C.fonts.map((f) => f.toLowerCase()));
      const origCheck = document.fonts.check.bind(document.fonts);
      document.fonts.check = markNative(function check(font, text) {
        const family = String(font || '').split(/\s+/).slice(-1)[0].replace(/['"]/g, '').toLowerCase();
        if (family && !['sans-serif', 'serif', 'monospace', 'system-ui', 'cursive', 'fantasy'].includes(family) && !allowed.has(family)) {
          return false;
        }
        return origCheck(font, text);
      }, 'check');
    }

    // 12. Proteção contra verificação de portas (Port Scan Protection)
    if (C.portScanProtection) {
      const allowedPorts = new Set(String(C.portScanAllowList || '').split(/[,\s]+/).map((x) => x.trim()).filter(Boolean));
      const isLocalScan = (rawUrl) => {
        try {
          if (/^(https?:)?\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::(\d+))?/i.test(location.href)) return false;
          const u = new URL(rawUrl, location.href);
          if (!['localhost', '127.0.0.1', '0.0.0.0', '[::1]', '::1'].includes(u.hostname.toLowerCase())) return false;
          const port = u.port || (u.protocol === 'https:' || u.protocol === 'wss:' ? '443' : '80');
          return !allowedPorts.has(port);
        } catch {
          return false;
        }
      };
      const origFetch = window.fetch;
      window.fetch = markNative(function fetch(input, init) {
        const u = typeof input === 'string' ? input : input?.url;
        if (u && isLocalScan(u)) return Promise.reject(new TypeError('Failed to fetch'));
        return origFetch.apply(this, arguments);
      }, 'fetch');
      const origOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = markNative(function open(method, url, ...rest) {
        if (isLocalScan(url)) throw new DOMException('Blocked local port scan', 'SecurityError');
        return origOpen.call(this, method, url, ...rest);
      }, 'open');
      const OrigWS = window.WebSocket;
      if (OrigWS) {
        const PatchedWS = markNative(function WebSocket(url, protocols) {
          if (isLocalScan(url)) throw new DOMException('Blocked local port scan', 'SecurityError');
          return protocols !== undefined ? new OrigWS(url, protocols) : new OrigWS(url);
        }, 'WebSocket');
        PatchedWS.prototype = OrigWS.prototype;
        PatchedWS.CONNECTING = OrigWS.CONNECTING;
        PatchedWS.OPEN = OrigWS.OPEN;
        PatchedWS.CLOSING = OrigWS.CLOSING;
        PatchedWS.CLOSED = OrigWS.CLOSED;
        window.WebSocket = PatchedWS;
      }
    }
}

function buildInjectionScript(cfg) {
  return `(${injectFingerprint})(${JSON.stringify(cfg)})`;
}

/* ---------- Assistente de preenchimento inteligente ("Criar com IA" / parser rápido) ---------- */
function parseQuickImport(rawText) {
  const text = String(rawText || '').trim();
  const result = { name: '', proxy: null, platforms: [], cookies: '', startUrls: [], notes: '' };
  if (!text) return result;

  // Extrai bloco JSON de cookies se houver
  let remaining = text;
  const jsonMatch = remaining.match(/\[\s*\{[\s\S]*?"name"\s*:[\s\S]*?\}\s*\]/);
  if (jsonMatch) {
    try {
      const parsed = parseCookies(jsonMatch[0]);
      if (parsed.length) {
        result.cookies = JSON.stringify(parsed);
        remaining = remaining.replace(jsonMatch[0], '\n');
      }
    } catch { /* segue sem cookies */ }
  }

  const lines = remaining.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    // Proxy com protocolo (socks5://... http://... https://...)
    const protoProxy = /^(socks5|https?):\/\/(?:([^:@\s]+):([^@\s]*)@)?([a-z0-9._-]+):(\d{2,5})$/i.exec(line);
    if (protoProxy && !result.proxy) {
      result.proxy = { mode: 'custom', type: protoProxy[1].toLowerCase(), host: protoProxy[4], port: Number(protoProxy[5]), username: protoProxy[2] || '', password: protoProxy[3] || '' };
      continue;
    }
    // Proxy host:porta:user:pass
    const ipProxy = /^((?:\d{1,3}\.){3}\d{1,3}|[a-z0-9.-]+\.[a-z]{2,}):(\d{2,5})(?::([^:\s]+):([^\s]+))?$/i.exec(line);
    if (ipProxy && !line.includes('@') && !result.proxy) {
      result.proxy = { mode: 'custom', type: 'socks5', host: ipProxy[1], port: Number(ipProxy[2]), username: ipProxy[3] || '', password: ipProxy[4] || '' };
      continue;
    }
    // URLs
    if (/^https?:\/\/\S+$/i.test(line)) {
      result.startUrls.push(line);
      continue;
    }
    // Linha de conta: email|senha|2fa ou email:senha:2fa
    const sep = line.includes('|') ? '|' : (line.includes('\t') ? '\t' : null);
    if (sep) {
      const parts = line.split(sep).map((x) => x.trim()).filter(Boolean);
      const emailIdx = parts.findIndex((p) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p));
      if (emailIdx >= 0) {
        const email = parts[emailIdx];
        const pass = parts[emailIdx + 1] || '';
        const twoFa = parts.find((p, i) => i !== emailIdx && i !== emailIdx + 1 && /^[A-Z2-7\s]{16,}$/i.test(p)) || '';
        const platform = /outlook|hotmail|live/i.test(email) ? 'outlook.com' : (/gmail/i.test(email) ? 'google.com' : 'facebook.com');
        result.platforms.push({ platform, username: email, password: pass, twoFactorKey: twoFa });
        if (!result.name) result.name = email.split('@')[0];
        continue;
      }
    }
    // Chave 2FA isolada
    if (/^(?:2fa\s*[:=-]\s*)?([A-Z2-7]{4}(?:\s+[A-Z2-7]{4}){3,}|[A-Z2-7]{16,64})$/i.test(line)) {
      const cleanKey = line.replace(/^2fa\s*[:=-]\s*/i, '').trim();
      if (result.platforms.length && !result.platforms[result.platforms.length - 1].twoFactorKey) {
        result.platforms[result.platforms.length - 1].twoFactorKey = cleanKey;
        continue;
      }
    }
    if (!result.name && line.length <= 80 && !line.includes(':')) {
      result.name = line;
    } else {
      result.notes = result.notes ? `${result.notes}\n${line}` : line;
    }
  }
  return result;
}

module.exports = {
  BROWSER_KERNELS,
  KERNEL_VERSIONS,
  OS_CATALOG,
  WEBGL_CATALOG,
  SCREEN_PRESETS,
  DEFAULT_FONTS,
  PLATFORMS_CATALOG,
  LANGUAGES_LIST,
  COUNTRY_LANGUAGES,
  defaultFingerprint,
  randomizeFingerprint,
  generateUserAgent,
  buildUserAgentMetadata,
  pickWebglForOs,
  languagesForCountry,
  resolveScreenSize,
  parseCookies,
  mergeCookies,
  toCdpCookies,
  generateTotp,
  buildInjectionScript,
  parseQuickImport,
};
