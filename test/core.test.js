'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const { Store, parseProxyLine } = require('../src/main/store');
const { arrangeWindows, capacity, pickAreas } = require('../src/main/layout');
const { startBridge, checkProxy, rotateProxyIp } = require('../src/main/proxy');
const { buildArgs, preferencesFor, browserKind } = require('../src/main/launcher');
const { StartPageServer } = require('../src/main/start-page');
const {
  defaultFingerprint,
  randomizeFingerprint,
  generateUserAgent,
  buildUserAgentMetadata,
  parseCookies,
  mergeCookies,
  toCdpCookies,
  generateTotp,
  buildInjectionScript,
  parseQuickImport,
} = require('../src/main/fingerprint');

const vault = { encrypt: (v) => Buffer.from(v).toString('hex'), decrypt: (v) => Buffer.from(v, 'hex').toString() };
const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'perfilhub-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const listen = (t, server) => new Promise((r) => { server.listen(0, '127.0.0.1', () => { t.after(() => { server.close(); server.closeAllConnections?.(); }); r(server.address().port); }); });

test('perfis persistem e duplicar não copia dados de navegação', (t) => {
  const dir = tmp(t);
  const s = new Store(dir, vault);
  const p = s.saveProfile({ name: ' Loja ', startUrls: 'exemplo.com', timezone: 'America/Sao_Paulo' });
  fs.mkdirSync(s.profileDir(p.id));
  const c = s.duplicateProfile(p.id);
  assert.notEqual(c.id, p.id);
  assert.equal(c.number, 2);
  assert.equal(fs.existsSync(s.profileDir(c.id)), false);
  const again = new Store(dir, vault);
  assert.equal(again.data.profiles[0].name, 'Loja');
  assert.deepEqual(again.data.profiles[0].startUrls, ['https://exemplo.com/']);
});

test('dados inválidos são recusados', (t) => {
  const s = new Store(tmp(t), vault);
  assert.throws(() => s.saveProfile({ name: '' }), /Informe o nome/);
  assert.throws(() => s.saveProfile({ name: 'x', startUrls: 'file:///etc/passwd' }), /http/);
  assert.throws(() => s.saveProfile({ name: 'x', timezone: 'Marte/Base' }), /Fuso/);
  assert.throws(() => s.saveProfile({ name: 'x', language: '--no-sandbox' }), /Idioma/);
  assert.throws(() => s.profileDir('../../etc'), /inválido/);
});

test('arquivo de dados corrompido não é sobrescrito', (t) => {
  const dir = tmp(t);
  fs.writeFileSync(path.join(dir, 'dados.json'), '{quebrado');
  assert.throws(() => new Store(dir, vault));
  assert.equal(fs.readFileSync(path.join(dir, 'dados.json'), 'utf8'), '{quebrado');
});

test('exclusão definitiva exige lixeira e apaga só o perfil escolhido', async (t) => {
  const s = new Store(tmp(t), vault);
  const [a, b] = ['a', 'b'].map((name) => s.saveProfile({ name }));
  [a, b].forEach((p) => fs.mkdirSync(s.profileDir(p.id)));
  await assert.rejects(s.purge([a.id]), /lixeira/);
  s.trash([a.id]);
  await s.purge([a.id]);
  assert.equal(fs.existsSync(s.profileDir(a.id)), false);
  assert.equal(fs.existsSync(s.profileDir(b.id)), true);
});

test('proxy: senha não chega à interface, em uso não é excluído, importação é tudo ou nada', (t) => {
  const s = new Store(tmp(t), vault);
  s.importProxies('h.com:80:u:se:nha\nsocks5://a:b%40@h2.com:1080', 'http');
  const [x, y] = s.data.proxies;
  assert.equal(s.proxyConfig(x.id).password, 'se:nha');
  assert.equal(s.proxyConfig(y.id).password, 'b@');
  assert.equal(JSON.stringify(s.view()).includes(x.secret), false);
  assert.ok(!fs.readFileSync(s.file, 'utf8').includes('se:nha'));
  s.saveProxy({ ...x, password: undefined, name: 'novo' });
  assert.equal(s.proxyConfig(x.id).password, 'se:nha');
  s.saveProfile({ name: 'p', proxyId: x.id });
  assert.throws(() => s.deleteProxy(x.id), /em uso/);
  assert.throws(() => s.importProxies('ok.com:80\nruim', 'http'), /Linha 2/);
  assert.equal(s.data.proxies.length, 2);
  assert.equal(parseProxyLine('http://h.com').port, 80);
});

