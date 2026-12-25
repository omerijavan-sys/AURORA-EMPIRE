// Prime Store: apps from other developers, listed once Aurora has checked and approved them.
// Everything written by a developer is put on the page as text, never as markup.
(() => {
  const { phone, el, toast, read, write, share } = window.Store;
  const BASE = 'https://nrtvvddlnreqskzqksss.supabase.co';
  const KEY = 'sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI'; // public by design
  const OFFLINE = 'That didn’t go through. Check your connection and try again.';
  const ROUTE = /^#by-([0-9a-f-]{36})$/;
  const $ = selector => document.querySelector(selector);

  const post = async (path, body) => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 15000);
    try {
      const response = await fetch(BASE + path, {
        method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: stop.signal,
      });
      const text = await response.text();
      const answer = text ? JSON.parse(text) : null;
      if (response.ok) return answer;
      throw Object.assign(new Error('refused'), { say: answer?.error || (answer?.code === 'P0001' ? answer.message : '') });
    } finally {
      clearTimeout(timer);
    }
  };
  const rpc = (name, body = {}) => post(`/rest/v1/rpc/${name}`, body);

  const picture = src => /^data:image\/(png|jpeg|webp);base64,/.test(src || '') ? src : 'assets/store-icon.png';
  const size = bytes => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
  const many = count => `${count} ${count === 1 ? 'download' : 'downloads'}`;
  let apps = [];

  // ---------- the lists ----------

  const row = app => el('li', {},
    el('a', { href: `#by-${app.id}`, 'aria-haspopup': 'dialog' },
      el('span', { class: 'app-icon' }, el('img', { src: picture(app.icon), alt: '', width: 64, height: 64 })),
      el('span', { class: 'app-text' },
        el('span', { class: 'app-name' }, app.name),
        el('span', { class: 'app-kind' }, `${app.developer} · ${app.category}`))),
    el('a', { href: `#by-${app.id}`, class: 'pill', 'aria-haspopup': 'dialog' }, 'View'));

  const shelf = el('section', { class: 'community', hidden: true },
    el('h2', { class: 'shelf-title' }, 'From other developers'), el('ul', { class: 'rows' }));
  $('.categories').before(shelf);
  const found = el('section', { class: 'community', hidden: true },
    el('h2', { class: 'shelf-title' }, 'From other developers'), el('ul', { class: 'rows' }));
  $('.results').after(found);

  // Also in Games, under each category, in a chart of their own and in the Library.
  const titled = (title, className) => el('section', { class: `community ${className}`, hidden: true },
    el('h2', { class: 'shelf-title' }, title), el('ul', { class: 'rows' }));
  const fill = (section, list) => {
    section.hidden = !list.length;
    section.lastElementChild.replaceChildren(...list.map(row));
  };
  const games = titled('Games from other developers', 'games');
  $('.game-rows').after(games);
  const popular = titled('Popular from other developers', 'popular');
  $('.charts').after(popular);
  const updates = titled('Updates from other developers', 'updates');
  const installed = titled('Installed from other developers', 'installed');
  $('.library').after(updates, installed);

  const chosen = () => $('.categories .chip[aria-pressed="true"]')?.textContent || 'All';
  const byCategory = () => {
    const category = chosen();
    fill(shelf, category === 'All' ? apps : apps.filter(app => app.category === category));
    popular.hidden = category !== 'All' || !popular.lastElementChild.children.length;
  };
  // The store's own handler marks the chip first.
  $('.categories').addEventListener('click', () => setTimeout(byCategory));

  const version = app => (phone && app.package ? JSON.parse(phone.status(app.package)).installed : -1);
  const library = () => {
    if (!phone) return;
    fill(updates, apps.filter(app => version(app) >= 0 && version(app) < app.version_code));
    fill(installed, apps.filter(app => version(app) >= app.version_code));
    const waiting = window.Store.updates().length + updates.lastElementChild.children.length;
    const badge = $('.dock .badge');
    badge.hidden = !waiting;
    badge.textContent = waiting;
    badge.setAttribute('aria-label', `${waiting} updates`);
  };
  addEventListener('store:changed', library);

  const search = () => {
    const words = $('.search input').value.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = words.length ? apps.filter(app => {
      const all = `${app.name} ${app.summary} ${app.category} ${app.developer}`.toLowerCase();
      return words.every(word => all.includes(word));
    }) : [];
    found.hidden = !matches.length;
    found.lastElementChild.replaceChildren(...matches.map(row));
    if (matches.length && !$('.results').children.length) $('.found').textContent = '';
  };
  $('.search input').addEventListener('input', search);
  // The store's own search suggestions fill the box without typing.
  $('.suggest').addEventListener('click', () => setTimeout(search));

  // ---------- one app's page ----------

  const sheet = el('dialog', { class: 'sheet listing' });
  let repaint = () => {};
  addEventListener('store:changed', () => repaint());
  document.body.append(sheet);
  let showing = '';
  const close = () => {
    if (ROUTE.test(location.hash)) history.replaceState(null, '', '#apps');
    showing = '';
    if (sheet.open) sheet.close();
  };
  sheet.addEventListener('close', () => { if (!sheet.open) close(); });

  const download = async (app, button) => {
    button.disabled = true;
    try {
      const { url } = await post('/functions/v1/store-upload', { action: 'get', id: app.id });
      if (phone && app.package) {
        if (app.min_sdk && phone.sdk() < app.min_sdk) toast('This app needs a newer Android than this phone has.');
        else phone.install(app.package, url, app.sha256, app.version_code);
      } else {
        location.assign(url);
      }
    } catch (error) {
      toast(error.say || OFFLINE);
    }
    button.disabled = false;
  };

  const block = (title, ...children) => el('section', { class: 'block' }, el('h3', {}, title), ...children);

  const report = app => {
    const words = el('textarea', { rows: 3, maxlength: 300 });
    const send = el('button', { type: 'submit', class: 'link' }, 'Send report');
    const form = el('form', { class: 'write' }, el('label', { class: 'field' }, 'What is wrong with this app?', words), send);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      let visitor = read('reporter', '');
      if (!visitor && crypto.randomUUID) { visitor = crypto.randomUUID(); write('reporter', visitor); }
      try {
        await rpc('store_app_report', { p_id: app.id, p_reason: words.value, p_visitor: visitor || null });
        form.replaceWith(el('p', {}, 'Thank you. Aurora will look at it.'));
      } catch (error) {
        toast(error.say || OFFLINE);
      }
    });
    return el('details', {}, el('summary', {}, 'Report this app'), form);
  };

  const open = async app => {
    showing = app.id;
    const back = el('button', { type: 'button', class: 'close' }, 'Close');
    back.addEventListener('click', close);
    const get = el('button', { type: 'button', class: 'btn' }, phone ? 'Install' : 'Download APK');
    const remove = el('button', { type: 'button', class: 'link uninstall', hidden: true }, 'Uninstall');
    remove.addEventListener('click', () => phone.uninstall(app.package));
    repaint = () => {
      const have = version(app);
      if (phone && app.package) get.textContent = have < 0 ? 'Install' : have < app.version_code ? 'Update' : 'Open';
      remove.hidden = !(have >= 0 && typeof phone?.uninstall === 'function');
    };
    repaint();
    get.addEventListener('click', () => {
      if (get.textContent === 'Open') phone.open(app.package);
      else download(app, get);
    });
    const send = el('button', { type: 'button', class: 'pill' }, 'Share');
    send.addEventListener('click', () => share({ title: app.name, text: app.summary, url: `${window.Store.url}#by-${app.id}` }));
    const more = el('div', {}, el('p', { class: 'block' }, 'Loading…'));
    sheet.setAttribute('aria-label', app.name);
    sheet.replaceChildren(el('div', { class: 'sheet-body' },
      el('div', { class: 'sheet-bar' }, back, send),
      el('div', { class: 'product-head' }, el('img', { src: picture(app.icon), alt: '', width: 112, height: 112 }),
        el('div', {}, el('h2', {}, app.name), el('p', { class: 'tagline' }, app.summary), el('p', { class: 'maker' }, app.developer))),
      el('dl', { class: 'facts' }, ...[['Category', app.category], ['Size', size(app.bytes)], ['Version', app.version], ['Age', app.age], ['Downloads', String(app.downloads)]]
        .map(([key, value]) => el('div', {}, el('dt', {}, key), el('dd', {}, value)))),
      el('div', { class: 'primary' }, get, el('p', { class: 'why' }, 'For Android phones. Made by the developer above, not by AURORA EMPIRE.'), remove),
      more));
    if (!sheet.open) sheet.showModal();
    sheet.scrollTop = 0;
    try {
      const got = await rpc('store_listing', { p_id: app.id });
      if (showing !== app.id) return;
      if (!got) { more.replaceChildren(el('p', { class: 'block' }, 'This app has left the store.')); get.disabled = true; return; }
      const web = (url, label) => (/^https:\/\//.test(url || '') ? el('p', {}, el('a', { href: url, target: phone ? false : '_blank', rel: 'noopener noreferrer nofollow' }, label)) : null);
      more.replaceChildren(
        el('div', { class: 'shots', tabindex: 0, role: 'group', 'aria-label': `Screenshots of ${app.name}` },
          ...got.shots.map((src, i) => {
            const shot = el('img', { src: picture(src), alt: `${app.name}: screenshot ${i + 1}`, tabindex: 0, role: 'button' });
            const enlarge = () => window.Store.view?.([...shot.parentElement.children], i);
            shot.addEventListener('click', enlarge);
            shot.addEventListener('keydown', event => { if (event.key === 'Enter') enlarge(); });
            return shot;
          })),
        block('About', el('p', { class: 'developer-text' }, got.about)),
        ...(got.whats_new ? [block('What’s new', el('p', { class: 'developer-text' }, got.whats_new))] : []),
        block('Data and permissions',
          el('p', {}, el('strong', {}, 'The developer says: '), got.data_note),
          el('p', {}, got.permissions.length ? `It asks Android for: ${got.permissions.map(p => p.split('.').pop().replaceAll('_', ' ').toLowerCase()).join(', ')}.` : 'It asks Android for no permissions.'),
          ...[web(got.privacy_url, 'Privacy policy'), web(got.website, 'Developer’s website')].filter(Boolean),
          el('details', {}, el('summary', {}, 'File fingerprint (SHA-256)'), el('code', {}, app.sha256))),
        block('Something wrong?', report(app)));
    } catch {
      if (showing === app.id) more.replaceChildren(el('p', { class: 'block' }, OFFLINE));
    }
  };

  const route = () => {
    const id = location.hash.match(ROUTE)?.[1];
    if (!id) { if (sheet.open) { showing = ''; sheet.close(); } return; }
    const app = apps.find(other => other.id === id);
    if (app && showing !== id) open(app);
  };
  addEventListener('hashchange', route);
  addEventListener('popstate', route);

  const load = async () => {
    try {
      const got = await rpc('store_listings');
      apps = Array.isArray(got) ? got : [];
    } catch {
      return; // offline, or not set up yet: the store is shown without this part
    }
    fill(games, apps.filter(app => app.category === 'Games'));
    fill(popular, [...apps].sort((a, b) => b.downloads - a.downloads).slice(0, 5));
    byCategory();
    library();
    route();
  };
  addEventListener('store:listings', load);
  load();
})();
