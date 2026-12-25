'use strict';
// Editor completo de criação/edição de perfil no estilo AdsPower.
// Depende dos utilitários globais definidos em app.js (h, icon, btn, iconBtn, options, zoneOptions, toast, call, COLORS, getState).

(function initProfileEditor() {
  const SECTIONS = [
    ['sec-geral', 'Geral'],
    ['sec-proxy', 'Proxy'],
    ['sec-plataforma', 'Plataforma'],
    ['sec-fingerprint', 'Impressão Digital'],
    ['sec-avancado', 'Avançado'],
  ];

  const WEBRTC_LABELS = [
    ['forward', 'Encaminhar'],
    ['replace', 'Substituir'],
    ['real', 'Real'],
    ['disabled', 'Desativado'],
    ['udp_via_proxy', 'UDP via proxy'],
  ];

  const OS_ICONS = {
    windows: 'M3 5.5L10.5 4.4V11.4H3V5.5ZM11.5 4.2L21 3V11.4H11.5V4.2ZM3 12.6H10.5V19.6L3 18.5V12.6ZM11.5 12.6H21V21L11.5 19.8V12.6Z',
    macos: 'M16.5 12.5c0-2.1 1.7-3.2 1.8-3.3-1-1.5-2.5-1.7-3.1-1.7-1.3-.1-2.6.8-3.2.8-.7 0-1.7-.8-2.8-.8-1.4 0-2.8.8-3.5 2.1-1.5 2.6-.4 6.5 1.1 8.6.7 1 1.6 2.2 2.7 2.1 1.1 0 1.5-.7 2.8-.7 1.3 0 1.7.7 2.8.7 1.2 0 1.9-1 2.6-2.1.8-1.2 1.2-2.4 1.2-2.4-.1 0-2.4-.9-2.4-3.2ZM14.4 6.1c.6-.7 1-1.7.9-2.7-.9 0-1.9.6-2.5 1.3-.5.6-1 1.6-.9 2.6 1 .1 2-.5 2.5-1.2Z',
    linux: 'M12 3c-2.5 0-4 2-4 5 0 1.6.4 2.7.2 3.8-.3 1.4-1.7 2.5-1.7 4.4 0 1.8 1.2 3.3 2.8 3.6.5.1.8.7 1.3.7h2.8c.5 0 .8-.6 1.3-.7 1.6-.3 2.8-1.8 2.8-3.6 0-1.9-1.4-3-1.7-4.4-.2-1.1.2-2.2.2-3.8 0-3-1.5-5-4-5Z',
    android: 'M7 10h10v7a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-7ZM7.5 10a4.5 4.5 0 0 1 9 0M9 5.5 7.5 3.5M15 5.5 16.5 3.5M4.5 10.5v5M19.5 10.5v5',
    ios: 'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM11 18h2',
  };

  function svgPath(d, size = 16) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.width = `${size}px`;
    svg.style.height = `${size}px`;
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', d);
    svg.append(p);
    return svg;
  }

  // Ícones extras usados no editor estilo AdsPower
  const ED_ICONS = {
    shuffle: 'M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5',
    refresh: 'M21 12a9 9 0 1 1-2.64-6.36L21 8M21 3v5h-5',
    eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
    eyeOff: 'M3 3l18 18M10.6 10.6a3 3 0 0 0 4.2 4.2M9.9 5.1A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.3 4.3M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10.4 10.4 0 0 0 5.4-1.6',
    sparkle: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3ZM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z',
    chevDown: 'M6 9l6 6 6-6',
    chevUp: 'M18 15l-6-6-6 6',
    globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c3 3 3.5 6 3.5 9S15 18 12 21c-3-3-3.5-6-3.5-9S9 6 12 3',
    undo: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
    merge: 'M12 5v14M5 12h14',
    check: 'M5 13l4 4L19 7',
  };

  function edIcon(name, size = 15) {
    return svgPath(ED_ICONS[name], size);
  }

  function platformBadgeColor(id) {
    return {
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
    }[id] || '#64748b';
  }

  function platformInitial(id) {
    if (!id || id === 'custom') return '★';
    return id[0].toUpperCase();
  }

  // Parser rápido de linha de proxy ao colar no campo Host
  function tryParseProxyPaste(raw) {
    const s = String(raw || '').trim();
    if (!s || !s.includes(':')) return null;
    if (/^(socks5|https?):\/\//i.test(s)) {
      try {
        const u = new URL(s);
        return {
          type: u.protocol.slice(0, -1).toLowerCase(),
          host: u.hostname.replace(/^\[|\]$/g, ''),
          port: u.port || (u.protocol === 'https:' ? '443' : '80'),
          username: decodeURIComponent(u.username || ''),
          password: decodeURIComponent(u.password || ''),
        };
      } catch {
        return null;
      }
    }
    const parts = s.split(':');
    if (parts.length >= 2 && /^\d{1,5}$/.test(parts[1])) {
      return {
        host: parts[0],
        port: parts[1],
        username: parts[2] || '',
        password: parts.slice(3).join(':') || '',
      };
    }
    return null;
  }

  // Modal secundário para Mesclar Cookies
  function openMergeCookiesModal(currentCookies, onMerged) {
    const modal = document.getElementById('modal');
    const error = h('p', { class: 'form-error', role: 'alert' });
    const textarea = h('textarea', {
      rows: 8,
      spellcheck: 'false',
      placeholder: 'Cole aqui os novos cookies em formato JSON ([{...}]) ou Netscape para mesclar com os existentes...',
      'data-focus': true,
    });
    const send = h('button', { type: 'submit', class: 'btn primary' }, 'Mesclar cookies');
    const form = h('form', {
      novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        error.textContent = '';
        send.disabled = true;
        const r = await window.hub.call('mergeCookies', { existing: currentCookies, incoming: textarea.value });
        send.disabled = false;
        if (r.error) { error.textContent = r.error; return; }
        onMerged(r.result.json, r.result.count);
        modal.close();
        toast(`${r.result.count} cookie(s) mesclado(s) com sucesso`);
      },
    },
    h('div', { class: 'dlg-head' }, h('h2', {}, 'Mesclar cookies'), iconBtn('close', 'Fechar', () => modal.close())),
    h('div', { class: 'dlg-body' },
      h('p', { class: 'muted small' }, 'Cookies novos serão adicionados e cookies com o mesmo domínio e nome serão atualizados, mantendo os demais intactos.'),
      textarea,
      error),
    h('div', { class: 'dlg-foot' }, btn('Cancelar', () => modal.close()), send));
    modal.replaceChildren(form);
    modal.showModal();
    textarea.focus();
  }

  // Modal "Criar com IA / Preenchimento inteligente" (extração automática local de proxy, contas, 2FA, cookies e URLs)
  function openQuickImportModal(onApply) {
    const modal = document.getElementById('modal');
    const error = h('p', { class: 'form-error', role: 'alert' });
    const textarea = h('textarea', {
      rows: 10,
      spellcheck: 'false',
      placeholder: 'Cole aqui os dados brutos do perfil (nome, proxy host:porta:user:pass, contas email|senha|chave2FA, URLs ou JSON de cookies).\n\nExemplo:\nP1 JOÃO - Eliane Moreira\nsocks5://usuario:senha@200.239.212.3:12324\neliane@outlook.com.br|senha123|VDQ7 QBYO 3MDW 7SSD...\nhttps://business.facebook.com/...',
      'data-focus': true,
    });
    const send = h('button', { type: 'submit', class: 'btn primary' }, 'Extrair e preencher');
    const form = h('form', {
      novalidate: true,
      onsubmit: async (e) => {
        e.preventDefault();
        error.textContent = '';
        if (!textarea.value.trim()) { error.textContent = 'Cole algum texto para extrair.'; return; }
        send.disabled = true;
        const r = await window.hub.call('parseQuickImport', textarea.value);
        send.disabled = false;
        if (r.error) { error.textContent = r.error; return; }
        onApply(r.result);
        modal.close();
        toast('Campos preenchidos automaticamente');
      },
    },
    h('div', { class: 'dlg-head' }, h('h2', {}, 'Preenchimento inteligente (IA / Importação rápida)'), iconBtn('close', 'Fechar', () => modal.close())),
    h('div', { class: 'dlg-body' },
      h('p', { class: 'muted small' }, 'Identifica automaticamente nome, proxy (HTTP/HTTPS/SOCKS5), logins com chave 2FA, cookies JSON e abas iniciais.'),
      textarea,
      error),
    h('div', { class: 'dlg-foot' }, btn('Cancelar', () => modal.close()), send));
    modal.replaceChildren(form);
    modal.showModal();
    textarea.focus();
  }

  // Abre o editor completo de perfil (novo ou edição)
  async function openAdsPowerProfileEditor(rawProfile = {}) {
    const S = window.__perfilhubState();
    const C = S.catalog;
    const isEdit = Boolean(rawProfile && rawProfile.id);

    let loaded = rawProfile || {};
    if (isEdit) {
      const r = await window.hub.call('getProfileForEdit', rawProfile.id);
      if (r.error) { toast(r.error, true); return; }
      loaded = r.result;
    } else {
      const r = await window.hub.call('newDefaultFingerprint');
      loaded = {
        name: '',
        color: COLORS[0][0],
        groupId: '',
        proxyId: '',
        proxy: {
          mode: 'none',
          type: 'socks5',
          checker: S.settings.profileDefaults?.checker || 'ip2location',
          host: '',
          port: '',
          username: '',
          password: '',
          changeIpUrl: '',
          autoRotate: false,
          check: null,
        },
        platforms: [],
        cookies: '',
        startUrls: [],
        restoreTabs: Boolean(S.settings.globalBrowserConfig?.restoreTabs),
        timezone: '',
        language: '',
        windowSize: '',
        notes: '',
        extensionIds: [],
        fingerprint: r.result,
        advanced: {
          extensionsMode: S.extensions.some((e) => e.enabledForTeam) ? 'team' : 'custom',
          dataSyncMode: 'global',
          dataSync: { ...S.settings.globalDataSync },
          browserConfigMode: 'global',
          browserConfig: { ...S.settings.globalBrowserConfig },
        },
      };
    }

    const originalCookies = loaded.cookies || '';

    // Estado reativo local do editor
    const draft = {
      id: loaded.id || undefined,
      number: loaded.number,
      name: loaded.name || '',
      color: loaded.color || COLORS[0][0],
      groupId: loaded.groupId || '',
      notes: loaded.notes || '',
      cookies: loaded.cookies || '',
      startUrlsText: (loaded.startUrls || []).join('\n'),
      proxyId: loaded.proxyId || '',
      proxy: {
        mode: loaded.proxy?.mode || (loaded.proxyId ? 'saved' : 'none'),
        type: loaded.proxy?.type === 'none' ? 'socks5' : (loaded.proxy?.type || 'socks5'),
        checker: loaded.proxy?.checker || S.settings.profileDefaults?.checker || 'ip2location',
        host: loaded.proxy?.host || '',
        port: loaded.proxy?.port ? String(loaded.proxy.port) : '',
        username: loaded.proxy?.username || '',
        password: loaded.proxy?.password || '',
        changeIpUrl: loaded.proxy?.changeIpUrl || '',
        autoRotate: Boolean(loaded.proxy?.autoRotate),
        check: loaded.proxy?.check || null,
      },
      platforms: (loaded.platforms || []).map((a) => ({
        id: a.id,
        platform: a.platform || 'facebook.com',
        customUrl: a.customUrl || '',
        username: a.username || '',
        password: a.password || '',
        twoFactorKey: a.twoFactorKey || '',
        showPass: false,
      })),
      timezone: loaded.timezone || '',
      language: loaded.language || '',
      windowSize: loaded.windowSize || '',
      extensionIds: [...(loaded.extensionIds || [])],
      fingerprint: structuredClone(loaded.fingerprint),
      advanced: structuredClone(loaded.advanced || {
        extensionsMode: 'custom',
        dataSyncMode: 'global',
        dataSync: { ...S.settings.globalDataSync },
        browserConfigMode: 'global',
        browserConfig: { ...S.settings.globalBrowserConfig },
      }),
    };

    const ui = {
      activeTab: 'sec-geral',
      showProxyPass: false,
      checkingProxy: false,
      rotatingProxy: false,
      showMoreFp: false,
      editMediaDevices: false,
      newFontInput: '',
      totpCache: new Map(), // index -> { code, remaining, step }
      totpTimer: null,
    };

    const drawer = document.getElementById('drawer');
    drawer.classList.add('profile-dialog');

    const errorEl = h('p', { class: 'form-error', role: 'alert' });
    const submitBtn = h('button', { type: 'submit', class: 'btn primary' }, isEdit ? 'Salvar alterações' : 'OK');

    // Contêineres reativos para atualização parcial sem perder rolagem nem foco
    const navBar = h('nav', { class: 'pe-tabs', role: 'tablist' });
    const leftScroll = h('div', { class: 'pe-left' });
    const rightSummary = h('aside', { class: 'pe-summary' });

    function refreshNav() {
      navBar.replaceChildren(...SECTIONS.map(([id, label]) => h('button', {
        type: 'button',
        role: 'tab',
        class: 'pe-tab',
        'aria-selected': String(ui.activeTab === id),
        onclick: () => {
          ui.activeTab = id;
          refreshNav();
          const target = leftScroll.querySelector(`#${id}`);
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        },
      }, label)));
    }

    // Helpers de formatação para a coluna "Visão Geral"
    function webrtcLabel(v) {
      return (WEBRTC_LABELS.find(([k]) => k === v) || ['', v])[1];
    }

    function renderSummary() {
      const fp = draft.fingerprint;
      const kernelName = fp.kernel === 'chrome' ? 'Chrome' : 'SunBrowser';
      const tzText = fp.timezoneMode === 'ip' ? 'Com base no IP' : (fp.timezoneMode === 'real' ? 'Real' : (draft.timezone || 'Personalizado'));
      const permLabel = { ask: 'Perguntar', allow: 'Permitir', block: 'Bloquear' }[fp.locationPermission] || 'Perguntar';
      const locText = fp.locationMode === 'block'
        ? 'Bloquear'
        : (fp.locationMode === 'ip' ? `[${permLabel}] Com base no IP` : `[${permLabel}] ${fp.latitude || '?'}, ${fp.longitude || '?'}`);
      const langText = fp.languageMode === 'ip' ? 'Com base no IP' : ((fp.languages || []).join(', ') || 'Personalizado');
      const dispText = fp.displayLanguageMode === 'based_on_language'
        ? 'Com base no Idioma'
        : (fp.displayLanguageMode === 'real' ? 'Real' : (fp.displayLanguage || 'Personalizado'));
      const screenText = fp.screenMode === 'custom'
        ? `${fp.screenWidth} × ${fp.screenHeight}`
        : (fp.screenPreset === 'ua' ? 'Com base no User-Agent' : fp.screenPreset.replace('x', ' × '));
      const fontsText = fp.fontsMode === 'default' ? 'Predefinição' : `Personalizado (${(fp.fonts || []).length})`;
      const mediaText = fp.mediaDevices === 'real'
        ? 'Real'
        : (fp.mediaDevicesMode === 'custom'
          ? `Ruído [${fp.mediaDevicesConfig.microphones}M/${fp.mediaDevicesConfig.speakers}A/${fp.mediaDevicesConfig.cameras}C]`
          : 'Ruído [Automático]');
      const webglMetaText = fp.webglMetadata === 'real' ? 'Real' : `${fp.webglVendor || 'Personalizado'}`;
      const webgpuText = { based_on_webgl: 'Com base no WebGL', real: 'Real', disabled: 'Desativado' }[fp.webgpu] || 'Real';

      const rows = [
        ['Browser Kernel', `${kernelName} [Chrome ${fp.kernelVersion}]`],
        ['User-Agent', fp.userAgent || 'Padrão do navegador', 'pe-sum-ua'],
        ['WebRTC', webrtcLabel(fp.webrtc)],
        ['Fuso horário', tzText],
        ['Localização', locText],
        ['Língua', langText],
        ['Idioma de exibição', dispText],
        ['Resolução do Ecrã', screenText],
        ['Tipos de Letra', fontsText],
        ['Canvas', fp.canvas === 'noise' ? `Ruído [${fp.seeds.canvas}]` : 'Real'],
        ['Imagem WebGL', fp.webglImage === 'noise' ? `Ruído [${fp.seeds.webgl}]` : 'Real'],
        ['AudioContext', fp.audioContext === 'noise' ? 'Ruído' : 'Real'],
        ['Dispositivo Multimídia', mediaText],
        ['ClientRects', fp.clientRects === 'noise' ? `Ruído [${fp.seeds.clientRects}]` : 'Real'],
        ['SpeechVoices', fp.speechVoices === 'noise' ? 'Ruído' : 'Real'],
        ['Metadados WebGL', webglMetaText],
        ['WebGPU', webgpuText],
      ];
      if (fp.cpuMode === 'custom') rows.push(['CPU', `${fp.cpuCores} núcleos`]);
      if (fp.memoryMode === 'custom') rows.push(['Memória', `${fp.deviceMemory} GB`]);

      rightSummary.replaceChildren(
        h('div', { class: 'pe-sum-card' },
          h('div', { class: 'pe-sum-head' },
            h('strong', {}, 'Visão Geral'),
            h('button', {
              type: 'button',
              class: 'pe-link-btn',
              onclick: async () => {
                const r = await window.hub.call('generateFingerprint', draft.fingerprint);
                if (!r.error && r.result) {
                  draft.fingerprint = r.result;
                  renderFormBody();
                  renderSummary();
                  toast('Nova impressão digital gerada');
                }
              },
            }, edIcon('shuffle', 14), 'Nova impressão digital')),
          h('div', { class: 'pe-sum-list' }, rows.map(([k, v, cls]) => h('div', { class: 'pe-sum-row' },
            h('span', { class: 'pe-sum-k' }, k),
            h('span', { class: `pe-sum-v ${cls || ''}`, title: v }, v)))),
          h('div', { class: 'pe-sum-foot muted small' },
            'Definir valores padrão em ',
            h('button', {
              type: 'button',
              class: 'pe-inline-link',
              onclick: () => {
                drawer.close();
                window.__perfilhubGoSettingsDefaults();
              },
            }, 'Preferências'), '.')));
    }

    // Constrói um botão segmentado estilo AdsPower
    function segmented(items, current, onChange) {
      return h('div', { class: 'pe-seg', role: 'group' }, items.map(([val, label]) => h('button', {
        type: 'button',
        class: `pe-seg-btn ${current === val ? 'active' : ''}`,
        'aria-pressed': String(current === val),
        onclick: () => onChange(val),
      }, label)));
    }

    // Constrói switch toggle estilo AdsPower (Ruído de hardware, Impressão digital aleatória, etc.)
    function toggleSwitch(label, checked, onChange, extra = null) {
      return h('div', { class: 'pe-switch-item' },
        h('label', { class: 'pe-switch' },
          h('input', { type: 'checkbox', checked, onchange: (e) => onChange(e.target.checked) }),
          h('span', { class: 'pe-slider' }),
          h('span', { class: 'pe-switch-label' }, label)),
        extra);
    }

    // Linha padrão label-esquerda / controle-direita
    function formRow(label, control, { sub, alignStart } = {}) {
      return h('div', { class: `pe-row ${alignStart ? 'start' : ''}` },
        h('div', { class: 'pe-label' }, label),
        h('div', { class: 'pe-ctrl' }, control, sub && h('div', { class: 'muted small pe-hint' }, sub)));
    }

    // Atualiza códigos 2FA (TOTP) de todas as plataformas com chave preenchida
    async function refreshTotps() {
      let changed = false;
      for (let i = 0; i < draft.platforms.length; i++) {
        const key = (draft.platforms[i].twoFactorKey || '').trim();
        if (!key) {
          if (ui.totpCache.has(i)) { ui.totpCache.delete(i); changed = true; }
          continue;
        }
        const r = await window.hub.call('getTotp', key);
        if (!r.error && r.result) {
          ui.totpCache.set(i, r.result);
          changed = true;
        } else if (ui.totpCache.has(i)) {
          ui.totpCache.delete(i);
          changed = true;
        }
      }
      if (changed) {
        draft.platforms.forEach((_, i) => {
          const badge = leftScroll.querySelector(`[data-totp-idx="${i}"]`);
          if (!badge) return;
          const t = ui.totpCache.get(i);
          if (t) {
            badge.hidden = false;
            badge.querySelector('.pe-totp-code').textContent = `${t.code.slice(0, 3)} ${t.code.slice(3)}`;
            badge.querySelector('.pe-totp-sec').textContent = `${t.remaining}s`;
          } else {
            badge.hidden = true;
          }
        });
      }
    }

    // Helpers de validação visual de cookies
    function cookieBadgeInfo() {
      const txt = (draft.cookies || '').trim();
      if (!txt) return null;
      try {
        if (txt.startsWith('[') || txt.startsWith('{')) {
          const parsed = JSON.parse(txt);
          const list = Array.isArray(parsed) ? parsed : parsed.cookies;
          if (Array.isArray(list)) return { ok: true, text: `${list.length} cookie(s) JSON` };
        }
        const lines = txt.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#') && l.split('\t').length >= 7);
        if (lines.length) return { ok: true, text: `${lines.length} cookie(s) Netscape` };
        return { ok: false, text: 'Formato de cookie inválido' };
      } catch {
        return { ok: false, text: 'JSON incompleto ou inválido' };
      }
    }

    function renderFormBody() {
      const fp = draft.fingerprint;
      const curState = window.__perfilhubState();
      const chrome = curState.env.browserKind === 'chrome';
      const scrollTop = leftScroll.scrollTop;

      /* ================= SEÇÃO 1: GERAL ================= */
      const nameCounter = h('span', { class: 'pe-counter num' }, `${draft.name.length} / 100`);
      const nameInput = h('input', {
        name: 'name',
        value: draft.name,
        maxlength: 100,
        placeholder: 'Ex.: P1 JOÃO - Eliane Moreira',
        'data-focus': !isEdit,
        oninput: (e) => {
          draft.name = e.target.value;
          nameCounter.textContent = `${draft.name.length} / 100`;
        },
      });

      const notesCounter = h('span', { class: 'pe-counter-area num' }, `${draft.notes.length} / 2000`);
      const notesArea = h('textarea', {
        name: 'notes',
        maxlength: 2000,
        rows: 3,
        placeholder: 'Indique as notas',
        value: draft.notes,
        oninput: (e) => {
          draft.notes = e.target.value;
          notesCounter.textContent = `${draft.notes.length} / 2000`;
        },
      });

      const cookieStatus = h('span', { class: 'pe-cookie-badge small' });
      const updateCookieStatus = () => {
        const info = cookieBadgeInfo();
        if (!info) { cookieStatus.textContent = ''; cookieStatus.className = 'pe-cookie-badge small'; return; }
        cookieStatus.textContent = info.text;
        cookieStatus.className = `pe-cookie-badge small ${info.ok ? 'ok' : 'bad'}`;
      };
      updateCookieStatus();

      const cookieArea = h('textarea', {
        class: 'pe-mono',
        rows: 5,
        spellcheck: 'false',
        placeholder: 'Cole os cookies em formato JSON ([{\"name\":\"...\",\"value\":\"...\",\"domain\":\"...\"}]) ou Netscape',
        value: draft.cookies,
        oninput: (e) => {
          draft.cookies = e.target.value;
          updateCookieStatus();
        },
      });

      const osCards = h('div', { class: 'pe-os-grid' }, Object.entries(C.os).map(([osId, info]) => {
        const active = fp.os === osId;
        return h('div', { class: `pe-os-card ${active ? 'active' : ''}` },
          h('button', {
            type: 'button',
            class: 'pe-os-pick',
            title: info.label,
            onclick: async () => {
              fp.os = osId;
              fp.osVersion = info.versions[osId === 'windows' ? 1 : 0];
              fp.fonts = [...(C.fonts[osId] || C.fonts.windows)];
              const r = await window.hub.call('generateUserAgent', { os: fp.os, osVersion: fp.osVersion, kernelVersion: fp.kernelVersion, uaVersion: fp.uaVersion });
              if (!r.error && r.result) fp.userAgent = r.result;
              // Ajusta WebGL compatível com o SO escolhido
              const vendorPool = {
                windows: 'Google Inc. (AMD)',
                macos: 'Google Inc. (Apple)',
                linux: 'Google Inc. (Mesa)',
                android: 'Google Inc. (Qualcomm)',
                ios: 'Apple Inc.',
              }[osId] || 'Google Inc. (AMD)';
              fp.webglVendor = vendorPool;
              fp.webglRenderer = (C.webgl[vendorPool] || [])[0] || '';
              renderFormBody();
              renderSummary();
            },
          },
          h('span', { class: `pe-os-check ${active ? 'on' : ''}` }, active ? edIcon('check', 11) : ''),
          svgPath(OS_ICONS[osId], 18)),
          active && h('select', {
            class: 'pe-os-ver',
            'aria-label': `Versão do ${info.label}`,
            onchange: async (e) => {
              fp.osVersion = e.target.value;
              const r = await window.hub.call('generateUserAgent', { os: fp.os, osVersion: fp.osVersion, kernelVersion: fp.kernelVersion, uaVersion: fp.uaVersion });
              if (!r.error && r.result) fp.userAgent = r.result;
              renderFormBody();
              renderSummary();
            },
          }, options(info.versions.map((v) => [v, v]), fp.osVersion)));
      }));

      const secGeral = h('section', { id: 'sec-geral', class: 'pe-section' },
        formRow('Nome', h('div', { class: 'pe-input-wrap' }, nameInput, nameCounter)),
        formRow('Grupo e Cor', h('div', { class: 'pe-inline-pair' },
          h('select', {
            name: 'groupId',
            onchange: (e) => { draft.groupId = e.target.value; },
          }, options([['', 'Sem grupo'], ...curState.groups.map((g) => [g.id, g.name])], draft.groupId)),
          h('div', { class: 'colors' }, COLORS.map(([c, label]) => h('input', {
            type: 'radio',
            name: 'color',
            value: c,
            'aria-label': label,
            title: label,
            checked: draft.color === c,
            style: `--c:${c}`,
            onchange: () => { draft.color = c; },
          }))))),
        formRow('Browser Kernel', h('div', { class: 'pe-stack' },
          h('div', { class: 'pe-inline-row' },
            h('select', {
              class: 'pe-w-auto',
              onchange: (e) => { fp.kernel = e.target.value; renderSummary(); },
            }, options(C.kernels.map((k) => [k.id, k.label]), fp.kernel)),
            h('select', {
              class: 'pe-w-auto',
              'aria-label': 'Versão do Chrome',
              onchange: async (e) => {
                fp.kernelVersion = e.target.value;
                const r = await window.hub.call('generateUserAgent', { os: fp.os, osVersion: fp.osVersion, kernelVersion: fp.kernelVersion, uaVersion: fp.uaVersion });
                if (!r.error && r.result) fp.userAgent = r.result;
                renderFormBody();
                renderSummary();
              },
            }, options(C.kernelVersions.map((v) => [v, `Chrome ${v}`]), fp.kernelVersion))),
          h('span', { class: 'pe-kernel-sub small' }, `Cromado Chrome ${fp.kernelVersion}`))),
        formRow('Sistema Operacional', osCards),
        formRow('User-Agent', h('div', { class: 'pe-ua-row' },
          h('select', {
            class: 'pe-ua-ver',
            'aria-label': 'Versão do User-Agent',
            onchange: async (e) => {
              fp.uaVersion = e.target.value;
              const r = await window.hub.call('generateUserAgent', { os: fp.os, osVersion: fp.osVersion, kernelVersion: fp.kernelVersion, uaVersion: fp.uaVersion });
              if (!r.error && r.result) fp.userAgent = r.result;
              renderFormBody();
              renderSummary();
            },
          }, options([['all', 'Todo'], ...C.kernelVersions.map((v) => [v, `Chrome ${v}`])], fp.uaVersion)),
          h('div', { class: 'pe-ua-box' },
            h('input', {
              value: fp.userAgent || '',
              'aria-label': 'User-Agent',
              oninput: (e) => { fp.userAgent = e.target.value; renderSummary(); },
            }),
            h('button', {
              type: 'button',
              class: 'icon-btn',
              title: 'Copiar User-Agent',
              onclick: async () => { await window.hub.call('copyText', fp.userAgent || ''); toast('User-Agent copiado'); },
            }, icon('copy')),
            h('button', {
              type: 'button',
              class: 'icon-btn',
              title: 'Gerar novo User-Agent',
              onclick: async () => {
                const r = await window.hub.call('generateUserAgent', { os: fp.os, osVersion: fp.osVersion, kernelVersion: fp.kernelVersion, uaVersion: fp.uaVersion });
                if (!r.error && r.result) { fp.userAgent = r.result; renderFormBody(); renderSummary(); }
              },
            }, edIcon('shuffle', 15))))),
        formRow('Cookie', h('div', { class: 'pe-stack' },
          cookieArea,
          h('div', { class: 'pe-cookie-actions' },
            cookieStatus,
            h('span', { class: 'spacer' }),
            h('button', {
              type: 'button',
              class: 'pe-link-btn muted',
              onclick: () => {
                draft.cookies = originalCookies;
                cookieArea.value = originalCookies;
                updateCookieStatus();
                toast(originalCookies ? 'Cookies restaurados ao valor salvo' : 'Campo de cookies limpo');
              },
            }, edIcon('undo', 14), 'Restaurar os cookie'),
            h('button', {
              type: 'button',
              class: 'pe-link-btn',
              onclick: () => openMergeCookiesModal(draft.cookies, (mergedJson) => {
                draft.cookies = mergedJson;
                cookieArea.value = mergedJson;
                updateCookieStatus();
              }),
            }, edIcon('merge', 14), 'Mesclar cookie'),
            draft.cookies && h('button', {
              type: 'button',
              class: 'pe-link-btn muted',
              onclick: async () => { await window.hub.call('copyText', draft.cookies); toast('Cookies copiados'); },
            }, icon('copy'), 'Copiar'))), { alignStart: true }),
        formRow('Observação', h('div', { class: 'pe-area-wrap' }, notesArea, notesCounter), { alignStart: true }));

      /* ================= SEÇÃO 2: PROXY ================= */
      const px = draft.proxy;
      const runInlineCheck = async () => {
        ui.checkingProxy = true;
        renderFormBody();
        const arg = px.mode === 'saved'
          ? { proxyId: draft.proxyId, checker: px.checker }
          : { type: px.type, host: px.host, port: px.port, username: px.username, password: px.password, checker: px.checker };
        const r = await window.hub.call('checkProxyInline', arg);
        ui.checkingProxy = false;
        if (r.error) {
          px.check = { ok: false, at: Date.now(), error: r.error };
        } else {
          px.check = r.result;
        }
        renderFormBody();
      };

      const checkResultEl = px.check && h('div', { class: `pe-proxy-res ${px.check.ok ? 'ok' : 'bad'}` },
        px.check.ok
          ? [
            h('strong', { class: 'num' }, px.check.ip),
            px.check.country && ` · ${[px.check.city, px.check.country].filter(Boolean).join(', ')}`,
            px.check.timezone && ` · ${px.check.timezone}`,
            ` · ${px.check.ms} ms`,
          ]
          : `Falhou: ${px.check.error}`);

      const proxySavedSelect = h('select', {
        name: 'proxyId',
        onchange: (e) => {
          draft.proxyId = e.target.value;
          if (draft.proxyId) px.mode = 'saved';
          px.check = null;
          renderFormBody();
        },
      }, options([['', 'Sem proxy (conexão do computador)'], ...curState.proxies.map((x) => [x.id, `${x.name} (${x.type.toUpperCase()})`])], draft.proxyId));

      const isInlineProxy = px.mode === 'custom' || px.mode === 'rotating';
      const secProxy = h('section', { id: 'sec-proxy', class: 'pe-section' },
        h('div', { class: 'pe-sec-title' }, 'Proxy'),
        formRow('Configuração do proxy', segmented([
          ['custom', 'Personalizado'],
          ['saved', 'Proxies salvos'],
          ['rotating', 'Proxy rotativo'],
          ['none', 'Sem proxy'],
        ], px.mode, (m) => {
          px.mode = m;
          if (m === 'rotating') px.autoRotate = true;
          if (m === 'none') draft.proxyId = '';
          renderFormBody();
        })),
        // Mantém select[name=proxyId] sempre no DOM (visível em Proxies salvos, oculto nos demais modos)
        h('div', { hidden: px.mode !== 'saved', class: 'pe-stack' },
          formRow('Proxy salvo', h('div', { class: 'pe-inline-row' },
            proxySavedSelect,
            btn(ui.checkingProxy ? 'Verificando...' : 'Verificar o Proxy', runInlineCheck, { cls: 'slim', disabled: ui.checkingProxy || !draft.proxyId })),
          { sub: curState.proxies.length ? 'Se o proxy falhar, as páginas não carregam. O perfil não usa sua conexão no lugar dele.' : 'Cadastre proxies na página Proxies ou use o modo Personalizado acima.' }),
          formRow('Verificador de IP', h('select', {
            onchange: (e) => { px.checker = e.target.value; },
          }, options(C.ipCheckers.map((c) => [c.id, c.label]), px.checker))),
          checkResultEl && formRow('', checkResultEl)),
        isInlineProxy && h('div', { class: 'pe-stack' },
          formRow('Tipo proxy', h('select', {
            onchange: (e) => { px.type = e.target.value; px.check = null; renderFormBody(); },
          }, options([['socks5', 'Socks5'], ['http', 'HTTP'], ['https', 'HTTPS']], px.type))),
          formRow('Verificador de IP', h('select', {
            onchange: (e) => { px.checker = e.target.value; },
          }, options(C.ipCheckers.map((c) => [c.id, c.label]), px.checker))),
          formRow('Host:Porto', h('div', { class: 'pe-stack' },
            h('div', { class: 'pe-inline-row' },
              h('div', { class: 'pe-hostport' },
                h('input', {
                  placeholder: 'Ex.: 200.239.212.3 (ou cole host:porta:user:senha)',
                  value: px.host,
                  oninput: (e) => { px.host = e.target.value; },
                  onpaste: (e) => {
                    const parsed = tryParseProxyPaste(e.clipboardData?.getData('text/plain'));
                    if (!parsed) return;
                    e.preventDefault();
                    if (parsed.type) px.type = parsed.type;
                    px.host = parsed.host;
                    px.port = parsed.port;
                    if (parsed.username) px.username = parsed.username;
                    if (parsed.password) px.password = parsed.password;
                    px.check = null;
                    renderFormBody();
                    toast('Dados do proxy preenchidos automaticamente');
                  },
                }),
                h('span', { class: 'pe-colon' }, ':'),
                h('input', {
                  class: 'pe-port',
                  inputmode: 'numeric',
                  placeholder: 'Porta',
                  value: px.port,
                  oninput: (e) => { px.port = e.target.value; },
                })),
              btn(ui.checkingProxy ? 'Verificando...' : 'Verificar o Proxy', runInlineCheck, { disabled: ui.checkingProxy }),
              h('button', {
                type: 'button',
                class: 'icon-btn',
                title: 'Copiar linha do proxy',
                onclick: async () => {
                  const line = px.username
                    ? `${px.type}://${px.username}:${px.password}@${px.host}:${px.port}`
                    : `${px.type}://${px.host}:${px.port}`;
                  await window.hub.call('copyText', line);
                  toast('Proxy copiado');
                },
              }, icon('copy'))),
            checkResultEl)),
          formRow('Nome do utilizador do proxy', h('input', {
            value: px.username,
            autocomplete: 'off',
            placeholder: 'Opcional',
            oninput: (e) => { px.username = e.target.value; },
          })),
          formRow('Senha do Proxy', h('div', { class: 'pe-pass-wrap' },
            h('input', {
              type: ui.showProxyPass ? 'text' : 'password',
              value: px.password,
              autocomplete: 'new-password',
              placeholder: 'Opcional',
              oninput: (e) => { px.password = e.target.value; },
            }),
            h('button', {
              type: 'button',
              class: 'icon-btn',
              title: ui.showProxyPass ? 'Ocultar senha' : 'Mostrar senha',
              onclick: () => { ui.showProxyPass = !ui.showProxyPass; renderFormBody(); },
            }, edIcon(ui.showProxyPass ? 'eyeOff' : 'eye', 16)))),
          formRow('Mudar o URL IP', h('div', { class: 'pe-stack' },
            h('div', { class: 'pe-pass-wrap' },
              h('input', {
                value: px.changeIpUrl,
                placeholder: 'Indique Alterar o URL IP (ex.: https://api.proxy.com/rotate?...)',
                oninput: (e) => { px.changeIpUrl = e.target.value; },
              }),
              h('button', {
                type: 'button',
                class: 'icon-btn',
                title: 'Rotacionar IP agora',
                disabled: ui.rotatingProxy || !px.changeIpUrl.trim(),
                onclick: async () => {
                  ui.rotatingProxy = true;
                  renderFormBody();
                  const r = await window.hub.call('rotateProxyIp', px.changeIpUrl);
                  ui.rotatingProxy = false;
                  renderFormBody();
                  if (r.error) toast(r.error, true);
                  else toast(`IP rotacionado (HTTP ${r.result.status})${r.result.body ? `: ${r.result.body.slice(0, 80)}` : ''}`);
                },
              }, edIcon('refresh', 15))),
            h('label', { class: 'checkline small' },
              h('input', {
                type: 'checkbox',
                checked: px.autoRotate,
                onchange: (e) => { px.autoRotate = e.target.checked; },
              }),
              'Rotacionar IP automaticamente ao abrir o perfil')))),
        px.mode === 'none' && formRow('', h('p', { class: 'muted small' }, 'O perfil usará a conexão direta deste computador.')));

      /* ================= SEÇÃO 3: PLATAFORMA ================= */
      const platformCards = draft.platforms.map((acc, idx) => {
        const totp = ui.totpCache.get(idx);
        const totpBadge = h('button', {
          type: 'button',
          class: 'pe-totp-pill',
          'data-totp-idx': String(idx),
          hidden: !totp,
          title: 'Clique para copiar o código 2FA atual',
          onclick: async () => {
            const cur = ui.totpCache.get(idx);
            if (!cur) return;
            await window.hub.call('copyText', cur.code);
            toast(`Código 2FA ${cur.code} copiado`);
          },
        },
        h('span', { class: 'pe-totp-code num' }, totp ? `${totp.code.slice(0, 3)} ${totp.code.slice(3)}` : ''),
        h('span', { class: 'pe-totp-sec num' }, totp ? `${totp.remaining}s` : ''));

        return h('div', { class: 'pe-plat-wrap' },
          h('div', { class: 'pe-plat-card' },
            formRow(`Plataforma ${idx + 1}`, h('div', { class: 'pe-inline-row' },
              h('span', { class: 'pe-plat-dot', style: `background:${platformBadgeColor(acc.platform)}` }, platformInitial(acc.platform)),
              h('select', {
                onchange: (e) => { acc.platform = e.target.value; renderFormBody(); },
              }, options(C.platforms.map((pl) => [pl.id, pl.label]), acc.platform)))),
            acc.platform === 'custom' && formRow('URL da plataforma', h('input', {
              value: acc.customUrl || '',
              placeholder: 'https://exemplo.com/login',
              oninput: (e) => { acc.customUrl = e.target.value; },
            })),
            formRow('Nome do Utilizador', h('div', { class: 'pe-pass-wrap' },
              h('input', {
                value: acc.username,
                autocomplete: 'off',
                placeholder: 'E-mail ou usuário',
                oninput: (e) => { acc.username = e.target.value; },
              }),
              acc.username && h('button', {
                type: 'button',
                class: 'icon-btn',
                title: 'Copiar usuário',
                onclick: async () => { await window.hub.call('copyText', acc.username); toast('Usuário copiado'); },
              }, icon('copy')))),
            formRow('Senha', h('div', { class: 'pe-pass-wrap' },
              h('input', {
                type: acc.showPass ? 'text' : 'password',
                value: acc.password,
                autocomplete: 'new-password',
                placeholder: 'Senha da conta',
                oninput: (e) => { acc.password = e.target.value; },
              }),
              h('button', {
                type: 'button',
                class: 'icon-btn',
                title: acc.showPass ? 'Ocultar' : 'Mostrar',
                onclick: () => { acc.showPass = !acc.showPass; renderFormBody(); },
              }, edIcon(acc.showPass ? 'eyeOff' : 'eye', 16)),
              acc.password && h('button', {
                type: 'button',
                class: 'icon-btn',
                title: 'Copiar senha',
                onclick: async () => { await window.hub.call('copyText', acc.password); toast('Senha copiada'); },
              }, icon('copy')))),
            formRow('chave 2FA.', h('div', { class: 'pe-stack' },
              h('div', { class: 'pe-pass-wrap' },
                h('input', {
                  class: 'pe-mono',
                  value: acc.twoFactorKey,
                  placeholder: 'Por favor, digite a chave.',
                  oninput: (e) => { acc.twoFactorKey = e.target.value; refreshTotps(); },
                }),
                totpBadge)))),
          h('button', {
            type: 'button',
            class: 'icon-btn pe-plat-del',
            title: 'Remover esta conta',
            onclick: () => {
              draft.platforms.splice(idx, 1);
              ui.totpCache.clear();
              renderFormBody();
              refreshTotps();
            },
          }, icon('trash')));
      });

      const secPlataforma = h('section', { id: 'sec-plataforma', class: 'pe-section' },
        h('div', { class: 'pe-sec-title' }, 'Plataforma'),
        formRow('Plataforma', h('div', { class: 'pe-stack' },
          ...platformCards,
          h('button', {
            type: 'button',
            class: 'pe-add-plat',
            onclick: () => {
              draft.platforms.push({ platform: draft.platforms.length ? 'outlook.com' : 'facebook.com', customUrl: '', username: '', password: '', twoFactorKey: '', showPass: false });
              renderFormBody();
            },
          }, edIcon('merge', 15), 'Adicionar conta da plataforma')), { alignStart: true }),
        formRow('Abas', h('textarea', {
          name: 'startUrls',
          rows: 4,
          placeholder: 'Um endereço por linha (ex.: https://business.facebook.com/...)',
          value: draft.startUrlsText,
          oninput: (e) => { draft.startUrlsText = e.target.value; },
        }), { alignStart: true, sub: 'Páginas abertas automaticamente ao iniciar o perfil.' }));

      /* ================= SEÇÃO 4: IMPRESSÃO DIGITAL ================= */
      const tzSelect = h('select', {
        name: 'timezone',
        onchange: (e) => {
          draft.timezone = e.target.value;
          if (draft.timezone) fp.timezoneMode = 'custom';
          renderSummary();
        },
      }, zoneOptions(draft.timezone));

      const langSelect = h('select', {
        name: 'language',
        onchange: (e) => {
          const val = e.target.value;
          draft.language = val;
          if (val) {
            fp.languageMode = 'custom';
            if (!fp.languages.includes(val)) fp.languages = [val, ...fp.languages.filter((x) => x !== val)];
          }
          renderFormBody();
          renderSummary();
        },
      }, options([['', 'Adicionar idioma...'], ...C.languages], draft.language));

      const screenSelectOptions = [
        ['ua', 'Com base no User-Agent'],
        ...C.screens.desktop.map((s) => [s, s.replace('x', ' × ')]),
        ...C.screens.mobile.map((s) => [s, `${s.replace('x', ' × ')} (Mobile)`]),
      ];
      const windowSizeSelect = h('select', {
        name: 'windowSize',
        onchange: (e) => {
          const v = e.target.value;
          fp.screenPreset = v || 'ua';
          draft.windowSize = v === 'ua' ? '' : v;
          if (v && v.includes('x')) {
            const [w, ht] = v.split('x').map(Number);
            fp.screenWidth = w;
            fp.screenHeight = ht;
          }
          renderSummary();
        },
      }, options(screenSelectOptions, fp.screenPreset || 'ua'));

      const vendorRenderers = C.webgl[fp.webglVendor] || [];
      const rendererList = vendorRenderers.includes(fp.webglRenderer) || !fp.webglRenderer
        ? vendorRenderers
        : [fp.webglRenderer, ...vendorRenderers];

      const secFingerprint = h('section', { id: 'sec-fingerprint', class: 'pe-section' },
        h('div', { class: 'pe-sec-title' }, 'Impressão Digital'),
        formRow('WebRTC', h('div', { class: 'pe-stack' },
          segmented(WEBRTC_LABELS, fp.webrtc, (v) => { fp.webrtc = v; renderFormBody(); renderSummary(); }),
          fp.webrtc === 'replace' && h('input', {
            value: fp.webrtcCustomIp || '',
            placeholder: 'IP público personalizado (deixe em branco para usar o IP do proxy)',
            oninput: (e) => { fp.webrtcCustomIp = e.target.value; },
          }))),
        formRow('Fuso horário', h('div', { class: 'pe-stack' },
          segmented([['ip', 'Com base no IP'], ['real', 'Real'], ['custom', 'Personalizado']], fp.timezoneMode, (v) => {
            fp.timezoneMode = v;
            renderFormBody();
            renderSummary();
          }),
          h('div', { hidden: fp.timezoneMode !== 'custom' }, tzSelect))),
        formRow('Localização', h('div', { class: 'pe-stack' },
          segmented([['ip', 'Com base no IP'], ['custom', 'Personalizado'], ['block', 'Bloquear']], fp.locationMode, (v) => {
            fp.locationMode = v;
            renderFormBody();
            renderSummary();
          }),
          fp.locationMode !== 'block' && h('div', { class: 'pe-radios' },
            h('label', { class: 'checkline' },
              h('input', {
                type: 'radio',
                name: '__loc_perm',
                checked: fp.locationPermission === 'block',
                onchange: () => { fp.locationPermission = 'block'; renderSummary(); },
              }),
              'O site não pode acessar sua localização.'),
            h('label', { class: 'checkline' },
              h('input', {
                type: 'radio',
                name: '__loc_perm',
                checked: fp.locationPermission === 'ask',
                onchange: () => { fp.locationPermission = 'ask'; renderSummary(); },
              }),
              'O site solicitará sua localização quando necessário.'),
            h('label', { class: 'checkline' },
              h('input', {
                type: 'radio',
                name: '__loc_perm',
                checked: fp.locationPermission === 'allow',
                onchange: () => { fp.locationPermission = 'allow'; renderSummary(); },
              }),
              'Permitir acesso automático à localização.')),
          fp.locationMode === 'custom' && h('div', { class: 'pe-geo-grid' },
            h('label', { class: 'field' }, h('span', {}, 'Latitude'), h('input', {
              value: fp.latitude || '',
              placeholder: '-23.5505',
              oninput: (e) => { fp.latitude = e.target.value; renderSummary(); },
            })),
            h('label', { class: 'field' }, h('span', {}, 'Longitude'), h('input', {
              value: fp.longitude || '',
              placeholder: '-46.6333',
              oninput: (e) => { fp.longitude = e.target.value; renderSummary(); },
            })),
            h('label', { class: 'field' }, h('span', {}, 'Precisão (m)'), h('input', {
              type: 'number',
              min: 1,
              max: 10000,
              value: String(fp.accuracy || 100),
              oninput: (e) => { fp.accuracy = Number(e.target.value) || 100; },
            })))), { alignStart: true }),
        formRow('Língua', h('div', { class: 'pe-stack' },
          segmented([['ip', 'Com base no IP'], ['custom', 'Personalizado']], fp.languageMode, (v) => {
            fp.languageMode = v;
            renderFormBody();
            renderSummary();
          }),
          h('div', { hidden: fp.languageMode !== 'custom', class: 'pe-stack' },
            h('div', { class: 'pe-chips' }, (fp.languages || []).map((code, i) => h('span', { class: 'pe-chip' },
              code,
              fp.languages.length > 1 && h('button', {
                type: 'button',
                'aria-label': `Remover ${code}`,
                onclick: () => {
                  fp.languages.splice(i, 1);
                  draft.language = fp.languages[0] || '';
                  renderFormBody();
                  renderSummary();
                },
              }, '×')))),
            langSelect))),
        formRow('Idioma de exibição', h('div', { class: 'pe-stack' },
          segmented([['based_on_language', 'Com base no Idioma'], ['real', 'Real'], ['custom', 'Personalizado']], fp.displayLanguageMode, (v) => {
            fp.displayLanguageMode = v;
            renderFormBody();
            renderSummary();
          }),
          fp.displayLanguageMode === 'custom' && h('select', {
            onchange: (e) => { fp.displayLanguage = e.target.value; renderSummary(); },
          }, options([['', 'Do sistema'], ...C.languages], fp.displayLanguage)))),
        formRow('Resolução do Ecrã', h('div', { class: 'pe-stack' },
          segmented([['preset', 'Predefinido'], ['custom', 'Personalizado']], fp.screenMode, (v) => {
            fp.screenMode = v;
            renderFormBody();
            renderSummary();
          }),
          h('div', { hidden: fp.screenMode !== 'preset' }, windowSizeSelect),
          fp.screenMode === 'custom' && h('div', { class: 'pe-inline-row' },
            h('input', {
              type: 'number',
              min: 320,
              max: 7680,
              style: 'width:110px',
              value: String(fp.screenWidth || 1920),
              'aria-label': 'Largura',
              oninput: (e) => { fp.screenWidth = Number(e.target.value) || 1920; draft.windowSize = `${fp.screenWidth}x${fp.screenHeight}`; renderSummary(); },
            }),
            h('span', { class: 'muted' }, '×'),
            h('input', {
              type: 'number',
              min: 240,
              max: 4320,
              style: 'width:110px',
              value: String(fp.screenHeight || 1080),
              'aria-label': 'Altura',
              oninput: (e) => { fp.screenHeight = Number(e.target.value) || 1080; draft.windowSize = `${fp.screenWidth}x${fp.screenHeight}`; renderSummary(); },
            })))),
        formRow('Tipos de Letra', h('div', { class: 'pe-stack' },
          segmented([['default', 'Predefinição'], ['custom', 'Personalizado']], fp.fontsMode, (v) => {
            fp.fontsMode = v;
            if (v === 'custom' && (!fp.fonts || !fp.fonts.length)) fp.fonts = [...(C.fonts[fp.os] || C.fonts.windows)];
            renderFormBody();
            renderSummary();
          }),
          fp.fontsMode === 'custom' && h('div', { class: 'pe-subbox' },
            h('div', { class: 'pe-chips' }, (fp.fonts || []).map((f, i) => h('span', { class: 'pe-chip' },
              f,
              h('button', {
                type: 'button',
                onclick: () => { fp.fonts.splice(i, 1); renderFormBody(); renderSummary(); },
              }, '×')))),
            h('div', { class: 'pe-inline-row' },
              h('input', {
                placeholder: 'Adicionar fonte (ex.: Segoe UI)',
                value: ui.newFontInput,
                oninput: (e) => { ui.newFontInput = e.target.value; },
                onkeydown: (e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  const val = ui.newFontInput.trim();
                  if (val && !fp.fonts.includes(val)) fp.fonts.push(val);
                  ui.newFontInput = '';
                  renderFormBody();
                  renderSummary();
                },
              }),
              btn('Adicionar', () => {
                const val = ui.newFontInput.trim();
                if (val && !fp.fonts.includes(val)) fp.fonts.push(val);
                ui.newFontInput = '';
                renderFormBody();
                renderSummary();
              }, { cls: 'slim' }),
              btn('Padrão do SO', () => {
                fp.fonts = [...(C.fonts[fp.os] || C.fonts.windows)];
                renderFormBody();
                renderSummary();
              }, { cls: 'slim' })))), { alignStart: true }),
        formRow('Ruído de hardware', h('div', { class: 'pe-stack' },
          h('div', { class: 'pe-noise-row' },
            toggleSwitch('Canvas', fp.canvas === 'noise', (on) => { fp.canvas = on ? 'noise' : 'real'; renderSummary(); }),
            toggleSwitch('Imagem WebGL', fp.webglImage === 'noise', (on) => { fp.webglImage = on ? 'noise' : 'real'; renderSummary(); }),
            toggleSwitch('AudioContext', fp.audioContext === 'noise', (on) => { fp.audioContext = on ? 'noise' : 'real'; renderSummary(); }),
            toggleSwitch(
              `Dispositivo Multimídia [${fp.mediaDevicesMode === 'custom' ? 'Personalizado' : 'Auto'}]`,
              fp.mediaDevices === 'noise',
              (on) => { fp.mediaDevices = on ? 'noise' : 'real'; renderFormBody(); renderSummary(); },
              fp.mediaDevices === 'noise' && h('button', {
                type: 'button',
                class: 'pe-inline-link',
                onclick: () => { ui.editMediaDevices = !ui.editMediaDevices; renderFormBody(); },
              }, ui.editMediaDevices ? 'Ocultar' : 'Editar'),
            ),
            toggleSwitch('ClientRects', fp.clientRects === 'noise', (on) => { fp.clientRects = on ? 'noise' : 'real'; renderSummary(); }),
            toggleSwitch('SpeechVoices', fp.speechVoices === 'noise', (on) => { fp.speechVoices = on ? 'noise' : 'real'; renderSummary(); })),
          fp.mediaDevices === 'noise' && ui.editMediaDevices && h('div', { class: 'pe-subbox' },
            segmented([['auto', 'Automático'], ['custom', 'Personalizado']], fp.mediaDevicesMode, (m) => {
              fp.mediaDevicesMode = m;
              renderFormBody();
              renderSummary();
            }),
            fp.mediaDevicesMode === 'custom' && h('div', { class: 'pe-geo-grid' },
              h('label', { class: 'field' }, h('span', {}, 'Microfones'), h('input', {
                type: 'number', min: 0, max: 8, value: String(fp.mediaDevicesConfig.microphones),
                oninput: (e) => { fp.mediaDevicesConfig.microphones = Number(e.target.value) || 0; renderSummary(); },
              })),
              h('label', { class: 'field' }, h('span', {}, 'Alto-falantes'), h('input', {
                type: 'number', min: 0, max: 8, value: String(fp.mediaDevicesConfig.speakers),
                oninput: (e) => { fp.mediaDevicesConfig.speakers = Number(e.target.value) || 0; renderSummary(); },
              })),
              h('label', { class: 'field' }, h('span', {}, 'Câmeras'), h('input', {
                type: 'number', min: 0, max: 8, value: String(fp.mediaDevicesConfig.cameras),
                oninput: (e) => { fp.mediaDevicesConfig.cameras = Number(e.target.value) || 0; renderSummary(); },
              }))))), { alignStart: true }),
        formRow('Metadados WebGL', h('div', { class: 'pe-stack' },
          segmented([['real', 'Real'], ['custom', 'Personalizado']], fp.webglMetadata, (v) => {
            fp.webglMetadata = v;
            renderFormBody();
            renderSummary();
          }),
          fp.webglMetadata === 'custom' && h('div', { class: 'pe-subbox' },
            formRow('Fornecedor', h('select', {
              onchange: (e) => {
                fp.webglVendor = e.target.value;
                fp.webglRenderer = (C.webgl[fp.webglVendor] || [])[0] || '';
                renderFormBody();
                renderSummary();
              },
            }, options(Object.keys(C.webgl).map((v) => [v, v]), fp.webglVendor))),
            formRow('Renderizador', h('div', { class: 'pe-pass-wrap' },
              h('select', {
                onchange: (e) => { fp.webglRenderer = e.target.value; renderSummary(); },
              }, options(rendererList.map((r) => [r, r]), fp.webglRenderer)),
              h('button', {
                type: 'button',
                class: 'icon-btn',
                title: 'Sortear renderizador',
                onclick: () => {
                  const list = C.webgl[fp.webglVendor] || [];
                  if (list.length) fp.webglRenderer = list[Math.floor(Math.random() * list.length)];
                  renderFormBody();
                  renderSummary();
                },
              }, edIcon('shuffle', 15)))))), { alignStart: true }),
        formRow('WebGPU', segmented([
          ['based_on_webgl', 'Com base no WebGL'],
          ['real', 'Real'],
          ['disabled', 'Desativado'],
        ], fp.webgpu, (v) => { fp.webgpu = v; renderSummary(); })),
        formRow('', h('button', {
          type: 'button',
          class: 'pe-link-btn muted',
          onclick: () => { ui.showMoreFp = !ui.showMoreFp; renderFormBody(); },
        }, ui.showMoreFp ? 'Mostrar menos' : 'Mostrar mais', edIcon(ui.showMoreFp ? 'chevUp' : 'chevDown', 14))),
        ui.showMoreFp && h('div', { class: 'pe-stack pe-more-box' },
          formRow('CPU (Núcleos)', h('div', { class: 'pe-inline-row' },
            segmented([['real', 'Real'], ['custom', 'Personalizado']], fp.cpuMode, (v) => { fp.cpuMode = v; renderFormBody(); renderSummary(); }),
            fp.cpuMode === 'custom' && h('select', {
              class: 'pe-w-auto',
              onchange: (e) => { fp.cpuCores = Number(e.target.value); renderSummary(); },
            }, options([2, 4, 6, 8, 12, 16, 24].map((n) => [String(n), `${n} núcleos`]), String(fp.cpuCores))))),
          formRow('Memória (RAM)', h('div', { class: 'pe-inline-row' },
            segmented([['real', 'Real'], ['custom', 'Personalizado']], fp.memoryMode, (v) => { fp.memoryMode = v; renderFormBody(); renderSummary(); }),
            fp.memoryMode === 'custom' && h('select', {
              class: 'pe-w-auto',
              onchange: (e) => { fp.deviceMemory = Number(e.target.value); renderSummary(); },
            }, options([2, 4, 8, 16, 32].map((n) => [String(n), `${n} GB`]), String(fp.deviceMemory))))),
          formRow('Nome do dispositivo', h('div', { class: 'pe-pass-wrap' },
            h('input', {
              value: fp.deviceName || '',
              oninput: (e) => { fp.deviceName = e.target.value; },
            }),
            h('button', {
              type: 'button',
              class: 'icon-btn',
              title: 'Gerar nome aleatório',
              onclick: () => {
                fp.deviceName = `DESKTOP-${Math.random().toString(16).slice(2, 9).toUpperCase()}`;
                renderFormBody();
              },
            }, edIcon('shuffle', 15)))),
          formRow('Endereço MAC', h('div', { class: 'pe-pass-wrap' },
            h('input', {
              class: 'pe-mono',
              value: fp.macAddress || '',
              oninput: (e) => { fp.macAddress = e.target.value; },
            }),
            h('button', {
              type: 'button',
              class: 'icon-btn',
              title: 'Gerar MAC aleatório',
              onclick: () => {
                const hex = () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0').toUpperCase();
                fp.macAddress = ['02', hex(), hex(), hex(), hex(), hex()].join('-');
                renderFormBody();
              },
            }, edIcon('shuffle', 15)))),
          formRow('Do Not Track', segmented([['default', 'Predefinido'], ['open', 'Abrir'], ['close', 'Fechar']], fp.doNotTrack, (v) => {
            fp.doNotTrack = v;
            renderFormBody();
          })),
          formRow('Proteção contra scan de portas', h('div', { class: 'pe-stack' },
            toggleSwitch('Bloquear sites externos de escanear portas locais (localhost)', fp.portScanProtection, (on) => {
              fp.portScanProtection = on;
              renderFormBody();
            }),
            fp.portScanProtection && h('input', {
              value: fp.portScanAllowList || '',
              placeholder: 'Portas permitidas separadas por vírgula (opcional, ex.: 3000, 8080)',
              oninput: (e) => { fp.portScanAllowList = e.target.value; },
            }))),
          formRow('Aceleração de hardware', segmented([['default', 'Predefinido'], ['enabled', 'Ativado'], ['disabled', 'Desativado']], fp.hardwareAcceleration, (v) => {
            fp.hardwareAcceleration = v;
            renderFormBody();
          }))));

      /* ================= SEÇÃO 5: AVANÇADO ================= */
      const adv = draft.advanced;
      const extChecks = curState.extensions.map((e) => h('label', { class: 'checkline' },
        h('input', {
          type: 'checkbox',
          name: 'extensionIds',
          value: e.id,
          checked: draft.extensionIds.includes(e.id),
          onchange: (ev) => {
            if (ev.target.checked) {
              if (!draft.extensionIds.includes(e.id)) draft.extensionIds.push(e.id);
              adv.extensionsMode = 'custom';
            } else {
              draft.extensionIds = draft.extensionIds.filter((x) => x !== e.id);
            }
          },
        }),
        `${e.name} ${e.version}`,
        e.enabledForTeam && h('span', { class: 'tag ok' }, 'Equipe')));

      const ds = adv.dataSync;
      const bc = adv.browserConfig;

      const secAvancado = h('section', { id: 'sec-avancado', class: 'pe-section' },
        h('div', { class: 'pe-sec-title' }, 'Avançado'),
        formRow('Extensões', h('div', { class: 'pe-stack' },
          h('select', {
            onchange: (e) => { adv.extensionsMode = e.target.value; renderFormBody(); },
          }, options([
            ['team', 'Usar extensões da equipe'],
            ['custom', 'Personalizar extensões'],
            ['disabled', 'Desativado'],
          ], adv.extensionsMode)),
          h('p', { class: 'muted small' }, chrome
            ? 'No Google Chrome, abra o perfil e instale extensões pela Chrome Web Store (elas ficam isoladas neste perfil).'
            : adv.extensionsMode === 'team'
              ? 'As extensões habilitadas em [Extensões - Extensões da equipe] serão instaladas no perfil.'
              : adv.extensionsMode === 'disabled'
                ? 'Nenhuma extensão da biblioteca será carregada neste perfil.'
                : 'Escolha abaixo quais extensões da biblioteca serão carregadas neste perfil.'),
          h('div', { class: 'pe-subbox', hidden: adv.extensionsMode !== 'custom' || chrome },
            extChecks.length ? extChecks : h('p', { class: 'muted small' }, 'Nenhuma extensão na biblioteca. Adicione na página Extensões.'))), { alignStart: true }),
        formRow('Sincronização de dados', h('div', { class: 'pe-stack' },
          segmented([['global', 'Usar configurações globais'], ['custom', 'Personalizar']], adv.dataSyncMode, (v) => {
            adv.dataSyncMode = v;
            renderFormBody();
          }),
          adv.dataSyncMode === 'custom' && h('div', { class: 'pe-subbox pe-check-grid' },
            ...[
              ['bookmarks', 'Favoritos'],
              ['history', 'Histórico'],
              ['passwords', 'Senhas salvas'],
              ['extensions', 'Extensões'],
              ['cookies', 'Cookies'],
              ['localStorage', 'LocalStorage / Dados de sites'],
              ['clearCacheOnClose', 'Limpar cache ao fechar o perfil'],
            ].map(([k, label]) => h('label', { class: 'checkline' },
              h('input', { type: 'checkbox', checked: Boolean(ds[k]), onchange: (e) => { ds[k] = e.target.checked; } }),
              label)))), { alignStart: true }),
        formRow('Configuração do Navegador', h('div', { class: 'pe-stack' },
          segmented([['global', 'Usar configurações globais'], ['custom', 'Personalizar']], adv.browserConfigMode, (v) => {
            adv.browserConfigMode = v;
            renderFormBody();
          }),
          h('div', { class: 'pe-subbox pe-stack', hidden: adv.browserConfigMode !== 'custom' },
            h('div', { class: 'pe-check-grid' },
              h('label', { class: 'checkline' },
                h('input', { type: 'checkbox', name: 'restoreTabs', checked: Boolean(bc.restoreTabs), onchange: (e) => { bc.restoreTabs = e.target.checked; } }),
                'Reabrir as abas da última sessão'),
              ...[
                ['showStartPage', 'Abrir página inicial do perfil (IP / 2FA / Impressão Digital)'],
                ['blockNotifications', 'Bloquear notificações de sites'],
                ['blockPopups', 'Bloquear pop-ups'],
                ['muteAudio', 'Silenciar áudio do navegador'],
                ['disableImages', 'Não carregar imagens'],
                ['disablePasswordSave', 'Desativar salvamento de senhas'],
              ].map(([k, label]) => h('label', { class: 'checkline' },
                h('input', { type: 'checkbox', checked: k === 'showStartPage' ? bc[k] !== false : Boolean(bc[k]), onchange: (e) => { bc[k] = e.target.checked; } }),
                label))),
            h('label', { class: 'field' },
              h('span', {}, 'Argumentos extras do Chromium (opcional)'),
              h('input', {
                class: 'pe-mono',
                value: bc.extraArgs || '',
                placeholder: 'Ex.: --disable-notifications --force-dark-mode',
                oninput: (e) => { bc.extraArgs = e.target.value; },
              })))), { alignStart: true }),
        formRow('Impressão digital aleatória', toggleSwitch(
          'Ativado: Uma nova impressão digital será gerada aleatoriamente a cada inicialização, ignorando algumas configurações existentes.',
          Boolean(fp.randomOnLaunch),
          (on) => { fp.randomOnLaunch = on; },
        )));

      leftScroll.replaceChildren(secGeral, secProxy, secPlataforma, secFingerprint, secAvancado);
      leftScroll.scrollTop = scrollTop;
    }

    // Scroll-spy preciso usando coordenadas reais relativas ao contêiner rolável
    leftScroll.addEventListener('scroll', () => {
      const containerTop = leftScroll.getBoundingClientRect().top;
      const atBottom = leftScroll.scrollTop + leftScroll.clientHeight >= leftScroll.scrollHeight - 16;
      let current = SECTIONS[0][0];
      if (atBottom) {
        current = SECTIONS[SECTIONS.length - 1][0];
      } else {
        for (const [id] of SECTIONS) {
          const el = leftScroll.querySelector(`#${id}`);
          if (el && (el.getBoundingClientRect().top - containerTop) <= 80) current = id;
        }
      }
      if (current !== ui.activeTab) {
        ui.activeTab = current;
        refreshNav();
      }
    });

    const form = h('form', {
      novalidate: true,
      class: 'pe-form',
      onsubmit: async (e) => {
        e.preventDefault();
        errorEl.textContent = '';
        submitBtn.disabled = true;

        // Lê quaisquer campos manipulados diretamente no DOM (ex.: testes automatizados)
        const f = new FormData(form);
        const domName = f.get('name');
        if (domName !== null) draft.name = String(domName);
        const domColor = f.get('color');
        if (domColor) draft.color = String(domColor);
        const domGroup = f.get('groupId');
        if (domGroup !== null) draft.groupId = String(domGroup);
        const domUrls = f.get('startUrls');
        if (domUrls !== null) draft.startUrlsText = String(domUrls);
        const domNotes = f.get('notes');
        if (domNotes !== null) draft.notes = String(domNotes);
        const domTz = f.get('timezone');
        if (domTz && domTz !== draft.timezone) {
          draft.timezone = String(domTz);
          draft.fingerprint.timezoneMode = 'custom';
        }
        const domLang = f.get('language');
        if (domLang && domLang !== draft.language) {
          draft.language = String(domLang);
          draft.fingerprint.languageMode = 'custom';
          draft.fingerprint.languages = [String(domLang)];
        }
        const domProxyId = f.get('proxyId');
        if (domProxyId && domProxyId !== draft.proxyId) {
          draft.proxyId = String(domProxyId);
          draft.proxy.mode = 'saved';
        }
        const domSize = f.get('windowSize');
        if (domSize && domSize !== draft.fingerprint.screenPreset) {
          draft.fingerprint.screenPreset = String(domSize);
          draft.windowSize = domSize === 'ua' ? '' : String(domSize);
        }
        const domExts = f.getAll('extensionIds').map(String);
        if (domExts.length) {
          draft.extensionIds = domExts;
          if (draft.advanced.extensionsMode !== 'custom') draft.advanced.extensionsMode = 'custom';
        } else if (draft.advanced.extensionsMode === 'custom') {
          draft.extensionIds = [];
        }

        const payload = {
          id: draft.id,
          name: draft.name,
          color: draft.color,
          groupId: draft.groupId || null,
          proxyId: draft.proxy.mode === 'saved' ? (draft.proxyId || null) : null,
          proxy: {
            mode: draft.proxy.mode,
            type: draft.proxy.type,
            checker: draft.proxy.checker,
            host: draft.proxy.host,
            port: draft.proxy.port ? Number(draft.proxy.port) : null,
            username: draft.proxy.username,
            password: draft.proxy.password,
            changeIpUrl: draft.proxy.changeIpUrl,
            autoRotate: draft.proxy.autoRotate,
            check: draft.proxy.check,
          },
          platforms: draft.platforms.map(({ showPass, ...rest }) => rest),
          cookies: draft.cookies,
          startUrls: draft.startUrlsText,
          restoreTabs: draft.advanced.browserConfigMode === 'custom'
            ? Boolean(draft.advanced.browserConfig.restoreTabs)
            : Boolean(window.__perfilhubState().settings.globalBrowserConfig?.restoreTabs),
          timezone: draft.timezone,
          language: draft.language,
          windowSize: draft.windowSize,
          notes: draft.notes,
          extensionIds: draft.extensionIds,
          fingerprint: draft.fingerprint,
          advanced: draft.advanced,
        };

        const err = await call('saveProfile', payload, { quiet: true, success: isEdit ? 'Perfil salvo' : 'Perfil criado' });
        submitBtn.disabled = false;
        if (err) {
          errorEl.textContent = err;
          errorEl.scrollIntoView({ block: 'nearest' });
        } else {
          drawer.close();
        }
      },
    },
    h('div', { class: 'pe-topbar' },
      h('div', { class: 'pe-topbar-left' },
        h('span', { class: 'pe-title' }, isEdit ? `Editar perfil ${draft.number}` : 'Novo perfil'),
        navBar),
      h('div', { class: 'row' },
        h('button', {
          type: 'button',
          class: 'btn slim pe-ai-btn',
          onclick: () => openQuickImportModal((parsed) => {
            if (parsed.name && !draft.name) draft.name = parsed.name;
            if (parsed.proxy) {
              Object.assign(draft.proxy, parsed.proxy, { mode: 'custom', port: String(parsed.proxy.port || ''), check: null });
            }
            if (parsed.platforms?.length) {
              draft.platforms.push(...parsed.platforms.map((a) => ({ ...a, showPass: false })));
            }
            if (parsed.cookies) draft.cookies = parsed.cookies;
            if (parsed.startUrls?.length) {
              draft.startUrlsText = [draft.startUrlsText, ...parsed.startUrls].filter(Boolean).join('\n');
            }
            if (parsed.notes) draft.notes = [draft.notes, parsed.notes].filter(Boolean).join('\n');
            renderFormBody();
            renderSummary();
            refreshTotps();
          }),
        }, edIcon('sparkle', 15), 'Criar com IA'),
        iconBtn('close', 'Fechar', () => drawer.close()))),
    h('div', { class: 'pe-body' }, leftScroll, rightSummary),
    h('div', { class: 'pe-foot' },
      h('div', { class: 'pe-foot-actions' }, submitBtn, btn('Cancelar', () => drawer.close())),
      errorEl));

    refreshNav();
    renderFormBody();
    renderSummary();
    refreshTotps();

    // Atualiza contadores 2FA a cada segundo enquanto o editor estiver aberto
    ui.totpTimer = setInterval(refreshTotps, 1000);
    const cleanup = () => {
      if (ui.totpTimer) clearInterval(ui.totpTimer);
      drawer.classList.remove('profile-dialog');
      drawer.removeEventListener('close', cleanup);
    };
    drawer.addEventListener('close', cleanup);

    drawer.replaceChildren(form);
    drawer.showModal();
    (form.querySelector('[data-focus]') || form.querySelector('[name="name"]') || submitBtn).focus();
  }

  window.openAdsPowerProfileEditor = openAdsPowerProfileEditor;
})();
