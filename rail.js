// The site menu as a left sidebar with an icon to hide and show it. Shared by the home page and Aurora Bar.
(() => {
  const home = location.pathname === '/';
  const to = h => (home && h.startsWith('/#') ? h.slice(1) : h);
  const I = {
    company: '<path d="M4 20V8l8-4 8 4v12M9 20v-5h6v5M8 11h.01M12 11h.01M16 11h.01"/>',
    chat: '<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"/>',
    apps: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>',
    store: '<path d="M5 8h14l-1 12H6L5 8Zm4 0a3 3 0 0 1 6 0"/>',
    cube: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm0 9 8-4.5M12 12 4 7.5M12 12v9"/>',
    crown: '<path d="M4 17 3 7l5 4 4-6 4 6 5-4-1 10H4Zm0 3h16"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/><circle cx="12" cy="12" r="2.2"/>',
    shop: '<path d="M4 9 5.5 4h13L20 9M4 9v11h16V9M4 9c0 1.7 1.3 3 2.7 3S9.3 10.7 9.3 9c0 1.7 1.3 3 2.7 3s2.7-1.3 2.7-3c0 1.7 1.3 3 2.7 3S20 10.7 20 9M10 20v-5h4v5"/>',
    user: '<circle cx="12" cy="8.5" r="3.6"/><path d="M4.5 20c.8-4 3.8-6 7.5-6s6.7 2 7.5 6"/>',
    mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.4"/><path d="m4 8 8 5.5L20 8"/>',
    wa: '<path d="M4 20l1.2-4.1A8 8 0 1 1 8.3 18.900L4 20Z"/><path d="M9.2 8.800c.3 2.2 2.8 4.7 5 5l1.2-1.2-1.8-1-.9.600c-.8-.4-1.5-1.1-1.9-1.900l.6-.9-1-1.800L9.2 8.800Z"/>',
    panel: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M9.5 4.500v15"/>',
  };
  const svg = k => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
  const LINKS = [
    ['Company', '/#company', 'company'], ['Primegram X', '/#primegram', 'chat'], ['Apps', '/#apps', 'apps'], ['Prime Store', '/store.html', 'store'],
    ['Experience', '/experience/', 'cube'], ['Journey', '/journey/', 'crown'], ['Aurora Bar', '/bar/', 'spark'], ['Live businesses', '/bar/#live', 'shop'],
    ['Founder', '/#founder', 'user'], ['Contact', '/#contact', 'mail'],
  ];
  const here = location.pathname.replace(/index\.html$/, '');
  const toggle = document.createElement('button');
  toggle.className = 'rail-toggle gi'; toggle.type = 'button'; toggle.id = 'rail-toggle';
  toggle.setAttribute('aria-controls', 'rail'); toggle.setAttribute('aria-label', 'Show or hide the menu'); toggle.innerHTML = svg('panel');
  const rail = document.createElement('aside');
  rail.className = 'rail'; rail.id = 'rail'; rail.setAttribute('aria-label', 'Site menu');
  const nav = document.createElement('nav'); nav.setAttribute('aria-label', 'Site');
  for (const [label, href, icon] of LINKS) {
    const a = document.createElement('a');
    a.href = to(href);
    if (href === here || (href.length > 1 && href === here + '#live' && false)) a.setAttribute('aria-current', 'page');
    a.innerHTML = `<span class="gi">${svg(icon)}</span><span class="lbl"></span>`;
    a.querySelector('.lbl').textContent = label;
    nav.append(a);
  }
  const foot = document.createElement('div'); foot.className = 'rail-foot';
  foot.innerHTML = `<a href="https://wa.me/254731957736" rel="noopener noreferrer"><span class="gi">${svg('wa')}</span><span class="lbl">WhatsApp<small>+254 731 957 736</small></span></a><a href="mailto:support@auroraprime.co.ke"><span class="gi">${svg('mail')}</span><span class="lbl">Support<small>support@auroraprime.co.ke</small></span></a>`;
  rail.append(nav, foot);
  const scrim = document.createElement('div'); scrim.className = 'rail-scrim'; scrim.hidden = true;
  document.body.prepend(scrim, rail, toggle);
  document.documentElement.classList.add('has-rail');

  const wide = matchMedia('(min-width: 1100px)');
  const KEY = 'ae:rail';
  const saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  let open = saved() ? saved() === 'open' : wide.matches;
  const paint = () => {
    document.body.classList.toggle('rail-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    rail.inert = !open;
    scrim.hidden = !open || wide.matches;
  };
  const set = v => { open = v; try { localStorage.setItem(KEY, v ? 'open' : 'closed'); } catch { /* private browsing */ } paint(); };
  toggle.addEventListener('click', () => set(!open));
  scrim.addEventListener('click', () => set(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && open && !wide.matches) { set(false); toggle.focus(); } });
  nav.addEventListener('click', e => { if (e.target.closest('a') && !wide.matches) set(false); });
  wide.addEventListener?.('change', () => { if (!saved()) open = wide.matches; paint(); });
  paint();
})();
