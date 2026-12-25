'use strict';
// Controlador CDP por perfil: injeta cookies antes da navegação, aplica emulação nativa
// (User-Agent + Client Hints, fuso horário no Windows/Linux, idioma, geolocalização, CPU),
// carrega o script de impressão digital e rastreia as abas abertas para restaurar ao reabrir.
const { buildUserAgentMetadata, buildInjectionScript, toCdpCookies } = require('./fingerprint');

const isTrackableUrl = (url, ignoreUrl) => {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  if (ignoreUrl && ignoreUrl(url)) return false;
  return true;
};

class CdpClient {
  static async connect(url) {
    const cdp = new CdpClient();
    cdp.ws = new WebSocket(url);
    cdp.seq = 0;
    cdp.waiting = new Map();
    cdp.listeners = [];
    cdp.closeListeners = [];
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Tempo esgotado ao conectar ao navegador')), 10000);
      cdp.ws.onopen = () => { clearTimeout(timer); resolve(); };
      cdp.ws.onerror = () => { clearTimeout(timer); reject(new Error('Não foi possível conectar ao canal CDP do navegador')); };
    });
    cdp.ws.onmessage = ({ data }) => {
      let msg;
      try { msg = JSON.parse(data); } catch { return; }
      if (!msg.id) {
        cdp.listeners.forEach((fn) => fn(msg.method, msg.params, msg.sessionId));
        return;
      }
      const wait = cdp.waiting.get(msg.id);
      if (!wait) return;
      cdp.waiting.delete(msg.id);
      if (msg.error) wait.reject(new Error(msg.error.message));
      else wait.resolve(msg.result);
    };
    cdp.ws.onclose = () => {
      cdp.waiting.forEach((w) => w.reject(new Error('Navegador desconectado')));
      cdp.waiting.clear();
      cdp.closeListeners.forEach((fn) => fn());
    };
    return cdp;
  }

  get open() { return this.ws && this.ws.readyState === 1; }

  onEvent(fn) { this.listeners.push(fn); }
  onClose(fn) { this.closeListeners.push(fn); }

  send(method, params = {}, sessionId = undefined) {
    if (!this.open) return Promise.reject(new Error('Navegador desconectado'));
    return new Promise((resolve, reject) => {
      const id = ++this.seq;
      this.waiting.set(id, { resolve, reject });
      try {
        this.ws.send(JSON.stringify({ id, method, params, sessionId }));
      } catch (e) {
        this.waiting.delete(id);
        reject(e);
      }
    });
  }

  post(method, params, sessionId) {
    return this.send(method, params, sessionId).catch(() => null);
  }

  close() {
    try { this.ws?.close(); } catch { /* já fechado */ }
  }
}

class ProfileRuntime {
  constructor(cdp, config) {
    this.cdp = cdp;
    this.config = config;
    this.script = buildInjectionScript(config.scriptConfig);
    this.sessions = new Map(); // sessionId -> targetInfo
    this.pages = new Map(); // targetId -> { sid, url }
    this.sidToTarget = new Map(); // sessionId -> targetId
    this.firstPageSid = null;
    this.saveTimer = null;
    this.closing = false;
  }

  static async attach(debugUrl, config) {
    const cdp = await CdpClient.connect(debugUrl);
    const runtime = new ProfileRuntime(cdp, config);
    await runtime.init();
    return runtime;
  }