test('janelas nunca se sobrepõem nem saem dos monitores, com 1 a 3 monitores', () => {
  const one = [{ x: 0, y: 32, width: 1920, height: 1006 }];
  const two = [...one, { x: 1920, y: 0, width: 1280, height: 1024 }];
  const three = [...two, { x: -1366, y: 0, width: 1366, height: 768 }];
  for (const areas of [one, two, three]) {
    for (let n = 2; n <= 20; n++) {
      const { scale, cells } = arrangeWindows(n, areas);
      const px = cells.map((c) => ({ l: c.left * scale, t: c.top * scale, r: (c.left + c.width) * scale, b: (c.top + c.height) * scale }));
      assert.equal(cells.length, n);
      assert.ok(cells.every((c) => c.width === cells[0].width && c.height === cells[0].height && c.width >= 500));
      px.forEach((a, i) => {
        assert.ok(areas.some((m) => a.l >= m.x - 1 && a.t >= m.y - 1 && a.r <= m.x + m.width + 1 && a.b <= m.y + m.height + 1), `${n} fora`);
        px.slice(i + 1).forEach((b) => assert.ok(a.r <= b.l + 1.5 || b.r <= a.l + 1.5 || a.b <= b.t + 1.5 || b.b <= a.t + 1.5, `${n} sobrepõe`));
      });
    }
  }
  assert.equal(arrangeWindows(2, one).scale, 1);
  const used = arrangeWindows(2, two).cells;
  assert.ok(used[0].left < 1920 && used[1].left >= 1920);
});

test('monitor escolhido é usado só quando as janelas cabem bem nele', () => {
  const areas = ['a', 'b', 'c'].map((id, i) => ({ id, x: i * 1920, y: 0, width: 1920, height: 1040 }));
  const max = capacity(areas[1]);
  assert.equal(max, 6);
  for (let n = 2; n <= max; n++) {
    const picked = pickAreas(n, areas, 'b');
    assert.deepEqual(picked, [areas[1]]);
    const { scale, cells } = arrangeWindows(n, picked);
    assert.ok(cells.every((c) => c.left * scale >= 1919 && (c.left + c.width) * scale <= 3841));
  }
  assert.equal(pickAreas(max + 1, areas, 'b'), areas);
  assert.equal(pickAreas(2, areas, 'desligado'), areas);
  assert.equal(pickAreas(2, areas, ''), areas);
});

test('no Windows, restaurar abas usa a opção de abertura em vez da preferência protegida', () => {
  const p = { name: 'x', restoreTabs: true, startUrls: [] };
  assert.ok(buildArgs(p, { dir: 'd', windows: true }).includes('--restore-last-session'));
  assert.equal(preferencesFor(p, true).session, undefined);
  assert.ok(!buildArgs(p, { dir: 'd', windows: false }).includes('--restore-last-session'));
  assert.equal(preferencesFor(p, false).session.restore_on_startup, 1);
});

test('reconhece o tipo de navegador', () => {
  assert.equal(browserKind('/opt/google/chrome/chrome'), 'chrome');
  assert.equal(browserKind('/x/vendor/chrome-linux64/chrome'), 'testing');
  assert.equal(browserKind('/usr/bin/chromium'), 'other');
  assert.equal(browserKind(null), null);
});

test('argumentos e preferências do navegador', () => {
  const p = { name: 'x', startUrls: ['https://a.com/'], language: 'pt-BR', windowSize: '1280x800', proxyId: 'z' };
  const args = buildArgs(p, { dir: '/d', proxyPort: 99 });
  assert.ok(args.includes('--user-data-dir=/d') && args.includes('--proxy-server=http://127.0.0.1:99') && args.includes('--window-size=1280,800'));
  assert.ok(!args.includes('--no-sandbox'));
  assert.equal(preferencesFor(p).webrtc.ip_handling_policy, 'disable_non_proxied_udp');
});

