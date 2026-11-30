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

  document.querySelectorAll('.apps a, a.feature').forEach(link => link.addEventListener('click', event => {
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

  // The Prime Store Android app adds window.PrimeStore. Inside it, each Android download becomes
  // an Install, Update or Open button.
  const phone = window.PrimeStore;
  if (phone) {
    document.documentElement.classList.add('in-app');
    const apps = [...document.querySelectorAll('a[data-package]')].map(button => {
      const sheet = button.closest('.sheet');
      const kind = document.querySelector(`.apps a[href="#${sheet.id}"] .app-kind`);
      const message = document.createElement('p');
      message.className = 'problem';
      message.setAttribute('role', 'alert');
      const latest = document.createElement('button');
      latest.type = 'button';
      latest.className = 'latest';
      latest.textContent = 'Download the latest version';
      button.previousElementSibling.append(latest, message);
      button.removeAttribute('download');
      return { button, kind, kindText: kind.textContent, message, latest, action: '' };
    });

    const render = app => {
      const { button, kind, latest } = app;
      const { package: id, version, minSdk, needs } = button.dataset;
      const { installed, state, percent } = JSON.parse(phone.status(id));
      const here = installed >= 0;
      // Without a version number the store can't tell whether an installed copy is current.
      const outdated = here && Number(version) > installed;
      let label = 'Install';
      let action = 'install';
      if (minSdk && phone.sdk() < Number(minSdk)) [label, action] = [`Needs ${needs}`, ''];
      else if (state === 'downloading') [label, action] = [percent ? `Downloading ${percent}%` : 'Downloading', ''];
      else if (here && !outdated) [label, action] = id === phone.self() ? ['Installed', ''] : ['Open', 'open'];
      else if (outdated) label = 'Update';
      app.action = action;
      button.textContent = label;
      button.setAttribute('aria-disabled', String(!action));
      latest.hidden = !(action === 'open' && !version);
      kind.textContent = outdated ? 'Update available' : app.kindText;
      kind.classList.toggle('update', outdated);
    };

    const install = app => {
      app.message.textContent = '';
      const { package: id, version, sha256 } = app.button.dataset;
      phone.install(id, app.button.href, sha256 || '', Number(version) || 0);
    };

    apps.forEach(app => {
      app.button.addEventListener('click', event => {
        event.preventDefault();
        if (app.action === 'install') install(app);
        else if (app.action === 'open') phone.open(app.button.dataset.package);
      });
      app.latest.addEventListener('click', () => install(app));
    });
    window.primeStoreRefresh = () => apps.forEach(render);
    window.primeStoreError = (id, text) => apps
      .filter(app => app.button.dataset.package === id)
      .forEach(app => { app.message.textContent = text; });
    window.primeStoreRefresh();
  }

  // Move the visitor's own device to the top of the list and label it.
  const ua = navigator.userAgent;
  // iPads can identify as Macs, so check for touch support as well.
  const isIOS = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const os = isIOS ? 'ios' : /android/i.test(ua) ? 'android' : /windows/i.test(ua) ? 'windows' : /macintosh/i.test(ua) ? 'mac' : 'web';
  document.querySelectorAll('.downloads').forEach(list => {
    const row = list.querySelector(`[data-os="${os}"]`);
    if (!row || list.children.length < 2) return;
    row.classList.add('mine');
    // Reorder the elements themselves so keyboard and screen reader order match what is shown.
    list.insertBefore(row, list.firstElementChild);
    if (!phone && os !== 'web') row.querySelector('h3').insertAdjacentHTML('beforeend', '<span class="yours">Your device</span>');
  });

  show();
})();
