'use strict';
// Servidor local (127.0.0.1) para a página inicial de informações de cada perfil aberto:
// exibe IP/localização no topo, links rápidos de teste de fingerprint, informações da conta,
// códigos 2FA ao vivo com contagem regressiva e resumo completo da impressão digital.
const http = require('node:http');
const crypto = require('node:crypto');
const { checkProxy, IP_CHECKERS } = require('./proxy');
const { OS_CATALOG, PLATFORMS_CATALOG, generateTotp } = require('./fingerprint');

const WEBRTC_NAMES = {
  forward: 'Encaminhar',
  replace: 'Substituir',
  real: 'Real',
  disabled: 'Desativado',
  udp_via_proxy: 'UDP via proxy',
};

const PLATFORM_COLORS = {
  'facebook.com': '#1877f2',
  'outlook.com': '#0078d4',
  'google.com': '#ea4335',
  'instagram.com': '#e1306c',
  'tiktok.com': '#111827',
  'amazon.com': '#ff9900',
  'x.com': '#0f172a',
  'linkedin.com': '#0a66c2',
  'mercadolivre.com.br': '#e6b800',
  'shopee.com.br': '#ee4d2d',
  'kwai.com': '#ff6600',
};

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatDateTime(ts, timeZone) {
  try {
    const opts = {
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hour12: false,
      ...(timeZone ? { timeZone } : {}),
    };
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', opts).formatToParts(new Date(ts)).map((p) => [p.type, p.value]));
    return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
  } catch {
    return new Date(ts).toISOString().replace('T', ' ').slice(0, 19);
  }
}

function formatOffset(timeZone) {
  if (!timeZone) return '';
  try {
    const part = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'shortOffset' })
      .formatToParts(new Date())
      .find((p) => p.type === 'timeZoneName');
    return part ? part.value : 'GMT';
  } catch {
    return 'GMT';
  }
}

function formatAcceptLanguage(langs) {
  if (!Array.isArray(langs) || !langs.length) return '';
  return langs.map((l, i) => (i === 0 ? l : `${l};q=${Math.max(0.1, (1 - i * 0.1)).toFixed(1)}`)).join(',');
}

function formatProxyType(profile, proxyConfig) {
  if (!proxyConfig) return 'Sem proxy (Conexão direta)';
  const label = { socks5: 'Socks5 Proxy', http: 'HTTP Proxy', https: 'HTTPS Proxy' }[proxyConfig.type] || proxyConfig.type.toUpperCase();
  const modeSuffix = profile.proxy?.mode === 'rotating' ? ' · Rotativo' : '';
  return `${label}${modeSuffix} (${proxyConfig.host}:${proxyConfig.port})`;
}

function checkerLabel(id) {
  return IP_CHECKERS.find((c) => c.id === id)?.label || id || 'IP2Location';
}

function platformUrl(acc) {
  if (acc.platform === 'custom' && acc.customUrl) return acc.customUrl;
  return PLATFORMS_CATALOG.find((p) => p.id === acc.platform)?.url || `https://${acc.platform}`;
}