// Proxies de teste mínimos, com autenticação obrigatória.
function httpProxy(seen) {
  const ok = `Basic ${Buffer.from('u:p').toString('base64')}`;
  const s = http.createServer((req, res) => {
    if (req.headers['proxy-authorization'] !== ok) { res.writeHead(407).end(); return; }
    seen.push(req.url);
    const u = new URL(req.url);
    req.pipe(http.request({ host: '127.0.0.1', port: u.port, path: u.pathname, method: req.method }, (r) => { res.writeHead(r.statusCode); r.pipe(res); }));
  });
  s.on('connect', (req, c) => {
    if (req.headers['proxy-authorization'] !== ok) { c.end('HTTP/1.1 407 X\r\n\r\n'); return; }
    seen.push(req.url);
    const up = net.connect(req.url.split(':')[1], '127.0.0.1', () => { c.write('HTTP/1.1 200 OK\r\n\r\n'); up.pipe(c); c.pipe(up); });
    up.on('error', () => c.destroy()); c.on('error', () => up.destroy());
  });
  return s;
}
function socksProxy(seen) {
  return net.createServer((c) => {
    let step = 0;
    c.on('error', () => {});
    c.on('data', function onData(d) {
      if (step === 0) { step = 1; c.write(Buffer.from([5, 2])); } else if (step === 1) {
        const n = d[1]; const good = d.subarray(2, 2 + n).toString() === 'u' && d.subarray(3 + n).toString() === 'p';
        step = 2; c.write(Buffer.from([1, good ? 0 : 1]));
      } else {
        c.removeListener('data', onData);
        const v4 = d[3] === 1;
        seen.push(v4 ? [...d.subarray(4, 8)].join('.') : d.subarray(5, 5 + d[4]).toString());
        const up = net.connect(d.readUInt16BE(d.length - 2), '127.0.0.1', () => { c.write(Buffer.from([5, 0, 0, 1, 0, 0, 0, 0, 0, 0])); up.pipe(c); c.pipe(up); });
        up.on('error', () => c.destroy());
      }
    });
  });
}
const get = (bridge, url) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port: bridge, path: url, agent: false }, (r) => { let b = ''; r.on('data', (d) => { b += d; }); r.on('end', () => resolve([r.statusCode, b])); }).on('error', reject);
});

for (const [type, make] of [['http', httpProxy], ['socks5', socksProxy]]) {
  test(`ponte ${type}: autentica, encaminha e não resolve nomes localmente`, async (t) => {
    const seen = [];
    const origin = await listen(t, http.createServer((q, r) => r.end('203.0.113.7')));
    const port = await listen(t, make(seen));
    const proxy = { type, host: '127.0.0.1', port, username: 'u', password: 'p' };
    const bridge = await startBridge(proxy);
    t.after(() => bridge.close());
    assert.deepEqual(await get(bridge.port, `http://nome.invalid:${origin}/x`), [200, '203.0.113.7']);
    assert.match(seen[0], /nome\.invalid/);
    const r = await checkProxy(proxy, { host: 'ip.invalid', port: origin, secure: false });
    assert.equal(r.ip, '203.0.113.7');
    await assert.rejects(checkProxy({ ...proxy, password: 'errada' }, { host: 'ip.invalid', port: origin, secure: false }), /usuário ou a senha/);
  });
}

test('proxy fora do ar resulta em erro, sem conexão direta', async (t) => {
  let direct = 0;
  const origin = await listen(t, http.createServer((q, r) => { direct++; r.end(); }));
  const errors = [];
  const bridge = await startBridge({ type: 'http', host: '127.0.0.1', port: 1, username: '', password: '' }, (e) => errors.push(e));
  t.after(() => bridge.close());
  assert.equal((await get(bridge.port, `http://127.0.0.1:${origin}/`))[0], 502);
  assert.equal(direct, 0);
  assert.equal(errors.length, 1);
});

