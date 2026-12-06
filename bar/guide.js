// Aurora AI: the floating guide on every site made with Aura Code or Aurora Bar. It reads the page it is on and helps visitors find
// their way; nothing is sent anywhere. Works on any page (real HTML or a template).
(() => {
  if (document.getElementById('aurora-ai')) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Aurora AI: a floating guide that helps visitors find their way around this site. It only reads this page; nothing is sent anywhere.
  const pool = [...document.querySelectorAll('main section[id], section[id], [data-section][id]')];
  const heads = pool.length >= 2 ? pool : [...document.querySelectorAll('main > [id], body > [id], h2[id]')].filter(el => !/^(top|ai-|aurora)/.test(el.id));
  const secs = [...new Set(heads)].slice(0, 10).map(el => ({
    el, id: el.id, title: (el.querySelector('h1,h2,h3')?.textContent || (/^h\d$/i.test(el.tagName) ? el.textContent : '') || el.id.replace(/[-_]+/g, ' ')).trim().slice(0, 60),
    text: el.textContent.replace(/\s+/g, ' ').trim(),
    intro: (el.querySelector('.intro, .story p, .lead, p')?.textContent || '').trim(),
  })).filter(x => x.title);
  const hero = document.querySelector('.hero, #home, header + section');
  const siteName = (document.querySelector('.top .name, .logo, header a')?.textContent || document.title || 'this site').trim().slice(0, 40);
  const ways = [...document.querySelectorAll('a[href^="tel:"], a[href^="mailto:"], a[href*="wa.me/"]')].filter((a, i, all) => all.findIndex(b => b.href === a.href) === i).slice(0, 4).map(a => ({ label: a.href.startsWith('tel:') ? 'Call' : a.href.startsWith('mailto:') ? 'Email' : 'WhatsApp', href: a.href }));
  const stop = new Set('the a an and or of to in on for is are do you your we what how can i me my it with at about this that where when who does'.split(' '));
  const words = t => t.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 1 && !stop.has(w));
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

  const fab = mk('button', 'ai-fab'); fab.id = 'aurora-ai'; fab.type = 'button';
  fab.setAttribute('aria-expanded', 'false'); fab.setAttribute('aria-controls', 'ai-panel'); fab.setAttribute('aria-label', 'Aurora AI: help me find my way around this site');
  fab.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/><circle cx="12" cy="12" r="2.2"/></svg><span>Aurora AI</span>';
  const panel = mk('div', 'ai-panel'); panel.id = 'ai-panel'; panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Aurora AI guide');
  const head = mk('div', 'ai-head'); head.append(mk('b', '', 'Aurora AI'), mk('small', '', 'Your guide to ' + siteName));
  const close = mk('button', 'ai-x', '×'); close.type = 'button'; close.setAttribute('aria-label', 'Close'); head.append(close);
  const log = mk('div', 'ai-log'); log.setAttribute('aria-live', 'polite');
  const chips = mk('div', 'ai-chips');
  const form = mk('form', 'ai-form'); const inp = mk('input'); inp.type = 'text'; inp.maxLength = 120; inp.placeholder = 'Ask me anything…'; inp.setAttribute('aria-label', 'Ask Aurora AI');
  const go = mk('button', '', 'Ask'); go.type = 'submit'; form.append(inp, go);
  panel.append(head, log, chips, form);
  document.body.append(panel, fab);

  const say = (who, node) => { const m = mk('div', 'ai-msg ' + who); if (typeof node === 'string') m.textContent = node; else m.append(node); log.append(m); log.scrollTop = log.scrollHeight; return m; };
  const jump = s => { s.el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' }); s.el.setAttribute('tabindex', '-1'); s.el.focus({ preventScroll: true }); if (innerWidth < 700) toggle(false); };
  const linkBtn = (label, fn) => { const b = mk('button', 'ai-go', label); b.type = 'button'; b.onclick = fn; return b; };
  const contactNode = () => { const w = mk('div', 'ai-ways'); if (!ways.length) { w.append(linkBtn('Go to contact', () => jump(secs.find(x => x.id === 'contact') || secs[secs.length - 1]))); return w; } for (const a of ways) { const l = mk('a', 'ai-go', a.label); l.href = a.href; if (a.href.startsWith('https://')) l.rel = 'noopener noreferrer'; w.append(l); } return w; };
  const answer = q => {
    const t = q.toLowerCase();
    if (/\b(hi|hello|hey|habari|jambo)\b/.test(t) && t.length < 20) return say('bot', 'Hello! Tell me what you are looking for, or pick a section below.');
    if (/\b(top|start|home|beginning)\b/.test(t)) { scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' }); return say('bot', 'Taking you to the top.'); }
    if (/\b(tour|show me around|auto ?play|walk)\b/.test(t) && document.getElementById('play')) { document.getElementById('play').click(); return say('bot', 'Starting a tour. Touch the page any time to stop.'); }
    if (/\b(contact|call|phone|whatsapp|email|mail|reach|message|book|order|buy|price|cost|quote|visit|location|where|talk)\b/.test(t)) { const n = mk('div'); n.append(mk('p', '', 'Here is the quickest way to reach them:'), contactNode()); const cs = secs.find(x => x.id === 'contact'); if (cs) n.append(linkBtn('Show the contact section', () => jump(cs))); return say('bot', n); }
    const intent = (re, want) => { if (!re.test(t)) return null; return secs.find(x => x.id !== 'contact' && want.test(x.title)) || null; };
    const hint = intent(/\b(sell|selling|offer|offers|menu|product|products|service|services|items?|stock|available|have|provide|do you make|what do)\b/, /menu|offer|product|service|what we|shop|catalog|work|do\b|items|range/i)
      || intent(/\b(about|who|story|history|team|mission|why)\b/, /about|story|who|us\b|mission|team|why/i)
      || intent(/\b(how|process|steps|work)\b/, /how|step|process|work/i)
      || intent(/\b(numbers|stats|years|clients|customers|results)\b/, /number|stat|proof|results|clients|why/i);
    const q2 = words(q); let best = hint, top = hint ? 99 : 0;
    for (const s of hint ? [] : secs) { const T = words(s.title), X = s.text.toLowerCase(); let sc = 0; for (const w of q2) { if (T.some(x => x.startsWith(w) || w.startsWith(x))) sc += 4; if (X.includes(w)) sc += 1; } if (sc > top) { top = sc; best = s; } }
    if (best && top >= 1) { const n = mk('div'); n.append(mk('p', '', best.title + (best.intro ? ': ' + (best.intro.length > 160 ? best.intro.slice(0, 157) + '…' : best.intro) : '')), linkBtn('Take me there', () => jump(best))); return say('bot', n); }
    const n = mk('div'); n.append(mk('p', '', 'I could not find that on this page. You can ask the owner directly:'), contactNode()); return say('bot', n);
  };
  const intro = () => {
    say('bot', 'Hi, I am Aurora. I can take you anywhere on this site. Where to?');
    const first = { title: 'Top', el: hero || document.body };
    chips.append(linkBtn('Start', () => { say('me', 'Start'); scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' }); }));
    for (const s of secs) chips.append(linkBtn(s.title.length > 22 ? s.title.slice(0, 21) + '…' : s.title, () => { say('me', s.title); const n = mk('div'); n.append(mk('p', '', s.intro ? s.intro.slice(0, 150) : 'Here it is.'), linkBtn('Take me there', () => jump(s))); say('bot', n); jump(s); }));
    void first;
  };
  let started = false;
  const toggle = open => {
    panel.hidden = !open; fab.setAttribute('aria-expanded', String(open)); fab.classList.toggle('on', open);
    if (open) { if (!started) { started = true; intro(); } setTimeout(() => inp.focus({ preventScroll: true }), 50); } else fab.focus({ preventScroll: true });
  };
  fab.addEventListener('click', () => toggle(panel.hidden));
  close.addEventListener('click', () => toggle(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) toggle(false); });
  form.addEventListener('submit', e => { e.preventDefault(); const q = inp.value.trim().slice(0, 120); if (!q) return; inp.value = ''; say('me', q); answer(q); });
  const note = mk('small', 'ai-by', 'Built with Aura Code'); panel.insertBefore(note, form);
})();
