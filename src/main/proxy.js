'use strict';
// Ponte local entre o navegador e o proxy do perfil. O Chromium não aceita usuário e senha
// na linha de comando, então a autenticação acontece aqui, fora do navegador.
// Se o proxy falhar, a conexão falha: nunca há saída direta pela rede do usuário.
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const tls = require('node:tls');

const TIMEOUT = 20000;

const basicAuth = (p) => (p.username ? `Basic ${Buffer.from(`${p.username}:${p.password}`).toString('base64')}` : null);

function dial(proxy, signalTimeout) {
  return new Promise((resolve, reject) => {
    const secure = proxy.type === 'https';
    const options = { host: proxy.host, port: proxy.port };
    if (secure && !net.isIP(proxy.host)) options.servername = proxy.host;
    const socket = secure ? tls.connect(options) : net.connect(options);
    const fail = (e) => { socket.destroy(); reject(e); };
    socket.setTimeout(signalTimeout, () => fail(new Error('Tempo esgotado ao conectar ao proxy')));
    socket.once('error', fail);
    socket.once(secure ? 'secureConnect' : 'connect', () => {
      socket.removeListener('error', fail);
      resolve(socket);
    });
  });
}

// Lê do socket até "parse" devolver { size, value }; o que sobrar volta para o socket.
function readUntil(socket, parse) {
  return new Promise((resolve, reject) => {
    let buffer = Buffer.alloc(0);
    const cleanup = () => {
      socket.removeListener('data', onData);
      socket.removeListener('error', onError);
      socket.removeListener('close', onClose);
    };
    const onError = (e) => { cleanup(); reject(e); };
    const onClose = () => { cleanup(); reject(new Error('O proxy encerrou a conexão')); };
    const onData = (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      let result;
      try {
        result = parse(buffer);
        if (!result && buffer.length > 65536) throw new Error('Resposta inválida do proxy');
      } catch (e) {
        cleanup();
        socket.destroy();
        reject(e);
        return;
      }
      if (!result) return;
      cleanup();
      socket.pause();
      if (buffer.length > result.size) socket.unshift(buffer.subarray(result.size));
      resolve(result.value);
    };
    socket.on('data', onData);
    socket.once('error', onError);
    socket.once('close', onClose);
    socket.resume();
  });
}