test('fingerprint: geração, aleatorização, Client Hints e script injetável válido', () => {
  const fp = defaultFingerprint({ os: 'windows', osVersion: 'Windows 10', kernelVersion: '156' });
  assert.match(fp.userAgent, /Windows NT 10\.0.*Chrome\/156\./);
  assert.equal(fp.webrtc, 'udp_via_proxy');
  assert.equal(fp.timezoneMode, 'ip');
  assert.equal(fp.clientRects, 'noise');
  assert.match(fp.seeds.clientRects, /^[0-9A-F]{8}$/);

  const macUa = generateUserAgent({ os: 'macos', osVersion: 'macOS 15', kernelVersion: '136' });
  assert.match(macUa, /Macintosh.*Chrome\/136\./);
  const meta = buildUserAgentMetadata(macUa, 'macos', 'macOS 15');
  assert.equal(meta.platform, 'macOS');
  assert.equal(meta.mobile, false);

  const fp2 = randomizeFingerprint(fp);
  assert.notEqual(fp2.seeds.clientRects, fp.seeds.clientRects);

  const script = buildInjectionScript({
    languages: ['pt-BR', 'pt'],
    cpuCores: 8,
    deviceMemory: 8,
    doNotTrack: 'open',
    screen: { width: 1920, height: 1080 },
    mobile: false,
    canvas: 'noise',
    webglImage: 'noise',
    webglMetadata: 'custom',
    webglVendor: fp.webglVendor,
    webglRenderer: fp.webglRenderer,
    webgpu: 'based_on_webgl',
    audioContext: 'noise',
    clientRects: 'noise',
    mediaDevices: 'noise',
    mediaDevicesConfig: { microphones: 1, speakers: 1, cameras: 1 },
    speechVoices: 'noise',
    webrtc: 'disabled',
    fontsMode: 'custom',
    fonts: ['Arial', 'Segoe UI'],
    portScanProtection: true,
    portScanAllowList: '3000',
    seeds: fp.seeds,
  });
  // Garante sintaxe JavaScript válida do script de injeção CDP.
  assert.doesNotThrow(() => new Function(script));
});

test('cookies: JSON, Netscape, mesclagem sem duplicatas e conversão CDP', () => {
  const jsonA = JSON.stringify([
    { name: 'c_user', value: '10001', domain: '.facebook.com', path: '/', secure: true, httpOnly: false, sameSite: 'no_restriction' },
    { name: 'xs', value: 'old_token', domain: '.facebook.com', path: '/', secure: true, httpOnly: true },
  ]);
  const parsed = parseCookies(jsonA);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].sameSite, 'None');

  const netscape = '# Netscape HTTP Cookie File\n.facebook.com\tTRUE\t/\tTRUE\t1999999999\txs\tnew_token\n#HttpOnly_.outlook.com\tTRUE\t/\tTRUE\t0\tsid\tabc123';
  const merged = mergeCookies(jsonA, netscape);
  assert.equal(merged.length, 3);
  assert.equal(merged.find((c) => c.name === 'xs').value, 'new_token');
  assert.equal(merged.find((c) => c.name === 'sid').httpOnly, true);

  const cdp = toCdpCookies(merged);
  assert.equal(cdp[0].url, 'https://facebook.com/');
  assert.throws(() => parseCookies('{invalido'), /JSON inválido/);
});

test('2FA TOTP (RFC 6238) gera código correto e aceita espaços na chave', () => {
  // Vetor oficial RFC 6238 para SHA-1 com segredo ASCII "12345678901234567890" (Base32: GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ)
  const r = generateTotp('GEZD GNBV GY3T QOJQ GEZD GNBV GY3T QOJQ', 59 * 1000);
  assert.equal(r.code, '287082');
  assert.equal(r.remaining, 1);
  assert.equal(generateTotp('!!!'), null);
});

test('preenchimento inteligente (Criar com IA) extrai proxy, contas, 2FA, cookies e abas', () => {
  const sample = [
    'P1 JOÃO - Eliane Moreira',
    'socks5://user123:pass456@200.239.212.3:12324',
    'eliane569moreira@outlook.com.br|storm!8080|VDQ7 QBYO 3MDW 7SSD EBNU Q73K 7AAA BBBB',
    'https://business.facebook.com/latest/settings/ad_accounts',
    '[{"name":"c_user","value":"999","domain":".facebook.com"}]',
  ].join('\n');
  const out = parseQuickImport(sample);
  assert.equal(out.name, 'P1 JOÃO - Eliane Moreira');
  assert.equal(out.proxy.type, 'socks5');
  assert.equal(out.proxy.host, '200.239.212.3');
  assert.equal(out.proxy.port, 12324);
  assert.equal(out.proxy.username, 'user123');
  assert.equal(out.proxy.password, 'pass456');
  assert.equal(out.platforms.length, 1);
  assert.equal(out.platforms[0].username, 'eliane569moreira@outlook.com.br');
  assert.equal(out.platforms[0].password, 'storm!8080');
  assert.match(out.platforms[0].twoFactorKey, /^VDQ7/);
  assert.equal(out.startUrls[0], 'https://business.facebook.com/latest/settings/ad_accounts');
  assert.equal(parseCookies(out.cookies).length, 1);
});

