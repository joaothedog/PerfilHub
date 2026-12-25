'use strict';
// Sincronizador: repete nos outros perfis o que o usuário faz no perfil principal.
// Usa o protocolo de depuração do Chrome, ligado só nos perfis abertos para sincronizar.
const { EventEmitter } = require('node:events');
const { ValidationError } = require('./store');
const captureSource = require('./capture');
const { arrangeWindows, pickAreas } = require('./layout');

const WORLD = 'PerfilHub';
const BINDING = 'perfilhubSync';
const RECENT = 1500;
const MAX_PROFILES = 20;
const BUTTONS = ['left', 'middle', 'right', 'back', 'forward'];
const CTRL_KEYS = new Set(['a', 'v', 'z', 'y', 'b', 'i', 'k', 'enter', 'backspace', 'delete', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'home', 'end']);
const COLORS = ['#38a3f5', '#22a06b', '#e5484d', '#f08c1a', '#8e5cf0'];
const DEFAULTS = { mouse: true, keyboard: true, navigation: true, passwords: false };

const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const isWeb = (url) => /^https?:/.test(url || '');

class Cdp extends EventEmitter {
  static async connect(url) {
    const cdp = new Cdp();
    cdp.ws = new WebSocket(url);
    cdp.seq = 0;
    cdp.waiting = new Map();
    await new Promise((resolve, reject) => {
      cdp.ws.onopen = resolve;
      cdp.ws.onerror = () => reject(new Error('Não foi possível conectar ao navegador'));
    });
    cdp.ws.onmessage = ({ data }) => {
      const msg = JSON.parse(data);
      if (!msg.id) { cdp.emit('event', msg.method, msg.params, msg.sessionId); return; }
      const wait = cdp.waiting.get(msg.id);
      cdp.waiting.delete(msg.id);
      if (msg.error) wait.reject(new Error(msg.error.message)); else wait.resolve(msg.result);
    };
    cdp.ws.onclose = () => {
      cdp.waiting.forEach((w) => w.reject(new Error('Navegador desconectado')));
      cdp.waiting.clear();
      cdp.emit('close');
    };
    return cdp;
  }

  get open() { return this.ws.readyState === 1; }

  send(method, params = {}, sessionId = undefined) {
    if (!this.open) return Promise.reject(new Error('Navegador desconectado'));
    return new Promise((resolve, reject) => {
      const id = ++this.seq;
      this.waiting.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  // Para comandos cuja falha é normal, como agir em uma aba que acabou de fechar.
  post(method, params, sessionId) { return this.send(method, params, sessionId).catch(() => null); }

  close() { this.ws.close(); }
}

// Um navegador conectado e suas abas.
class Peer extends EventEmitter {
  constructor(id, cdp, isMaster) {
    super();
    Object.assign(this, { id, cdp, isMaster, tabs: new Map(), sessions: new Map(), links: new Map(), pendingMoves: 0 });
    cdp.on('event', (method, params, sid) => this.#event(method, params, sid));
  }

  async attach() {
    await this.cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [{ type: 'page' }] });
  }

  #event(method, params, sid) {
    if (method === 'Target.attachedToTarget') {
      const { sessionId, targetInfo } = params;
      if (sid) this.sessions.set(sessionId, this.sessions.get(sid));
      else {
        const tab = { id: targetInfo.targetId, sid: sessionId, url: targetInfo.url, opened: Date.now(), claimed: false, lastInput: 0, offset: null };
        this.tabs.set(tab.id, tab);
        this.sessions.set(sessionId, tab);
      }
      this.#prepare(sessionId, !sid);
      if (!sid) this.emit('tab', this.tabs.get(targetInfo.targetId));
    } else if (method === 'Target.detachedFromTarget') {
      const tab = this.sessions.get(params.sessionId);
      this.sessions.delete(params.sessionId);
      if (tab?.sid === params.sessionId) { this.tabs.delete(tab.id); this.emit('tabClosed', tab); }
    } else if (sid && this.sessions.has(sid)) this.emit('page', method, params, this.sessions.get(sid), sid);
  }

  #prepare(sid, isPage) {
    const { cdp } = this;
    if (this.isMaster) {
      // O canal só é criado nos ambientes isolados se o Runtime já estiver ativo.
      cdp.post('Runtime.enable', {}, sid);
      cdp.post('Runtime.addBinding', { name: BINDING, executionContextName: WORLD }, sid);
      cdp.post('Page.enable', {}, sid);
      cdp.post('Page.addScriptToEvaluateOnNewDocument', { source: captureSource, worldName: WORLD, runImmediately: true }, sid);
      if (isPage) cdp.post('Network.enable', { maxTotalBufferSize: 0, maxResourceBufferSize: 0 }, sid);
      // Iframes de outros sites são processos separados e precisam ser observados também.
      cdp.post('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [{ type: 'iframe' }] }, sid);
    } else if (isPage) {
      cdp.post('Emulation.setFocusEmulationEnabled', { enabled: true }, sid);
    }
    cdp.post('Runtime.runIfWaitingForDebugger', {}, sid);
  }
}

class Synchronizer extends EventEmitter {
  constructor(launcher, store, workAreas) {
    super();
    Object.assign(this, { launcher, store, workAreas, active: null });
  }