function renderHtml(token, session, store) {
  const profile = store.profile(session.profileId);
  const groupName = store.data.groups.find((g) => g.id === profile.groupId)?.name || '--';
  const shortId = profile.id.replace(/-/g, '').slice(0, 8);
  const { plan, proxyConfig, geo, startedAt } = session;
  const fp = plan.fp || profile.fingerprint || {};
  const osInfo = OS_CATALOG[fp.os || 'windows'] || OS_CATALOG.windows;
  const tz = plan.timezone || geo?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const offset = formatOffset(tz);
  const langHeader = formatAcceptLanguage(plan.languages) || plan.displayLanguage || '--';
  const screenText = plan.cdpConfig?.scriptConfig?.screen
    ? `${plan.cdpConfig.scriptConfig.screen.width} × ${plan.cdpConfig.scriptConfig.screen.height}`
    : (plan.windowSize || 'Automático');
  const webglText = fp.webglMetadata === 'custom'
    ? [fp.webglVendor, fp.webglRenderer].filter(Boolean).join(' · ')
    : 'Real';

  const ipText = geo?.ip || (session.geoPending ? 'Verificando IP...' : 'IP indisponível');
  const locLine = geo
    ? [geo.country, geo.region, geo.city].filter(Boolean).join(' / ') || 'Localização indisponível'
    : (session.geoPending ? 'Consultando geolocalização...' : (proxyConfig ? 'Clique em atualizar para consultar' : 'Conexão direta'));

  const platforms = (profile.platforms || []).map((acc, idx) => {
    const n = idx + 1;
    const url = platformUrl(acc);
    const color = PLATFORM_COLORS[acc.platform] || '#475569';
    const initial = acc.platform === 'custom' ? '★' : (acc.platform[0] || 'P').toUpperCase();
    const label = acc.platform === 'custom' ? (acc.customUrl || 'Personalizado') : acc.platform;
    let totpHtml = '';
    if (acc.twoFactorSecret) {
      let initCode = '------';
      let initRem = '--';
      try {
        const key = store.profileTwoFactorKey(profile.id, acc.id);
        const t = generateTotp(key);
        if (t) { initCode = t.code; initRem = `${t.remaining}s`; }
      } catch { /* mantém placeholder */ }
      totpHtml = `
        <div class="row full">
          <div class="lbl">Código 2FA ${n}</div>
          <div class="val">
            <span class="totp-box" data-totp-idx="${idx}">
              <strong class="totp-code mono">${esc(initCode)}</strong>
              <span class="totp-rem">(${esc(initRem)})</span>
              <button type="button" class="copy-btn" data-copy-totp="${idx}" title="Copiar código 2FA">
                <svg viewBox="0 0 24 24"><path d="M9 9h11v11H9zM5 15H4V4h11v1"/></svg>
              </button>
            </span>
          </div>
        </div>`;
    }
    return `
      <div class="row full">
        <div class="lbl">Plataforma ${n}</div>
        <div class="val">
          <a class="plat-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">
            <span class="plat-dot" style="background:${esc(color)}">${esc(initial)}</span>
            <span>${esc(label)}</span>
          </a>
        </div>
      </div>
      ${acc.username ? `
      <div class="row full">
        <div class="lbl">Usuário ${n}</div>
        <div class="val">
          <span>${esc(acc.username)}</span>
          <button type="button" class="copy-btn" data-copy="${esc(acc.username)}" title="Copiar usuário">
            <svg viewBox="0 0 24 24"><path d="M9 9h11v11H9zM5 15H4V4h11v1"/></svg>
          </button>
        </div>
      </div>` : ''}
      ${totpHtml}`;
  }).join('');

  const noiseItems = [
    ['Canvas', fp.canvas === 'noise'],
    ['Imagem WebGL', fp.webglImage === 'noise'],
    ['AudioContext', fp.audioContext === 'noise'],
    ['Multimídia', fp.mediaDevices === 'noise'],
    ['ClientRects', fp.clientRects === 'noise'],
    ['SpeechVoices', fp.speechVoices === 'noise'],
  ].map(([name, on]) => `<span class="pill ${on ? 'on' : ''}">${esc(name)}: ${on ? 'Ruído' : 'Real'}</span>`).join('');

  const cookiesTag = profile.cookiesCount > 0
    ? `<span class="pill on">${profile.cookiesCount} ${profile.cookiesCount === 1 ? 'cookie salvo' : 'cookies salvos'}</span>`
    : '--';

  const boot = JSON.stringify({
    token,
    tz,
    offset,
    geoLoaded: Boolean(geo?.ip),
    hasTotp: (profile.platforms || []).some((a) => Boolean(a.twoFactorSecret)),
  });

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(profile.name)} — PerfilHub</title>
<style>
  :root {
    --blue-1: #0f38b8;
    --blue-2: #1f54e6;
    --blue-3: #2a63f6;
    --bg: #f3f6fc;
    --card: #ffffff;
    --stripe: #f7f9fd;
    --line: #e9eef6;
    --text: #1c2434;
    --muted: #6c778b;
    --accent: #2456e6;
    --ok: #128050;
    --ok-soft: #e6f6ee;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: var(--bg); color: var(--text); font: 14px/1.5 "Inter", "Segoe UI", "Ubuntu", system-ui, sans-serif; }
  svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; flex: none; }
  .mono { font-family: ui-monospace, "Cascadia Code", Consolas, monospace; }

  /* Topo azul estilo AdsPower */
  .hero {
    position: relative;
    overflow: hidden;
    background: linear-gradient(120deg, var(--blue-1) 0%, var(--blue-2) 50%, var(--blue-3) 100%);
    color: #fff;
    padding: 26px 24px 32px;
    text-align: center;
  }
  .hero::before {
    content: "";
    position: absolute;
    inset: 0;
    background-image: radial-gradient(rgba(255,255,255,.12) 1.2px, transparent 1.2px);
    background-size: 16px 16px;
    opacity: .6;
    pointer-events: none;
  }
  .hero-inner { position: relative; z-index: 1; display: grid; gap: 6px; justify-items: center; }
  .ip-line { display: inline-flex; align-items: center; gap: 10px; font-size: 28px; font-weight: 700; letter-spacing: .2px; }
  .ip-pin { width: 28px; height: 28px; opacity: .95; }
  .hero-btn {
    display: inline-grid; place-items: center; width: 32px; height: 32px;
    border: 1px solid rgba(255,255,255,.28); border-radius: 8px;
    background: rgba(255,255,255,.12); color: #fff; cursor: pointer;
    transition: background .15s;
  }
  .hero-btn:hover { background: rgba(255,255,255,.24); }
  .hero-btn svg { width: 16px; height: 16px; }
  .loc-line { font-size: 14px; color: rgba(255,255,255,.92); font-weight: 450; }

  /* Card principal */
  .wrap { max-width: 1120px; margin: 18px auto 40px; padding: 0 20px; }
  .card {
    background: var(--card);
    border-radius: 14px;
    border: 1px solid var(--line);
    box-shadow: 0 8px 28px rgba(15, 35, 90, .06);
    padding: 20px 28px 28px;
  }

  /* Barra View Browser Ratings */
  .ratings {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 10px 20px;
    padding-bottom: 18px;
    margin-bottom: 16px;
    border-bottom: 1px solid var(--line);
    font-size: 13.5px;
    color: var(--muted);
  }
  .rating-link {
    display: inline-flex; align-items: center; gap: 6px;
    color: var(--accent); text-decoration: none; font-weight: 550;
  }
  .rating-link:hover { text-decoration: underline; }
  .r-badge {
    display: inline-grid; place-items: center;
    width: 20px; height: 20px; border-radius: 5px;
    font-size: 10px; font-weight: 700; color: #fff;
  }

  /* Seções */
  .sec-title {
    display: flex; align-items: center; gap: 9px;
    font-size: 15px; font-weight: 650; color: var(--text);
    margin: 22px 0 12px;
  }
  .sec-title:first-of-type { margin-top: 6px; }
  .sec-title::before {
    content: ""; width: 3px; height: 15px; border-radius: 2px; background: var(--accent);
  }

  /* Tabela listrada */
  .info-table { display: grid; border-radius: 8px; overflow: hidden; }
  .row {
    display: grid;
    grid-template-columns: 170px minmax(0, 1fr) 170px minmax(0, 1fr);
    align-items: center;
    min-height: 44px;
    padding: 8px 16px;
    gap: 8px 16px;
    background: #fff;
  }
  .row:nth-child(odd) { background: var(--stripe); }
  .row.full { grid-template-columns: 170px minmax(0, 1fr); }
  .lbl { color: var(--muted); font-size: 13px; text-align: right; padding-right: 8px; }
  .val {
    color: var(--text); font-size: 13.5px; font-weight: 480;
    display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
    min-width: 0; overflow-wrap: anywhere;
  }
  .val.ua-val { flex-wrap: nowrap; align-items: flex-start; }
  .name-dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
  .plat-link { display: inline-flex; align-items: center; gap: 8px; color: var(--text); text-decoration: none; font-weight: 550; }
  .plat-link:hover { color: var(--accent); text-decoration: underline; }
  .plat-dot {
    display: inline-grid; place-items: center;
    width: 22px; height: 22px; border-radius: 50%;
    color: #fff; font-size: 11.5px; font-weight: 700; flex: none;
  }

  /* 2FA & Copy */
  .totp-box { display: inline-flex; align-items: center; gap: 6px; }
  .totp-code { font-size: 15px; letter-spacing: 1px; color: var(--text); }
  .totp-rem { color: var(--accent); font-size: 13px; font-weight: 550; }
  .copy-btn {
    display: inline-grid; place-items: center;
    width: 26px; height: 26px; border: 0; border-radius: 6px;
    background: transparent; color: var(--muted); cursor: pointer;
  }
  .copy-btn:hover { background: rgba(36, 86, 230, .1); color: var(--accent); }

  .pills { display: flex; flex-wrap: wrap; gap: 6px; }
  .pill {
    font-size: 12px; padding: 2px 9px; border-radius: 99px;
    background: #edf1f7; color: var(--muted); font-weight: 500;
  }
  .pill.on { background: var(--ok-soft); color: var(--ok); }

  .toast {
    position: fixed; right: 22px; bottom: 22px;
    padding: 10px 16px; border-radius: 8px;
    background: #1c2434; color: #fff; font-size: 13px;
    box-shadow: 0 8px 24px rgba(0,0,0,.22);
    opacity: 0; transform: translateY(8px);
    transition: opacity .16s, transform .16s;
    pointer-events: none;
  }
  .toast.show { opacity: 1; transform: translateY(0); }

  @media (max-width: 780px) {
    .row { grid-template-columns: 120px minmax(0, 1fr); }
    .lbl { text-align: left; }
    .ip-line { font-size: 20px; }
  }