test('store: perfil AdsPower completo cifra segredos, expõe edição e não copia cookies ao duplicar', (t) => {
  const dir = tmp(t);
  const s = new Store(dir, vault);
  const p = s.saveProfile({
    name: 'P1 JOÃO - Eliane Moreira',
    proxy: {
      mode: 'custom',
      type: 'socks5',
      checker: 'ip2location',
      host: '200.239.212.3',
      port: 12324,
      username: '14a7555f67c38',
      password: 'proxy_secret_pw',
      changeIpUrl: 'https://rotate.example.com/ip',
    },
    platforms: [
      { platform: 'facebook.com', username: 'eliane@outlook.com.br', password: 'fb_secret_password', twoFactorKey: 'GEZDGNBVGY3TQOJQ' },
      { platform: 'outlook.com', username: 'eliane@outlook.com.br', password: 'mail_secret_password', twoFactorKey: '' },
    ],
    cookies: JSON.stringify([{ name: 'xs', value: 'super_cookie_secret', domain: '.facebook.com' }]),
    startUrls: 'https://business.facebook.com/latest/settings',
    fingerprint: {
      os: 'windows',
      osVersion: 'Windows 10',
      kernelVersion: '156',
      webrtc: 'udp_via_proxy',
      timezoneMode: 'ip',
      locationMode: 'custom',
      locationPermission: 'ask',
      latitude: '-23.5505',
      longitude: '-46.6333',
      canvas: 'noise',
      webglMetadata: 'custom',
      webglVendor: 'Google Inc. (AMD)',
      webglRenderer: 'ANGLE (AMD, AMD Radeon(TM) Graphics)',
      webgpu: 'based_on_webgl',
      cpuMode: 'custom',
      cpuCores: 8,
      memoryMode: 'custom',
      deviceMemory: 16,
      doNotTrack: 'open',
      randomOnLaunch: true,
    },
    advanced: {
      extensionsMode: 'team',
      dataSyncMode: 'custom',
      dataSync: { clearCacheOnClose: true, cookies: true },
      browserConfigMode: 'custom',
      browserConfig: { restoreTabs: true, blockNotifications: true, muteAudio: true, extraArgs: '--force-dark-mode' },
    },
  });

  // Nenhum segredo pode aparecer em texto puro em dados.json nem em store.view()!
  const rawFile = fs.readFileSync(s.file, 'utf8');
  const viewStr = JSON.stringify(s.view());
  for (const secret of ['proxy_secret_pw', 'fb_secret_password', 'mail_secret_password', 'GEZDGNBVGY3TQOJQ', 'super_cookie_secret']) {
    assert.equal(rawFile.includes(secret), false, `dados.json vazou ${secret}`);
    assert.equal(viewStr.includes(secret), false, `view() vazou ${secret}`);
  }

  // profileForEdit descriptografa corretamente para edição.
  const editable = s.profileForEdit(p.id);
  assert.equal(editable.proxy.password, 'proxy_secret_pw');
  assert.equal(editable.platforms[0].password, 'fb_secret_password');
  assert.equal(editable.platforms[0].twoFactorKey, 'GEZDGNBVGY3TQOJQ');
  assert.equal(parseCookies(editable.cookies)[0].value, 'super_cookie_secret');
  assert.equal(s.profileProxyConfig(p.id).password, 'proxy_secret_pw');

  // Duplicar NÃO copia cookies.
  const dup = s.duplicateProfile(p.id);
  assert.equal(dup.cookiesCount, 0);
  assert.equal(s.profileCookies(dup.id).length, 0);
  assert.equal(dup.fingerprint.cpuCores, 8);

  // Argumento inseguro em extraArgs é rejeitado.
  assert.throws(() => s.saveProfile({
    name: 'bad',
    advanced: { browserConfigMode: 'custom', browserConfig: { extraArgs: '--no-sandbox' } },
  }), /controlado pelo PerfilHub/);

  // Preferências e argumentos avançados do navegador funcionam em buildArgs e preferencesFor.
  const prefs = preferencesFor(p, false);
  assert.equal(prefs.enable_do_not_track, true);
  assert.equal(prefs.profile.default_content_setting_values.notifications, 2);
  assert.equal(prefs.webrtc.ip_handling_policy, 'disable_non_proxied_udp');

  const args = buildArgs(p, {
    dir: '/d',
    runtime: {
      fp: p.fingerprint,
      browserConfig: p.advanced.browserConfig,
      displayLanguage: 'pt-BR',
      windowSize: '1920x1080',
    },
  });
  assert.ok(args.includes('--mute-audio'));
  assert.ok(args.includes('--force-dark-mode'));
  assert.ok(args.some((a) => a.startsWith('--user-agent=')));
});

