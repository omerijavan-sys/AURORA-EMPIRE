// Runtime of every Aurora Bar site: a slow aurora sky, reveal on scroll, and Auto play (glides down the page).
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // reveal
  const rev = [...document.querySelectorAll('.reveal')];
  if (still || !('IntersectionObserver' in window)) rev.forEach(e => e.classList.add('in'));
  else {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
    rev.forEach(e => io.observe(e));
  }

  // sky: drifting aurora glows and particles in the accent colours
  const cv = document.getElementById('sky');
  const cx = cv && cv.getContext('2d');
  const css = getComputedStyle(document.documentElement);
  if (cx && !still && css.getPropertyValue('--sky').trim() === '1') {
    const col = v => css.getPropertyValue(v).trim() || '#fbbf24';
    const C = [col('--a'), col('--a3'), col('--a2')];
    let w = 0, h = 0, dpr = 1;
    const size = () => { dpr = Math.min(2, devicePixelRatio || 1); w = cv.width = innerWidth * dpr; h = cv.height = innerHeight * dpr; };
    size(); addEventListener('resize', size);
    const dots = Array.from({ length: innerWidth < 700 ? 40 : 90 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.6 + 0.4, s: Math.random() * 0.00006 + 0.00001 }));
    let t0 = performance.now();
    const frame = now => {
      const t = now - t0;
      cx.clearRect(0, 0, w, h);
      cx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const x = w * (0.5 + 0.35 * Math.sin(t * 0.00012 + i * 2.1)), y = h * (0.35 + 0.25 * Math.cos(t * 0.0001 + i * 1.7));
        const r = Math.max(w, h) * 0.45;
        const g = cx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, C[i] + '33'); g.addColorStop(1, C[i] + '00');
        cx.fillStyle = g; cx.fillRect(0, 0, w, h);
      }
      cx.fillStyle = '#ffffffaa';
      for (const d of dots) {
        d.y -= d.s * 16; if (d.y < -0.02) { d.y = 1.02; d.x = Math.random(); }
        cx.globalAlpha = 0.25 + 0.5 * Math.abs(Math.sin(t * 0.0006 + d.x * 9));
        cx.beginPath(); cx.arc(d.x * w, d.y * h, d.r * dpr, 0, 6.2832); cx.fill();
      }
      cx.globalAlpha = 1;
      if (!document.hidden) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) requestAnimationFrame(frame); });
  }

  // auto play: glide to the end; any touch, wheel or key stops it
  const btn = document.getElementById('play');
  if (btn) {
    let on = false, y = 0, last = 0;
    const stop = () => { on = false; btn.setAttribute('aria-pressed', 'false'); btn.innerHTML = '&#9654; Auto play'; };
    const step = now => {
      if (!on) return;
      y += Math.min(0.05, (now - last) / 1000) * innerHeight * 0.22;
      last = now;
      const max = document.documentElement.scrollHeight - innerHeight;
      scrollTo({ top: Math.min(y, max), behavior: 'instant' });
      if (y >= max) { stop(); return; }
      requestAnimationFrame(step);
    };
    btn.addEventListener('click', () => {
      if (on) { stop(); return; }
      on = true; y = scrollY; last = performance.now();
      if (y >= document.documentElement.scrollHeight - innerHeight - 4) y = 0;
      btn.setAttribute('aria-pressed', 'true'); btn.innerHTML = '&#10074;&#10074; Pause';
      requestAnimationFrame(step);
    });
    for (const ev of ['wheel', 'touchstart', 'keydown']) addEventListener(ev, () => { if (on) stop(); }, { passive: true });
  }

  const root0 = document.documentElement;
  // effects Aurora chose for this site (html[data-fx]); each is optional and skipped for reduced motion
  const fx = (document.documentElement.dataset.fx || '').split(' ');
  if (fx.includes('type') && !root0.hasAttribute('data-edit')) {
    const h = document.querySelector('.hero h1');
    if (h && !still) {
      const full = h.textContent; h.setAttribute('aria-label', full); h.textContent = '';
      let n = 0; const t = setInterval(() => { h.textContent = full.slice(0, ++n); if (n >= full.length) clearInterval(t); }, 45);
    }
  }
  if (fx.includes('count') && !still && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return; io.unobserve(e.target);
      const el = e.target, m = /^([^0-9]*)([0-9][0-9,.]*)(.*)$/.exec(el.textContent.trim());
      if (!m) return;
      const end = parseFloat(m[2].replace(/,/g, '')), dec = (m[2].split('.')[1] || '').length, t0 = performance.now();
      const tick = now => { const k = Math.min(1, (now - t0) / 1100), v = end * (1 - Math.pow(1 - k, 3)); el.textContent = m[1] + v.toFixed(dec) + m[3]; if (k < 1) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    }), { threshold: 0.6 });
    document.querySelectorAll('.stats strong').forEach(e => io.observe(e));
  }
  if (fx.includes('tilt') && !still && !root0.hasAttribute('data-edit') && matchMedia('(hover: hover)').matches) {
    for (const c of document.querySelectorAll('.cards li, .stats li, .gallery li, .steps li')) {
      c.addEventListener('pointermove', e => { const r = c.getBoundingClientRect(); c.style.transform = `perspective(700px) rotateY(${((e.clientX - r.left) / r.width - 0.5) * 8}deg) rotateX(${(0.5 - (e.clientY - r.top) / r.height) * 8}deg)`; });
      c.addEventListener('pointerleave', () => { c.style.transform = ''; });
    }
  }
  if (fx.includes('spotlight') && !still) {
    const g = document.createElement('div'); g.className = 'fx-spot'; g.setAttribute('aria-hidden', 'true'); document.body.append(g);
    addEventListener('pointermove', e => { g.style.transform = `translate(${e.clientX - 160}px, ${e.clientY - 160}px)`; g.style.opacity = '1'; }, { passive: true });
  }
  if (fx.includes('parallax') && !still && !root0.hasAttribute('data-edit')) {
    const h = document.querySelector('.hero');
    if (h) addEventListener('scroll', () => { const y = Math.min(scrollY, innerHeight); h.style.transform = `translateY(${y * 0.12}px)`; h.style.opacity = String(1 - y / (innerHeight * 1.4)); }, { passive: true });
  }

  // Aurora AI: a floating guide that helps visitors find their way around this site. It only reads this page; nothing is sent anywhere.
  const secs = [...document.querySelectorAll('main section[id]')].map(el => ({
    el, id: el.id, title: (el.querySelector('h2')?.textContent || el.id).trim(),
    text: el.textContent.replace(/\s+/g, ' ').trim(),
    intro: (el.querySelector('.intro, .story p, .cards li p, .steps li p')?.textContent || '').trim(),
  })).filter(x => x.title);
  const hero = document.querySelector('.hero');
  const siteName = document.querySelector('.top .name')?.textContent.trim() || document.title;
  const ways = [...document.querySelectorAll('.contact .ways a')].map(a => ({ label: a.textContent.trim(), href: a.href }));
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
})();