</style>
</head>
<body>
  <header class="hero">
    <div class="hero-inner">
      <div class="ip-line">
        <svg class="ip-pin" viewBox="0 0 24 24"><path d="M12 21s7-5.7 7-11a7 7 0 1 0-14 0c0 5.3 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/></svg>
        <span id="ip-text">${esc(ipText)}</span>
        <button type="button" class="hero-btn" id="copy-ip-btn" title="Copiar IP">
          <svg viewBox="0 0 24 24"><path d="M9 9h11v11H9zM5 15H4V4h11v1"/></svg>
        </button>
        <button type="button" class="hero-btn" id="refresh-ip-btn" title="Atualizar IP e localização">
          <svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36L21 8M21 3v5h-5"/></svg>
        </button>
      </div>
      <div class="loc-line" id="loc-text">${esc(locLine)}</div>
    </div>
  </header>

  <main class="wrap">
    <div class="card">
      <div class="ratings">
        <span>Ver Avaliações do Navegador</span>
        <a class="rating-link" href="https://www.browserscan.net/" target="_blank" rel="noopener noreferrer">
          <span class="r-badge" style="background:#1e293b">BS</span> BrowserScan
        </a>
        <a class="rating-link" href="https://browserleaks.com/" target="_blank" rel="noopener noreferrer">
          <span class="r-badge" style="background:#334155">BL</span> BrowserLeaks
        </a>
        <a class="rating-link" href="https://www.ip2location.com/" target="_blank" rel="noopener noreferrer">
          <span class="r-badge" style="background:#1d4ed8">IP</span> IP2Location
        </a>
        <a class="rating-link" href="https://iphey.com/" target="_blank" rel="noopener noreferrer">
          <span class="r-badge" style="background:#16a34a">CK</span> CKIP
        </a>
      </div>

      <div class="sec-title">Informações da Conta</div>
      <div class="info-table">
        <div class="row">
          <div class="lbl">Nome</div>
          <div class="val"><span class="name-dot" style="background:${esc(profile.color)}"></span><strong>${esc(profile.name)}</strong></div>
          <div class="lbl">Horário de início</div>
          <div class="val mono">${esc(formatDateTime(startedAt))}</div>
        </div>
        <div class="row">
          <div class="lbl">Grupo</div>
          <div class="val">${esc(groupName)}</div>
          <div class="lbl">Nº / ID do Perfil</div>
          <div class="val mono">${esc(profile.number)}/${esc(shortId)}</div>
        </div>
        ${platforms}
        <div class="row">
          <div class="lbl">Tipo de Proxy</div>
          <div class="val">${esc(formatProxyType(profile, proxyConfig))}</div>
          <div class="lbl">Verificador de IP</div>
          <div class="val">${esc(checkerLabel(proxyConfig?.checker || profile.proxy?.checker))}</div>
        </div>
        <div class="row full">
          <div class="lbl">Observação</div>
          <div class="val">${profile.notes ? esc(profile.notes) : '--'}</div>
        </div>
        <div class="row full">
          <div class="lbl">Tags / Cookies</div>
          <div class="val">${cookiesTag}</div>
        </div>
      </div>

      <div class="sec-title">Informações de Impressão Digital</div>
      <div class="info-table">
        <div class="row full">
          <div class="lbl">Versão do Kernel</div>
          <div class="val mono">${esc(fp.kernelVersion || '136')}</div>
        </div>
        <div class="row full">
          <div class="lbl">Sistema Operacional</div>
          <div class="val">${esc(osInfo.label)}${fp.osVersion ? ` (${esc(fp.osVersion)})` : ''}</div>
        </div>
        <div class="row full">
          <div class="lbl">User Agent</div>
          <div class="val ua-val">
            <span class="mono" style="font-size:12.5px">${esc(fp.userAgent || '')}</span>
            ${fp.userAgent ? `<button type="button" class="copy-btn" data-copy="${esc(fp.userAgent)}" title="Copiar User-Agent"><svg viewBox="0 0 24 24"><path d="M9 9h11v11H9zM5 15H4V4h11v1"/></svg></button>` : ''}
          </div>
        </div>
        <div class="row full">
          <div class="lbl">Idioma</div>
          <div class="val mono">${esc(langHeader)}</div>
        </div>
        <div class="row full">
          <div class="lbl">CEP (ZIP Code)</div>
          <div class="val mono" id="zip-text">${esc(geo?.zipCode || '--')}</div>
        </div>
        <div class="row full">
          <div class="lbl">Fuso horário</div>
          <div class="val mono" id="tz-text">${esc(tz)} (${esc(offset)}) &nbsp; Hora local: <span id="local-clock">${esc(formatDateTime(Date.now(), tz))}</span></div>
        </div>
        <div class="row">
          <div class="lbl">WebRTC</div>
          <div class="val">${esc(WEBRTC_NAMES[fp.webrtc] || fp.webrtc || 'Padrão')}</div>
          <div class="lbl">Resolução do Ecrã</div>
          <div class="val mono">${esc(screenText)}</div>
        </div>
        <div class="row full">
          <div class="lbl">Metadados WebGL</div>
          <div class="val" style="font-size:12.5px">${esc(webglText)}</div>
        </div>
        <div class="row full">
          <div class="lbl">Ruído de Hardware</div>
          <div class="val"><div class="pills">${noiseItems}</div></div>
        </div>
      </div>
    </div>
  </main>

  <div class="toast" id="toast"></div>

  <script>
    const BOOT = ${boot};
    const toastEl = document.getElementById('toast');
    let toastTimer;
    function showToast(msg) {
      toastEl.textContent = msg;
      toastEl.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
    }
    async function copyText(str, label) {
      if (!str || str === '--' || str.includes('Verificando')) return;
      try {
        await navigator.clipboard.writeText(str);
      } catch {
        const ta = document.createElement('textarea');
        ta.value = str;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      showToast((label || 'Texto') + ' copiado!');
    }

    document.getElementById('copy-ip-btn').addEventListener('click', () => {
      copyText(document.getElementById('ip-text').textContent.trim(), 'IP');
    });

    document.querySelectorAll('[data-copy]').forEach((btn) => {
      btn.addEventListener('click', () => copyText(btn.getAttribute('data-copy'), 'Dado'));
    });

    document.querySelectorAll('[data-copy-totp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = btn.getAttribute('data-copy-totp');
        const box = document.querySelector('[data-totp-idx="' + idx + '"]');
        const code = box && box.querySelector('.totp-code')?.textContent.trim();
        if (code && /^\\d{6}$/.test(code)) copyText(code, 'Código 2FA ' + code);
      });
    });

    // Atualiza o relógio local no fuso do perfil a cada segundo
    let currentTz = BOOT.tz;
    function tickClock() {
      try {
        const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
          year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', second: '2-digit',
          hour12: false, timeZone: currentTz || undefined,
        }).formatToParts(new Date()).map((p) => [p.type, p.value]));
        document.getElementById('local-clock').textContent =
          parts.year + '-' + parts.month + '-' + parts.day + ' ' + parts.hour + ':' + parts.minute + ':' + parts.second;
      } catch {}
    }
    setInterval(tickClock, 1000);

    // Atualiza códigos 2FA ao vivo a cada segundo via servidor local
    async function pollTotp() {
      if (!BOOT.hasTotp) return;
      try {
        const r = await fetch('/p/' + BOOT.token + '/api/totp');
        if (!r.ok) return;
        const data = await r.json();
        (data.codes || []).forEach((item) => {
          const box = document.querySelector('[data-totp-idx="' + item.index + '"]');
          if (!box) return;
          box.querySelector('.totp-code').textContent = item.code;
          box.querySelector('.totp-rem').textContent = '(' + item.remaining + 's)';
        });
      } catch {}
    }
    if (BOOT.hasTotp) setInterval(pollTotp, 1000);

    // Consulta ou atualiza IP/localização/CEP em segundo plano
    async function fetchGeo(force) {
      const ipEl = document.getElementById('ip-text');
      const locEl = document.getElementById('loc-text');
      const zipEl = document.getElementById('zip-text');
      if (force) {
        ipEl.textContent = 'Verificando IP...';
        locEl.textContent = 'Consultando geolocalização...';
      }
      try {
        const r = await fetch('/p/' + BOOT.token + '/api/geo' + (force ? '?refresh=1' : ''));
        if (!r.ok) return;
        const g = await r.json();
        if (g.ok && g.ip) {
          ipEl.textContent = g.ip;
          const loc = [g.country, g.region, g.city].filter(Boolean).join(' / ');
          locEl.textContent = loc || 'IP verificado';
          if (g.zipCode) zipEl.textContent = g.zipCode;
          if (force) showToast('IP atualizado: ' + g.ip);
        } else if (g.error) {
          ipEl.textContent = 'Erro ao verificar IP';
          locEl.textContent = g.error;
        }
      } catch {
        if (force) showToast('Não foi possível consultar o IP');
      }
    }
    document.getElementById('refresh-ip-btn').addEventListener('click', () => fetchGeo(true));
    if (!BOOT.geoLoaded) fetchGeo(false);
  </script>
