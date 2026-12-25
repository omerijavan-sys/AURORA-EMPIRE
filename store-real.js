// Prime Store: the parts a phone's own store has. Screenshots full screen, help with installing,
// the details of each download, sorting, categories on Today and the apps looked at lately.
(() => {
  const { phone, apps, byId, el, icon, read, write, row, toast, go, ratings } = window.Store;
  const $ = selector => document.querySelector(selector);

  // ---------- screenshots, full screen ----------

  const strip = el('div', { class: 'viewer-strip' });
  const count = el('p', { class: 'viewer-count', 'aria-live': 'polite' });
  const close = el('button', { type: 'button', class: 'pill' }, 'Close');
  const back = el('button', { type: 'button', class: 'pill', 'aria-label': 'Previous screenshot' }, '‹');
  const next = el('button', { type: 'button', class: 'pill', 'aria-label': 'Next screenshot' }, '›');
  const viewer = el('dialog', { class: 'viewer', 'aria-label': 'Screenshots' },
    el('div', { class: 'viewer-bar' }, close, count, el('span', {}, back, next)), strip);
  document.body.append(viewer);

  let at = 0;
  const mark = () => {
    const total = strip.children.length;
    count.textContent = `${at + 1} of ${total}`;
    back.disabled = at === 0;
    next.disabled = at === total - 1;
  };
  const turn = step => {
    at = Math.min(Math.max(at + step, 0), strip.children.length - 1);
    strip.scrollLeft = at * strip.clientWidth;
    mark();
  };
  const view = (shots, start) => {
    strip.replaceChildren(...shots.map(shot => el('figure', {}, el('img', { src: shot.getAttribute('src'), alt: shot.alt }))));
    viewer.showModal();
    at = 0;
    turn(start);
  };
  strip.addEventListener('scroll', () => {
    if (!strip.clientWidth) return;
    at = Math.round(strip.scrollLeft / strip.clientWidth);
    mark();
  }, { passive: true });
  close.addEventListener('click', () => viewer.close());
  back.addEventListener('click', () => turn(-1));
  next.addEventListener('click', () => turn(1));
  viewer.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') turn(-1);
    if (event.key === 'ArrowRight') turn(1);
  });
  // The phone's Back button closes the app's page, so the pictures go with it.
  addEventListener('popstate', () => { if (viewer.open) viewer.close(); });

  // Developers' apps use the same viewer.
  window.Store.view = view;

  apps.forEach(app => app.shots.forEach((shot, index) => {
    shot.setAttribute('tabindex', '0');
    shot.setAttribute('role', 'button');
    shot.addEventListener('click', () => view(app.shots, index));
    shot.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      view(app.shots, index);
    });
  }));

  // ---------- help with installing, after an Android file is downloaded in a browser ----------

  const android = /android/i.test(navigator.userAgent);
  if (!phone) {
    apps.forEach(app => app.sheet.querySelectorAll('.downloads a[data-package]').forEach(link => {
      link.addEventListener('click', () => {
        app.sheet.querySelector('.install-help')?.remove();
        const done = el('button', { type: 'button', class: 'link' }, 'Done');
        const help = el('section', { class: 'install-help', role: 'status' },
          el('h3', {}, `Installing ${app.name}`),
          el('ol', {},
            el('li', {}, android ? 'Wait for the download to finish, then open it from the notification or your Downloads folder.'
              : 'Move the downloaded file to your Android phone, then open it there.'),
            el('li', {}, 'If Android asks, allow your browser or files app to install apps.'),
            el('li', {}, 'Tap Install, then Open.')),
          done);
        done.addEventListener('click', () => help.remove());
        app.sheet.querySelector('.primary').after(help);
      });
    }));
  }

  // ---------- what each download is ----------

  apps.forEach(app => {
    const files = [...app.sheet.querySelectorAll('.downloads a[data-sha256]')];
    const privacy = app.sheet.querySelector('.privacy');
    if (!files.length || !privacy) return;
    privacy.before(el('section', { class: 'block files' },
      el('h3', {}, 'Check your download'),
      el('p', {}, 'Each file has a SHA-256 fingerprint. If yours is different, delete the file and download it again.'),
      ...files.map(link => {
        const name = link.getAttribute('href').split('/').pop();
        const print = link.dataset.sha256;
        const copy = el('button', { type: 'button', class: 'link' }, 'Copy fingerprint');
        copy.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(print);
            toast('Fingerprint copied.');
          } catch {
            toast('This browser can’t copy. Press and hold the fingerprint instead.');
          }
        });
        return el('details', {}, el('summary', {}, name), el('code', {}, print), copy);
      })));
  });

  // ---------- sorting the list of apps ----------

  const list = $('.rows.apps');
  const original = [...list.children];
  const byName = (a, b) => a.name.localeCompare(b.name);
  const score = app => ratings[app.id]?.count ? ratings[app.id].average : 0;
  const ORDERS = {
    featured: ['Featured', null],
    name: ['Name, A to Z', byName],
    updated: ['Recently updated', (a, b) => b.updated.localeCompare(a.updated) || byName(a, b)],
    added: ['Newest', (a, b) => b.added.localeCompare(a.added) || byName(a, b)],
    rated: ['Highest rated', (a, b) => score(b) - score(a) || (ratings[b.id]?.count || 0) - (ratings[a.id]?.count || 0) || byName(a, b)],
  };
  const select = el('select', {}, ...Object.entries(ORDERS).map(([value, [label]]) => el('option', { value }, label)));
  const sort = () => {
    const order = ORDERS[select.value][1];
    list.append(...(order ? apps.slice().sort(order).map(app => app.row) : original));
  };
  select.addEventListener('change', sort);
  addEventListener('store:ratings', sort);
  list.before(el('label', { class: 'sort' }, 'Sort by ', select));

  // ---------- categories on Today ----------

  const categories = [...new Set(apps.filter(app => app.id !== 'app').map(app => app.category))].sort();
  const browse = el('ul', { class: 'category-grid' }, ...categories.map(category => {
    const inIt = apps.filter(app => app.category === category && app.id !== 'app');
    const button = el('button', { type: 'button', class: 'category glint' },
      el('img', { src: inIt[0].icon, alt: '', width: 40, height: 40, loading: 'lazy' }),
      el('span', {}, el('strong', {}, category), `${inIt.length} ${inIt.length === 1 ? 'app' : 'apps'}`));
    button.addEventListener('click', () => {
      go('apps');
      [...document.querySelectorAll('.categories .chip')].find(chip => chip.textContent === category)?.click();
      scrollTo(0, 0);
    });
    return el('li', {}, button);
  }));
  $('.shelves').append(el('h2', { class: 'shelf-title' }, 'Browse by category'), browse);

  // ---------- looked at lately ----------

  const lately = el('div', { class: 'lately' });
  $('.library').after(lately);
  const seen = () => read('seen', []).filter(id => byId[id]);
  const paintLately = () => {
    const ids = seen();
    if (!ids.length) { lately.replaceChildren(); return; }
    const clear = el('button', { type: 'button', class: 'link' }, 'Clear');
    clear.addEventListener('click', () => { write('seen', []); paintLately(); });
    lately.replaceChildren(el('div', { class: 'head' }, el('h2', { class: 'shelf-title' }, 'Recently viewed'), clear),
      el('ul', { class: 'rows' }, ...ids.map(id => row(byId[id]))));
    window.Store.paint();
  };
  addEventListener('store:open', event => {
    if (!byId[event.detail]) return;
    write('seen', [event.detail, ...seen().filter(id => id !== event.detail)].slice(0, 6));
    paintLately();
  });
  addEventListener('store:tab', event => { if (event.detail === 'library') paintLately(); });
  paintLately();
})();