async function httpTunnel(socket, proxy, host, port) {
  const target = net.isIPv6(host) ? `[${host}]:${port}` : `${host}:${port}`;
  const auth = basicAuth(proxy);
  socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n${auth ? `Proxy-Authorization: ${auth}\r\n` : ''}\r\n`);
  const status = await readUntil(socket, (b) => {
    const end = b.indexOf('\r\n\r\n');
    return end < 0 ? null : { size: end + 4, value: Number(b.subarray(0, end).toString('latin1').split(' ')[1]) };
  });
  if (status === 407) throw new Error('O proxy recusou o usuário ou a senha');
  if (status !== 200) throw new Error(`O proxy respondeu com o código ${status}`);
}

async function socksTunnel(socket, proxy, host, port) {
  socket.write(proxy.username ? Buffer.from([5, 2, 0, 2]) : Buffer.from([5, 1, 0]));
  const method = await readUntil(socket, (b) => (b.length < 2 ? null : { size: 2, value: b[0] === 5 ? b[1] : 255 }));
  if (method === 2 && proxy.username) {
    const user = Buffer.from(proxy.username);
    const pass = Buffer.from(proxy.password);
    if (user.length > 255 || pass.length > 255) throw new Error('Usuário ou senha longos demais para SOCKS5');
    socket.write(Buffer.concat([Buffer.from([1, user.length]), user, Buffer.from([pass.length]), pass]));
    const ok = await readUntil(socket, (b) => (b.length < 2 ? null : { size: 2, value: b[1] === 0 }));
    if (!ok) throw new Error('O proxy recusou o usuário ou a senha');
  } else if (method !== 0) {
    throw new Error('O proxy SOCKS5 não aceitou o método de autenticação');
  }
  // O nome vai sem resolver: o DNS é feito pelo proxy, sem vazar consultas locais.
  const name = Buffer.from(host);
  if (name.length > 255) throw new Error('Endereço longo demais');
  const address = net.isIPv4(host)
    ? Buffer.from([1, ...host.split('.').map(Number)])
    : Buffer.concat([Buffer.from([3, name.length]), name]);
  socket.write(Buffer.concat([Buffer.from([5, 1, 0]), address, Buffer.from([port >> 8, port & 255])]));
  const code = await readUntil(socket, (b) => {
    if (b.length < 5) return null;
    const size = { 1: 10, 3: 7 + b[4], 4: 22 }[b[3]];
    if (!size) throw new Error('Resposta inválida do proxy');
    return b.length < size ? null : { size, value: b[1] };
  });
  if (code !== 0) throw new Error(`O proxy SOCKS5 não conectou ao destino (código ${code})`);
}

async function connectVia(proxy, host, port, timeout = TIMEOUT) {
  const socket = await dial(proxy, timeout);
  try {
    await (proxy.type === 'socks5' ? socksTunnel : httpTunnel)(socket, proxy, host, port);
  } catch (e) {
    socket.destroy();
    throw e;
  }
  socket.setTimeout(0);
  return socket;
}

function splitHostPort(value, fallback) {
  const m = /^(?:\[([^\]]+)\]|([^:]+))(?::(\d+))?$/.exec(value || '');
  return m ? { host: m[1] || m[2], port: Number(m[3] || fallback) } : null;
}

async function startBridge(proxy, onError = () => {}) {
  const sockets = new Set();
  const server = http.createServer(async (req, res) => {
    const fail = (e) => {
      onError(e);
      if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Falha na conexao com o proxy');
    };
    let url;
    try {
      url = new URL(req.url);
      if (url.protocol !== 'http:') throw new Error();
    } catch {
      res.writeHead(400).end();
      return;
    }
    const headers = { ...req.headers };
    delete headers['proxy-connection'];
    delete headers['proxy-authorization'];
    try {
      let upstream;
      if (proxy.type === 'socks5') {
        const socket = await connectVia(proxy, url.hostname.replace(/^\[|\]$/g, ''), Number(url.port || 80));
        upstream = http.request({ method: req.method, path: url.pathname + url.search, headers, createConnection: () => socket });
      } else {
        const auth = basicAuth(proxy);
        if (auth) headers['proxy-authorization'] = auth;
        upstream = (proxy.type === 'https' ? https : http).request({
          host: proxy.host, port: proxy.port, method: req.method, path: req.url, headers, agent: false,
        });
      }
      // O túnel é entregue pausado; o cliente HTTP do Node não o retoma sozinho.
      upstream.on('socket', (x) => x.resume());
      upstream.on('error', fail);
      upstream.on('response', (r) => {
        if (r.statusCode === 407) {
          r.resume();
          fail(new Error('O proxy recusou o usuário ou a senha'));
          return;
        }
        res.writeHead(r.statusCode, r.rawHeaders);
        r.pipe(res);
      });
      res.on('close', () => upstream.destroy());
      req.pipe(upstream);
    } catch (e) {
      fail(e);
    }
  });

  server.on('connect', async (req, client, head) => {
    client.on('error', () => client.destroy());
    const target = splitHostPort(req.url, 443);
    if (!target) {
      client.end('HTTP/1.1 400 Bad Request\r\n\r\n');
      return;
    }
    try {
      const upstream = await connectVia(proxy, target.host, target.port);
      if (client.destroyed) {
        upstream.destroy();
        return;
      }
      sockets.add(upstream);
      upstream.on('error', () => client.destroy());
      upstream.on('close', () => { sockets.delete(upstream); client.destroy(); });
      client.on('close', () => upstream.destroy());
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head.length) upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    } catch (e) {
      onError(e);
      client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
    }
  });
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  server.on('clientError', (_e, s) => s.destroy());

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    port: server.address().port,
    close() {
      server.close();
      sockets.forEach((s) => s.destroy());
    },
  };
}

const IP_CHECKERS = [
  { id: 'ip2location', label: 'IP2Location' },
  { id: 'ipapi', label: 'IP-API' },
  { id: 'ipinfo', label: 'IPinfo' },
  { id: 'ipify', label: 'IPify (somente IP)' },
];

// Faz uma requisição HTTP(S) GET opcionalmente através do proxy (ou direto quando proxy == null).
async function fetchVia(proxy, { host, port, path = '/', secure = true, timeout = 12000 }) {
  let raw = null;
  let socket = null;
  if (proxy) {
    raw = await connectVia(proxy, host, port, timeout);
    socket = secure ? tls.connect({ socket: raw, servername: host }) : raw;
  }
  try {
    return await new Promise((resolve, reject) => {
      const mod = !proxy && secure ? https : http;
      const opts = {
        host,
        port,
        path,
        headers: { Host: host, 'User-Agent': 'PerfilHub/1.0', Accept: 'application/json,text/plain,*/*' },
        ...(socket ? { createConnection: () => socket } : { agent: false }),
      };
      const req = mod.get(opts, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (d) => { if (body.length < 16384) body += d; });
        res.on('end', () => resolve({ status: res.statusCode, body }));
      });
      req.setTimeout(timeout, () => req.destroy(new Error('Tempo esgotado no teste')));
      req.on('socket', (x) => { if (socket) x.resume(); });
      req.on('error', reject);
      if (socket) socket.on('error', reject);
    });
  } finally {
    raw?.destroy();
  }
}

function validTimezone(tz) {
  if (!tz || typeof tz !== 'string') return '';
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return tz;
  } catch {
    return '';
  }
}

const PROVIDERS = {
  ip2location: {
    host: 'api.ip2location.io', port: 443, path: '/', secure: true,
    parse(body) {
      const d = JSON.parse(body);
      if (!net.isIP(d.ip || '')) throw new Error('Resposta inválida do IP2Location');
      return {
        ip: d.ip,
        country: d.country_name || '',
        countryCode: d.country_code || '',
        region: d.region_name || '',
        city: d.city_name || '',
        zipCode: d.zip_code || '',
        timezone: validTimezone(d.time_zone),
        latitude: Number.isFinite(Number(d.latitude)) ? Number(d.latitude) : null,
        longitude: Number.isFinite(Number(d.longitude)) ? Number(d.longitude) : null,
        isp: d.as || '',
      };
    },
  },
  ipapi: {
    host: 'ipwho.is', port: 443, path: '/', secure: true,
    parse(body) {
      const d = JSON.parse(body);
      if (d.success === false || !net.isIP(d.ip || '')) throw new Error(d.message || 'Resposta inválida do IP-API');
      return {
        ip: d.ip,
        country: d.country || '',
        countryCode: d.country_code || '',
        region: d.region || '',
        city: d.city || '',
        zipCode: d.postal || '',
        timezone: validTimezone(d.timezone?.id),
        latitude: Number.isFinite(Number(d.latitude)) ? Number(d.latitude) : null,
        longitude: Number.isFinite(Number(d.longitude)) ? Number(d.longitude) : null,
        isp: d.connection?.isp || '',
      };
    },
  },
  ipinfo: {
    host: 'ipinfo.io', port: 443, path: '/json', secure: true,
    parse(body) {
      const d = JSON.parse(body);
      if (!net.isIP(d.ip || '')) throw new Error('Resposta inválida do IPinfo');
      const [lat, lon] = String(d.loc || '').split(',').map(Number);
      return {
        ip: d.ip,
        country: d.country || '',
        countryCode: d.country || '',
        region: d.region || '',
        city: d.city || '',
        zipCode: d.postal || '',
        timezone: validTimezone(d.timezone),
        latitude: Number.isFinite(lat) ? lat : null,
        longitude: Number.isFinite(lon) ? lon : null,
        isp: d.org || '',
      };
    },
  },
  ipify: {
    host: 'api.ipify.org', port: 443, path: '/', secure: true,
    parse(body) {
      const ip = body.trim();
      if (!net.isIP(ip)) throw new Error('Resposta inesperada do teste de IP');
      return { ip, country: '', countryCode: '', region: '', city: '', zipCode: '', timezone: '', latitude: null, longitude: null, isp: '' };
    },
  },
};

// Consulta o IP de saída (e geolocalização) através do proxy.
// Mantém compatibilidade total com chamadas antigas ({ host, port, secure }).
async function checkProxy(proxy, { host, port, secure, checker = 'ip2location' } = {}) {
  const started = Date.now();
  // Chamada customizada (ex.: testes unitários com servidor local).
  if (host) {
    const res = await fetchVia(proxy, { host, port: port ?? 443, path: '/', secure: secure ?? true });
    const ip = res.body.trim();
    if (!net.isIP(ip)) throw new Error('Resposta inesperada do teste de IP');
    return { ip, ms: Date.now() - started };
  }
  const chosen = PROVIDERS[checker] ? checker : 'ip2location';
  const order = chosen === 'ipify'
    ? ['ipify']
    : [chosen, ...['ipapi', 'ipinfo', 'ip2location', 'ipify'].filter((x) => x !== chosen)];
  let lastError;
  for (const id of order) {
    try {
      const p = PROVIDERS[id];
      const res = await fetchVia(proxy, p);
      if (res.status && res.status >= 400) throw new Error(`Verificador ${id} respondeu ${res.status}`);
      const geo = p.parse(res.body);
      // IP2Location gratuito devolve offset (-03:00) em vez de IANA; se faltar fuso IANA, tenta complementar rápido.
      if ((!geo.timezone || !geo.zipCode) && id === 'ip2location') {
        try {
          const extra = PROVIDERS.ipapi.parse((await fetchVia(proxy, PROVIDERS.ipapi)).body);
          if (!geo.timezone && extra.timezone) geo.timezone = extra.timezone;
          if (!geo.zipCode && extra.zipCode) geo.zipCode = extra.zipCode;
          if (!geo.countryCode && extra.countryCode) geo.countryCode = extra.countryCode;
        } catch { /* mantém dados do IP2Location */ }
      }
      return { ...geo, checker: id, ms: Date.now() - started };
    } catch (e) {
      lastError = e;
      // Erros de autenticação ou conexão ao próprio proxy não devem tentar outros provedores.
      if (/recusou|SOCKS5|conectar ao proxy|Tempo esgotado ao conectar|ECONNREFUSED|ENOTFOUND/i.test(e.message)) throw e;
    }
  }
  throw lastError || new Error('Não foi possível verificar o proxy');
}

// Chama a URL de rotação de IP (Mudar o URL IP) de proxies móveis/rotativos.
async function rotateProxyIp(changeIpUrl) {
  let url;
  try {
    url = new URL(String(changeIpUrl || '').trim());
  } catch {
    throw new Error('URL de troca de IP inválida.');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('A URL de troca de IP deve começar com http:// ou https://.');
  const secure = url.protocol === 'https:';
  const port = Number(url.port || (secure ? 443 : 80));
  const res = await fetchVia(null, { host: url.hostname, port, path: url.pathname + url.search, secure, timeout: 15000 });
  if (res.status >= 400) throw new Error(`A URL de troca de IP respondeu com código ${res.status}.`);
  return { status: res.status, body: res.body.trim().slice(0, 300) };
}

module.exports = { startBridge, checkProxy, connectVia, rotateProxyIp, IP_CHECKERS };
