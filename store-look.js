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
  } catch {
    // Private browsing: the phone's own setting is used.
  }
})();