</body>
</html>`;
}

class StartPageServer {
  constructor(store) {
    this.store = store;
    this.sessions = new Map(); // token -> { profileId, plan, proxyConfig, geo, geoPending, startedAt }
    this.server = null;
    this.port = null;
  }

  async ensureStarted() {
    if (this.port) return this.port;
    this.server = http.createServer((req, res) => {
      this.#handle(req, res).catch(() => {
        if (!res.headersSent) res.writeHead(500).end('Erro interno');
      });
    });
    await new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(0, '127.0.0.1', resolve);
    });
    this.port = this.server.address().port;
    return this.port;
  }

  isStartPageUrl(url) {
    if (!this.port || !url) return false;
    return String(url).startsWith(`http://127.0.0.1:${this.port}/p/`);
  }

  async register({ profileId, plan, proxyConfig, geo }) {
    await this.ensureStarted();
    const token = crypto.randomBytes(24).toString('hex');
    this.sessions.set(token, {
      profileId,
      plan,
      proxyConfig,
      geo: geo || null,
      geoPending: !geo?.ip,
      geoPromise: null,
      startedAt: Date.now(),
    });
    return { token, url: `http://127.0.0.1:${this.port}/p/${token}` };
  }

  unregister(token) {
    if (token) this.sessions.delete(token);
  }

  async #handle(req, res) {
    const u = new URL(req.url, 'http://127.0.0.1');
    const m = /^\/p\/([0-9a-f]{48})(\/api\/(totp|geo))?$/.exec(u.pathname);
    if (!m) {
      res.writeHead(404).end('Not Found');
      return;
    }
    const token = m[1];
    const api = m[3];
    const session = this.sessions.get(token);
    if (!session) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Sessão encerrada');
      return;
    }

    const baseHeaders = {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    };

    if (!api) {
      const html = renderHtml(token, session, this.store);
      res.writeHead(200, { ...baseHeaders, 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }

    if (api === 'totp') {
      const profile = this.store.profile(session.profileId);
      const codes = [];
      (profile.platforms || []).forEach((acc, index) => {
        if (!acc.twoFactorSecret) return;
        try {
          const key = this.store.profileTwoFactorKey(profile.id, acc.id);
          const t = generateTotp(key);
          if (t) codes.push({ index, code: t.code, remaining: t.remaining });
        } catch { /* ignora chave inválida */ }
      });
      res.writeHead(200, { ...baseHeaders, 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ codes }));
      return;
    }

    if (api === 'geo') {
      const refresh = u.searchParams.get('refresh') === '1';
      if (!refresh && session.geo?.ip) {
        res.writeHead(200, { ...baseHeaders, 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, ...session.geo }));
        return;
      }
      try {
        if (!session.geoPromise || refresh) {
          const profile = this.store.profile(session.profileId);
          const checker = session.proxyConfig?.checker || profile.proxy?.checker || 'ip2location';
          session.geoPromise = checkProxy(session.proxyConfig, { checker })
            .then((g) => { session.geo = g; session.geoPending = false; return { ok: true, ...g }; })
            .catch((e) => { session.geoPending = false; return { ok: false, error: e.message }; })
            .finally(() => { session.geoPromise = null; });
        }
        const out = await session.geoPromise;
        res.writeHead(200, { ...baseHeaders, 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(out));
      } catch (e) {
        res.writeHead(200, { ...baseHeaders, 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: e.message }));
      }
    }
  }

  close() {
    this.sessions.clear();
    if (this.server) {
      this.server.close();
      this.server.closeAllConnections?.();
      this.server = null;
      this.port = null;
    }
  }
}

module.exports = { StartPageServer, renderHtml };
