// Only loaded in the builder's preview (never on a published site). Lets the person tap text to edit it and drag a photo to
// choose which part shows. It talks to the builder page with postMessage; the builder checks every message before using it.
(() => {
  const root = document.documentElement;
  const css = document.createElement('style');
  css.textContent = '.editing [data-ae]{outline:1px dashed transparent;outline-offset:3px;cursor:text!important}.editing [data-ae]:hover{outline-color:rgba(252,211,77,.8)}.editing [data-ae]:focus{outline:2px solid #fcd34d}.editing img[data-aei]{cursor:grab!important;touch-action:none;user-select:none;-webkit-user-drag:none;outline:2px dashed transparent;outline-offset:-2px}.editing img[data-aei]:hover{outline-color:rgba(252,211,77,.9)}.dragging,.dragging *{cursor:grabbing!important;user-select:none}';
  document.head.append(css);
  let on = false;
  const say = m => parent.postMessage(m, '*');
  const texts = () => [...document.querySelectorAll('[data-e],[data-ae]')];
  const set = v => {
    on = v; root.classList.toggle('editing', v);
    for (const el of texts()) {
      if (v) { el.contentEditable = 'plaintext-only'; if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true'; el.spellcheck = true; }
      else el.removeAttribute('contenteditable');
    }
    for (const i of document.querySelectorAll('img[data-img],img[data-aei]')) i.draggable = false;
  };
  addEventListener('message', e => { if (e.source === parent && e.data?.t === 'ae-mode') set(!!e.data.on); });

  // typing: tell the builder after every change; Enter ends the edit instead of adding a line
  const mark = '[data-e],[data-ae]';
  document.addEventListener('input', e => {
    const el = e.target.closest?.(mark); if (!on || !el) return;
    const value = el.textContent.replace(/\s+/g, ' ').trim();
    if (el.dataset.ae != null) say({ t: 'ae-code-edit', i: +el.dataset.ae, value }); else say({ t: 'ae-edit', path: el.dataset.e, value });
  });
  document.addEventListener('keydown', e => { if (on && e.key === 'Enter' && e.target.closest?.(mark)) { e.preventDefault(); e.target.blur(); } });
  document.addEventListener('paste', e => { const el = e.target.closest?.(mark); if (on && el) { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData?.getData('text/plain') || '').replace(/\s+/g, ' ')); } });
  // while editing, links and buttons just select their text instead of navigating
  document.addEventListener('click', e => { if (on && e.target.closest?.('a, button, summary, label, [onclick]') && !e.target.closest('.ai-panel, .ai-fab')) e.preventDefault(); }, true);

  // photos: drag to move the focal point (double click puts it back in the middle)
  let drag = null;
  const imgs = () => [...document.querySelectorAll('img[data-img],img[data-aei]')];
  const keyOf = i => i.dataset.img ?? i.dataset.aei;
  const place = (id, x, y) => { for (const i of imgs()) if (keyOf(i) === id) { i.style.objectPosition = `${x}% ${y}%`; if (i.dataset.aei != null) i.style.objectFit = 'cover'; } };
  const current = i => { const m = /([\d.]+)%\s+([\d.]+)%/.exec(getComputedStyle(i).objectPosition); return m ? [parseFloat(m[1]), parseFloat(m[2])] : [50, 50]; };
  document.addEventListener('pointerdown', e => {
    const i = on && e.target.closest?.('img[data-img],img[data-aei]'); if (!i) return;
    e.preventDefault(); const [x, y] = current(i), r = i.getBoundingClientRect();
    drag = { i, id: keyOf(i), x0: e.clientX, y0: e.clientY, x, y, w: r.width, h: r.height, nx: x, ny: y };
    i.setPointerCapture(e.pointerId); root.classList.add('dragging');
  });
  document.addEventListener('pointermove', e => {
    if (!drag) return;
    drag.nx = Math.max(0, Math.min(100, drag.x - ((e.clientX - drag.x0) / drag.w) * 100));
    drag.ny = Math.max(0, Math.min(100, drag.y - ((e.clientY - drag.y0) / drag.h) * 100));
    place(drag.id, drag.nx, drag.ny);
  });
  const sendPos = (id, x, y, code, cover) => say(code ? { t: 'ae-code-pos', i: +id, x, y, cover } : { t: 'ae-pos', id, x, y });
  const end = () => { if (!drag) return; root.classList.remove('dragging'); sendPos(drag.id, Math.round(drag.nx), Math.round(drag.ny), drag.i.dataset.aei != null, true); drag = null; };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  document.addEventListener('dblclick', e => { const i = on && e.target.closest?.('img[data-img],img[data-aei]'); if (i) { place(keyOf(i), 50, 50); sendPos(keyOf(i), 50, 50, i.dataset.aei != null, true); } });

  say({ t: 'ae-ready' });
})();
