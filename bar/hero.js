// Home page prompt box. Aura Code is for signed-in people only: the description is kept, then the person goes to the
// Aura Code page (or signs in first and lands there).
(() => {
  const f = document.getElementById('hero-form'); if (!f) return;
  const msg = document.getElementById('hero-msg');
  const note = text => { if (msg) { msg.textContent = text; msg.hidden = false; } };
  if (/[?&]signin=1/.test(location.search)) note('Sign in with the circle at the top right, then Aura Code opens for you.');
  f.addEventListener('submit', e => {
    e.preventDefault();
    const q = document.getElementById('bar-q').value.trim().slice(0, 2000);
    try { if (q) sessionStorage.setItem('ae:bar-draft', JSON.stringify({ prompt: q })); } catch { /* ignore */ }
    if (window.AuroraAccount?.get()) location.href = '/bar/';
    else { note('Sign in with Google or email to use Aura Code. Your description is saved.'); window.AuroraAccount?.signIn('bar'); }
  });
})();
