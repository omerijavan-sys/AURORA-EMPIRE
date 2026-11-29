// Moves the Primegram X badge slowly around the AURORA EMPIRE orb.
// It stays still for people who prefer reduced motion, and pauses on hover or focus.
(() => {
  const badge = document.querySelector('.satellite');
  if (!badge || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let angle = 0.9, last = null, paused = false;
  const set = value => () => { paused = value; };
  badge.addEventListener('pointerenter', set(true));
  badge.addEventListener('pointerleave', set(false));
  badge.addEventListener('focus', set(true));
  badge.addEventListener('blur', set(false));
  const frame = now => {
    if (last !== null && !paused) angle += Math.min(now - last, 50) * 0.00016;
    last = now;
    // Follows .ring vertically; the narrower horizontal radius keeps the badge on screen.
    const depth = Math.sin(angle);
    badge.style.left = `${50 + 30 * Math.cos(angle)}%`;
    badge.style.top = `${59 + 28 * depth}%`;
    badge.style.zIndex = depth < 0 ? 0 : 3;
    badge.style.scale = 0.9 + 0.1 * depth;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
})();
