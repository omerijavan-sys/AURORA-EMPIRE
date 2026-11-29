// Moves the visitor's own device to the top of the list and labels it.
(() => {
  const ua = navigator.userAgent;
  // iPads can identify as Macs, so check for touch support as well.
  const isIOS = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const os = isIOS ? 'ios' : /android/i.test(ua) ? 'android' : /windows/i.test(ua) ? 'windows' : /macintosh/i.test(ua) ? 'mac' : 'web';
  const row = document.querySelector(`.downloads [data-os="${os}"]`);
  if (!row) return;
  row.classList.add('mine');
  // Reorder the elements themselves so keyboard and screen reader order match what is shown.
  row.parentElement.prepend(row);
  if (os !== 'web') row.querySelector('h3').insertAdjacentHTML('beforeend', '<span class="yours">Your device</span>');
})();
