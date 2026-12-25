'use strict';
// Testa o sincronizador com três navegadores reais, sem janela visível e com dados temporários.
// Uso: ELECTRON_RUN_AS_NODE=1 vendor/electron/electron scripts/teste-sincronizacao.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { Store } = require('../src/main/store');
const { Launcher } = require('../src/main/launcher');
const { Synchronizer } = require('../src/main/sync');

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'perfilhub-sync-'));
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
let failed = 0;
async function check(label, fn, ms = 6000) {
  const end = Date.now() + ms;
  let last;
  do { try { if (await fn()) { console.log(`ok  ${label}`); return; } last = ''; } catch (e) { last = e.message; } await sleep(100); } while (Date.now() < end);
  failed++;
  console.log(`FALHOU  ${label} ${last}`);
}

const PAGE = (other) => `<!doctype html><meta charset=utf-8><title>t</title><style>body{margin:0;height:3000px}*{box-sizing:border-box}
input,button,select,a,iframe{position:absolute;left:20px;width:200px;height:30px}</style>
<input id=nome style=top:10px><input id=senha type=password style=top:50px><button id=b style=top:90px onclick="clicks=(window.clicks||0)+1">B</button>
<select id=s style=top:130px><option>um<option>dois<option>tres</select><a href=/destino style=top:170px>link</a><a href=/aba target=_blank style=top:210px>aba</a>
<iframe src="${other}/quadro" style="top:250px;height:60px;border:0"></iframe>`;