  view() {
    if (!this.active) return null;
    const { masterId, followers, paused, options, state, color, monitor } = this.active;
    return { state, color, monitor, masterId, followerIds: [...followers.keys()], paused, options };
  }

  async start({ ids, masterId, options, color, monitor }) {
    if (this.active) throw new ValidationError('Já existe uma sincronização em andamento.');
    const all = [...new Set(ids)];
    if (all.length < 2) throw new ValidationError('Escolha ao menos dois perfis.');
    if (all.length > MAX_PROFILES) throw new ValidationError(`Escolha no máximo ${MAX_PROFILES} perfis.`);
    if (!all.includes(masterId)) throw new ValidationError('Escolha qual será o perfil principal.');
    all.forEach((id) => this.store.profile(id));
    const active = { ids: all, masterId, master: null, followers: new Map(), paused: false, options: { ...DEFAULTS }, state: 'starting', color: COLORS.includes(color) ? color : COLORS[0], current: null, muted: 0, holds: 0, monitor: String(monitor || ''), scale: arrangeWindows(all.length, pickAreas(all.length, this.workAreas(), monitor)).scale };
    this.active = active;
    this.setOptions(options || {});
    this.emit('change');
    try {
      // Reabre os perfis que não têm o canal de controle ou estão com o destaque errado.
      const role = (id) => ({ master: id === masterId, color: id === masterId ? active.color : null, scale: active.scale });
      await Promise.all(all.map((id) => (this.needsRestart(id, role(id)) ? this.launcher.stop(id) : null)));
      for (const id of all) {
        if (this.active !== active) break;
        await this.launcher.start(id, { sync: role(id) });
      }
      if (this.active !== active) throw new ValidationError('A sincronização foi encerrada antes de começar.');
      const peers = await Promise.all(all.map(async (id) => {
        const url = await this.launcher.debugUrl(id);
        const peer = new Peer(id, await Cdp.connect(url), id === masterId);
        peer.cdp.on('close', () => this.#lost(active, peer));
        if (id === masterId) active.master = peer; else active.followers.set(id, peer);
        await peer.attach();
        return peer;
      }));
      if (this.active !== active) throw new ValidationError('A sincronização foi encerrada antes de começar.');
      await this.arrange();
      const { master } = active;
      await Promise.all(peers.filter((p) => p !== master).map((p) => this.#align(master, p)));
      master.on('page', (...a) => this.#masterPage(active, ...a));
      master.on('tab', (tab) => this.#masterTab(active, tab));
      master.on('tabClosed', (tab) => this.#masterTabClosed(active, tab));
      const first = [...master.tabs.values()][0];
      active.current = first;
      if (first) await master.cdp.post('Target.activateTarget', { targetId: first.id });
      if (this.active !== active) return;
      active.state = 'running';
      this.store.log(`Sincronização iniciada: "${this.store.profile(masterId).name}" controla ${all.length - 1} perfil(is)`);
      this.emit('change');
    } catch (e) {
      if (this.active === active) this.stop();
      // Encerrada durante a abertura: fecha também o perfil que ainda estava abrindo.
      else if (active.closing) await this.#closeAll(active);
      throw e;
    }
  }

  needsRestart(id, role) {
    const entry = this.launcher.running.get(id);
    return Boolean(entry) && (entry.state === 'stopping' || !entry.sync || entry.sync.master !== role.master || entry.sync.color !== role.color || entry.sync.scale !== role.scale);
  }

  setOptions(options) {
    if (!this.active) return;
    for (const key of Object.keys(DEFAULTS)) if (typeof options[key] === 'boolean') this.active.options[key] = options[key];
    this.emit('change');
  }

  setPaused(paused) {
    if (!this.active) return;
    this.active.paused = Boolean(paused);
    this.emit('change');
  }

  // Encerra só a sincronização; as janelas continuam abertas.
  stop() {
    const { active } = this;
    if (!active) return;
    this.active = null;
    [active.master, ...active.followers.values()].forEach((p) => p?.cdp.close());
    if (active.state === 'running') this.store.log('Sincronização encerrada');
    this.emit('change');
  }

  // Botão Encerrar: desliga a sincronização e fecha as janelas que participavam dela.
  async close() {
    const { active } = this;
    if (!active) return;
    active.closing = true;
    this.stop();
    await this.#closeAll(active);
  }

  async #closeAll(active) { await Promise.all(active.ids.map((id) => this.launcher.stop(id))); }

  // Ações de texto do painel. Valem para o campo em foco em cada janela, inclusive a principal.
  // values: { idDoPerfil: texto }. Perfis sem valor não são alterados.
  async type(values, { clear = false } = {}) {
    const { active } = this;
    if (active?.state !== 'running') throw new ValidationError('Inicie a sincronização primeiro.');
    const masterTab = active.master.tabs.get(active.current?.id);
    const tabOf = (peer) => (peer === active.master ? masterTab : peer.tabs.get(peer.links.get(masterTab?.id)));
    const jobs = [active.master, ...active.followers.values()].filter((p) => clear || values[p.id]).map((p) => [p, tabOf(p)]);
    const focused = "(()=>{let e=document.activeElement;while(e?.shadowRoot?.activeElement)e=e.shadowRoot.activeElement;return !!e&&(e.isContentEditable||['INPUT','TEXTAREA','IFRAME'].includes(e.tagName))})()";
    const missing = [];
    active.muted++;
    try {
      await Promise.all(jobs.map(async ([peer, tab]) => {
        const ready = tab && await peer.cdp.post('Runtime.evaluate', { expression: focused, returnByValue: true }, tab.sid);
        if (!ready?.result.value) { missing.push(this.store.profile(peer.id).name); return; }
        // A janela principal perde o foco quando o usuário clica no painel.
        if (peer === active.master) await peer.cdp.post('Emulation.setFocusEmulationEnabled', { enabled: true }, tab.sid);
        if (clear) {
          const key = (type, k, vk, more) => peer.cdp.post('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: vk, ...more }, tab.sid);
          await key('rawKeyDown', 'a', 65, { code: 'KeyA', modifiers: 2, commands: ['selectAll'] });
          await key('keyUp', 'a', 65, { code: 'KeyA', modifiers: 2 });
          await key('rawKeyDown', 'Backspace', 8);
          await key('keyUp', 'Backspace', 8);
        } else await peer.cdp.post('Input.insertText', { text: values[peer.id] }, tab.sid);
        if (peer === active.master) await peer.cdp.post('Emulation.setFocusEmulationEnabled', { enabled: false }, tab.sid);
      }));
      // Espera os avisos da própria inserção passarem, para não repeti-la.
      await sleep(150);
    } finally {
      active.muted--;
    }
    if (missing.length) throw new ValidationError(`Clique primeiro no campo de texto, na janela principal. Sem campo selecionado em: ${missing.join(', ')}.`);
  }

  // Um texto diferente para cada perfil, sem repetir números.
  async typeRandom({ min, max }) {
    const [low, high] = [Number(min), Number(max)];
    if (![low, high].every((n) => Number.isSafeInteger(n) && n >= 0) || high < low) throw new ValidationError('Informe um intervalo válido, com números inteiros.');
    const ids = this.active ? [this.active.masterId, ...this.active.followers.keys()] : [];
    if (high - low + 1 < ids.length) throw new ValidationError('O intervalo é pequeno demais para dar um número a cada perfil.');
    const used = new Set();
    while (used.size < ids.length) used.add(low + Math.floor(Math.random() * (high - low + 1)));
    await this.type(Object.fromEntries([...used].map((n, i) => [ids[i], String(n)])));
  }

  async setMonitor(monitor) {
    if (!this.active) return;
    this.active.monitor = String(monitor || '');
    this.emit('change');
    await this.arrange();
  }

  async arrange() {
    const { active } = this;
    if (!active?.master) return;
    const peers = [active.master, ...active.followers.values()];
    const { cells } = arrangeWindows(peers.length, pickAreas(peers.length, this.workAreas(), active.monitor), active.scale);
    await Promise.all(peers.map((p, i) => this.#bounds(p, cells[i], true)));
    // A moldura colorida tem outra espessura; iguala a área da página, que é o que importa para os cliques.
    const pages = await Promise.all(peers.map((p) => this.#measure(p)));
    if (pages.every(Boolean)) {
      const width = Math.min(...pages.map((m) => m.width));
      const height = Math.min(...pages.map((m) => m.height));
      await Promise.all(peers.map((p, i) => {
        const [dw, dh] = [pages[i].width - width, pages[i].height - height];
        // Diferença grande não é moldura (zoom do site, por exemplo): não mexe.
        if (dw > 40 || dh > 60) return null;
        p.trim = { width: dw, height: dh };
        return dw || dh ? this.#bounds(p, { ...cells[i], width: cells[i].width - dw, height: cells[i].height - dh }) : null;
      }));
    }
    // Traz todas para a frente, com a principal por último para ficar com o foco.
    for (const p of [...active.followers.values(), active.master]) {
      const tab = p === active.master ? active.current : p.tabs.get(p.links.get(active.current?.id));
      if (tab) await p.cdp.post('Target.activateTarget', { targetId: tab.id });
    }
  }

  async #measure(peer) {
    const tab = [...peer.tabs.values()][0];
    const res = tab && await peer.cdp.post('Runtime.evaluate', { expression: '[innerWidth, innerHeight]', returnByValue: true }, tab.sid);
    const [width, height] = res?.result?.value || [];
    return width && height ? { width, height } : null;
  }

  async #bounds(peer, bounds, check = false) {
    const tab = [...peer.tabs.values()][0];
    if (!tab) return;
    // O ambiente gráfico pode maximizar ou mover uma janela recém-aberta; por isso o resultado é conferido.
    for (let i = 0; i < 6; i++) {
      const win = await peer.cdp.post('Browser.getWindowForTarget', { targetId: tab.id });
      if (!win) return;
      const { windowId, bounds: now } = win;
      if (now.windowState === 'normal' && Object.entries(bounds).every(([k, v]) => Math.abs(now[k] - v) <= 2)) return;
      if (now.windowState !== 'normal') {
        await peer.cdp.post('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
        await sleep(200);
      }
      await peer.cdp.post('Browser.setWindowBounds', { windowId, bounds });
      if (!check) return;
      await sleep(250);
    }
  }

  // O mesmo ponto da tela só corresponde ao mesmo elemento se as janelas tiverem o mesmo tamanho.
  async #matchSize(active) {
    const tab = [...active.master.tabs.values()][0];
    const win = tab && await active.master.cdp.post('Browser.getWindowForTarget', { targetId: tab.id });
    if (!win) return;
    const { width, height, windowState } = win.bounds;
    if (windowState !== 'normal') return;
    const own = active.master.trim || { width: 0, height: 0 };
    active.followers.forEach((p) => {
      const trim = p.trim || { width: 0, height: 0 };
      this.#bounds(p, { width: width + own.width - trim.width, height: height + own.height - trim.height });
    });
  }

  #lost(active, peer) {
    if (this.active !== active) return;
    if (peer === active.master) { this.stop(); return; }
    active.followers.delete(peer.id);
    if (!active.followers.size) this.stop(); else this.emit('change');
  }

  // Deixa o perfil seguidor com as mesmas abas do principal.
  async #align(master, peer) {
    const own = [...peer.tabs.values()];
    for (const [i, tab] of [...master.tabs.values()].entries()) {
      const target = own[i];
      if (!target) await this.#create(peer, tab);
      else {
        this.#link(peer, tab, target);
        if (isWeb(tab.url) && tab.url !== target.url) await peer.cdp.post('Page.navigate', { url: tab.url }, target.sid);
      }
    }
  }

  #link(peer, masterTab, tab) { tab.claimed = true; peer.links.set(masterTab.id, tab.id); }

  // Repetir um clique ou trocar de aba faz o sistema passar o foco do teclado para a janela seguidora.
  // Aqui o foco volta à principal, e a página dela não percebe a troca (menus abertos não se fecham).
  async #keepFocus(active, tab, jobs) {
    const emulate = (enabled) => active.master.cdp.post('Emulation.setFocusEmulationEnabled', { enabled }, tab.sid);
    if (!active.holds++) emulate(true);
    const all = Promise.all(jobs);
    let done = false;
    all.then(() => { done = true; });
    // Um seguidor travado não pode segurar o foco.
    await Promise.race([all, sleep(150)]);
    await this.#focusMaster(active);
    if (!done) {
      await Promise.race([all, sleep(1000)]);
      await this.#focusMaster(active);
    }
    await sleep(120);
    if (!--active.holds) emulate(false);
  }

  async #focusMaster(active) {
    if (this.active !== active || active.paused) return;
    // Uma aba que acabou de abrir na frente continua na frente.
    const { cdp, tabs } = active.master;
    const recent = [...tabs.values()].filter((t) => t !== active.current && Date.now() - t.opened < 2000).reverse();
    let target = active.current;
    for (const tab of recent) {
      const res = await Promise.race([cdp.post('Runtime.evaluate', { expression: 'document.hidden', returnByValue: true }, tab.sid), sleep(100)]);
      if (res?.result?.value === false) { target = tab; break; }
    }
    if (target && tabs.has(target.id) && this.active === active) await cdp.post('Target.activateTarget', { targetId: target.id });
  }

  async #create(peer, masterTab) {
    const made = await peer.cdp.post('Target.createTarget', { url: isWeb(masterTab.url) ? masterTab.url : 'chrome://newtab/', focus: false });
    const tab = made && peer.tabs.get(made.targetId);
    if (tab) this.#link(peer, masterTab, tab);
  }

  #each(active, masterTab, fn) {
    active.followers.forEach((peer) => {
      const tab = peer.tabs.get(peer.links.get(masterTab.id));
      if (tab) fn(peer, tab);
    });
  }

  async #masterTab(active, masterTab) {
    if (active.paused || !active.options.navigation) return;
    // Se a aba nasceu de um clique, o mesmo clique já deve abrir a aba no seguidor.
    const clicked = [...active.master.tabs.values()].some((t) => Date.now() - t.lastInput < RECENT);
    // E o carregamento dela não pode ser repetido como se fosse um endereço digitado.
    if (clicked) masterTab.lastInput = Date.now();
    const since = Date.now() - RECENT;
    active.followers.forEach(async (peer) => {
      for (let i = 0; clicked && i < 25; i++) {
        const tab = [...peer.tabs.values()].find((t) => !t.claimed && t.opened >= since);
        if (tab) { this.#link(peer, masterTab, tab); await this.#focusMaster(active); return; }
        await sleep(100);
      }
      if (this.active === active && active.master.tabs.has(masterTab.id)) await this.#create(peer, masterTab);
    });
  }

  async #masterTabClosed(active, masterTab) {
    // Fechar a janela principal inteira encerra a sincronização, sem fechar os outros perfis.
    await sleep(700);
    if (this.active !== active || !active.master.cdp.open || !active.master.tabs.size) return;
    if (active.paused || !active.options.navigation) return;
    this.#each(active, masterTab, (peer, tab) => peer.cdp.post('Target.closeTarget', { targetId: tab.id }));
  }

  #masterPage(active, method, params, tab, sid) {
    if (method === 'Runtime.bindingCalled') {
      if (params.name === BINDING) this.#input(active, tab, JSON.parse(params.payload));
      return;
    }
    if (sid !== tab.sid) return;
    if (method === 'Page.frameNavigated' && !params.frame.parentId) {
      tab.url = params.frame.url;
      if (params.type === 'BackForwardCacheRestore') this.#navigate(active, tab, tab.url);
    } else if (method === 'Network.requestWillBeSent' && params.type === 'Document' && params.frameId === tab.id
      && !params.redirectResponse && params.request.method === 'GET' && params.initiator.type === 'other') {
      this.#navigate(active, tab, params.request.url);
    }
  }

  // Endereço digitado, favorito, recarregar e voltar. Links clicados já são repetidos pelo clique.
  #navigate(active, masterTab, url) {
    if (active.paused || !active.options.navigation || !isWeb(url) || Date.now() - masterTab.lastInput < RECENT) return;
    this.#each(active, masterTab, (peer, tab) => peer.cdp.post('Page.navigate', { url }, tab.sid));
  }

