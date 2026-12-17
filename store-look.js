// Runs before the page is drawn, so the chosen appearance never flashes.
(() => {
  const root = document.documentElement;
  root.classList.add('js');
  if (window.PrimeStore) root.classList.add('in-app');
  // Chrome, Edge and Android's web view can bend what is behind the glass. Others just blur it.
  if (/Chrome\/\d/.test(navigator.userAgent)) root.classList.add('liquid');
  try {
    const theme = localStorage.getItem('store:theme');
    if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  } catch (unavailable) {
    // Private browsing: the phone's own setting is used.
  }
  // Loading screen: lift it once everything has loaded, or after a few seconds at most.
  const ready = () => root.classList.add('ready');
  addEventListener('load', () => setTimeout(ready, 250));
  setTimeout(ready, 5000);
  // By now the scripts that run the store have had their turn. If they couldn't, because the browser
  // is very old, the whole store is shown as a plain page instead of an empty one.
  addEventListener('DOMContentLoaded', () => {
    if (window.Store) return;
    root.classList.remove('js', 'liquid');
    root.classList.add('basic');
  });
})();
