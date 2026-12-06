// Only loaded in the builder's preview (never on a published site). Lets the person tap text to edit it and drag a photo to
// choose which part shows. It talks to the builder page with postMessage; the builder checks every message before using it.
(() => {
  const root = document.documentElement;
  let on = false;
  const say = m => parent.postMessage(m, '*');
  const texts = () => [...document.querySelectorAll('[data-e]')];
  const set = v => {
    on = v; root.classList.toggle('editing', v);
    for (const el of texts()) {
      if (v) { el.contentEditable = 'plaintext-only'; if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true'; el.spellcheck = true; }
      else el.removeAttribute('contenteditable');
    }
    for (const i of document.querySelectorAll('img[data-img]')) i.draggable = false;
  };
  addEventListener('message', e => { if (e.source === parent && e.data?.t === 'ae-mode') set(!!e.data.on); });

  // typing: tell the builder after every change; Enter ends the edit instead of adding a line
  document.addEventListener('input', e => { const el = e.target.closest?.('[data-e]'); if (on && el) say({ t: 'ae-edit', path: el.dataset.e, value: el.textContent.replace(/\s+/g, ' ').trim() }); });
  document.addEventListener('keydown', e => { if (on && e.key === 'Enter' && e.target.closest?.('[data-e]')) { e.preventDefault(); e.target.blur(); } });
  document.addEventListener('paste', e => { const el = e.target.closest?.('[data-e]'); if (on && el) { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData?.getData('text/plain') || '').replace(/\s+/g, ' ')); } });
  // while editing, links and buttons just select their text instead of navigating
  document.addEventListener('click', e => { if (on && e.target.closest?.('a, button:not(.ai-fab):not(.ai-x)') && !e.target.closest('.ai-panel')) e.preventDefault(); }, true);

  // photos: drag to move the focal point (double click puts it back in the middle)
  let drag = null;
  const imgs = () => [...document.querySelectorAll('img[data-img]')];
  const place = (id, x, y) => { for (const i of imgs()) if (i.dataset.img === id) i.style.objectPosition = `${x}% ${y}%`; };
  const current = i => { const m = /([\d.]+)%\s+([\d.]+)%/.exec(getComputedStyle(i).objectPosition); return m ? [parseFloat(m[1]), parseFloat(m[2])] : [50, 50]; };
  document.addEventListener('pointerdown', e => {
    const i = on && e.target.closest?.('img[data-img]'); if (!i) return;
    e.preventDefault(); const [x, y] = current(i), r = i.getBoundingClientRect();
    drag = { i, id: i.dataset.img, x0: e.clientX, y0: e.clientY, x, y, w: r.width, h: r.height, nx: x, ny: y };
    i.setPointerCapture(e.pointerId); root.classList.add('dragging');
  });
  document.addEventListener('pointermove', e => {
    if (!drag) return;
    drag.nx = Math.max(0, Math.min(100, drag.x - ((e.clientX - drag.x0) / drag.w) * 100));
    drag.ny = Math.max(0, Math.min(100, drag.y - ((e.clientY - drag.y0) / drag.h) * 100));
    place(drag.id, drag.nx, drag.ny);
  });
  const end = () => { if (!drag) return; root.classList.remove('dragging'); say({ t: 'ae-pos', id: drag.id, x: Math.round(drag.nx), y: Math.round(drag.ny) }); drag = null; };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
  document.addEventListener('dblclick', e => { const i = on && e.target.closest?.('img[data-img]'); if (i) { place(i.dataset.img, 50, 50); say({ t: 'ae-pos', id: i.dataset.img, x: 50, y: 50 }); } });

  say({ t: 'ae-ready' });
})();
