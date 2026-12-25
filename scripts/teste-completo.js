'use strict';
// Teste de ponta a ponta: usa a interface real e abre navegadores reais, sem janela visível.
// Uso: ELECTRON_RUN_AS_NODE=1 vendor/electron/electron scripts/teste-completo.js [pasta para capturas]
// Com SETUID=1, força o auxiliar de sandbox, que é o método usado em um terminal comum do Ubuntu.
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { browserKind } = require('../src/main/launcher');

const root = path.join(__dirname, '..');
const shots = process.argv[2];
// NAVEGADOR=/opt/google/chrome/chrome testa com o Google Chrome, que não carrega extensões da biblioteca.
const browser = process.env.NAVEGADOR || path.join(root, 'vendor/chrome-linux64/chrome');
const noLibrary = browserKind(browser) === 'chrome';
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'perfilhub-e2e-'));
const data = path.join(work, 'dados');
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const step = (m) => console.log(`ok  ${m}`);
async function until(fn, label, ms = 12000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await fn(); if (v) return v; await sleep(80); }
  throw new Error(`Tempo esgotado: ${label}`);
}

(async () => {
  const hits = [];
  const origin = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x');
    hits.push({ path: u.pathname, q: Object.fromEntries(u.searchParams), cookie: q.headers.cookie || '', host: q.headers.host });
    if (u.pathname === '/entrar') r.setHeader('Set-Cookie', 'conta=A; Max-Age=3600');
    r.setHeader('Content-Type', 'text/html');
    r.end(`<script>fetch('/info?tz='+Intl.DateTimeFormat().resolvedOptions().timeZone+'&lang='+navigator.language)</script>`);
  });
  await new Promise((r) => { origin.listen(0, '127.0.0.1', r); });
  const port = origin.address().port;
  const viaProxy = [];
  const proxy = http.createServer((q, r) => {
    if (q.headers['proxy-authorization'] !== `Basic ${Buffer.from('ana:s3nha').toString('base64')}`) { r.writeHead(407).end(); return; }
    viaProxy.push(q.url);
    const u = new URL(q.url);
    if (u.hostname !== 'alvo.invalid') { r.writeHead(404).end(); return; }
    q.pipe(http.request({ host: '127.0.0.1', port, path: u.pathname + u.search, headers: q.headers }, (x) => { r.writeHead(x.statusCode, x.headers); x.pipe(r); }));
  });
  proxy.on('connect', (_q, s) => { s.on('error', () => {}); s.end('HTTP/1.1 403 Forbidden\r\n\r\n'); });
  await new Promise((r) => { proxy.listen(0, '127.0.0.1', r); });

  const ext = path.join(work, 'extensao');
  fs.mkdirSync(ext);
  fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Teste', version: '1.0', content_scripts: [{ matches: ['http://127.0.0.1/*'], js: ['c.js'] }] }));
  fs.writeFileSync(path.join(ext, 'c.js'), "fetch('/extensao')");
  const extId = '11111111-1111-4111-8111-111111111111';
  fs.mkdirSync(data);
  fs.writeFileSync(path.join(data, 'dados.json'), JSON.stringify({ settings: { browserPath: browser }, extensions: [{ id: extId, name: 'Teste', version: '1.0', dir: ext }] }));

  const env = { ...process.env, PERFILHUB_DATA: data, PERFILHUB_TEST: '1', PERFILHUB_TEST_MONITORS: JSON.stringify([{ id: 'p', x: 0, y: 32, width: 1920, height: 1006, size: '1920×1080' }, { id: 'e', x: -800, y: 0, width: 800, height: 600, size: '800×600' }, { id: 'd', x: 1920, y: 0, width: 1920, height: 1080, size: '1920×1080' }]) };
  delete env.ELECTRON_RUN_AS_NODE;
  const app = spawn(process.execPath, [root, '--ozone-platform=headless', '--remote-debugging-port=0', '--password-store=basic', ...(process.env.SETUID ? ['--disable-namespace-sandbox'] : [])], { env, stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  app.stderr.on('data', (d) => { err += d; });
  const exited = new Promise((r) => { app.once('exit', r); });
  try {
    const dport = (await until(() => /ws:\/\/127\.0\.0\.1:(\d+)/.exec(err), 'aplicativo'))[1];
    const target = await until(async () => (await (await fetch(`http://127.0.0.1:${dport}/json`)).json()).find((t) => t.url.endsWith('index.html')), 'janela');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r) => { ws.onopen = r; });
    let seq = 0;
    const waiting = new Map();
    const pageErrors = [];
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id) { waiting.get(d.id)(d); waiting.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') pageErrors.push(d.params.exceptionDetails.exception?.description);
    };
    const cdp = (method, params = {}) => new Promise((r) => { const id = ++seq; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
    const js = async (expression) => {
      const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description);
      return r.result.result.value;
    };
    const click = (text, scope = 'document') => js(`(()=>{const b=[...${scope}.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}&&!b.disabled);if(!b)throw Error('sem botão ${text}');b.click()})()`);
    const row = (name) => `[...document.querySelectorAll('tbody tr')].find(r=>r.textContent.includes(${JSON.stringify(name)}))`;
    const fill = (values) => js(`(()=>{const f=document.querySelector('dialog[open] form');for(const [k,v] of Object.entries(${JSON.stringify(values)})){const e=f.elements[k];if(!e)throw Error('sem campo '+k);if(typeof v==='boolean')e.checked=v;else e.value=v}f.requestSubmit()})()`);
    const formClosed = () => until(async () => !(await js("!!document.querySelector('dialog[open]')")), 'fechar formulário').catch(async (e) => { throw new Error(`${e.message}: ${await js("document.querySelector('.form-error').textContent")}`); });
    const status = (name, value) => until(() => js(`${row(name)}?.querySelector('.tag')?.textContent===${JSON.stringify(value)}`), `${name}: ${value}`);
    const nav = (p) => js(`document.querySelector('[data-page=${p}]').click()`);
    const shot = async (name) => {
      if (!shots) return;
      await sleep(300);
      const r = await cdp('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from(r.result.data, 'base64'));
    };
    await cdp('Runtime.enable');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await until(() => js("!!document.querySelector('#main h1')"), 'interface');
    await shot('1-vazio');

    await nav('groups'); await js("document.querySelector('#main .btn.primary').click()"); await fill({ name: 'Lojas' }); await formClosed();
    await nav('proxies'); await click('Novo proxy');
    await fill({ name: 'Proxy de teste', type: 'http', host: '127.0.0.1', port: String(proxy.address().port), username: 'ana', password: 's3nha' }); await formClosed();
    assert.ok(!fs.readFileSync(path.join(data, 'dados.json'), 'utf8').includes('s3nha'));
    step('grupo e proxy criados; senha não fica legível no arquivo');

    const formOpened = () => until(() => js("!!document.querySelector('dialog[open] form')"), 'abrir formulário');
    await nav('profiles');
    const create = async (v) => { await js("document.querySelector('#sidebar .primary').click()"); await formOpened(); await fill(v); await formClosed(); };
    await create({ name: 'Conta A', startUrls: `http://127.0.0.1:${port}/entrar`, timezone: 'Asia/Tokyo', language: 'en-US', notes: '<img src=x onerror=alert(1)>' });
    await create({ name: 'Conta B', startUrls: `http://127.0.0.1:${port}/b` });
    await create({ name: 'Conta C', startUrls: `http://alvo.invalid:${port}/c` });
    await js(`(()=>{${row('Conta B')}.querySelector('[aria-label^="Mais"]').click()})()`); await click('Editar', "document.getElementById('menu')"); await formOpened();
    await js(`document.querySelector('dialog[open] [name=extensionIds]').checked=true`); await shot('2-editar'); await fill({ color: '#0f9f8f' }); await formClosed();
    await js(`(()=>{${row('Conta C')}.querySelector('[aria-label^="Mais"]').click()})()`); await click('Editar', "document.getElementById('menu')"); await formOpened();
    await js("(()=>{const s=document.querySelector('dialog[open] [name=proxyId]');s.value=s.options[1].value})()"); await fill({ color: '#d9772b' }); await formClosed();
    await js(`(()=>{${row('Conta A')}.querySelector('[aria-label^="Mais"]').click()})()`); await click('Editar', "document.getElementById('menu')"); await formOpened();
    const zones = await js("(()=>{const s=document.querySelector('dialog[open] [name=timezone]');return{tag:s.tagName,value:s.value,total:s.options.length,groups:[...s.querySelectorAll('optgroup')].map(g=>g.label+':'+g.children.length),first:s.querySelector('optgroup option').textContent}})()");
    console.log(`    fusos: ${zones.total}; ${zones.groups.join(', ')}; primeiro: ${zones.first}`);
    assert.ok(zones.tag === 'SELECT' && zones.value === 'Asia/Tokyo' && zones.total > 400 && zones.groups.every((g) => !g.endsWith(':0')));
    await js("document.querySelector('dialog[open] [name=timezone]').scrollIntoView({block:'center'})"); await shot('8-fuso');
    await click('Cancelar');
    step('três perfis criados e editados pela interface; fusos de todas as regiões');

    for (const n of ['Conta A', 'Conta B', 'Conta C']) await click('Abrir', row(n));
    await Promise.all(['Conta A', 'Conta B', 'Conta C'].map((n) => status(n, 'Aberto')));
    await until(() => ['/entrar', '/b', '/c', ...(noLibrary ? [] : ['/extensao'])].every((p) => hits.some((x) => x.path === p)), 'páginas carregadas');
    step('três navegadores abertos ao mesmo tempo');
    await until(() => hits.some((x) => x.q.tz === 'Asia/Tokyo'), 'fuso');
    assert.ok(hits.some((x) => x.q.tz === 'Asia/Tokyo' && x.q.lang === 'en-US'));
    step(`fuso${noLibrary ? ' e idioma' : ', idioma e extensão'} aplicados no perfil certo`);
    assert.ok(viaProxy.some((u) => u.includes('alvo.invalid') && u.endsWith('/c')));
    step('perfil com proxy autenticado saiu pelo proxy');
    await shot('3-perfis');

    await click('Fechar', row('Conta A')); await status('Conta A', 'Fechado');
    hits.length = 0;
    await click('Abrir', row('Conta A'));
    const again = await until(() => hits.find((x) => x.path === '/entrar'), 'reabrir A');
    assert.match(again.cookie, /conta=A/);
    await click('Fechar', row('Conta B')); await status('Conta B', 'Fechado');
    hits.length = 0;
    await click('Abrir', row('Conta B'));
    assert.equal((await until(() => hits.find((x) => x.path === '/b'), 'reabrir B')).cookie, '');
    step('cookie do perfil A persiste ao reabrir e não aparece no perfil B');

    await status('Conta B', 'Aberto'); await click('Fechar', row('Conta B')); await status('Conta B', 'Fechado');
    await js(`(()=>{${row('Conta B')}.querySelector('[aria-label^="Mais"]').click()})()`); await click('Mover para a lixeira', "document.getElementById('menu')"); await fill({}); await formClosed();
    const { profiles } = JSON.parse(fs.readFileSync(path.join(data, 'dados.json'), 'utf8'));
    const b = profiles.find((p) => p.name === 'Conta B');
    assert.ok(b.deletedAt && fs.existsSync(path.join(data, 'perfis', b.id)));
    await nav('trash'); await click('Esvaziar lixeira'); await fill({}); await formClosed();
    assert.ok(!fs.existsSync(path.join(data, 'perfis', b.id)));
    step('lixeira guarda os dados; exclusão definitiva apaga a pasta');

    await nav('sync');
    const pick = (label) => js(`document.querySelector('[aria-label="${label}"]').click()`);
    await pick('Sincronizar Conta A'); await pick('Sincronizar Conta C');
    const monitor = () => js("[...document.querySelectorAll('#monitor option')].map((o) => [o.value, o.disabled, o.selected].join()).join('|')");
    assert.equal(await monitor(), ',false,true|e,true,false|p,false,false|d,false,false');
    await js("(()=>{const s=document.querySelector('#monitor');s.value='d';s.dispatchEvent(new Event('change'))})()");
    await shot('6-sincronizar');
    await click('Sincronizar 2 perfis'); await fill({}); await formClosed();
    await until(() => js("!!document.querySelector('.notice.live')"), 'sincronização pela tela', 20000);
    await shot('7-sincronizando'); assert.equal(await monitor(), ',false,false|e,true,false|p,false,false|d,false,true');
    assert.equal(await js("window.hub.call('state').then((r) => r.state.sync.monitor)"), 'd'); await click('Um por perfil'); await shot('9-por-perfil');
    await click('Pausar'); await until(() => js("document.querySelector('.notice').textContent.startsWith('Pausada')"), 'pausa');
    await click('Encerrar'); await until(() => js("!!document.querySelector('[aria-label=\"Sincronizar Conta A\"]')"), 'encerrar');
    await until(() => js("window.hub.call('state').then((r) => Object.keys(r.state.running).length === 0)"), 'janelas fechadas pelo botão Encerrar');
    step('sincronização iniciada, pausada e encerrada pela interface');
    await nav('proxies'); await shot('4-proxies');
    await js("window.hub.call('setTheme','dark')"); await nav('profiles'); await sleep(300); await shot('5-escuro');
    assert.deepEqual(pageErrors, []);
    ws.close();
    app.kill('SIGTERM');
    await Promise.race([exited, sleep(12000).then(() => { throw new Error('o aplicativo não encerrou'); })]);
    const left = fs.readdirSync('/proc').filter((p) => /^\d+$/.test(p)).filter((p) => { try { return fs.readFileSync(`/proc/${p}/cmdline`, 'utf8').includes(`--user-data-dir=${data}`); } catch { return false; } });
    assert.deepEqual(left, []);
    step('ao sair, nenhum navegador ficou aberto');
  } catch (e) {
    console.error('FALHOU', e.message, '\n', err.split('\n').slice(-15).join('\n'));
    process.exitCode = 1;
    // Encerramento normal, para o aplicativo fechar também os navegadores do teste.
    app.kill('SIGTERM');
    await Promise.race([exited, sleep(12000).then(() => app.kill('SIGKILL'))]);
  }
  origin.close(); origin.closeAllConnections(); proxy.close(); proxy.closeAllConnections();
  if (process.exitCode) console.error(`Dados mantidos em ${work}`);
  else fs.rmSync(work, { recursive: true, force: true });
  process.exit();
})();
