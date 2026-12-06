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
})();
