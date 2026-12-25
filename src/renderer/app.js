'use strict';
const $ = (id) => document.getElementById(id);
const ICONS = {
  logo: 'M4 7a3 3 0 0 1 3-3h7a3 3 0 0 1 3 3M7 10a3 3 0 0 1 3-3h7a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-7a3 3 0 0 1-3-3zM7 12h13',
  profiles: 'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 9h18M7 6.5h.01M10 6.5h.01',
  groups: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  proxies: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c3 3 3.5 6 3.5 9S15 18 12 21c-3-3-3.5-6-3.5-9S9 6 12 3',
  extensions: 'M10 4.5a2 2 0 0 1 4 0V6h4v4h1.5a2 2 0 0 1 0 4H18v5H6v-5H4.500a2 2 0 0 1 0-4H6V6h4z',
  sync: 'M4 5h9v7H4zM11 15h9v5h-9zM17 5h3v6M20 11l-2-2M20 11l2-2M7 19H4v-3',
  pause: 'M8 6v12M16 6v12',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  log: 'M5 6h14M5 12h14M5 18h9',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l4 4',
  play: 'M8 5l11 7-11 7z',
  stop: 'M7 7h10v10H7z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  close: 'M6 6l12 12M18 6L6 18',
  edit: 'M4 20h4L19 9l-4-4L4 16z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  broom: 'M14 4l-3 8M6 12h11l2 8H4z',
  restore: 'M4 5v5h5M4.500 10a8 8 0 1 1-.5 4',
  key: 'M15 7a4 4 0 1 0-3.5 5.9L4 20.4V22h3v-2h2v-2h2l1.6-1.6A4 4 0 0 0 15 7Z',
  cookie: 'M12 3a9 9 0 1 0 9 9 3 3 0 0 1-3-3 3 3 0 0 1-3-3 3 3 0 0 1-3-3ZM9 10h.01M10 15h.01M15 14h.01',
  refresh: 'M21 12a9 9 0 1 1-2.64-6.36L21 8M21 3v5h-5',
};
const NAV = [['profiles', 'Perfis'], ['sync', 'Sincronizar'], ['groups', 'Grupos'], ['proxies', 'Proxies'], ['extensions', 'Extensões'], ['trash', 'Lixeira'], ['log', 'Atividade'], ['settings', 'Configurações']];
const COLORS = [['#3b6ef5', 'Azul'], ['#0f9f8f', 'Turquesa'], ['#d9772b', 'Laranja'], ['#c2417c', 'Rosa'], ['#7a5af0', 'Violeta'], ['#5b8c2a', 'Verde'], ['#c43d3d', 'Vermelho'], ['#64748b', 'Cinza']];
const LANGS = [['', 'Do sistema'], ['pt-BR', 'Português (Brasil)'], ['en-US', 'Inglês (EUA)'], ['es-ES', 'Espanhol'], ['fr-FR', 'Francês'], ['de-DE', 'Alemão'], ['it-IT', 'Italiano']];

let S;
let page = 'profiles';
const filter = { text: '', group: '', status: '' };
const selected = new Set();
const checking = new Set();
const syncPick = { ids: new Set(), master: null, group: '', options: { mouse: true, keyboard: true, navigation: true, passwords: false }, color: '#38a3f5', monitor: '' };
const typing = { mode: 'same', same: '', each: {}, min: '1000', max: '9999' };
const MASTER_COLORS = [['#38a3f5', 'Azul-claro'], ['#22a06b', 'Verde'], ['#e5484d', 'Vermelho'], ['#f08c1a', 'Laranja'], ['#8e5cf0', 'Violeta']];