  #input(active, masterTab, e) {
    if (e.t === 'resize') {
      clearTimeout(active.resizeTimer);
      active.resizeTimer = setTimeout(() => { if (this.active === active) this.#matchSize(active); }, 400);
      return;
    }
    active.current = masterTab;
    if (active.paused || active.muted) return;
    const { options } = active;
    if (e.t === 'visible') {
      if (!options.navigation) return;
      const jobs = [];
      this.#each(active, masterTab, (peer, tab) => {
        // Uma aba recém-criada já está na frente no seguidor.
        if (Date.now() - tab.opened > 1500) jobs.push(peer.cdp.post('Target.activateTarget', { targetId: tab.id }));
      });
      if (jobs.length) this.#keepFocus(active, masterTab, jobs);
      return;
    }
    if (['kd', 'ku', 'text'].includes(e.t)) this.#keyboard(active, masterTab, e);
    else if (options.mouse) this.#mouse(active, masterTab, e);
    if (e.t === 'down' || e.t === 'up') masterTab.lastInput = Date.now();
  }

  #mouse(active, masterTab, e) {
    if (e.t === 'scroll' && !e.settled) {
      // A roda já foi repetida. A posição só é acertada depois que a animação termina nos seguidores.
      clearTimeout(masterTab.scrollTimer);
      masterTab.scrollTimer = setTimeout(() => { if (this.active === active && !active.paused) this.#mouse(active, masterTab, { ...e, settled: true }); }, 350);
      return;
    }
    if (e.t === 'wheel') clearTimeout(masterTab.scrollTimer);
    if (e.t === 'scroll' || e.t === 'select') {
      const [x, y, i] = [e.x, e.y, e.i].map((n) => Number(n) || 0);
      const expression = e.t === 'scroll' ? `scrollTo({left:${x},top:${y},behavior:'instant'})`
        : `(()=>{const s=document.elementFromPoint(${x},${y})?.closest('select');if(s&&s.options[${i}]){s.selectedIndex=${i};for(const t of ['input','change'])s.dispatchEvent(new Event(t,{bubbles:true}))}})()`;
      this.#each(active, masterTab, (peer, tab) => peer.cdp.post('Runtime.evaluate', { expression }, tab.sid));
      return;
    }
    let { x, y } = e;
    if (e.top) masterTab.offset = [e.wx - e.x, e.wy - e.y];
    else if (masterTab.offset) { x = e.wx - masterTab.offset[0]; y = e.wy - masterTab.offset[1]; } else return;
    const button = e.t === 'move' ? (e.bs & 1 ? 'left' : 'none') : BUTTONS[e.b] || 'none';
    const type = { move: 'mouseMoved', down: 'mousePressed', up: 'mouseReleased', wheel: 'mouseWheel' }[e.t];
    const params = { type, x, y, modifiers: e.m, ...(e.t === 'wheel' ? { deltaX: e.dx, deltaY: e.dy } : { button, buttons: e.bs, clickCount: e.n || 0 }) };
    const jobs = [];
    this.#each(active, masterTab, (peer, tab) => {
      if (e.t !== 'move') { jobs.push(peer.cdp.post('Input.dispatchMouseEvent', params, tab.sid)); return; }
      // Um seguidor lento perde movimentos intermediários, nunca cliques.
      if (peer.pendingMoves > 4) return;
      peer.pendingMoves++;
      peer.cdp.post('Input.dispatchMouseEvent', params, tab.sid).then(() => { peer.pendingMoves--; });
    });
    if (e.t === 'down') this.#keepFocus(active, masterTab, jobs);
  }

  #keyboard(active, masterTab, e) {
    const { options } = active;
    let { k: key, c: code, v: vk, m: modifiers } = e;
    const ctrl = modifiers & 6;
    if (e.t !== 'text') {
      // Atalhos do próprio navegador não são repetidos; seu efeito chega pela navegação.
      const cut = ctrl && key.toLowerCase() === 'x';
      if (/^F\d+$/.test(key) || (modifiers & 1 && /^(Arrow|Home|d$|f$|e$)/i.test(key))) return;
      if (ctrl && !cut && !['Control', 'Shift', 'Meta', 'Alt'].includes(key) && !CTRL_KEYS.has(key.toLowerCase())) return;
      // Recortar no seguidor trocaria a área de transferência do usuário.
      if (cut) [key, code, vk, modifiers] = ['Delete', 'Delete', 46, 0];
      masterTab.lastInput = Date.now();
    }
    if (!options.keyboard || (e.p && !options.passwords)) return;
    this.#each(active, masterTab, (peer, tab) => {
      if (e.t === 'text') { peer.cdp.post('Input.insertText', { text: e.s }, tab.sid); return; }
      const text = e.t === 'kd' && !(modifiers & 7) ? (key.length === 1 ? key : { Enter: '\r' }[key]) : undefined;
      peer.cdp.post('Input.dispatchKeyEvent', {
        type: e.t === 'ku' ? 'keyUp' : text ? 'keyDown' : 'rawKeyDown',
        key, code, windowsVirtualKeyCode: vk, modifiers, autoRepeat: e.r, location: e.l, ...(text && { text, unmodifiedText: text }),
      }, tab.sid);
    });
  }
}

module.exports = { Synchronizer, COLORS };
