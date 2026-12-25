// Prime Store: the tabs, each app's page, the Get buttons and the Android app's bridge.
// Which tab or app is open is kept in the address (store.html#games, store.html#launcher),
// so links point straight at things and the phone's Back button closes an app's page.
(() => {
  const root = document.documentElement;
  const phone = window.PrimeStore;
  const STORE = 'https://auroraprime.co.ke/store.html';
  const TABS = ['today', 'games', 'apps', 'library', 'search'];

  // ---------- small helpers ----------

  const el = (tag, attrs = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) {
      if (value === false || value === null || value === undefined) continue;
      node.setAttribute(name, value === true ? '' : value);
    }
    node.append(...children.filter(child => child !== false && child !== null && child !== undefined));
    return node;
  };
  const icon = name => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `#i-${name}`);
    svg.setAttribute('aria-hidden', 'true');
    svg.append(use);
    return svg;
  };
  // Things kept on this device. Private browsing can refuse; the store still works without them.
  const read = (key, fallback) => {
    try {
      const value = JSON.parse(localStorage.getItem(`store:${key}`));
      return value ?? fallback;
    } catch {
      return fallback;
    }
  };
  const write = (key, value) => {
    try { localStorage.setItem(`store:${key}`, JSON.stringify(value)); } catch { /* not kept */ }
  };
  const emit = (name, detail) => dispatchEvent(new CustomEvent(name, { detail }));

  const toast = (() => {
    const box = document.querySelector('.toast');
    let timer = 0;
    return text => {
      // A toast has to sit inside an open sheet to be seen above it.
      const open = document.querySelector('.sheet[open]');
      (open || document.body).append(box);
      box.textContent = text;
      clearTimeout(timer);
      timer = setTimeout(() => { box.textContent = ''; }, 3200);
    };
  })();

  // ---------- the apps, as listed on the page ----------

  const ua = navigator.userAgent;
  // iPads can identify as Macs, so check for touch support as well.
  const isIOS = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const os = isIOS ? 'ios' : /android/i.test(ua) ? 'android' : /windows/i.test(ua) ? 'windows' : /macintosh/i.test(ua) ? 'mac' : 'web';
  const desktop = os === 'windows' || os === 'mac' || os === 'web';

  const sheets = [...document.querySelectorAll('.sheet')];
  const apps = sheets.filter(sheet => sheet.dataset.kind).map(sheet => {
    const row = document.querySelector(`.apps li[data-app="${sheet.id}"]`);
    return {
      id: sheet.id,
      sheet,
      row,
      name: sheet.querySelector('h2').textContent,
      tagline: sheet.querySelector('.tagline').textContent,
      icon: row.querySelector('img').getAttribute('src'),
      kind: row.querySelector('.app-kind').textContent,
      group: sheet.dataset.kind,
      category: sheet.dataset.category,
      tags: sheet.dataset.tags,
      added: sheet.dataset.added,
      updated: sheet.dataset.updated,
      about: sheet.querySelector('.about').textContent,
      shots: [...sheet.querySelectorAll('.shots img')],
      android: sheet.querySelector('.downloads a[data-package]'),
      url: `${STORE}#${sheet.id}`,
    };
  });
  const byId = Object.fromEntries(apps.map(app => [app.id, app]));

  // ---------- what the Get button says and does ----------

  // Inside the Android app: is it installed, out of date, or on its way?
  const status = app => {
    if (!phone || !app?.android) return null;
    const { package: id, version } = app.android.dataset;
    const { installed, state, percent } = JSON.parse(phone.status(id));
    const here = installed >= 0;
    // Without a version number the store can't tell whether an installed copy is current.
    return { here, state, percent, outdated: here && Number(version) > installed };
  };

  const REINSTALL = 'This update has a new signing key. Download it, uninstall Prime Store, then open the downloaded file.';
  const resign = app => app.android.dataset.package === phone.self() && JSON.parse(phone.status(phone.self())).installed < 4;

  const webRow = app => app.sheet.querySelector('.downloads li[data-os="web"], .downloads li:not([data-os])');
  const rowFor = app => (os === 'web' ? null : app.sheet.querySelector(`.downloads li[data-os="${os}"]`)) || webRow(app);

  const offer = app => {
    if (phone && app.android) {
      const { package: id, minSdk, needs } = app.android.dataset;
      const now = status(app);
      const press = () => app.android.click();
      // 1.3 is signed with a new key, so Android refuses it over an older Prime Store.
      if (now.outdated && resign(app)) return { label: 'Reinstall', short: 'View', why: REINSTALL, run: () => location.assign(app.android.href) };
      if (minSdk && phone.sdk() < Number(minSdk)) return { label: `Needs ${needs}`, short: 'View' };
      if (now.state === 'downloading') {
        return { label: now.percent ? `Downloading ${now.percent}%` : 'Downloading', short: now.percent ? `${now.percent}%` : '…' };
      }
      if (now.outdated) return { label: 'Update', short: 'Update', run: press };
      if (now.here && id === phone.self()) return { label: 'Installed', short: 'Installed' };
      if (now.here) return { label: 'Open', short: 'Open', run: press };
      return { label: 'Install', short: 'Install', run: press };
    }
    const row = phone ? webRow(app) : rowFor(app);
    if (row) {
      const link = row.querySelector('a.btn');
      const file = Boolean(link.dataset.package) || /\.(apk|exe|dmg)$/.test(link.getAttribute('href'));
      return {
        label: file ? 'Get' : 'Open',
        short: file ? 'Get' : 'Open',
        why: file ? row.querySelector('.meta')?.textContent : '',
        run: () => link.click(),
      };
    }
    if (!app.android) return { label: 'View', short: 'View' };
    if (os === 'ios') return { label: 'Android only', short: 'View', why: 'This one isn’t made for iPhone or iPad yet.' };
    return { label: 'Download the Android file', short: 'View', why: 'For Android phones. Install it on your phone.', run: () => app.android.click() };
  };

  const paintPill = pill => {
    const app = byId[pill.dataset.pill];
    const { short } = offer(app);
    pill.textContent = short;
    pill.classList.toggle('gold', short === 'Update');
    pill.setAttribute('aria-label', `${short} ${app.name}`);
  };
  const pill = app => {
    const button = el('button', { type: 'button', class: 'pill', 'data-pill': app.id });
    paintPill(button);
    return button;
  };

  const ratings = {};
  const paintStars = slot => {
    const rating = ratings[slot.dataset.stars];
    slot.replaceChildren();
    slot.hidden = !rating?.count;
    if (!rating?.count) return;
    slot.append(el('b', { 'aria-hidden': 'true' }, '★ '), `${rating.average.toFixed(1)} (${rating.count})`);
  };

  // One line in a list of apps.
  const row = (app, detail) => {
    const stars = el('span', { class: 'app-stars', 'data-stars': app.id });
    paintStars(stars);
    return el('li', { 'data-app': app.id },
      el('a', { href: `#${app.id}`, 'aria-haspopup': 'dialog' },
        el('span', { class: 'app-icon' }, el('img', { src: app.icon, alt: '', width: 64, height: 64, loading: 'lazy' })),
        el('span', { class: 'app-text' },
          el('span', { class: 'app-name' }, app.name),
          el('span', { class: 'app-kind' }, detail || app.kind),
          stars)),
      pill(app));
  };

  // ---------- saved apps and the apps collected on this device ----------

  const saved = () => read('saved', []).filter(id => byId[id]);
  const toggleSaved = id => {
    const list = saved();
    const had = list.includes(id);
    write('saved', had ? list.filter(other => other !== id) : [id, ...list]);
    toast(had ? 'Removed from your saved apps.' : 'Saved to your library.');
    emit('store:changed');
  };
  const markGot = id => {
    const got = read('got', {});
    if (!got[id]) {
      write('got', { ...got, [id]: new Date().toISOString().slice(0, 10) });
      emit('store:changed');
    }
  };
  // The Android app knows what is installed. A browser only knows what was tapped here.
  const has = app => Boolean(read('got', {})[app.id]) || Boolean(status(app)?.here);

  const postLink = text => `https://primegramx.co.ke/create?text=${encodeURIComponent(text)}`;
  // Links that leave the store open a new tab on the web. The Android app opens them itself.
  const away = (href, label, className) =>
    el('a', { href, class: className, target: phone ? false : '_blank', rel: 'noopener' }, label);

  const share = async ({ title, text, url }) => {
    if (navigator.share) {
      try { await navigator.share({ title, text, url }); } catch { /* closed without sharing */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copied.');
    } catch {
      toast(url);
    }
  };

  // ---------- each app's page gets its buttons ----------

  apps.forEach(app => {
    app.row.append(pill(app));
    app.row.querySelector('.app-text').append(el('span', { class: 'app-stars', 'data-stars': app.id, hidden: true }));
    const save = el('button', { type: 'button', class: 'round', 'data-save': app.id, 'aria-label': `Save ${app.name}` }, icon('heart'));
    const send = el('button', { type: 'button', class: 'round', 'aria-label': `Share ${app.name}` }, icon('share'));
    save.addEventListener('click', () => toggleSaved(app.id));
    send.addEventListener('click', () => share({ title: app.name, text: app.tagline, url: app.url }));
    app.sheet.querySelector('.sheet-bar').append(save, send);

    const primary = el('button', { type: 'button', class: 'btn', 'data-primary': app.id });
    primary.addEventListener('click', () => offer(app).run?.());
    const post = away(postLink(`${app.name} on Prime Store: ${app.tagline} ${app.url}`), 'Post on Primegram', 'pill');
    const box = el('div', { class: 'primary' }, primary, post, el('p', { class: 'why' }));
    app.sheet.querySelector('.product-head').after(box);
    // On a computer, an Android-only app comes with a code to scan with the phone.
    if (!phone && desktop && app.android && !rowFor(app)) {
      box.after(el('div', { class: 'qr' },
        el('img', { src: `assets/qr/${app.id}.svg`, alt: `QR code that opens ${app.name} in Prime Store`, width: 108, height: 108, loading: 'lazy' }),
        el('p', {}, 'Scan with your Android phone to open this page there.')));
    }

    const news = app.sheet.querySelector('.news ol');
    if (news && news.children.length > 2) {
      const more = el('button', { type: 'button', class: 'more-news', 'aria-expanded': 'false' }, 'Version history');
      more.addEventListener('click', () => {
        const open = news.parentElement.classList.toggle('all');
        news.classList.toggle('all', open);
        more.textContent = open ? 'Show less' : 'Version history';
        more.setAttribute('aria-expanded', String(open));
      });
      news.after(more);
    }

    const others = apps.filter(other => other !== app && other.group === app.group && other.id !== 'app')
      .concat(apps.filter(other => other !== app && other.group !== app.group && other.id !== 'app'))
      .slice(0, 5);
    app.sheet.querySelector('.info').before(el('section', { class: 'block more-apps', 'aria-label': 'You might also like' },
      el('h3', {}, 'You might also like'),
      el('ul', { class: 'shelf' }, ...others.map(other => el('li', { class: 'tile glint' },
        el('a', { href: `#${other.id}`, 'aria-haspopup': 'dialog' },
          el('img', { src: other.icon, alt: '', width: 66, height: 66, loading: 'lazy' }),
          el('strong', {}, other.name), other.kind),
        pill(other))))));
  });

  // A tap on any list's button gets or opens the app. If it can't from here, its page explains.
  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-pill]');
    if (!button) return;
    const app = byId[button.dataset.pill];
    const { run, short } = offer(app);
    if (run && short !== 'View') run();
    else go(app.id);
  });

  // ---------- the Prime Store Android app ----------

  // A download tap is counted under the app's name (the Prime Store page is called "app").
  const countDownload = button => {
    const { id } = button.closest('.sheet');
    window.auroraHit?.(id === 'app' ? 'store' : id, 'download');
  };

  let bridged = [];
  let queue = [];
  let started = null;
  const updates = () => apps.filter(app => status(app)?.outdated && !resign(app))
    // Updating Prime Store restarts it, so it goes last.
    .sort((a, b) => Number(a.id === 'app') - Number(b.id === 'app'));
  const step = () => {
    while (queue.length && !status(queue[0]).outdated) queue.shift();
    if (queue.length && started !== queue[0]) {
      started = queue[0];
      bridged.find(entry => entry.app === started).install();
    }
  };
  const updateAll = () => {
    queue = updates();
    started = null;
    step();
  };

  // Inside the app each Android download becomes an Install, Update or Open button.
  if (phone) {
    root.classList.add('in-app');
    bridged = apps.filter(app => app.android).map(app => {
      const button = app.android;
      const kind = app.row.querySelector('.app-kind');
      const message = el('p', { class: 'problem', role: 'alert' });
      const latest = el('button', { type: 'button', class: 'latest' }, 'Download the latest version');
      button.previousElementSibling.append(latest, message);
      button.removeAttribute('download');
      const entry = { app, button, kind, message, latest };
      entry.install = () => {
        message.textContent = '';
        const { package: id, version, sha256 } = button.dataset;
        countDownload(button);
        phone.install(id, button.href, sha256 || '', Number(version) || 0);
      };
      button.addEventListener('click', event => {
        event.preventDefault();
        const { label } = offer(app);
        if (label === 'Reinstall') offer(app).run();
        else if (label === 'Install' || label === 'Update') entry.install();
        else if (label === 'Open') phone.open(button.dataset.package);
      });
      latest.addEventListener('click', entry.install);
      // 1.3 and newer can ask Android to remove an app. Never the store itself.
      if (typeof phone.uninstall === 'function' && button.dataset.package !== phone.self()) {
        entry.remove = el('button', { type: 'button', class: 'link uninstall', hidden: true }, 'Uninstall');
        entry.remove.addEventListener('click', () => phone.uninstall(button.dataset.package));
        app.sheet.querySelector('.primary').append(entry.remove);
      }
      return entry;
    });
  } else {
    apps.forEach(app => app.sheet.querySelectorAll('.downloads a.btn').forEach(link => link.addEventListener('click', () => {
      if (link.dataset.package) countDownload(link);
      markGot(app.id);
    })));
  }
  if (phone) {
    // Web apps opened from inside the Android app are collected too.
    apps.filter(app => !app.android).forEach(app => app.sheet.querySelectorAll('.downloads a.btn')
      .forEach(link => link.addEventListener('click', () => markGot(app.id))));
  }

  const paint = () => {
    bridged.forEach(({ app, button, kind, latest, remove }) => {
      const { label, run } = offer(app);
      const { version } = button.dataset;
      button.textContent = label;
      button.setAttribute('aria-disabled', String(!run));
      latest.hidden = !(label === 'Open' && !version);
      const { outdated, here } = status(app);
      if (remove) remove.hidden = !here;
      kind.textContent = outdated ? 'Update available' : app.kind;
      kind.classList.toggle('update', outdated);
    });
    document.querySelectorAll('[data-pill]').forEach(paintPill);
    document.querySelectorAll('[data-primary]').forEach(button => {
      const { label, run, why } = offer(byId[button.dataset.primary]);
      button.textContent = label;
      button.setAttribute('aria-disabled', String(!run));
      button.parentElement.querySelector('.why').textContent = why || '';
    });
    document.querySelectorAll('[data-save]').forEach(button =>
      button.setAttribute('aria-pressed', String(saved().includes(button.dataset.save))));
    document.querySelectorAll('[data-stars]').forEach(paintStars);
    const badge = document.querySelector('.dock .badge');
    const waiting = updates().length;
    badge.hidden = !waiting;
    badge.textContent = waiting;
    badge.setAttribute('aria-label', `${waiting} updates`);
  };

  if (phone) {
    window.primeStoreRefresh = () => {
      step();
      paint();
      emit('store:changed');
    };
    window.primeStoreError = (id, text) => {
      queue = [];
      bridged.filter(entry => entry.button.dataset.package === id).forEach(entry => {
        entry.message.textContent = text;
        toast(`${entry.app.name}: ${text}`);
      });
    };
  }
  addEventListener('store:changed', paint);

  // ---------- tabs and app pages ----------

  const dock = document.querySelector('.dock');
  const tabs = [...dock.querySelectorAll('a[data-tab]')];
  const lens = dock.querySelector('.dock-lens');
  let tab = '';
  let openedHere = false;

  const setTab = name => {
    if (name === tab) return;
    const first = !tab;
    tab = name;
    document.querySelectorAll('.view').forEach(view => view.classList.toggle('on', view.dataset.view === name));
    tabs.forEach(link => {
      if (link.dataset.tab === name) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    dock.style.setProperty('--tab', TABS.indexOf(name));
    if (!first) {
      lens.classList.add('moving');
      setTimeout(() => lens.classList.remove('moving'), 260);
      scrollTo(0, 0);
    }
    emit('store:tab', name);
  };

  const sheetNamed = name => sheets.find(sheet => sheet.id === name);

  const show = () => {
    const name = location.hash.slice(1);
    const wanted = sheetNamed(name);
    if (TABS.includes(name)) setTab(name);
    else if (!name || !tab) setTab('today');
    sheets.forEach(sheet => { if (sheet !== wanted && sheet.open) sheet.close(); });
    if (wanted && !wanted.open) {
      wanted.showModal();
      wanted.scrollTop = 0;
      emit('store:open', wanted.id);
    }
  };

  // Tabs replace the address, so Back doesn't walk through them. An app's page adds one step.
  function go(name) {
    const inSheet = Boolean(sheetNamed(location.hash.slice(1)));
    if (sheetNamed(name) && !inSheet) {
      history.pushState(null, '', `#${name}`);
      openedHere = true;
    } else {
      history.replaceState(null, '', `#${name}`);
      if (TABS.includes(name)) openedHere = false;
    }
    show();
  }

  // Closing goes back one step if we added it; a direct link just has its address tidied.
  const leave = () => {
    if (openedHere) {
      openedHere = false;
      history.back();
    } else {
      history.replaceState(null, '', `#${tab}`);
    }
  };

  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[href^="#"]');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const name = link.getAttribute('href').slice(1);
    if (!TABS.includes(name) && !sheetNamed(name)) return;
    event.preventDefault();
    go(name);
    // The tab already showing scrolls back to the top, as phone stores do.
    if (link.matches('[data-tab]')) scrollTo({ top: 0, behavior: 'smooth' });
  });
  sheets.forEach(sheet => {
    sheet.querySelector('.close').addEventListener('click', () => sheet.close());
    // A tap on the dimmed area around the sheet lands on the dialog element itself.
    sheet.addEventListener('click', event => {
      if (event.target !== sheet) return;
      const box = sheet.getBoundingClientRect();
      const outside = event.clientY < box.top || event.clientY > box.bottom || event.clientX < box.left || event.clientX > box.right;
      if (outside) sheet.close();
    });
    // "close" arrives a moment late. If the sheet has been opened again by then, there is nothing to do.
    sheet.addEventListener('close', () => { if (!sheet.open && location.hash === `#${sheet.id}`) leave(); });
  });
  addEventListener('popstate', () => { openedHere = false; show(); });
  addEventListener('hashchange', show);

  // ---------- downloads for this device first ----------

  document.querySelectorAll('.downloads').forEach(list => {
    const mine = list.querySelector(`[data-os="${os}"]`);
    if (!mine || list.children.length < 2) return;
    mine.classList.add('mine');
    // Reorder the elements themselves so keyboard and screen reader order match what is shown.
    list.insertBefore(mine, list.firstElementChild);
    if (!phone && os !== 'web') mine.querySelector('h3').append(el('span', { class: 'yours' }, 'Your device'));
  });

  // ---------- looks ----------

  // The look settings are plain words, so the script that runs first can read them directly.
  const choose = (name, fallback) => {
    let value = null;
    try { value = localStorage.getItem(`store:${name}`); } catch { /* the fallback is used */ }
    const input = document.querySelector(`input[name="${name}"][value="${value}"]`)
      || document.querySelector(`input[name="${name}"][value="${fallback}"]`);
    if (input) input.checked = true;
  };
  document.querySelectorAll('.choice input').forEach(input => input.addEventListener('change', () => {
    try { localStorage.setItem(`store:${input.name}`, input.value); } catch { /* this visit only */ }
    if (input.name === 'theme') {
      if (input.value === 'auto') delete root.dataset.theme;
      else root.dataset.theme = input.value;
    }
    emit('store:look');
  }));
  choose('theme', 'auto');
  choose('sky', 'moving');

  // Where the browser can, the rim of the dock and the search bar bends what is behind it, as thick
  // glass does. The map says how far each point looks towards the middle: most at the very edge.
  const bendMap = (width, height, radius) => {
    const canvas = el('canvas', { width, height });
    const context = canvas.getContext('2d');
    const image = context.createImageData(width, height);
    const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const dx = x + 0.5 - clamp(x + 0.5, radius, width - radius);
        const dy = y + 0.5 - clamp(y + 0.5, radius, height - radius);
        const length = Math.hypot(dx, dy);
        const [depth, nx, ny] = length ? [radius - length, dx / length, dy / length]
          : [[x, -1, 0], [width - x, 1, 0], [y, 0, -1], [height - y, 0, 1]].sort((a, b) => a[0] - b[0])[0];
        const push = Math.max(0, 1 - depth / 18) ** 2;
        image.data.set([128 - nx * push * 127, 128 - ny * push * 127, 128, 255], (y * width + x) * 4);
      }
    }
    context.putImageData(image, 0, 0);
    return canvas.toDataURL();
  };
  if (root.classList.contains('liquid') && window.ResizeObserver) {
    const SVG = 'http://www.w3.org/2000/svg';
    const make = (tag, attrs) => {
      const node = document.createElementNS(SVG, tag);
      Object.entries(attrs).forEach(([name, value]) => node.setAttribute(name, value));
      return node;
    };
    [['dock', dock], ['search', document.querySelector('.search')]].forEach(([name, pane]) => {
      const filter = make('filter', { id: `bend-${name}`, x: 0, y: 0, width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB' });
      const map = make('feImage', { x: 0, y: 0, preserveAspectRatio: 'none', result: 'map' });
      filter.append(map, make('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', scale: 34, xChannelSelector: 'R', yChannelSelector: 'G' }));
      document.querySelector('.symbols').append(filter);
      new ResizeObserver(() => {
        const { offsetWidth: width, offsetHeight: height } = pane;
        if (!width || !height) return;
        map.setAttribute('width', width);
        map.setAttribute('height', height);
        map.setAttribute('href', bendMap(width, height, Math.min(parseFloat(getComputedStyle(pane).borderTopLeftRadius) || 0, width / 2, height / 2)));
        pane.classList.add('bent');
      }).observe(pane);
    });
  }

  // The glint on the glass follows the pointer.
  document.addEventListener('pointermove', event => {
    const pane = event.target.closest?.('.glint');
    if (!pane) return;
    const box = pane.getBoundingClientRect();
    pane.style.setProperty('--mx', `${event.clientX - box.left}px`);
    pane.style.setProperty('--my', `${event.clientY - box.top}px`);
  }, { passive: true });

  window.Store = {
    phone, apps, byId, el, icon, read, write, emit, toast, row, pill, offer, status, has, saved,
    updates, updateAll, postLink, away, share, ratings, paint, go, url: STORE,
  };

  // Wait until the other scripts are listening before opening anything.
  addEventListener('DOMContentLoaded', () => {
    show();
    paint();
  });
})();