  #collectTrackedUrls() {
    const out = [];
    for (const page of this.pages.values()) {
      if (isTrackableUrl(page.url, this.config.ignoreUrl)) out.push(page.url);
    }
    return out;
  }

  #scheduleSave(delayMs) {
    if (this.closing || !this.config.onTabsChange) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      if (this.closing || !this.cdp.open) return;
      this.config.onTabsChange(this.#collectTrackedUrls());
    }, delayMs);
  }

  async getOpenTabUrls() {
    if (this.cdp.open) {
      const res = await Promise.race([
        this.cdp.post('Target.getTargets', {}),
        new Promise((r) => { setTimeout(() => r(null), 800); }),
      ]);
      if (res?.targetInfos) {
        return res.targetInfos
          .filter((t) => t.type === 'page' && isTrackableUrl(t.url, this.config.ignoreUrl))
          .map((t) => t.url);
      }
    }
    return this.#collectTrackedUrls();
  }

  async init() {
    const { cdp, config } = this;

    // Ao desconectar (ex.: usuário fechou o Chrome no X), cancela timers pendentes de remoção
    // para nunca sobrescrever as abas salvas com lista vazia durante o fechamento das janelas.
    cdp.onClose(() => {
      this.closing = true;
      clearTimeout(this.saveTimer);
    });

    cdp.onEvent((method, params, sid) => {
      if (method === 'Target.attachedToTarget') {
        const { sessionId, targetInfo } = params;
        this.sessions.set(sessionId, targetInfo);
        if (targetInfo.type === 'page') {
          if (!this.firstPageSid) this.firstPageSid = sessionId;
          this.pages.set(targetInfo.targetId, { sid: sessionId, url: targetInfo.url || '' });
          this.sidToTarget.set(sessionId, targetInfo.targetId);
          if (isTrackableUrl(targetInfo.url, config.ignoreUrl)) this.#scheduleSave(250);
        }
        this.#configureTarget(sessionId, targetInfo).catch(() => {});
      } else if (method === 'Target.detachedFromTarget') {
        const targetId = this.sidToTarget.get(params.sessionId);
        this.sessions.delete(params.sessionId);
        this.sidToTarget.delete(params.sessionId);
        if (targetId && this.pages.has(targetId)) {
          this.pages.delete(targetId);
          // Espera 1,5s ao fechar uma aba: se for fechamento da janela inteira, o WebSocket cai antes e preserva as abas.
          this.#scheduleSave(1500);
        }
      } else if (sid && (method === 'Page.frameNavigated' || method === 'Page.navigatedWithinDocument')) {
        const targetId = this.sidToTarget.get(sid);
        if (!targetId) return;
        const page = this.pages.get(targetId);
        if (!page) return;
        if (method === 'Page.frameNavigated' && params.frame?.parentId) return;
        const url = method === 'Page.frameNavigated' ? params.frame?.url : params.url;
        if (url && url !== page.url) {
          page.url = url;
          this.#scheduleSave(250);
        }
      }
    });

    // Injeta cookies pendentes no navegador antes de navegar para as páginas iniciais.
    if (Array.isArray(config.pendingCookies) && config.pendingCookies.length) {
      const cdpCookies = toCdpCookies(config.pendingCookies);
      await cdp.post('Storage.setCookies', { cookies: cdpCookies });
    }

    // Ativa interceptação automática em todas as abas e iframes.
    await cdp.send('Target.setAutoAttach', {
      autoAttach: true,
      waitForDebuggerOnStart: true,
      flatten: true,
      filter: [{ type: 'page' }, { type: 'iframe' }],
    });

    // Se abrimos com about:blank para injetar cookies primeiro, navega agora para as abas iniciais.
    if (config.deferredStartUrls && config.deferredStartUrls.length) {
      for (let i = 0; i < 20 && !this.firstPageSid; i++) {
        await new Promise((r) => { setTimeout(r, 50); });
      }
      const [first, ...rest] = config.deferredStartUrls;
      if (this.firstPageSid && first) {
        await cdp.post('Page.navigate', { url: first }, this.firstPageSid);
      } else if (first) {
        await cdp.post('Target.createTarget', { url: first });
      }
      for (const url of rest) {
        await cdp.post('Target.createTarget', { url, background: true });
      }
    } else if (config.extraTabs && config.extraTabs.length) {
      // Abre as abas restauradas / adicionais via CDP já com todos os overrides de fingerprint ativos.
      for (const url of config.extraTabs) {
        await cdp.post('Target.createTarget', { url, background: true });
      }
    }
  }

  async #configureTarget(sid, targetInfo) {
    const { cdp, config } = this;
    const isPage = targetInfo?.type === 'page';
    const ops = [];

    if (config.userAgent) {
      const uaParams = {
        userAgent: config.userAgent,
        platform: config.platform || 'Win32',
        userAgentMetadata: buildUserAgentMetadata(config.userAgent, config.os, config.osVersion),
      };
      if (config.acceptLanguage) uaParams.acceptLanguage = config.acceptLanguage;
      ops.push(cdp.post('Emulation.setUserAgentOverride', uaParams, sid));
    }

    if (config.timezone) {
      ops.push(cdp.post('Emulation.setTimezoneOverride', { timezoneId: config.timezone }, sid));
    }

    if (config.locale) {
      ops.push(cdp.post('Emulation.setLocaleOverride', { locale: config.locale }, sid));
    }

    if (config.geolocation && config.geolocation.latitude !== null && config.geolocation.longitude !== null) {
      ops.push(cdp.post('Emulation.setGeolocationOverride', {
        latitude: config.geolocation.latitude,
        longitude: config.geolocation.longitude,
        accuracy: config.geolocation.accuracy || 100,
      }, sid));
    }

    if (config.cpuCores) {
      ops.push(cdp.post('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: config.cpuCores }, sid));
    }

    if (isPage) {
      ops.push(cdp.post('Page.enable', {}, sid));
    }
    if (this.script) {
      if (!isPage) ops.push(cdp.post('Page.enable', {}, sid));
      ops.push(cdp.post('Page.addScriptToEvaluateOnNewDocument', { source: this.script }, sid));
    }

    // Garante que o auto-attach também cubra iframes filhos.
    if (isPage) {
      ops.push(cdp.post('Target.setAutoAttach', {
        autoAttach: true,
        waitForDebuggerOnStart: true,
        flatten: true,
        filter: [{ type: 'iframe' }],
      }, sid));
    }

    await Promise.all(ops);
    await cdp.post('Runtime.runIfWaitingForDebugger', {}, sid);
  }

  async exportCookies() {
    const res = await this.cdp.post('Storage.getCookies', {});
    const list = res?.cookies || [];
    return list.map((c) => {
      const item = {
        name: c.name,
        value: c.value,
        domain: c.domain,
        path: c.path || '/',
        secure: Boolean(c.secure),
        httpOnly: Boolean(c.httpOnly),
      };
      if (c.sameSite) item.sameSite = c.sameSite;
      if (c.expires && c.expires > 0) item.expirationDate = c.expires;
      return item;
    });
  }

  close() {
    this.closing = true;
    clearTimeout(this.saveTimer);
    this.cdp.close();
  }
}

module.exports = { ProfileRuntime, CdpClient };
