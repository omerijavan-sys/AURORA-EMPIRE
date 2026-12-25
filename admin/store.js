// Prime Store review: approve developers, inspect the apps they send in, and publish them.
// The database checks that the person signed in is an admin; this page only shows what it allows.
(() => {
  const BASE = 'https://nrtvvddlnreqskzqksss.supabase.co';
  const KEY = 'sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI'; // public by design
  const $ = id => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids.filter(Boolean));
    return node;
  };
  const say = (text, bad) => { $('msg').textContent = text; $('msg').className = bad ? 'status bad' : 'status'; $('msg').hidden = !text; };

  // The sign-in page hands the session over in the address fragment. It is taken out at once and kept for this tab only.
  if (location.hash.startsWith('#hub-session=')) {
    try {
      const text = location.hash.slice(13).replaceAll('-', '+').replaceAll('_', '/');
      const got = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(text), c => c.charCodeAt(0))));
      sessionStorage.setItem('store:admin', got.access_token);
    } catch { /* a damaged link: sign in again */ }
    history.replaceState(null, '', location.pathname);
  }
  let token = sessionStorage.getItem('store:admin');

  const signedOut = text => {
    token = null;
    sessionStorage.removeItem('store:admin');
    $('report').hidden = true;
    $('out').hidden = true;
    $('in').hidden = false;
    say(text);
  };
  $('in').onclick = () => location.assign(`/ai/signin/?return=storeadmin&from=${encodeURIComponent(location.origin)}`);
  $('out').onclick = () => signedOut('Signed out.');

  const post = async (path, body) => {
    const response = await fetch(BASE + path, {
      method: 'POST',
      headers: { apikey: KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await response.text();
    const answer = text ? JSON.parse(text) : null;
    if (response.ok) return answer;
    if (response.status === 401) signedOut('Your sign-in ran out. Sign in again.');
    throw new Error(answer?.error || answer?.message || 'That didn’t go through. Try again.');
  };
  const rpc = (name, body = {}) => post(`/rest/v1/rpc/${name}`, body);

  const act = (label, run, quiet) => {
    const button = el('button', { type: 'button', className: quiet ? 'btn quiet' : 'btn', textContent: label });
    button.onclick = async () => {
      button.disabled = true;
      say('Working…');
      try {
        await run();
        await load();
      } catch (error) {
        say(error.message, true);
        button.disabled = false;
      }
    };
    return button;
  };
  const noteBox = () => el('input', { placeholder: 'Note to the developer (needed to reject)', maxLength: 300, className: 'note' });
  const needNote = box => {
    if (!box.value.trim()) throw new Error('Write a note saying why.');
    return box.value.trim();
  };
  const picture = (src, cls, alt) => (/^data:image\/(png|jpeg|webp);base64,/.test(src || '') ? el('img', { src, className: cls, alt }) : null);
  const facts = pairs => el('dl', {}, ...pairs.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v || '—' })]));
  const link = url => (/^https:\/\//.test(url || '') ? el('a', { href: url, textContent: url, target: '_blank', rel: 'noopener noreferrer' }) : null);

  const developerCard = developer => {
    const note = noteBox();
    const review = status => rpc('store_developer_review', {
      p_user: developer.user_id, p_status: status, p_note: status === 'rejected' ? needNote(note) : note.value, p_seen: developer.updated_at,
    });
    return el('article', { className: 'card' },
      el('h3', { textContent: `${developer.developer_name} · ${developer.status}` }),
      facts([['Primegram', developer.username && `@${developer.username}`], ['Email', developer.contact_email], ['About', developer.about]]),
      link(developer.website), note,
      el('div', { className: 'acts' }, developer.status !== 'approved' && act('Approve', () => review('approved')),
        developer.status !== 'rejected' && act('Reject', () => review('rejected'), true)));
  };

  const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
  // Permissions that let an app read private things or act for the person. Worth a second look.
  const SENSITIVE = /SMS|CALL_LOG|CONTACTS|LOCATION|CAMERA|RECORD_AUDIO|ACCESSIBILITY|DEVICE_ADMIN|INSTALL_PACKAGES|SYSTEM_ALERT|MANAGE_EXTERNAL|PHONE_STATE|QUERY_ALL/;

  const appCard = app => {
    const note = noteBox();
    const result = el('div', { className: 'checked' });
    let checked = null;
    const approve = act('Approve and publish', () => post('/functions/v1/store-upload', {
      action: 'publish', id: app.id, sha256: checked.sha, package: checked.package, versionCode: checked.versionCode,
      versionName: checked.versionName, minSdk: checked.minSdk, permissions: checked.permissions.slice(0, 80), seen: app.updated_at,
    }));
    approve.disabled = true;
    const check = el('button', { type: 'button', className: 'btn quiet', textContent: 'Check the file' });
    check.onclick = async () => {
      check.disabled = true;
      check.textContent = 'Downloading and reading…';
      try {
        const { url } = await post('/functions/v1/store-upload', { action: 'download', id: app.id });
        const file = await (await fetch(url)).arrayBuffer();
        const sha = hex(await crypto.subtle.digest('SHA-256', file));
        const info = await globalThis.readApk(file);
        checked = { ...info, sha };
        const warnings = [
          sha !== app.claimed_sha256 && 'The file is not the one the developer’s browser fingerprinted.',
          app.package_name && app.package_name !== info.package && `The developer wrote ${app.package_name}, the file says ${info.package}.`,
          info.debuggable && 'This is a debug build. Ask for a release build.',
          info.targetSdk && info.targetSdk < 24 && 'It targets a very old Android, which skips permission questions.',
        ].filter(Boolean);
        const risky = info.permissions.filter(p => SENSITIVE.test(p));
        result.replaceChildren(
          facts([['Package', info.package], ['Version', `${info.versionName} (code ${info.versionCode})`], ['Android', `API ${info.minSdk} and newer, targets ${info.targetSdk || '?'}`],
            ['Permissions', info.permissions.join(', ') || 'None'], ['SHA-256', sha]]),
          ...warnings.map(text => el('p', { className: 'warn', textContent: text })),
          risky.length ? el('p', { className: 'warn', textContent: `Look closely: ${risky.map(p => p.split('.').pop()).join(', ')}` }) : null,
          el('p', {}, el('a', { href: url, textContent: 'Download it to try on a phone' })),
          el('p', { textContent: 'This reads what the app declares. It is not a virus scan: install and try it before approving.' }));
        approve.disabled = info.debuggable || !app.icon || app.developer_status !== 'approved';
        check.textContent = 'Checked';
      } catch (error) {
        result.replaceChildren(el('p', { className: 'warn', textContent: error.message }));
        check.disabled = false;
        check.textContent = 'Check the file';
      }
    };
    return el('article', { className: 'card' },
      el('div', { className: 'head' }, picture(app.icon, 'icon', ''), el('div', {},
        el('h3', { textContent: `${app.app_name} ${app.version}` }),
        el('p', { textContent: `${app.listed ? 'In the store' : app.status} · ${app.developer_name || 'unknown developer'} · ${app.downloads} downloads` }))),
      el('div', { className: 'shots' }, ...(app.shots || []).map((src, i) => picture(src, 'shot', `Screenshot ${i + 1}`))),
      facts([['Summary', app.summary], ['About', app.about], ['What’s new', app.whats_new], ['Category', app.category], ['Age', app.age_rating],
        ['Data collected', app.data_note], ['Contact', app.contact_email]]),
      link(app.privacy_url),
      app.reports?.length ? el('div', { className: 'warn' }, el('strong', { textContent: `${app.reports.length} report(s)` }),
        el('ul', {}, ...app.reports.map(text => el('li', { textContent: text })))) : null,
      app.icon ? null : el('p', { className: 'warn', textContent: 'No icon or screenshots: it was sent before they were required. Reject it and ask them to send it again.' }),
      result, note,
      el('div', { className: 'acts' }, app.listed ? null : check, app.listed ? null : approve,
        app.status !== 'rejected' && act(app.listed ? 'Remove from store' : 'Reject', () => rpc('store_submission_review', {
          p_id: app.id, p_status: 'rejected', p_note: needNote(note), p_seen: app.updated_at,
        }), true)));
  };

  async function load() {
    if (!token) { signedOut('Sign in with your admin account to review apps.'); return; }
    say('Loading…');
    try {
      const [developers, apps] = await Promise.all([rpc('store_developers_admin'), rpc('store_publish_queue')]);
      $('developers').replaceChildren(...(developers.length ? developers.map(developerCard) : [el('p', { textContent: 'No developers yet.' })]));
      $('apps').replaceChildren(...(apps.length ? apps.map(appCard) : [el('p', { textContent: 'Nothing has been sent in.' })]));
      $('report').hidden = false;
      $('out').hidden = false;
      $('in').hidden = true;
      say('');
    } catch (error) {
      if (token) say(error.message, true);
    }
  }
  $('reload').onclick = load;
  load();
})();