(async () => {
  const hits = [];
  const server = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x');
    const who = /quem=(\w)/.exec(q.headers.cookie || '')?.[1];
    hits.push({ who, path: u.pathname });
    r.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (u.pathname === '/entrar') { if (!who) r.setHeader('Set-Cookie', `quem=${u.searchParams.get('p')}; Max-Age=999; Path=/`); r.end('ok'); }
    else if (u.pathname === '/quadro') r.end('<body style="margin:0"><button style="width:200px;height:60px" onclick="fetch(\'/clique-quadro\')">Q</button>');
    else if (u.pathname === '/pagina') r.end(PAGE(`http://localhost:${server.address().port}`));
    else r.end(`<title>${u.pathname}</title>x`);
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const vault = { encrypt: (v) => v, decrypt: (v) => v };
  const store = new Store(work, vault);
  store.data.settings.browserPath = process.env.NAVEGADOR || path.join(__dirname, '../vendor/chrome-linux64/chrome');
  const launcher = new Launcher(store, { vendorDir: '', extraArgs: ['--ozone-platform=headless', '--password-store=basic', '--disable-gpu'] });
  let monitors = [{ id: '1', x: 0, y: 0, width: 1920, height: 1040 }];
  const sync = new Synchronizer(launcher, store, () => monitors);
  const [a, b, c] = ['A', 'B', 'C'].map((name) => store.saveProfile({ name, startUrls: `${base}/entrar?p=${name}` }));
  try {
    await launcher.start(b.id);
    await sync.start({ ids: [a.id, b.id, c.id], masterId: a.id });
    const { master, followers } = sync.active;
    const peers = [master, ...followers.values()];
    const slaves = [...followers.values()];
    const tab = (p, i = 0) => [...p.tabs.values()][i];
    const linked = (p, m = tab(master)) => (p === master ? m : p.tabs.get(p.links.get(m.id)));
    const ev = async (p, expression) => (await p.cdp.send('Runtime.evaluate', { expression, returnByValue: true }, linked(p).sid)).result.value;
    const every = async (list, expression, value) => { for (const p of list) { const v = await ev(p, expression); if (v !== value) throw new Error(`${store.profile(p.id).name}: ${JSON.stringify(v)}`); } return true; };
    // As ações do teste entram só no principal, como se fossem do usuário.
    const m = (method, params) => master.cdp.send(method, params, tab(master).sid);
    const mouse = (type, x, y, more = {}) => m('Input.dispatchMouseEvent', { type, x, y, ...more });
    const click = async (x, y) => {
      await mouse('mouseMoved', x, y); await sleep(50);
      await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1 }); await mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1 });
      await sleep(120);
    };
    const keys = async (text) => { for (const k of text) { const o = { key: k, code: `Key${k.toUpperCase()}`, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0), text: k }; await m('Input.dispatchKeyEvent', { type: 'keyDown', ...o }); await m('Input.dispatchKeyEvent', { type: 'keyUp', ...o, text: undefined }); } };
    const goto = async (url) => { await sleep(1600); await m('Page.navigate', { url }); };

    await goto(`${base}/pagina`);
    await check('endereço aberto no principal abre nos outros, cada um com seu login', () => ['A', 'B', 'C'].every((w) => hits.some((h) => h.who === w && h.path === '/pagina')));
    await check('janelas com o mesmo tamanho', async () => { const v = await ev(master, 'innerWidth+"x"+innerHeight'); return every(slaves, 'innerWidth+"x"+innerHeight', v); });
    await sleep(500);
    await click(100, 105);
    await check('clique', () => every(peers, 'window.clicks', 1));
    await click(100, 25); await keys('loja');
    await check('digitação', () => every(peers, 'nome.value', 'loja'));
    await m('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Dead', code: 'Quote', windowsVirtualKeyCode: 229 });
    await m('Input.insertText', { text: 'ã' });
    await check('letra acentuada', () => every(peers, 'nome.value', 'lojaã'));
    await m('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 });
    await check('apagar', () => every(peers, 'nome.value', 'loja'));
    await sync.type({}, { clear: true });
    await check('painel: limpar campo', () => every(peers, 'nome.value', ''));
    await sync.type(Object.fromEntries(peers.map((p) => [p.id, 'Olá, ação ✓'])));
    await check('painel: mesmo texto, com acentos e sem repetir', () => every(peers, 'nome.value', 'Olá, ação ✓'));
    await sync.type({}, { clear: true }); await sync.type({ [a.id]: 'um', [b.id]: 'dois' });
    await check('painel: um texto por perfil; em branco não muda', async () => (await ev(master, 'nome.value')) === 'um' && (await ev(followers.get(b.id), 'nome.value')) === 'dois' && (await ev(followers.get(c.id), 'nome.value')) === '');
    await sync.type({}, { clear: true }); await sync.typeRandom({ min: 10, max: 12 });
    await check('painel: números aleatórios diferentes', async () => { const v = await Promise.all(peers.map((p) => ev(p, 'nome.value'))); return new Set(v).size === 3 && v.every((n) => n >= 10 && n <= 12); });
    await keys('z');
    await check('digitação continua normal depois do painel', () => every(peers, "nome.value.endsWith('z') && nome.value.length === 3", true));
    await click(100, 65); await keys('abc'); await sleep(400);
    await check('senha não é copiada por padrão', async () => (await every([master], 'senha.value', 'abc')) && every(slaves, 'senha.value', ''));
    sync.setOptions({ passwords: true }); await keys('d');
    await check('senha é copiada quando o usuário permite', () => every(slaves, 'senha.value', 'd'));
    const lefts = () => Promise.all(peers.map(async (p) => (await p.cdp.send('Browser.getWindowForTarget', { targetId: [...p.tabs.keys()][0] })).bounds.left * sync.active.scale));
    monitors = [monitors[0], { id: '2', x: 1920, y: 0, width: 1920, height: 1040 }];
    await sync.setMonitor('2');
    await check('todas as janelas vão para o monitor escolhido', async () => (await lefts()).every((x) => x >= 1919));
    await sync.setMonitor('');
    await check('em "todos", as janelas se dividem entre os monitores', async () => { const l = await lefts(); return l.some((x) => x < 1900) && l.some((x) => x >= 1919); });
    monitors = [monitors[0]]; await sync.setMonitor('1'); await sleep(600);
    await click(100, 280);
    await check('clique dentro de iframe de outro site', () => hits.filter((h) => h.path === '/clique-quadro').length === 3);
    sync.setPaused(true); await click(100, 105); await sleep(400);
    await check('pausar', async () => (await every([master], 'window.clicks', 2)) && every(slaves, 'window.clicks', 1));
    sync.setPaused(false);
    await mouse('mouseWheel', 400, 300, { deltaX: 0, deltaY: 600 }); await sleep(800);
    await check('rolagem', async () => { const y = await ev(master, 'scrollY'); assert.ok(y > 0); return every(slaves, 'scrollY', y); });
    await mouse('mouseWheel', 400, 300, { deltaX: 0, deltaY: -900 }); await sleep(800);
    await click(100, 225);
    await check('link em nova aba abre uma só aba em cada perfil', async () => { await sleep(1200); return peers.every((p) => p.tabs.size === 2) && hits.filter((h) => h.path === '/aba').length === 3; });
    const newTab = tab(master, 1);
    await master.cdp.send('Target.closeTarget', { targetId: newTab.id });
    await check('fechar aba', () => peers.every((p) => p.tabs.size === 1));
    await sleep(1600);
    const made = await master.cdp.send('Target.createTarget', { url: `${base}/outra` });
    await check('aba nova aberta pelo usuário', async () => { await sleep(600); return peers.every((p) => p.tabs.size === 2) && hits.filter((h) => h.path === '/outra').length === 3; });
    await master.cdp.send('Target.closeTarget', { targetId: made.targetId }); await sleep(1700);
    await click(100, 185);
    await check('link comum carrega uma vez em cada perfil', async () => { await sleep(1000); return hits.filter((h) => h.path === '/destino').length === 3; });
    await check('site não vê o sincronizador', () => every(peers, 'String(navigator.webdriver)+typeof window.perfilhubSync+typeof window.__perfilhub', 'falseundefinedundefined'));
    const themeOf = async (p) => { const t = await p.cdp.send('Target.createTarget', { url: 'chrome://theme/colors.css?sets=ui,chrome' }); await sleep(700); const x = p.tabs.get(t.targetId); const r = await p.cdp.send('Runtime.evaluate', { expression: "/--color-frame-active:\\s*([^;]+)/.exec(document.body.innerText)?.[1]" }, x.sid); await p.cdp.send('Target.closeTarget', { targetId: t.targetId }); return r.result.value; };
    sync.setPaused(true);
    const [mc, fc] = [await themeOf(master), await themeOf(slaves[0])];
    await check(`moldura do principal (${mc}) diferente das demais (${fc})`, () => { const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); const [m1, f1] = [rgb(mc), rgb(fc)]; return Math.hypot(...m1.map((v, i) => v - f1[i])) > 80; });
    sync.setPaused(false);
    await launcher.stop(c.id);
    await check('fechar um seguidor mantém os demais', () => sync.active?.followers.size === 1);
    await launcher.stop(a.id);
    await check('fechar o principal encerra a sincronização sem fechar os outros', () => !sync.active && launcher.running.has(b.id));
    const prefs = () => JSON.parse(fs.readFileSync(path.join(store.profileDir(a.id), 'Default/Preferences'), 'utf8'));
    const themed = prefs().extensions?.theme?.id;
    await launcher.start(a.id); await launcher.stop(a.id);
    await check('ao abrir normalmente, o tema original volta', () => themed === 'autogenerated_theme_id' && prefs().extensions?.theme?.id !== 'autogenerated_theme_id');
    const o = { ids: [a.id, b.id, c.id], masterId: a.id };
    await sync.start(o); const pids = [...launcher.running.values()].map((e) => e.child.pid);
    await Promise.all([sync.close(), launcher.stop(a.id)]);
    const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    await check('encerrar fecha todas as janelas', () => pids.length === 3 && launcher.running.size === 0 && !sync.active && !pids.some(alive));
    const opening = sync.start(o).then(() => 'abriu', (e) => e.message);
    await sleep(1900); await sync.close();
    await check('encerrar durante a abertura não deixa nada aberto', async () => /encerrada antes/.test(await opening) && launcher.running.size === 0);
    await sync.start(o); const closing = sync.close(); await sync.start(o); await closing;
    await check('sincronizar de novo logo após encerrar funciona', () => launcher.running.size === 3 && sync.active?.state === 'running');
    await sync.close();
  } catch (e) { failed++; console.log('FALHOU', e.stack); }
  sync.stop();
  await launcher.stopAll();
  server.close(); server.closeAllConnections();
  fs.rmSync(work, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
})();