test('rotação de IP via URL (Mudar o URL IP) chama o endpoint configurado', async (t) => {
  let called = 0;
  const port = await listen(t, http.createServer((_q, r) => { called++; r.end('IP rotated to 198.51.100.42'); }));
  const res = await rotateProxyIp(`http://127.0.0.1:${port}/rotate`);
  assert.equal(called, 1);
  assert.equal(res.status, 200);
  assert.match(res.body, /198\.51\.100\.42/);
  await assert.rejects(rotateProxyIp('file:///etc/passwd'), /http/);
});

test('store salva e limpa lastTabs (sem copiar ao duplicar) e ativa restauração/página inicial por padrão', (t) => {
  const dir = tmp(t);
  const s = new Store(dir, vault);
  assert.equal(s.data.settings.globalBrowserConfig.restoreTabs, true);
  assert.equal(s.data.settings.globalBrowserConfig.showStartPage, true);
  const p = s.saveProfile({ name: 'Abas', startUrls: 'https://inicial.example/' });
  assert.equal(p.restoreTabs, true);
  s.saveLastTabs(p.id, ['https://aba1.example/a', 'chrome://settings', 'https://aba2.example/b']);
  assert.deepEqual(s.profile(p.id).lastTabs, ['https://aba1.example/a', 'https://aba2.example/b']);
  const dup = s.duplicateProfile(p.id);
  assert.deepEqual(dup.lastTabs, []);
});

test('StartPageServer serve HTML da página inicial, 2FA ao vivo e bloqueia tokens inválidos', async (t) => {
  const dir = tmp(t);
  const s = new Store(dir, vault);
  const g = s.saveGroup({ name: 'Perfil ATIVO' });
  const p = s.saveProfile({
    name: 'P BACKUP - CAMILA | ON',
    groupId: g.id,
    platforms: [{ platform: 'facebook.com', username: 'camila@outlook.com.br', password: 'pw', twoFactorKey: 'GEZD GNBV GY3T QOJQ GEZD GNBV GY3T QOJQ' }],
    fingerprint: { os: 'windows', osVersion: 'Windows 10', kernelVersion: '149', languages: ['pt-BR', 'pt', 'en-US'] },
  });
  const srv = new StartPageServer(s);
  t.after(() => srv.close());
  const { token, url } = await srv.register({
    profileId: p.id,
    plan: { fp: p.fingerprint, languages: ['pt-BR', 'pt', 'en-US'], timezone: 'America/Maceio', windowSize: '1920x1080' },
    proxyConfig: { type: 'socks5', host: '200.1.2.3', port: 12324, checker: 'ip2location' },
    geo: { ok: true, ip: '200.1.2.3', country: 'Brazil', region: 'Alagoas', city: 'Jundia', zipCode: '57968-000', timezone: 'America/Maceio' },
  });
  assert.equal(srv.isStartPageUrl(url), true);
  assert.equal(srv.isStartPageUrl('https://facebook.com/'), false);

  const htmlRes = await fetch(url);
  assert.equal(htmlRes.status, 200);
  const html = await htmlRes.text();
  assert.match(html, /P BACKUP - CAMILA \| ON/);
  assert.match(html, /Perfil ATIVO/);
  assert.match(html, /camila@outlook\.com\.br/);
  assert.match(html, /57968-000/);
  assert.match(html, /America\/Maceio/);
  // Segredo 2FA bruto nunca aparece no HTML!
  assert.equal(html.includes('GEZD'), false);

  const totpRes = await fetch(`${url}/api/totp`);
  assert.equal(totpRes.status, 200);
  const totpData = await totpRes.json();
  assert.match(totpData.codes[0].code, /^\d{6}$/);

  const badRes = await fetch(url.replace(token, '0'.repeat(48)));
  assert.equal(badRes.status, 404);
});
