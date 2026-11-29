// Prime Store: each app icon opens a sheet with that app's downloads.
// The open app is kept in the address (for example store.html#launcher), so links can point
// straight to an app and the phone's Back button closes the sheet.
(() => {
  const sheets = [...document.querySelectorAll('.sheet')];
  let openedHere = false;

  const show = () => {
    const wanted = sheets.find(sheet => `#${sheet.id}` === location.hash);
    sheets.forEach(sheet => { if (sheet !== wanted && sheet.open) sheet.close(); });
    if (wanted && !wanted.open) {
      wanted.showModal();
      wanted.scrollTop = 0;
    }
  };

  // Closing goes back one step if we added it; a direct link just has its address tidied.
  const leave = () => {
    if (!sheets.some(sheet => `#${sheet.id}` === location.hash)) return;
    if (openedHere) {
      openedHere = false;
      history.back();
    } else {
      history.replaceState(null, '', location.pathname + location.search);
    }
  };

  document.querySelectorAll('.apps a').forEach(link => link.addEventListener('click', event => {
    event.preventDefault();
    history.pushState(null, '', link.hash);
    openedHere = true;
    show();
  }));
  sheets.forEach(sheet => {
    sheet.querySelector('.close').addEventListener('click', () => sheet.close());
    // A tap on the dimmed area around the sheet lands on the dialog element itself.
    sheet.addEventListener('click', event => { if (event.target === sheet) sheet.close(); });
    sheet.addEventListener('close', () => { if (location.hash === `#${sheet.id}`) leave(); });
  });
  addEventListener('popstate', () => { openedHere = false; show(); });
  addEventListener('hashchange', show);

  // Move the visitor's own device to the top of the list and label it.
  const ua = navigator.userAgent;
  // iPads can identify as Macs, so check for touch support as well.
  const isIOS = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const os = isIOS ? 'ios' : /android/i.test(ua) ? 'android' : /windows/i.test(ua) ? 'windows' : /macintosh/i.test(ua) ? 'mac' : 'web';
  const row = document.querySelector(`.downloads [data-os="${os}"]`);
  if (row) {
    row.classList.add('mine');
    // Reorder the elements themselves so keyboard and screen reader order match what is shown.
    row.parentElement.prepend(row);
    if (os !== 'web') row.querySelector('h3').insertAdjacentHTML('beforeend', '<span class="yours">Your device</span>');
  }

  show();
})();
