'use strict';
// Roda dentro das páginas do perfil principal, em um ambiente isolado que o site não enxerga.
// Só observa as ações do usuário e as envia ao PerfilHub.
function capture() {
  if (window.__perfilhub) return;
  window.__perfilhub = true;
  const top = window === window.top;
  const send = (data) => { try { window.perfilhubSync(JSON.stringify(data)); } catch { /* sincronização encerrada */ } };
  const on = (type, fn, target = window) => target.addEventListener(type, (e) => { if (e.isTrusted) fn(e); }, { capture: true, passive: true });
  const mods = (e) => (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.metaKey ? 4 : 0) | (e.shiftKey ? 8 : 0);
  const source = (e) => e.composedPath()[0];
  const secret = (e) => { const el = source(e); return el instanceof HTMLInputElement && el.type === 'password'; };
  // Em iframes a posição é relativa à janela; o PerfilHub desconta a barra do navegador.
  const point = (e) => ({ x: e.clientX, y: e.clientY, wx: e.screenX - window.screenX, wy: e.screenY - window.screenY, top, m: mods(e) });
  const isSelect = (e) => source(e) instanceof HTMLSelectElement || source(e) instanceof HTMLOptionElement;

  let lastMove = 0;
  on('mousemove', (e) => {
    if (e.timeStamp - lastMove < 30) return;
    lastMove = e.timeStamp;
    send({ t: 'move', ...point(e), bs: e.buttons });
  });
  // O botão direito abre um menu do próprio navegador, que não pode ser repetido.
  on('mousedown', (e) => { if (e.button !== 2 && !isSelect(e)) send({ t: 'down', ...point(e), b: e.button, bs: e.buttons, n: e.detail }); });
  on('mouseup', (e) => { if (e.button !== 2 && !isSelect(e)) send({ t: 'up', ...point(e), b: e.button, bs: e.buttons, n: e.detail }); });
  on('wheel', (e) => { if (!e.ctrlKey) { const k = [1, 40, innerHeight][e.deltaMode]; send({ t: 'wheel', ...point(e), dx: e.deltaX * k, dy: e.deltaY * k }); } });
  on('change', (e) => {
    const el = source(e);
    if (!top || !(el instanceof HTMLSelectElement) || el.multiple) return;
    const r = el.getBoundingClientRect();
    send({ t: 'select', x: r.x + r.width / 2, y: r.y + r.height / 2, i: el.selectedIndex });
  });

  // Acentos e teclados de composição chegam como texto pronto, não como teclas.
  let composedKey = false;
  let pasteKey = 0;
  const key = (e, t) => {
    const composing = e.isComposing || ['Dead', 'Process', 'Unidentified'].includes(e.key);
    if (t === 'kd') composedKey = composing;
    if (composing) return;
    if (t === 'kd' && e.ctrlKey && e.key.toLowerCase() === 'v') pasteKey = e.timeStamp;
    send({ t, k: e.key, c: e.code, v: e.keyCode, m: mods(e), r: e.repeat, l: e.location, p: secret(e) });
  };
  on('keydown', (e) => key(e, 'kd'));
  on('keyup', (e) => key(e, 'ku'));
  on('compositionend', (e) => { if (e.data) send({ t: 'text', s: e.data, p: secret(e) }); });
  on('input', (e) => { if (composedKey && e.inputType === 'insertText' && e.data) { composedKey = false; send({ t: 'text', s: e.data, p: secret(e) }); } });
  on('paste', (e) => {
    if (e.timeStamp - pasteKey < 500) return;
    const s = e.clipboardData?.getData('text/plain');
    if (s) send({ t: 'text', s, p: secret(e) });
  });

  if (!top) return;
  on('scrollend', (e) => { if (e.target === document) send({ t: 'scroll', x: scrollX, y: scrollY }); });
  on('resize', () => send({ t: 'resize' }));
  on('visibilitychange', () => { if (!document.hidden) send({ t: 'visible' }); }, document);
}

module.exports = `(${capture})()`;
