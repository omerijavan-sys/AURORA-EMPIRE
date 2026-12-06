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
})();
