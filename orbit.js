// Moves the badges and quick links (Primegram X, The Journey, the three buttons) around the AURORA EMPIRE orb,
// evenly spread. They stay still for people who prefer reduced motion, and pause on hover or focus.
(() => {
  const badges = [...document.querySelectorAll('.satellite')];
  if (!badges.length) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let angle = 0.9, last = null, paused = false;
  const set = value => () => { paused = value; };
  badges.forEach(badge => {
    badge.addEventListener('pointerenter', set(true));
    badge.addEventListener('pointerleave', set(false));
    badge.addEventListener('focus', set(true));
    badge.addEventListener('blur', set(false));
  });
  const place = () => {
    badges.forEach((badge, i) => {
      const a = angle + (i * 2 * Math.PI) / badges.length;
      // Follows .ring vertically; the narrower horizontal radius keeps the badge on screen.
      const depth = Math.sin(a);
      badge.style.left = `${50 + 34 * Math.cos(a)}%`;
      badge.style.top = `${57 + 30 * depth}%`;
      badge.style.zIndex = depth < 0 ? 0 : 3;
      badge.style.scale = 0.9 + 0.1 * depth;
    });
  };
  place();
  if (still) return;
  const frame = now => {
    if (last !== null && !paused) angle += Math.min(now - last, 50) * 0.00016;
    last = now;
    place();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
})();
