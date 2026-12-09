// Aura Code admin: every user's prompts, new sites and tokens per day. The server only answers usernames in AURA_ADMINS.
(() => {
  const $ = id => document.getElementById(id);
  const nf = new Intl.NumberFormat('en-KE');
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const msg = (t, k = '') => { $('msg').textContent = t; $('msg').className = `status ${k}`.trim(); $('msg').hidden = !t; };
  const time = iso => { const d = new Date(iso); return Number.isNaN(+d) ? '' : d.toLocaleString('en-KE', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }); };
  let data = null;

  async function load(day = '') {
    const account = window.AuroraAccount?.get();
    if (!account) { msg('Sign in with Primegram (the circle at the top right) to open the admin page.'); $('report').hidden = true; return; }
    msg('Loading…');
    try {
      const r = await fetch('/api/bar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'admin-usage', token: account.token, day }) });
      const out = await r.json().catch(() => ({}));
      if (r.status === 403) { msg(`You are signed in as @${out.username || account.profile?.username}, which is not an admin. Add that username to AURA_ADMINS on the Vercel project to get access.`, 'bad'); return; }
      if (!r.ok) { msg(out.error || 'Could not load the report.', 'bad'); return; }
      data = out; msg(''); draw();
    } catch { msg('Could not reach the server. Try again.', 'bad'); }
  }

  function draw() {
    const d = data; $('report').hidden = false;
    $('lim').textContent = `${d.limits.prompts} prompts and ${d.limits.sites} new sites a day`;
    const sel = $('day'); sel.replaceChildren(...d.days.map(x => el('option', { value: x, textContent: x === d.today ? `${x} (today)` : x, selected: x === d.day })));
    $('tiles').replaceChildren(...[['Users', d.total.users], ['Prompts', d.total.prompts], ['New sites', d.total.sites], ['Tokens', nf.format(d.total.tokens)], ['Hit the limit', d.total.atLimit]]
      .map(([k, v]) => el('div', {}, el('b', { textContent: String(v) }), el('span', { textContent: k }))));
    const max = Math.max(1, ...d.trend.map(t => t.tokens));
    $('trend').replaceChildren(...d.trend.map(t => {
      const bar = el('i'); bar.style.height = `${Math.round(t.tokens / max * 100)}%`;
      const col = el('div', { title: `${t.day}: ${t.users} users, ${t.prompts} prompts, ${t.sites} sites, ${nf.format(t.tokens)} tokens` }, el('b', { textContent: nf.format(t.tokens) }), bar, el('span', { textContent: t.day.slice(5) }));
      return col;
    }));
    rows();
  }

  function rows() {
    const q = $('filter').value.trim().toLowerCase();
    const list = data.rows.filter(r => !q || r.user.includes(q));
    $('count').textContent = `(${list.length})`;
    const body = $('rows'); body.replaceChildren();
    if (!list.length) body.append(el('tr', {}, el('td', { colSpan: 9, textContent: 'Nobody used Aura Code on this day.' })));
    for (const r of list) {
      const more = el('button', { type: 'button', className: 'more', textContent: 'Requests' });
      const tr = el('tr', { className: r.atLimit ? 'limit' : '' },
        el('td', {}, el('b', { textContent: `@${r.user}` })),
        el('td', { textContent: `${r.prompts} / ${data.limits.prompts}` }), el('td', { textContent: `${r.sites} / ${data.limits.sites}` }),
        el('td', { textContent: nf.format(r.tokensIn) }), el('td', { textContent: nf.format(r.tokensOut) }), el('td', { textContent: nf.format(r.tokens) }),
        el('td', { textContent: String(r.live) }), el('td', { textContent: time(r.last) }), el('td', {}, more));
      const log = el('tr', { className: 'log', hidden: true }, el('td', { colSpan: 9 }, el('ul', {}, ...r.log.map(x => el('li', { textContent: `${time(x.at)} · ${x.kind === 'template' ? 'template' : 'code'} · ${x.newSite ? 'new site' : 'change'} · ${nf.format(x.in)} in / ${nf.format(x.out)} out` })))));
      more.onclick = () => { log.hidden = !log.hidden; };
      body.append(tr, log);
    }
  }

  $('day').onchange = e => load(e.target.value);
  $('reload').onclick = () => load($('day').value);
  $('filter').oninput = () => data && rows();
  load();
  window.AuroraAccount?.onChange(() => load());
})();
