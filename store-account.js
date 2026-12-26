// Sign in with Primegram, and registering as a Prime Store developer.
// The store never sees a password. Primegram asks the person, then sends back a one-time code that only this
// browser can trade for a key, because only it holds the secret the sign-in started with.
(() => {
  const { phone, el, read, write, toast, emit, go, url: STORE } = window.Store;
  const CONNECT = 'https://primegramx.co.ke/connect';
  const API = 'https://nrtvvddlnreqskzqksss.supabase.co/rest/v1/rpc/';
  const KEY = 'sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI'; // public by design
  const OFFLINE = 'That didn’t go through. Check your connection and try again.';
  const UPLOAD = 'https://nrtvvddlnreqskzqksss.supabase.co/functions/v1/store-upload';
  const CATEGORIES = ['Games', 'Social', 'Photo and video', 'Productivity', 'Utilities', 'Music', 'Education', 'Personalisation', 'Sports', 'Other'];
  const MAX_APK = 50 * 1024 * 1024;
  const ANSWER = '#signin&';
  const WAIT = 20 * 60 * 1000; // longer than anyone takes to sign in, with room for a new account
  const section = document.querySelector('.account');
  const box = section.querySelector('.account-box');
  const problem = section.querySelector('.problem');

  const call = async (name, body) => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 15000);
    try {
      const response = await fetch(API + name, {
        method: 'POST',
        headers: { apikey: KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: stop.signal,
      });
      const text = await response.text();
      const answer = text ? JSON.parse(text) : null;
      if (response.ok) return answer;
      // P0001 is the database's own explanation, written for people.
      throw Object.assign(new Error('refused'), { say: answer?.code === 'P0001' ? answer.message : '' });
    } finally {
      clearTimeout(timer);
    }
  };

  const callUpload = async body => {
    const response = await fetch(UPLOAD, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const answer = await response.json().catch(() => ({}));
    if (response.ok) return answer;
    throw Object.assign(new Error('refused'), { say: answer.error || '', status: response.status });
  };

  // The file goes straight to private storage with a one-time permission, so it never passes through a server of ours.
  const putFile = (url, file, progress) => new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('PUT', url);
    request.setRequestHeader('x-upsert', 'true');
    request.timeout = 20 * 60 * 1000;
    request.upload.onprogress = event => { if (event.lengthComputable) progress(event.loaded / event.total); };
    request.onload = () => (request.status >= 200 && request.status < 300 ? resolve() : reject(new Error(`upload ${request.status}`)));
    request.onerror = () => reject(new Error('network'));
    request.ontimeout = () => reject(new Error('timeout'));
    const body = new FormData();
    body.append('cacheControl', '3600');
    body.append('', file);
    request.send(body);
  });

  const hex = bytes => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');

  const account = () => {
    const found = read('account', null);
    return found?.token && found.profile && Date.parse(found.expires_at) > Date.now() ? found : null;
  };
  const keep = value => {
    write('account', value);
    emit('store:account');
  };
  const say = text => { problem.textContent = text; };
  const nameOf = profile => profile.display_name || profile.username || 'Primegram member';

  // ---------- signing in ----------

  // Where signing in can finish: this website, or a Prime Store app new enough to receive the answer.
  const place = () => {
    if (phone) return typeof phone.canSignIn === 'function' && phone.canSignIn() ? 'android' : 'old-app';
    // The old address sends people here, and Primegram still returns sign-ins to it, so it counts too.
    const here = location.origin + location.pathname;
    return here === STORE || here === 'https://aurora-empire.vercel.app/store.html' ? 'web' : 'elsewhere';
  };


  // On Android's browser, try the Primegram app first (it opens the sign-in there when it can) and fall back to the
  // normal page. Inside an app's own web view, and everywhere else, it is the plain page.
  const connectLink = params => {
    const plain = `${CONNECT}?${params}`;
    if (!/Android/i.test(navigator.userAgent) || /;\s*wv\)/.test(navigator.userAgent) || /Aurora\w*Android/.test(navigator.userAgent)) return plain;
    return `intent://primegramx.co.ke/connect?${params}#Intent;scheme=https;package=com.primegram.app;S.browser_fallback_url=${encodeURIComponent(plain)};end`;
  };

  const base64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  const random = length => base64(crypto.getRandomValues(new Uint8Array(length)));

  const start = async () => {
    say('');
    try {
      const verifier = random(32);
      const state = random(16);
      const challenge = base64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
      write('signin', { verifier, state, at: Date.now() });
      if (read('signin', null)?.state !== state) {
        say('This browser isn’t keeping data, so it can’t sign you in. Leave private browsing and try again.');
        return;
      }
      const query = new URLSearchParams({ app: 'prime-store', channel: place(), state, challenge });
      location.assign(place() === 'web' ? connectLink(query) : `${CONNECT}?${query}`);
    } catch {
      say('This browser is too old to sign in safely.');
    }
  };

  let busy = '';
  const finish = async answer => {
    const pending = read('signin', null);
    // Only the answer to a sign-in this browser started, and recently. Anything else is ignored.
    if (!pending || answer.get('state') !== pending.state || Date.now() - pending.at > WAIT) {
      say('That sign-in didn’t start here, or took too long. Press Continue with Primegram again.');
      return;
    }
    write('signin', null);
    if (answer.get('error')) {
      say('Sign-in cancelled.');
      return;
    }
    busy = 'Signing you in…';
    render();
    try {
      const got = await call('connect_exchange', { p_app: 'prime-store', p_code: answer.get('code'), p_verifier: pending.verifier });
      busy = '';
      if (!got) say('That sign-in didn’t finish. Press Continue with Primegram again.');
      else {
        checked = Date.now();
        keep(got);
        toast(`Signed in as ${nameOf(got.profile)}`);
        loadSent();
      }
    } catch (error) {
      busy = '';
      say(error.say || OFFLINE);
    }
    render();
  };

  const signedOut = text => {
    editing = false;
    sending = false;
    sent = null;
    keep(null);
    say(text);
    render();
  };

  const signOut = async () => {
    const token = account()?.token;
    signedOut('');
    toast('Signed out.');
    // The key is already gone from this device; this also cancels it on Primegram.
    try { await call('connect_sign_out', { p_token: token }); } catch { /* it expires by itself */ }
  };

  // Is the key still good, and has the developer review moved on?
  let checked = 0;
  const refresh = async () => {
    const mine = account();
    if (!mine || Date.now() - checked < 30000) return;
    checked = Date.now();
    try {
      const got = await call('connect_me', { p_token: mine.token });
      if (account()?.token !== mine.token) return;
      if (!got) signedOut('You’ve been signed out. Sign in again.');
      else {
        keep({ ...mine, ...got });
        if (!editing && !sending) render();
        loadSent();
      }
    } catch {
      checked = 0; // offline: show what was last known
    }
  };

  // ---------- what the section shows ----------

  const face = (profile, size) => {
    const letter = () => el('span', { class: 'face', 'aria-hidden': 'true' }, nameOf(profile).slice(0, 1).toUpperCase());
    if (!/^https:\/\//.test(profile.avatar_url || '')) return letter();
    const image = el('img', { class: 'face', src: profile.avatar_url, alt: '', width: size, height: size, referrerpolicy: 'no-referrer' });
    image.addEventListener('error', () => image.replaceWith(letter()));
    return image;
  };

  const link = (label, act) => {
    const button = el('button', { type: 'button', class: 'link' }, label);
    button.addEventListener('click', act);
    return button;
  };
  const main = (label, act) => {
    const button = el('button', { type: 'button', class: 'btn' }, label);
    button.addEventListener('click', act);
    return button;
  };

  const invitation = () => {
    const where = place();
    if (where === 'old-app') {
      return [el('p', {}, 'Update Prime Store to sign in with Primegram.'), el('a', { class: 'btn', href: '#app', 'aria-haspopup': 'dialog' }, 'Update Prime Store')];
    }
    if (where === 'elsewhere') {
      return [el('p', {}, 'Signing in works on the main Prime Store address.'), el('a', { class: 'btn', href: `${STORE}#passport` }, 'Open Prime Store')];
    }
    return [
      el('p', {}, 'Sign in to register as a developer. You approve it on Primegram, so Prime Store never sees your password.'),
      main('Continue with Primegram', start),
    ];
  };

  const RULES = [
    'Share only apps you made, or have the right to share.',
    'No malware, spyware, hidden tracking or tricks that make people pay.',
    'No sexual content, hate, harassment or anything that puts children at risk.',
    'Say honestly what your app does and what data it collects.',
    'Aurora may refuse or remove an app or a developer account.',
  ];

  let editing = false;
  let sending = false;
  let sent = null; // the apps this developer has sent in, newest first; null until loaded
  const form = developer => {
    const profile = account().profile;
    const input = (label, attrs, value) => {
      const field = el(attrs.rows ? 'textarea' : 'input', { name: attrs.name, ...attrs });
      field.value = value || '';
      return el('label', { class: 'field' }, label, field);
    };
    const agree = el('input', { type: 'checkbox', name: 'agree' });
    const wrong = el('p', { class: 'problem', role: 'alert' });
    const send = el('button', { type: 'submit', class: 'btn' }, developer ? 'Save and send' : 'Send registration');
    const cancel = link('Cancel', () => {
      editing = false;
      render();
    });
    const node = el('form', { class: 'write developer-form', novalidate: true },
      el('h4', {}, developer ? 'Your developer details' : 'Register as a developer'),
      input('Developer name', { name: 'name', maxlength: 40, autocomplete: 'organization' }, developer?.name || nameOf(profile).slice(0, 40)),
      input('Contact email', { name: 'email', type: 'email', maxlength: 120, autocomplete: 'email' }, developer?.email),
      input('Website (optional)', { name: 'website', type: 'url', maxlength: 200, placeholder: 'https://' }, developer?.website),
      input('What do you build?', { name: 'about', rows: 4, maxlength: 600 }, developer?.about),
      el('div', { class: 'rules' }, el('h4', {}, 'Developer rules'), el('ul', {}, ...RULES.map(rule => el('li', {}, rule)))),
      el('label', { class: 'agree' }, agree, 'I agree to the developer rules'),
      el('p', { class: 'small' }, 'Aurora reads these details to review you. Changing your name or website later sends you back to review.'),
      wrong,
      el('div', { class: 'actions' }, send, cancel));
    // A complaint goes away once the person starts putting it right.
    node.addEventListener('input', () => { wrong.textContent = ''; });
    node.addEventListener('submit', async event => {
      event.preventDefault();
      const token = account()?.token;
      if (!token) return signedOut('You’ve been signed out. Sign in again.');
      const value = name => node.elements.namedItem(name).value;
      send.disabled = true;
      wrong.textContent = '';
      try {
        const got = await call('store_developer_save', {
          p_token: token, p_name: value('name'), p_email: value('email'), p_website: value('website'), p_about: value('about'), p_agree: agree.checked,
        });
        editing = false;
        keep({ ...account(), ...got });
        toast(got.developer.status === 'pending' ? 'Sent for review.' : 'Saved.');
        render();
        section.scrollIntoView({ block: 'start' });
      } catch (error) {
        if (error.say === 'Sign in with Primegram again') return signedOut(error.say);
        wrong.textContent = error.say || OFFLINE;
        send.disabled = false;
      }
      return undefined;
    });
    return node;
  };

  // Pressed twice, because a registration can't be brought back.
  const remove = () => {
    let armed = 0;
    const button = link('Delete registration', async () => {
      if (!armed) {
        button.textContent = 'Tap again to delete';
        armed = setTimeout(() => { armed = 0; button.textContent = 'Delete registration'; }, 5000);
        return;
      }
      clearTimeout(armed);
      button.disabled = true;
      try {
        const got = await call('store_developer_remove', { p_token: account()?.token });
        keep({ ...account(), ...got });
        toast('Registration deleted.');
        render();
      } catch (error) {
        if (error.say === 'Sign in with Primegram again') signedOut(error.say);
        else {
          toast(error.say || OFFLINE);
          render();
        }
      }
    });
    return button;
  };

  // ---------- sending in apps ----------

  const SENT = { pending: 'Waiting for review', approved: 'Approved. Aurora will list it', rejected: 'Not approved' };

  // Pictures are made small on this device before they are sent.
  const shrink = async (file, side, square, limit) => {
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = el('canvas', square ? { width: side, height: side }
        : { width: Math.round(image.naturalWidth * scale), height: Math.round(image.naturalHeight * scale) });
      const context = canvas.getContext('2d');
      const fill = square ? side / Math.min(image.naturalWidth, image.naturalHeight) : scale;
      const width = image.naturalWidth * fill;
      const height = image.naturalHeight * fill;
      context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
      for (const quality of [0.86, 0.72, 0.55, 0.4]) {
        // a browser that can't write webp gives back a png, which is only small enough for icons
        let data = canvas.toDataURL('image/webp', quality);
        if (!data.startsWith('data:image/webp') && !square) data = canvas.toDataURL('image/jpeg', quality);
        if (data.length <= limit) return data;
      }
      throw new Error('too big');
    } catch {
      throw Object.assign(new Error('picture'), { say: `“${file.name}” could not be used. Choose a PNG or JPEG picture.` });
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  const size = bytes => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

  const loadSent = async () => {
    const mine = account();
    if (!mine || mine.developer?.status !== 'approved') { sent = null; return; }
    try {
      const got = await call('store_submissions_mine', { p_token: mine.token });
      if (account()?.token !== mine.token) return;
      sent = got || [];
      if (!editing && !sending) render();
    } catch (error) {
      if (error.say === 'Sign in with Primegram again') signedOut(error.say);
    }
  };

  const withdraw = item => {
    let armed = 0;
    const button = link('Withdraw', async () => {
      if (!armed) {
        button.textContent = 'Tap again to withdraw';
        armed = setTimeout(() => { armed = 0; button.textContent = 'Withdraw'; }, 5000);
        return;
      }
      clearTimeout(armed);
      button.disabled = true;
      try {
        await callUpload({ action: 'remove', token: account()?.token, id: item.id });
        toast('Withdrawn.');
        await loadSent();
      } catch (error) {
        if (error.status === 401) signedOut('You’ve been signed out. Sign in again.');
        else toast(error.say || OFFLINE);
        render();
      }
    });
    return button;
  };

  const unlist = item => {
    let armed = 0;
    const button = link('Remove from the store', async () => {
      if (!armed) {
        button.textContent = 'Tap again to remove it';
        armed = setTimeout(() => { armed = 0; button.textContent = 'Remove from the store'; }, 5000);
        return;
      }
      clearTimeout(armed);
      button.disabled = true;
      try {
        await call('store_app_unlist', { p_token: account()?.token, p_id: item.id });
        toast('Removed from the store.');
        emit('store:listings');
        await loadSent();
      } catch (error) {
        toast(error.say || OFFLINE);
        render();
      }
    });
    return button;
  };

  const sentList = () => {
    if (!sent?.length) return null;
    return el('div', { class: 'sent' }, el('h4', {}, 'Apps you sent in'),
      el('ul', {}, ...sent.map(item => el('li', {},
        el('div', {}, el('strong', {}, item.name), ` ${item.version}`, item.bytes ? el('span', { class: 'small' }, ` · ${size(item.bytes)}`) : null),
        el('p', { class: `state ${item.status}` }, item.listed ? `In the store · ${item.downloads} downloads` : SENT[item.status] || item.status),
        item.note ? el('p', { class: 'note' }, `Aurora’s note: ${item.note}`) : null,
        item.listed ? unlist(item) : item.status === 'approved' ? null : withdraw(item)))));
  };

  const SEND_RULES = [
    'The app is yours, or you have the right to share it.',
    'It is a signed Android APK, no larger than 50 MB.',
    'It has a privacy policy on a web page, and you say honestly what data it collects.',
    'It has an icon and 2 to 4 real screenshots.',
    'Aurora reads every app before listing it, and may refuse or remove it.',
  ];

  const oldPicker = Boolean(phone) && typeof phone.canPickFiles !== 'function';

  const sendForm = () => {
    // Before 1.3 the Prime Store Android app couldn't open a file picker.
    if (oldPicker) {
      return el('div', { class: 'developer' },
        el('p', { class: 'state pending' }, 'Open in a browser to upload'),
        el('p', {}, 'This version of the Prime Store app can’t choose files. Update Prime Store, or open this address in Chrome on your phone or computer, sign in with Primegram and tap Publish an app:'),
        el('p', {}, el('strong', {}, STORE.replace(/^https:\/\//, '') + '#passport')),
        el('div', { class: 'actions' }, link('Back', () => { sending = false; render(); })));
    }
    const field = (label, attrs, value) => {
      const box = el(attrs.rows ? 'textarea' : 'input', { name: attrs.name, ...attrs });
      box.value = value || '';
      return el('label', { class: 'field' }, label, box);
    };
    const category = el('select', { name: 'category' }, el('option', { value: '' }, 'Choose one'), ...CATEGORIES.map(name => el('option', { value: name }, name)));
    const file = el('input', { type: 'file', name: 'apk', accept: '.apk,application/vnd.android.package-archive' });
    const picker = { type: 'file', accept: 'image/png,image/jpeg,image/webp' };
    const iconFile = el('input', { ...picker, name: 'icon' });
    const shotFiles = el('input', { ...picker, name: 'shots', multiple: true });
    const age = el('select', { name: 'age' }, ...['3+', '12+', '16+', '18+'].map(value => el('option', { value }, value)));
    const agree = el('input', { type: 'checkbox', name: 'agree' });
    const wrong = el('p', { class: 'problem', role: 'alert' });
    const meter = el('progress', { max: 1, value: 0, hidden: true, 'aria-label': 'Upload progress' });
    const go = el('button', { type: 'submit', class: 'btn' }, 'Send for review');
    const cancel = link('Cancel', () => { sending = false; render(); });
    const node = el('form', { class: 'write developer-form send-form', novalidate: true },
      el('h4', {}, 'Send in an app'),
      field('App name', { name: 'name', maxlength: 40 }),
      field('Short description', { name: 'summary', maxlength: 100, placeholder: 'One line people see in the list' }),
      field('About the app', { name: 'about', rows: 5, maxlength: 1500, placeholder: 'What it does, and what is in this version' }),
      el('label', { class: 'field' }, 'Category', category),
      field('Version', { name: 'version', maxlength: 20, placeholder: '1.0', inputmode: 'decimal' }),
      field('Package name (optional)', { name: 'package', maxlength: 150, placeholder: 'com.yourname.app', autocapitalize: 'none', autocomplete: 'off' }),
      el('label', { class: 'field' }, 'App icon (square picture)', iconFile),
      el('label', { class: 'field' }, 'Screenshots (choose 2 to 4)', shotFiles),
      field('What’s new in this version (optional)', { name: 'whatsnew', rows: 3, maxlength: 500 }),
      el('label', { class: 'field' }, 'Age rating', age),
      el('p', { class: 'small' }, 'If your app is approved, its name, description, pictures, data note, privacy address and your developer name and website are shown to everyone. To send an update, send the new version with the same package name and a higher version code.'),
      field('Privacy policy address', { name: 'privacy', type: 'url', maxlength: 200, placeholder: 'https://' }),
      field('What data does it collect?', { name: 'data', rows: 3, maxlength: 500, placeholder: 'Write None if it collects nothing' }),
      el('label', { class: 'field' }, 'APK file', file),
      el('div', { class: 'rules' }, el('h4', {}, 'Before you send'), el('ul', {}, ...SEND_RULES.map(rule => el('li', {}, rule)))),
      el('label', { class: 'agree' }, agree, 'This app follows the developer rules'),
      wrong, meter,
      el('div', { class: 'actions' }, go, cancel));
    node.addEventListener('input', () => { wrong.textContent = ''; });
    node.addEventListener('submit', async event => {
      event.preventDefault();
      const token = account()?.token;
      if (!token) return signedOut('You’ve been signed out. Sign in again.');
      const value = name => node.elements.namedItem(name).value;
      const apk = file.files[0];
      if (!apk) { wrong.textContent = 'Choose the APK file to send.'; return undefined; }
      if (!/\.apk$/i.test(apk.name)) { wrong.textContent = 'That is not an .apk file.'; return undefined; }
      if (apk.size < 10000 || apk.size > MAX_APK) { wrong.textContent = 'The APK must be between 10 KB and 50 MB.'; return undefined; }
      if (!iconFile.files[0]) { wrong.textContent = 'Choose an app icon.'; return undefined; }
      if (shotFiles.files.length < 2 || shotFiles.files.length > 4) { wrong.textContent = 'Choose 2 to 4 screenshots.'; return undefined; }
      go.disabled = true;
      wrong.textContent = '';
      try {
        go.textContent = 'Preparing the pictures…';
        const picture = await shrink(iconFile.files[0], 192, true, 90000);
        const shots = [];
        for (const shot of shotFiles.files) shots.push(await shrink(shot, 960, false, 280000));
        // an APK is a zip file: it starts with "PK"
        const head = new Uint8Array(await apk.slice(0, 4).arrayBuffer());
        if (head[0] !== 0x50 || head[1] !== 0x4b) throw Object.assign(new Error('not an apk'), { say: 'That file is not an Android app. Choose the .apk you built.' });
        go.textContent = 'Checking the file…';
        const sha = hex(await crypto.subtle.digest('SHA-256', await apk.arrayBuffer()));
        go.textContent = 'Sending details…';
        const started = await call('store_submission_start', {
          p_token: token, p_name: value('name'), p_summary: value('summary'), p_about: value('about'), p_category: value('category'),
          p_version: value('version'), p_package: value('package'), p_privacy: value('privacy'), p_data: value('data'), p_bytes: apk.size, p_agree: agree.checked,
        });
        await call('store_submission_media', { p_token: token, p_id: started.id, p_icon: picture, p_shots: shots, p_whats_new: value('whatsnew'), p_age: value('age') });
        const permit = await callUpload({ action: 'sign', token, id: started.id });
        meter.hidden = false;
        go.textContent = 'Sending the app…';
        await putFile(permit.url, apk, share => { meter.value = share; });
        go.textContent = 'Finishing…';
        await call('store_submission_finish', { p_token: token, p_id: started.id, p_sha256: sha });
        sending = false;
        toast('Sent for review.');
        await loadSent();
        render();
        section.scrollIntoView({ block: 'start' });
      } catch (error) {
        if (error.say === 'Sign in with Primegram again' || error.status === 401) return signedOut('You’ve been signed out. Sign in again.');
        wrong.textContent = error.say || (error.message?.startsWith('upload') ? 'The file did not go through. Try again.' : OFFLINE);
        go.disabled = false;
        go.textContent = 'Send for review';
        meter.hidden = true;
      }
      return undefined;
    });
    return node;
  };

  const sendPart = () => {
    if (oldPicker) {
      return el('p', { class: 'small' }, 'To send in an app, open Prime Store in your phone’s or computer’s browser at auroraprime.co.ke/store.html and sign in there.');
    }
    return el('div', { class: 'send' },
      main('Send in an app', () => { sending = true; render(); box.querySelector('form')?.scrollIntoView({ block: 'start' }); }),
      sentList());
  };

  const STATES = { pending: 'Waiting for review', approved: 'Approved developer', rejected: 'Not approved' };
  const developerPart = developer => {
    const open = () => {
      editing = true;
      say('');
      render();
      box.querySelector('input').focus({ preventScroll: true });
      box.querySelector('form').scrollIntoView({ block: 'start' });
    };
    if (editing) return form(developer);
    if (sending && developer?.status === 'approved') return sendForm();
    if (!developer) {
      return el('div', { class: 'developer' },
        el('p', {}, 'Register as a developer to claim your developer name. Once Aurora approves you, you can send in apps.'),
        main('Register as a developer', open));
    }
    const text = {
      pending: `“${developer.name}” was sent to Aurora. The answer appears here. You can send in apps once you are approved.`,
      approved: `“${developer.name}” is registered. Send in an app and Aurora will read it before listing it.`,
      rejected: `“${developer.name}” wasn’t approved.`,
    }[developer.status];
    return el('div', { class: 'developer' },
      el('p', { class: `state ${developer.status}` }, STATES[developer.status]),
      el('p', {}, text),
      developer.note ? el('p', { class: 'note' }, `Aurora’s note: ${developer.note}`) : null,
      developer.status === 'rejected' ? main('Fix and send again', open) : null,
      developer.status === 'approved' ? sendPart() : null,
      el('div', { class: 'actions' }, developer.status === 'rejected' ? null : link('Edit details', open), remove()));
  };

  // The "Do you make apps?" banner speaks to where this person is: sign in, register, waiting, or publish.
  const paintBanner = () => {
    const dev = account()?.developer;
    const [title, text, action] = !account() ? ['Do you make apps?', 'Sign in with Primegram, register as a developer and send in your app for review.', 'Register']
      : !dev ? ['Do you make apps?', 'Register as a developer with your Primegram account, then send in your app for review.', 'Register']
      : dev.status === 'approved' ? ['Publish your app', `You're an approved developer as “${dev.name}”. Send in an APK and Aurora reviews it before it goes live.`, 'Publish an app']
      : dev.status === 'pending' ? ['Developer review', `“${dev.name}” is waiting for Aurora's review. You can send in apps once you're approved.`, 'See status']
      : ['Developer review', `“${dev.name}” wasn't approved. Fix your details and send them again.`, 'Fix details'];
    document.querySelectorAll('.developers').forEach((box) => {
      box.querySelector('h2').textContent = title;
      box.querySelector('p').textContent = text;
      const a = box.querySelector('[data-developers]');
      a.textContent = action;
      if (dev?.status === 'approved') a.dataset.publish = ''; else delete a.dataset.publish;
    });
  };

  const render = () => {
    paintBanner();
    if (busy) {
      box.replaceChildren(el('p', { role: 'status' }, busy));
      return;
    }
    const mine = account();
    if (!mine) {
      box.replaceChildren(...invitation());
      return;
    }
    const { profile } = mine;
    box.replaceChildren(
      el('div', { class: 'who' },
        face(profile, 52),
        el('p', {},
          el('strong', {}, nameOf(profile), profile.is_verified ? el('span', { class: 'tick', role: 'img', 'aria-label': 'Verified' }, '✓') : null),
          profile.username ? `@${profile.username}` : ''),
        link('Sign out', signOut)),
      developerPart(mine.developer));
  };

  // ---------- coming back from Primegram, and opening the passport ----------

  // The answer arrives in the address. It is taken out at once, so it isn't kept in history or shared by mistake.
  const arrive = () => {
    if (!location.hash.startsWith(ANSWER)) return null;
    const answer = new URLSearchParams(location.hash.slice(ANSWER.length));
    history.replaceState(null, '', '#passport');
    return answer;
  };

  const first = arrive();
  addEventListener('hashchange', () => {
    const answer = arrive();
    if (!answer) return;
    history.replaceState(null, '', '#today');
    go('passport');
    finish(answer);
  });
  addEventListener('store:open', event => {
    if (event.detail !== 'passport') return;
    render();
    refresh();
    if (sent === null) loadSent();
  });
  // "For developers" links open the passport at this section.
  document.addEventListener('click', event => {
    const link = event.target.closest?.('[data-developers]');
    if (!link) return;
    if ('publish' in link.dataset && account()?.developer?.status === 'approved') {
      editing = false;
      sending = true;
    }
    requestAnimationFrame(() => {
      render();
      (sending ? box.querySelector('form') : section).scrollIntoView({ block: 'start' });
    });
  });
  // Another tab signed in or out.
  addEventListener('storage', event => {
    if (event.key !== 'store:account') return;
    editing = false;
    sending = false;
    emit('store:account');
    render();
  });

  if (!account() && read('account', null)) write('account', null); // the key ran out
  render();
  addEventListener('DOMContentLoaded', () => {
    if (first) finish(first);
    else refresh();
  });
})();