// Todo conteúdo do usuário entra como texto, nunca como HTML.
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (['value', 'checked', 'indeterminate'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', ICONS[name]);
  svg.append(p);
  return svg;
}
const btn = (label, onclick, { ico, cls = '', ...rest } = {}) => h('button', { type: 'button', class: `btn ${cls}`, onclick, ...rest }, ico && icon(ico), label);
const iconBtn = (name, label, onclick) => h('button', { type: 'button', class: 'icon-btn', title: label, 'aria-label': label, onclick }, icon(name));
const options = (list, current) => list.map(([v, t]) => { const o = h('option', { value: v }, t); o.selected = v === (current || ''); return o; });
const when = (ts) => (ts ? new Date(ts).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Nunca');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function toast(message, bad = false) {
  const box = $('toasts');
  const el = h('div', { class: `toast ${bad ? 'bad' : ''}` }, message);
  // Mostra só o aviso mais recente de sucesso; erros ficam até expirar.
  if (!bad) box.querySelectorAll('.toast:not(.bad)').forEach((t) => t.remove());
  box.append(el);
  if (box.showPopover) {
    try {
      if (box.matches(':popover-open')) box.hidePopover();
      box.showPopover();
    } catch { /* fallback sem popover */ }
  }
  setTimeout(() => {
    el.remove();
    if (!box.childElementCount && box.hidePopover) {
      try { if (box.matches(':popover-open')) box.hidePopover(); } catch {}
    }
  }, bad ? 8000 : 3000);
}

async function call(method, arg, { success, quiet } = {}) {
  const r = await window.hub.call(method, arg);
  if (r.state) { S = r.state; render(); }
  if (r.error && !quiet) toast(r.error, true);
  if (!r.error && success) toast(success);
  return r.error || null;
}

/* ---------- Menus e janelas ---------- */
function openMenu(event, items) {
  const menu = $('menu');
  const anchor = event.currentTarget;
  menu.replaceChildren(...items.map(([label, ico, action, opts = {}]) => h('button', {
    type: 'button', role: 'menuitem', class: opts.danger ? 'danger' : '', disabled: opts.disabled,
    onclick: () => { menu.hidden = true; action(); },
  }, icon(ico), label)));
  menu.hidden = false;
  const a = anchor.getBoundingClientRect();
  const m = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, a.right - m.width)}px`;
  menu.style.top = `${a.bottom + m.height + 8 > innerHeight ? a.top - m.height - 4 : a.bottom + 4}px`;
  menu.querySelector('button:not(:disabled)')?.focus();
  event.stopPropagation();
}
document.addEventListener('click', () => { $('menu').hidden = true; });
document.addEventListener('keydown', (e) => {
  const menu = $('menu');
  if (menu.hidden) return;
  if (e.key === 'Escape') menu.hidden = true;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const list = [...menu.querySelectorAll('button:not(:disabled)')];
    const next = list.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
    list[(next + list.length) % list.length].focus();
  }
});

// Só fecha quando a operação dá certo, para não perder o que foi digitado.
function openForm(dialog, { title, body, submit, action, danger }) {
  const error = h('p', { class: 'form-error', role: 'alert' });
  const send = h('button', { class: `btn primary ${danger ? 'danger' : ''}` }, action);
  const form = h('form', {
    novalidate: true,
    onsubmit: async (e) => {
      e.preventDefault();
      send.disabled = true;
      error.textContent = '';
      const message = await submit(new FormData(form));
      send.disabled = false;
      if (message) { error.textContent = message; error.scrollIntoView({ block: 'nearest' }); } else dialog.close();
    },
  },
  h('div', { class: 'dlg-head' }, h('h2', {}, title), iconBtn('close', 'Fechar', () => dialog.close())),
  h('div', { class: 'dlg-body' }, body, error),
  h('div', { class: 'dlg-foot' }, btn('Cancelar', () => dialog.close()), send));
  dialog.replaceChildren(form);
  dialog.showModal();
  (form.querySelector('[data-focus]') || send).focus();
}
const field = (label, control, hint) => h('label', { class: 'field' }, h('span', {}, label), control, hint && h('span', { class: 'muted small', style: 'font-weight:400' }, hint));
const confirmBox = (title, message, action, run, danger = true) => openForm($('modal'), { title, body: h('p', {}, message), action, danger, submit: run });

/* ---------- Fusos horários ---------- */
const BRAZIL = [['America/Sao_Paulo', 'Brasília, São Paulo, Rio de Janeiro'], ['America/Bahia', 'Salvador'], ['America/Fortaleza', 'Fortaleza'], ['America/Recife', 'Recife'], ['America/Belem', 'Belém'],
  ['America/Manaus', 'Manaus'], ['America/Cuiaba', 'Cuiabá'], ['America/Campo_Grande', 'Campo Grande'], ['America/Porto_Velho', 'Porto Velho'], ['America/Boa_Vista', 'Boa Vista'], ['America/Rio_Branco', 'Rio Branco'], ['America/Noronha', 'Fernando de Noronha']];
const REGIONS = { America: 'Américas', Europe: 'Europa', Asia: 'Ásia', Africa: 'África', Australia: 'Austrália', Pacific: 'Pacífico', Atlantic: 'Atlântico', Indian: 'Índico', Antarctica: 'Antártida', Arctic: 'Ártico' };
let zoneGroups;
function zoneOptions(current) {
  if (!zoneGroups) {
    const offset = (zone) => new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts().find((x) => x.type === 'timeZoneName').value.replace('GMT', 'UTC');
    const known = new Set(BRAZIL.map(([z]) => z));
    zoneGroups = new Map([['Brasil', BRAZIL.map(([z, label]) => [z, `${label} (${offset(z)})`])], ...Object.values(REGIONS).map((r) => [r, []])]);
    Intl.supportedValuesOf('timeZone').forEach((zone) => {
      const [region, ...city] = zone.split('/');
      if (!known.has(zone) && REGIONS[region]) zoneGroups.get(REGIONS[region]).push([zone, `${city.reverse().join(', ').replaceAll('_', ' ')} (${offset(zone)})`]);
    });
    zoneGroups.forEach((list, name) => { if (name !== 'Brasil') list.sort((a, b) => a[1].localeCompare(b[1], 'pt-BR')); });
  }
  const listed = !current || [...zoneGroups.values()].some((list) => list.some(([z]) => z === current));
  return [...options([['', 'Do sistema'], ['UTC', 'UTC'], ...(listed || current === 'UTC' ? [] : [[current, current]])], current),
    ...[...zoneGroups].map(([name, list]) => h('optgroup', { label: name }, options(list, current)))];
}

/* ---------- Perfis ---------- */
window.__perfilhubState = () => S;
window.__perfilhubGoSettingsDefaults = () => {
  go('settings');
  requestAnimationFrame(() => document.getElementById('pref-defaults')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
};

function editProfile(p = {}) {
  if (typeof window.openAdsPowerProfileEditor === 'function') {
    window.openAdsPowerProfileEditor(p);
    return;
  }
  toast('Editor de perfil indisponível', true);
}

function statusTag(id) {
  const state = S.running[id]?.state;
  return h('span', { class: `tag ${{ running: 'ok', starting: 'warn', stopping: 'warn' }[state] || ''}` },
    { running: 'Aberto', starting: 'Abrindo', stopping: 'Fechando' }[state] || 'Fechado');
}

function visibleProfiles() {
  const q = filter.text.toLowerCase();
  return S.profiles.filter((p) => !p.deletedAt
    && (!q || `${p.number} ${p.name} ${p.notes} ${(p.platforms || []).map((a) => `${a.platform} ${a.username}`).join(' ')} ${p.proxy?.host || ''}`.toLowerCase().includes(q))
    && (!filter.group || (filter.group === 'none' ? !p.groupId : p.groupId === filter.group))
    && (!filter.status || (filter.status === 'open') === Boolean(S.running[p.id]))).sort((a, b) => b.number - a.number);
}

const proxyLabel = (p) => {
  if (p.proxy?.mode === 'custom' || p.proxy?.mode === 'rotating') {
    if (!p.proxy.host) return h('span', { class: 'muted' }, 'Sem proxy');
    const c = p.proxy.check;
    const sub = [
      p.proxy.type.toUpperCase(),
      p.proxy.mode === 'rotating' ? 'Rotativo' : '',
      c?.ok ? (c.countryCode ? `${c.ip} (${c.countryCode})` : c.ip) : '',
    ].filter(Boolean).join(' · ');
    return h('div', {}, h('div', { class: 'clip num' }, `${p.proxy.host}:${p.proxy.port}`), h('div', { class: 'muted small clip' }, sub));
  }
  const x = S.proxies.find((y) => y.id === p.proxyId);
  if (!x) return h('span', { class: 'muted' }, 'Sem proxy');
  const geo = x.check?.ok ? (x.check.countryCode ? ` · ${x.check.ip} (${x.check.countryCode})` : ` · ${x.check.ip}`) : '';
  return h('div', {}, h('div', { class: 'clip' }, x.name), h('div', { class: 'muted small clip' }, x.type.toUpperCase(), geo));
};
const identity = (p) => {
  const plats = (p.platforms || []).slice(0, 3).map((a) => h('span', { class: 'mini-badge', title: a.username || a.platform }, a.platform === 'custom' ? 'Conta' : a.platform.replace(/\.com(\.br)?$/, '')));
  if (p.cookiesCount > 0) plats.push(h('span', { class: 'mini-badge cookie', title: plural(p.cookiesCount, 'cookie', 'cookies') }, plural(p.cookiesCount, 'cookie', 'cookies')));
  return h('div', { class: 'identity' },
    h('span', { class: 'badge-no', style: `background:${p.color}` }, String(p.number)),
    h('div', {},
      h('div', { class: 'clip', style: 'font-weight:550', title: p.name }, p.name),
      plats.length > 0 && h('div', { class: 'mini-badges' }, plats),
      p.notes && h('div', { class: 'muted small clip', title: p.notes }, p.notes)));
};

const askTrash = (ids) => confirmBox('Mover para a lixeira?', `${plural(ids.length, 'perfil será movido', 'perfis serão movidos')} para a lixeira. Os dados ficam guardados e você pode restaurar depois.`, 'Mover para a lixeira', async () => {
  const e = await call('trash', ids, { quiet: true });
  if (!e) { selected.clear(); render(); }
  return e;
});

function profileRow(p) {
  const run = S.running[p.id]?.state;
  const toggle = run
    ? btn('Fechar', () => call('stop', [p.id]), { ico: 'stop', cls: 'slim open', disabled: run !== 'running' })
    : btn('Abrir', () => call('start', [p.id]), { ico: 'play', cls: 'slim open' });
  const twoFaAccounts = (p.platforms || []).filter((a) => a.hasTwoFactor);
  const rotateUrl = p.proxy?.mode === 'saved'
    ? (S.proxies.find((x) => x.id === p.proxyId)?.changeIpUrl || '')
    : (p.proxy?.changeIpUrl || '');
  const menuItems = [
    ['Editar', 'edit', () => editProfile(p), { disabled: Boolean(run) }],
    ...twoFaAccounts.map((a) => [
      `Copiar 2FA (${a.platform})`,
      'key',
      async () => {
        const r = await window.hub.call('getTotp', { profileId: p.id, accountId: a.id });
        if (r.error) { toast(r.error, true); return; }
        await window.hub.call('copyText', r.result.code);
        toast(`Código 2FA ${r.result.code} copiado (${r.result.remaining}s restantes)`);
      },
    ]),
    ['Exportar cookies', 'cookie', async () => {
      const r = await window.hub.call('exportProfileCookies', p.id);
      if (r.error) { toast(r.error, true); return; }
      if (!r.result.count) { toast('Nenhum cookie encontrado neste perfil.', true); return; }
      await window.hub.call('copyText', r.result.json);
      toast(`${r.result.count} cookie(s) copiado(s) para a área de transferência`);
    }],
    ...(rotateUrl ? [['Rotacionar IP do proxy', 'refresh', async () => {
      const r = await window.hub.call('rotateProxyIp', rotateUrl);
      if (r.error) toast(r.error, true);
      else toast(`IP rotacionado (HTTP ${r.result.status})`);
    }]] : []),
    ['Duplicar configuração', 'copy', () => call('duplicateProfile', p.id, { success: 'Cópia criada, sem cookies nem histórico' })],
    ['Limpar cache', 'broom', () => call('clearCache', [p.id], { success: 'Cache limpo. Logins mantidos.' }), { disabled: Boolean(run) }],
    ['Mover para a lixeira', 'trash', () => askTrash([p.id]), { danger: true, disabled: Boolean(run) }],
  ];
  return h('tr', { class: selected.has(p.id) ? 'selected' : '' },
    h('td', { class: 'check' }, h('input', { type: 'checkbox', 'aria-label': `Selecionar ${p.name}`, checked: selected.has(p.id), onchange: (e) => { selected[e.target.checked ? 'add' : 'delete'](p.id); render(); } })),
    h('td', {}, identity(p)),
    h('td', {}, statusTag(p.id)),
    h('td', { class: 'opt' }, h('div', { class: 'clip' }, S.groups.find((g) => g.id === p.groupId)?.name || h('span', { class: 'muted' }, 'Sem grupo'))),
    h('td', {}, proxyLabel(p)),
    h('td', { class: 'num muted opt' }, when(p.lastOpenedAt)),
    h('td', { class: 'actions' }, h('div', { class: 'row' }, toggle, iconBtn('more', `Mais ações para ${p.name}`, (e) => openMenu(e, menuItems)))));
}

const table = (heads, rows) => h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map((x) => (x instanceof Node ? x : h('th', {}, x))))), h('tbody', {}, rows)));
const empty = (ico, title, message, action) => h('div', { class: 'table-wrap' }, h('div', { class: 'empty' }, icon(ico), h('h2', {}, title), h('p', {}, message), action));
const head = (title, sub, ...actions) => h('div', { class: 'head' }, h('div', {}, h('h1', {}, title), h('p', { class: 'muted' }, sub)), h('div', { class: 'row' }, actions));

const newProfile = () => btn('Novo perfil', () => editProfile(), { ico: 'plus', cls: 'primary' });

function profilesToolbar(list) {
  const ids = [...selected];
  if (ids.length) {
    return h('div', { class: 'toolbar' }, h('strong', {}, plural(ids.length, 'selecionado', 'selecionados')),
      btn('Abrir', () => call('start', ids), { ico: 'play' }), btn('Fechar', () => call('stop', ids), { ico: 'stop' }),
      h('select', { 'aria-label': 'Mover para o grupo', onchange: (e) => call('setGroup', { ids, groupId: e.target.value === 'none' ? null : e.target.value }, { success: 'Grupo alterado' }) },
        options([['', 'Mover para o grupo'], ['none', 'Sem grupo'], ...S.groups.map((g) => [g.id, g.name])])),
      btn('Lixeira', () => askTrash(ids), { ico: 'trash', cls: 'danger' }),
      h('span', { class: 'spacer' }), btn('Limpar seleção', () => { selected.clear(); render(); }));
  }
  const change = (key) => (e) => { filter[key] = e.target.value; render(); };
  return h('div', { class: 'toolbar' },
    h('div', { class: 'search' }, icon('search'), h('input', { id: 'search', type: 'search', 'aria-label': 'Buscar perfis', placeholder: 'Buscar por nome, número ou nota', value: filter.text, oninput: change('text') })),
    h('select', { 'aria-label': 'Filtrar por grupo', onchange: change('group') }, options([['', 'Todos os grupos'], ['none', 'Sem grupo'], ...S.groups.map((g) => [g.id, g.name])], filter.group)),
    h('select', { 'aria-label': 'Filtrar por situação', onchange: change('status') }, options([['', 'Abertos e fechados'], ['open', 'Abertos'], ['closed', 'Fechados']], filter.status)),
    h('span', { class: 'spacer' }), h('span', { class: 'muted num' }, plural(list.length, 'perfil', 'perfis')));
}

const SYNC_OPTIONS = [
  ['mouse', 'Mouse', 'Cliques, movimentos e rolagem'],
  ['keyboard', 'Teclado', 'Textos, teclas e colar'],
  ['navigation', 'Endereços e abas', 'Abrir, trocar e fechar abas, endereços digitados'],
  ['passwords', 'Campos de senha', 'Digita a mesma senha em todos os perfis'],
];
function syncOptions(current, change) {
  return h('div', { class: 'opts' }, SYNC_OPTIONS.map(([key, label, desc]) => h('label', { class: 'opt-card' },
    h('input', { type: 'checkbox', checked: current[key], onchange: (e) => change(key, e.target.checked) }),
    h('span', {}, h('strong', {}, label), h('span', { class: 'muted small' }, desc)))));
}

// Só aparece com dois ou mais monitores. Um monitor em que as janelas não cabem bem fica indisponível.
function monitorPicker(count, current, change, disabled) {
  if (S.monitors.length < 2) return null;
  const fits = (m) => count <= m.capacity;
  const chosen = S.monitors.find((m) => m.id === current && fits(m));
  return h('label', { class: 'monitor', title: 'Os monitores são numerados da esquerda para a direita' }, 'Abrir em',
    h('select', { id: 'monitor', disabled, onchange: (e) => change(e.target.value) },
      options([['', 'Todos os monitores']], chosen?.id),
      S.monitors.map((m, i) => {
        const o = h('option', { value: m.id, disabled: !fits(m) }, `Monitor ${i + 1} · ${m.size}${m.primary ? ' · principal' : ''}${fits(m) ? '' : ` (cabem ${m.capacity})`}`);
        o.selected = m === chosen;
        return o;
      })));
}

async function startSync(ids) {
  const run = () => call('startSync', { ids, masterId: syncPick.master, options: syncPick.options, color: syncPick.color, monitor: syncPick.monitor }, { quiet: true, success: 'Sincronização iniciada' });
  const open = ids.filter((id) => S.running[id]);
  if (open.length) {
    confirmBox('Reabrir perfis?', `${plural(open.length, 'perfil já aberto pode ser fechado e reaberto', 'perfis já abertos podem ser fechados e reabertos')} para sincronizar e destacar o principal. O que não foi salvo nas páginas, como textos em digitação, será perdido.`, 'Reabrir e sincronizar', run, false);
    return;
  }
  const error = await run();
  if (error) toast(error, true);
}

// Painel de texto: vale para o campo em que o usuário clicou na janela principal.
function textPanel(list, disabled) {
  const run = (method, arg, success) => async () => { await call(method, arg?.(), { success }); };
  const tab = (mode, label) => h('button', { type: 'button', role: 'tab', class: 'tab', 'aria-selected': String(typing.mode === mode), onclick: () => { typing.mode = mode; render(); } }, label);
  const store = (key) => (e) => { typing[key] = e.target.value; };
  const body = {
    same: () => [h('textarea', { id: 'type-same', 'aria-label': 'Texto igual para todos', placeholder: 'Texto que será escrito em todos os perfis', rows: 2, value: typing.same, oninput: store('same') }),
      btn('Escrever em todos', run('typeSame', () => typing.same, 'Texto escrito em todos'), { cls: 'primary', disabled })],
    each: () => [h('div', { class: 'each' }, list.map((p, i) => h('label', { class: 'each-row' }, h('span', { class: 'clip' }, `${p.number} · ${p.name}`), h('input', {
      id: `type-${p.id}`, value: typing.each[p.id] || '', autocomplete: 'off', oninput: (e) => { typing.each[p.id] = e.target.value; },
      // Colar várias linhas distribui uma para cada perfil.
      onpaste: (e) => {
        const lines = e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n+$/, '').split('\n');
        if (lines.length < 2) return;
        e.preventDefault();
        lines.slice(0, list.length - i).forEach((line, n) => { typing.each[list[i + n].id] = line; });
        render();
      },
    })))), h('p', { class: 'muted small' }, 'Cole várias linhas em um campo para distribuir uma por perfil. Perfis em branco não mudam.'),
    btn('Escrever em cada um', run('typeEach', () => Object.fromEntries(list.map((p) => [p.id, typing.each[p.id] || ''])), 'Textos escritos'), { cls: 'primary', disabled })],
    random: () => [h('div', { class: 'row' }, h('input', { id: 'type-min', 'aria-label': 'Menor número', inputmode: 'numeric', style: 'width:120px', value: typing.min, oninput: store('min') }), 'até',
      h('input', { id: 'type-max', 'aria-label': 'Maior número', inputmode: 'numeric', style: 'width:120px', value: typing.max, oninput: store('max') }),
      btn('Escrever números', run('typeRandom', () => ({ min: typing.min, max: typing.max }), 'Números escritos'), { cls: 'primary', disabled })), h('p', { class: 'muted small' }, 'Cada perfil recebe um número diferente.')],
  }[typing.mode]();
  return h('section', { class: 'panel' }, h('div', { class: 'head' }, h('div', {}, h('h2', {}, 'Texto'), h('p', { class: 'muted small' }, 'Clique antes no campo desejado, na janela principal')),
    h('div', { class: 'row' }, btn('Colar em todos', run('typePaste', null, 'Texto colado em todos'), { cls: 'slim', disabled }), btn('Limpar campo', run('typeClear', null, 'Campo limpo em todos'), { cls: 'slim', disabled }))),
  h('div', { class: 'tabs', role: 'tablist' }, tab('same', 'Igual para todos'), tab('each', 'Um por perfil'), tab('random', 'Número aleatório')), h('div', { class: 'panel-body' }, body));
}
const masterTag = (color) => h('span', { class: 'master-tag', style: `background:${color}` }, 'PRINCIPAL');

const pages = {
  sync() {
    const active = S.sync;
    if (active) {
      const list = [active.masterId, ...active.followerIds].map((id) => S.profiles.find((p) => p.id === id)).filter(Boolean);
      const starting = active.state !== 'running';
      return [
        head('Sincronizar', 'Use a janela do perfil principal; os outros repetem suas ações',
          monitorPicker(list.length, active.monitor, (id) => { syncPick.monitor = id; call('setSyncMonitor', id); }, starting),
          btn('Organizar janelas', () => call('arrangeSync'), { ico: 'grid', disabled: starting }),
          btn(active.paused ? 'Continuar' : 'Pausar', () => call('pauseSync', !active.paused), { ico: active.paused ? 'play' : 'pause', disabled: starting }),
          btn('Encerrar', () => call('stopSync', null, { success: 'Sincronização encerrada e janelas fechadas' }), { ico: 'stop', cls: 'primary' })),
        h('div', { class: `notice ${starting || active.paused ? '' : 'live'}`, role: 'status' }, starting ? 'Abrindo os perfis e alinhando as janelas' : active.paused ? 'Pausada. Suas ações ficam só no perfil principal.' : ['Sincronizando. Use a janela com a moldura ', h('strong', {}, MASTER_COLORS.find(([c]) => c === active.color)[1].toLowerCase()), ': é a principal.', active.shortcuts.length > 0 && ` Atalhos: ${active.shortcuts.map((k) => ({ 'Control+Alt+P': 'Ctrl+Alt+P pausa', 'Control+Alt+D': 'Ctrl+Alt+D encerra' })[k]).join(', ')}.`]),
        syncOptions(active.options, (key, value) => call('setSyncOptions', { [key]: value })),
        textPanel(list, starting),
        table(['Perfil', 'Papel', 'Conexão'], list.map((p) => h('tr', {}, h('td', {}, identity(p)),
          h('td', {}, p.id === active.masterId ? masterTag(active.color) : h('span', { class: 'tag' }, 'Segue o principal')), h('td', {}, proxyLabel(p))))),
      ];
    }
    const all = S.profiles.filter((p) => !p.deletedAt);
    [...syncPick.ids].forEach((id) => { if (!all.some((p) => p.id === id)) syncPick.ids.delete(id); });
    if (!syncPick.ids.has(syncPick.master)) syncPick.master = [...syncPick.ids][0] || null;
    const list = all.filter((p) => !syncPick.group || p.groupId === syncPick.group).sort((a, b) => b.number - a.number);
    const ids = [...syncPick.ids];
    if (all.length < 2) return [head('Sincronizar', 'Controle vários perfis a partir de um principal'), empty('sync', 'Crie ao menos dois perfis', 'Um será o principal, e os outros repetirão o que você fizer nele.', newProfile())];
    const every = list.length > 0 && list.every((p) => syncPick.ids.has(p.id));
    return [
      head('Sincronizar', 'Escolha os perfis e qual deles será o principal',
        btn(ids.length > 1 ? `Sincronizar ${ids.length} perfis` : 'Sincronizar', () => startSync(ids), { ico: 'sync', cls: 'primary', disabled: ids.length < 2 })),
      syncOptions(syncPick.options, (key, value) => { syncPick.options[key] = value; render(); }),
      h('div', { class: 'toolbar' }, h('span', { id: 'cor-label' }, 'Cor da janela principal'), h('div', { class: 'colors', role: 'radiogroup', 'aria-labelledby': 'cor-label' }, MASTER_COLORS.map(([c, label]) => h('input', { type: 'radio', name: 'master-color', 'aria-label': label, title: label, checked: syncPick.color === c, style: `--c:${c}`, onchange: () => { syncPick.color = c; render(); } }))), h('span', { class: 'spacer' }),
        monitorPicker(ids.length, syncPick.monitor, (id) => { syncPick.monitor = id; render(); }),
        S.groups.length > 0 && h('select', { 'aria-label': 'Filtrar por grupo', onchange: (e) => { syncPick.group = e.target.value; render(); } }, options([['', 'Todos os grupos'], ...S.groups.map((g) => [g.id, g.name])], syncPick.group))),
      table([h('th', { class: 'check' }, h('input', { type: 'checkbox', 'aria-label': 'Selecionar todos', checked: every, onchange: () => { list.forEach((p) => syncPick.ids[every ? 'delete' : 'add'](p.id)); render(); } })), 'Perfil', 'Situação', 'Conexão', 'Principal'],
        list.map((p) => h('tr', { class: syncPick.ids.has(p.id) ? 'selected' : '' },
          h('td', { class: 'check' }, h('input', { type: 'checkbox', 'aria-label': `Sincronizar ${p.name}`, checked: syncPick.ids.has(p.id), onchange: (e) => { syncPick.ids[e.target.checked ? 'add' : 'delete'](p.id); render(); } })),
          h('td', {}, identity(p)), h('td', {}, statusTag(p.id)), h('td', {}, proxyLabel(p)),
          h('td', {}, h('input', { type: 'radio', name: 'master', 'aria-label': `Usar ${p.name} como principal`, checked: syncPick.master === p.id, onchange: () => { syncPick.ids.add(p.id); syncPick.master = p.id; render(); } }))))),
    ];
  },
  profiles() {
    const active = S.profiles.filter((p) => !p.deletedAt);
    [...selected].forEach((id) => { if (!active.some((p) => p.id === id)) selected.delete(id); });
    const list = visibleProfiles();
    const all = list.length > 0 && list.every((p) => selected.has(p.id));
    const selectAll = h('th', { class: 'check' }, h('input', {
      type: 'checkbox', 'aria-label': 'Selecionar todos', checked: all, indeterminate: !all && list.some((p) => selected.has(p.id)),
      onchange: () => { list.forEach((p) => selected[all ? 'delete' : 'add'](p.id)); render(); },
    }));
    const openCount = Object.keys(S.running).length;
    return [
      head('Perfis', openCount ? `${plural(openCount, 'navegador aberto', 'navegadores abertos')} agora` : 'Cada perfil tem cookies, histórico e extensões próprios'),
      !S.env.browser && h('div', { class: 'notice' }, 'Nenhum navegador encontrado. Escolha um executável em Configurações para abrir perfis.'),
      S.env.browserKind === 'testing' && h('div', { class: 'notice' }, 'Os perfis estão usando o Chrome for Testing, que não recebe atualizações. Para navegar no dia a dia, instale o Google Chrome e reabra o PerfilHub.'),
      active.length ? profilesToolbar(list) : null,
      !active.length ? empty('profiles', 'Crie seu primeiro perfil', 'Ele abre em uma janela própria do navegador, separada dos outros perfis e do seu uso normal.', newProfile())
        : list.length ? table([selectAll, 'Perfil', 'Situação', h('th', { class: 'opt' }, 'Grupo'), 'Conexão', h('th', { class: 'opt' }, 'Última abertura'), ''], list.map(profileRow))
          : empty('search', 'Nenhum perfil encontrado', 'Mude a busca ou os filtros para ver outros perfis.', btn('Limpar filtros', () => { Object.assign(filter, { text: '', group: '', status: '' }); render(); })),
    ];
  },
  groups() {
    const edit = (g = {}) => openForm($('modal'), {
      title: g.id ? 'Renomear grupo' : 'Novo grupo', action: g.id ? 'Salvar' : 'Criar grupo',
      body: field('Nome', h('input', { name: 'name', value: g.name || '', maxlength: 40, 'data-focus': true })),
      submit: (f) => call('saveGroup', { id: g.id, name: f.get('name') }, { quiet: true }),
    });
    const add = () => btn('Novo grupo', () => edit(), { ico: 'plus', cls: 'primary' });
    const count = (g) => S.profiles.filter((p) => p.groupId === g.id && !p.deletedAt).length;
    return [head('Grupos', 'Organize os perfis por projeto, cliente ou equipe', S.groups.length > 0 && add()),
      S.groups.length ? table(['Grupo', 'Perfis', ''], S.groups.map((g) => h('tr', {}, h('td', { style: 'font-weight:550' }, g.name), h('td', { class: 'num' }, String(count(g))),
        h('td', { class: 'actions' }, h('div', { class: 'row' },
          btn('Ver perfis', () => { Object.assign(filter, { text: '', group: g.id, status: '' }); go('profiles'); }, { cls: 'slim' }),
          iconBtn('edit', `Renomear ${g.name}`, () => edit(g)),
          iconBtn('trash', `Excluir ${g.name}`, () => confirmBox('Excluir grupo?', `"${g.name}" será excluído. Os perfis dele continuam existindo, sem grupo.`, 'Excluir grupo', () => {
            if (filter.group === g.id) filter.group = '';
            return call('deleteGroup', g.id, { quiet: true });
          })))))))
        : empty('groups', 'Nenhum grupo ainda', 'Com grupos, você filtra a lista e age sobre vários perfis de uma vez.', add())];
  },
  proxies() {
    const types = [['http', 'HTTP'], ['https', 'HTTPS'], ['socks5', 'SOCKS5']];
    const checkers = (S.catalog?.ipCheckers || []).map((c) => [c.id, c.label]);
    const edit = (x = {}) => openForm($('modal'), {
      title: x.id ? 'Editar proxy' : 'Novo proxy', action: x.id ? 'Salvar' : 'Adicionar proxy',
      body: [field('Nome', h('input', { name: 'name', value: x.name || '', placeholder: 'Opcional', 'data-focus': true })),
        h('div', { class: 'pair' },
          field('Tipo', h('select', { name: 'type' }, options(types, x.type || 'http'))),
          field('Verificador de IP', h('select', { name: 'checker' }, options(checkers.length ? checkers : [['ip2location', 'IP2Location']], x.checker || 'ip2location')))),
        h('div', { class: 'pair' }, field('Endereço', h('input', { name: 'host', value: x.host || '' })), field('Porta', h('input', { name: 'port', inputmode: 'numeric', value: x.port || '' }))),
        h('div', { class: 'pair' }, field('Usuário', h('input', { name: 'username', value: x.username || '', autocomplete: 'off' })),
          field('Senha', h('input', { name: 'password', type: 'password', autocomplete: 'new-password', placeholder: x.hasPassword ? 'Mantém a atual' : '' }))),
        field('Mudar o URL IP (opcional)', h('input', { name: 'changeIpUrl', value: x.changeIpUrl || '', placeholder: 'https://api.proxy.com/rotate?...' })),
        x.hasPassword && h('label', { class: 'checkline' }, h('input', { type: 'checkbox', name: 'clear' }), 'Remover a senha salva')],
      submit: (f) => call('saveProxy', { id: x.id, ...Object.fromEntries(f), password: f.has('clear') ? '' : f.get('password') || undefined }, { quiet: true }),
    });
    const bulk = () => openForm($('modal'), {
      title: 'Importar proxies', action: 'Importar',
      body: [field('Um proxy por linha', h('textarea', { name: 'lines', rows: 8, 'data-focus': true, spellcheck: 'false', placeholder: 'host:porta\nhost:porta:usuario:senha\nsocks5://usuario:senha@host:porta' })),
        field('Tipo das linhas sem prefixo', h('select', { name: 'type' }, options(types, 'http')))],
      submit: (f) => call('importProxies', Object.fromEntries(f), { quiet: true, success: 'Proxies importados' }),
    });
    const check = async (x) => { checking.add(x.id); render(); await call('checkProxy', x.id); checking.delete(x.id); render(); };
    const result = (x) => {
      if (checking.has(x.id)) return h('span', { class: 'tag warn' }, 'Testando');
      if (!x.check) return h('span', { class: 'tag' }, 'Não testado');
      if (!x.check.ok) return h('div', {}, h('span', { class: 'tag bad' }, 'Falhou'), h('div', { class: 'muted small clip', title: x.check.error }, x.check.error));
      const geo = [x.check.city, x.check.country, x.check.timezone].filter(Boolean).join(' · ');
      return h('div', {},
        h('span', { class: 'tag ok num' }, `${x.check.ip} · ${x.check.ms} ms`),
        geo && h('div', { class: 'muted small clip', title: geo }, geo));
    };
    return [head('Proxies', 'O teste verifica o IP de saída e geolocalização através do verificador escolhido', btn('Importar lista', bulk), btn('Novo proxy', () => edit(), { ico: 'plus', cls: 'primary' })),
      S.env.vault !== 'ok' && h('div', { class: 'notice' }, S.env.vault === 'weak' ? 'O sistema não tem um cofre de senhas ativo. As senhas de proxy ficam com proteção fraca neste computador.' : 'O cofre de senhas do sistema não está disponível. Proxies com senha não podem ser salvos.'),
      S.proxies.length ? table(['Nome', 'Endereço', 'Resultado do teste', 'Em uso', ''], S.proxies.map((x) => h('tr', {},
        h('td', {}, h('div', { class: 'clip', style: 'font-weight:550' }, x.name)),
        h('td', {}, h('div', { class: 'clip num' }, `${x.host}:${x.port}`), h('div', { class: 'muted small' }, x.type.toUpperCase(), x.username ? ` · ${x.username}` : '')),
        h('td', {}, result(x)), h('td', { class: 'num' }, String(S.profiles.filter((p) => p.proxyId === x.id).length)),
        h('td', { class: 'actions' }, h('div', { class: 'row' },
          btn('Testar', () => check(x), { cls: 'slim', disabled: checking.has(x.id) }),
          x.changeIpUrl && iconBtn('refresh', `Rotacionar IP de ${x.name}`, async () => {
            const r = await window.hub.call('rotateProxyIp', x.changeIpUrl);
            if (r.error) toast(r.error, true); else toast(`IP rotacionado (HTTP ${r.result.status})`);
          }),
          iconBtn('edit', `Editar ${x.name}`, () => edit(x)),
          iconBtn('trash', `Excluir ${x.name}`, () => confirmBox('Excluir proxy?', `"${x.name}" será removido da lista.`, 'Excluir proxy', () => call('deleteProxy', x.id, { quiet: true }))))))))
        : empty('proxies', 'Nenhum proxy cadastrado', 'Cadastre um proxy ou configure diretamente na criação do perfil. São aceitos HTTP, HTTPS e SOCKS5, com ou sem senha.')];
  },
  extensions() {
    const add = () => btn('Adicionar extensão', () => call('addExtension'), { ico: 'plus', cls: 'primary' });
    return [head('Extensões', 'Biblioteca de extensões que você ativa na equipe ou individualmente em cada perfil', S.extensions.length > 0 && add()),
      S.env.browserKind === 'chrome' && h('div', { class: 'notice' }, 'O Google Chrome não aceita extensões desta biblioteca. Abra cada perfil e instale pela Chrome Web Store.'),
      S.extensions.length ? table(['Extensão', 'Versão', 'Pasta', 'Equipe', 'Perfis', ''], S.extensions.map((x) => h('tr', {},
        h('td', { style: 'font-weight:550' }, x.name),
        h('td', { class: 'num' }, x.version),
        h('td', { class: 'muted' }, h('div', { class: 'clip', title: x.dir }, x.dir)),
        h('td', {}, h('label', { class: 'checkline' },
          h('input', { type: 'checkbox', checked: Boolean(x.enabledForTeam), onchange: (e) => call('toggleTeamExtension', { id: x.id, enabled: e.target.checked }) }),
          h('span', { class: 'small muted' }, x.enabledForTeam ? 'Ativa' : 'Inativa'))),
        h('td', { class: 'num' }, String(S.profiles.filter((p) => p.extensionIds.includes(x.id)).length)),
        h('td', { class: 'actions' }, h('div', { class: 'row' }, iconBtn('trash', `Remover ${x.name}`, () => confirmBox('Remover extensão?', `"${x.name}" sairá da biblioteca e dos perfis que a usam. A pasta original não é apagada.`, 'Remover', () => call('deleteExtension', x.id, { quiet: true }))))))))
        : empty('extensions', 'Nenhuma extensão na biblioteca', 'Escolha a pasta de uma extensão descompactada, com o arquivo manifest.json dentro.', add())];
  },
  trash() {
    const list = S.profiles.filter((p) => p.deletedAt).sort((a, b) => b.deletedAt - a.deletedAt);
    const purge = (ids) => confirmBox('Excluir definitivamente?', `Cookies, histórico, logins e configurações de ${plural(ids.length, 'perfil', 'perfis')} serão apagados. Não é possível desfazer.`, 'Excluir definitivamente', () => call('purge', ids, { quiet: true }));
    return [head('Lixeira', 'Os dados continuam ocupando espaço até a exclusão definitiva', list.length > 0 && btn('Esvaziar lixeira', () => purge(list.map((p) => p.id)), { ico: 'trash', cls: 'danger' })),
      list.length ? table(['Perfil', 'Movido em', ''], list.map((p) => h('tr', {}, h('td', {}, identity(p)), h('td', { class: 'num muted' }, when(p.deletedAt)),
        h('td', { class: 'actions' }, h('div', { class: 'row' }, btn('Restaurar', () => call('restore', [p.id], { success: 'Perfil restaurado' }), { ico: 'restore', cls: 'slim' }), iconBtn('trash', `Excluir ${p.name} definitivamente`, () => purge([p.id])))))))
        : empty('trash', 'A lixeira está vazia', 'Perfis removidos ficam aqui até você restaurar ou excluir de vez.')];
  },
  log() {
    return [head('Atividade', 'Últimos 500 eventos deste computador'),
      S.log.length ? table(['Quando', 'Evento'], S.log.map((l) => h('tr', {}, h('td', { class: 'num muted', style: 'white-space:nowrap;width:150px' }, when(l.at)), h('td', { style: l.level === 'error' ? 'color:var(--bad)' : '' }, l.message))))
        : empty('log', 'Nada por aqui ainda', 'Aberturas, encerramentos e erros dos perfis aparecem nesta página.')];
  },
  settings() {
    const row = (title, desc, ...control) => h('div', { class: 'setting' }, h('div', {}, h('h2', {}, title), h('p', { class: 'muted' }, desc)), h('div', { class: 'row' }, control));
    const defs = S.settings.profileDefaults || {};
    const gSync = S.settings.globalDataSync || {};
    const gBrowser = S.settings.globalBrowserConfig || {};
    const C = S.catalog || {};
    const updateDef = (patch) => call('savePreferences', { profileDefaults: { ...defs, ...patch } }, { success: 'Preferências padrão salvas' });
    const updateGSync = (patch) => call('savePreferences', { globalDataSync: { ...gSync, ...patch } }, { success: 'Configuração global salva' });
    const updateGBrowser = (patch) => call('savePreferences', { globalBrowserConfig: { ...gBrowser, ...patch } }, { success: 'Configuração global salva' });

    return [head('Configurações', `PerfilHub ${S.env.version}`), h('div', { class: 'settings' },
      row('Aparência', 'Tema da janela do aplicativo', h('select', { 'aria-label': 'Tema', onchange: (e) => call('setTheme', e.target.value) }, options([['system', 'Do sistema'], ['light', 'Claro'], ['dark', 'Escuro']], S.settings.theme))),
      row('Navegador', S.env.browser || 'Nenhum navegador encontrado', S.settings.browserPath && btn('Usar o padrão', () => call('resetBrowser')), btn('Escolher', () => call('pickBrowser'))),
      row('Dados dos perfis', S.env.dataDir, btn('Abrir pasta', () => call('openDataDir'))),
      row('Senhas, 2FA e cookies', { ok: 'Cifrados com o cofre de senhas do sistema', weak: 'Proteção fraca: o sistema não tem um cofre ativo', unavailable: 'Cofre indisponível: não é possível salvar segredos' }[S.env.vault]),

      h('div', { id: 'pref-defaults', class: 'pref-group' },
        h('h2', {}, 'Preferências padrão de novos perfis'),
        h('p', { class: 'muted small' }, 'Valores pré-selecionados automaticamente ao clicar em "Novo perfil".'),
        row('Sistema operacional padrão', 'SO inicial para geração de User-Agent e WebGL',
          h('select', { onchange: (e) => updateDef({ os: e.target.value, osVersion: (C.os?.[e.target.value]?.versions || [])[0] || '' }) },
            options(Object.entries(C.os || {}).map(([k, v]) => [k, v.label]), defs.os || 'windows'))),
        row('Verificador de IP padrão', 'Provedor usado em "Verificar o Proxy" e ajustes por IP',
          h('select', { onchange: (e) => updateDef({ checker: e.target.value }) },
            options((C.ipCheckers || []).map((c) => [c.id, c.label]), defs.checker || 'ip2location'))),
        row('WebRTC padrão', 'Política inicial de WebRTC',
          h('select', { onchange: (e) => updateDef({ webrtc: e.target.value }) },
            options([['udp_via_proxy', 'UDP via proxy'], ['forward', 'Encaminhar'], ['replace', 'Substituir'], ['real', 'Real'], ['disabled', 'Desativado']], defs.webrtc || 'udp_via_proxy'))),
        row('Fuso horário / Localização / Língua', 'Modo padrão de sincronização com IP',
          h('select', { onchange: (e) => updateDef({ timezoneMode: e.target.value }) },
            options([['ip', 'Fuso: Com base no IP'], ['real', 'Fuso: Real'], ['custom', 'Fuso: Personalizado']], defs.timezoneMode || 'ip')),
          h('select', { onchange: (e) => updateDef({ locationMode: e.target.value }) },
            options([['ip', 'Local: Com base no IP'], ['custom', 'Local: Personalizado'], ['block', 'Local: Bloquear']], defs.locationMode || 'ip'))),
        row('Ruído de hardware padrão', 'Recursos ativados por padrão em novos perfis',
          h('div', { class: 'pref-checks' }, ...[
            ['canvas', 'Canvas'],
            ['webglImage', 'Imagem WebGL'],
            ['audioContext', 'AudioContext'],
            ['mediaDevices', 'Multimídia'],
            ['clientRects', 'ClientRects'],
            ['speechVoices', 'SpeechVoices'],
          ].map(([k, label]) => h('label', { class: 'checkline' },
            h('input', { type: 'checkbox', checked: defs[k] === 'noise', onchange: (e) => updateDef({ [k]: e.target.checked ? 'noise' : 'real' }) }),
            label))))),

      h('div', { class: 'pref-group' },
        h('h2', {}, 'Configurações globais (Avançado)'),
        h('p', { class: 'muted small' }, 'Aplicadas aos perfis definidos como "Usar configurações globais".'),
        row('Sincronização de dados global', 'Persistência e limpeza de cache',
          h('label', { class: 'checkline' },
            h('input', { type: 'checkbox', checked: Boolean(gSync.clearCacheOnClose), onchange: (e) => updateGSync({ clearCacheOnClose: e.target.checked }) }),
            'Limpar cache ao fechar')),
        row('Configuração do navegador global', 'Comportamento padrão das janelas',
          h('div', { class: 'pref-checks' }, ...[
            ['restoreTabs', 'Reabrir abas ao abrir'],
            ['showStartPage', 'Página inicial do perfil'],
            ['blockNotifications', 'Bloquear notificações'],
            ['blockPopups', 'Bloquear pop-ups'],
            ['muteAudio', 'Silenciar áudio'],
            ['disablePasswordSave', 'Não salvar senhas'],
          ].map(([k, label]) => h('label', { class: 'checkline' },
            h('input', { type: 'checkbox', checked: k === 'showStartPage' ? gBrowser[k] !== false : Boolean(gBrowser[k]), onchange: (e) => updateGBrowser({ [k]: e.target.checked }) }),
            label))))))];
  },
};

function renderSidebar() {
  const counts = { profiles: S.profiles.filter((p) => !p.deletedAt).length, trash: S.profiles.filter((p) => p.deletedAt).length, proxies: S.proxies.length, groups: S.groups.length, extensions: S.extensions.length };
  $('sidebar').replaceChildren(h('div', { class: 'brand' }, icon('logo'), 'PerfilHub'), newProfile(),
    ...NAV.map(([id, label]) => h('button', { type: 'button', class: 'nav', 'data-page': id, 'aria-current': page === id ? 'page' : null, onclick: () => go(id) }, icon(id), label, counts[id] ? h('span', { class: 'count' }, String(counts[id])) : null)));
}

function render() {
  // A tela é refeita a cada mudança; foco dos campos e rolagem são preservados.
  const active = document.activeElement;
  const focus = active?.id && $('main').contains(active) && 'selectionStart' in active ? [active.id, active.selectionStart, active.selectionEnd] : null;
  const scroll = document.querySelector('.table-wrap')?.scrollTop || 0;
  renderSidebar();
  $('main').replaceChildren(...pages[page]().filter(Boolean));
  const wrap = document.querySelector('.table-wrap');
  if (wrap) wrap.scrollTop = scroll;
  if (focus && $(focus[0])) { $(focus[0]).focus(); $(focus[0]).setSelectionRange(focus[1], focus[2]); }
}
function go(id) { page = id; selected.clear(); render(); document.querySelector(`[data-page=${id}]`).focus(); }

window.hub.onState((state) => { S = state; render(); });
call('state');
