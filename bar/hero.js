// Home page prompt box: carry the description to the Aura Code page, which builds it.
(() => {
  const f = document.getElementById('hero-form'); if (!f) return;
  f.addEventListener('submit', e => {
    e.preventDefault();
    const q = document.getElementById('bar-q').value.trim().slice(0, 600);
    try { if (q) sessionStorage.setItem('ae:bar-draft', JSON.stringify({ prompt: q })); } catch { /* ignore */ }
    location.href = '/bar/';
  });
})();
