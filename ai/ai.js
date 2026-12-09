// Aurora AI: sign in with Primegram, ask Aurora, keep your chats.
// Signing in follows the same steps as Prime Store: Primegram asks the person, then sends back a one-time code
// that only this browser can trade for a key, because only it holds the secret the sign-in started with.
(() => {
  // The site's address. The old one sends people here, and Primegram still returns sign-ins to it, so both count as home.
  const SITE = 'https://auroraprime.co.ke';
  const MAIN = [SITE, 'https://aurora-empire.vercel.app'];
  const HOME = `${SITE}/ai/`;
  const CONNECT = 'https://primegramx.co.ke/connect';
  const BASE = 'https://nrtvvddlnreqskzqksss.supabase.co';
  const KEY = 'sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI'; // public by design
  const ANSWER = '#signin&';
  // Apps that send people here to sign in and want them back afterwards. Only these fixed places, never an address from the link.
  const BACK = { browser: '/browser/', home: '/?skip=1', bar: '/bar/' };
  // The only sites a finished sign-in may be handed back to (never an address taken from the link).
  const ORIGINS = [...MAIN, 'https://www.auroraprime.co.ke'];
  const fromWanted = () => { const o = new URLSearchParams(location.search).get('from'); return ORIGINS.includes(o) ? o : ''; };
  const wanted = () => { const b = new URLSearchParams(location.search).get('return'); return Object.prototype.hasOwnProperty.call(BACK, b) ? b : ''; };
  const WAIT = 20 * 60 * 1000;
  const OFFLINE = 'That didn’t go through. Check your connection and try again.';
  const $ = id => document.getElementById(id);

  // ---------- small helpers ----------
  const store = {
    get(key, fallback) { try { const v = localStorage.getItem(`ai:${key}`); return v === null ? fallback : JSON.parse(v); } catch { return fallback; } },
    set(key, value) { try { value === null ? localStorage.removeItem(`ai:${key}`) : localStorage.setItem(`ai:${key}`, JSON.stringify(value)); } catch { /* private browsing */ } },
  };
  const el = (tag, attrs = {}, ...kids) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined && v !== false) node.setAttribute(k, v === true ? '' : v);
    for (const kid of kids) if (kid !== null && kid !== undefined && kid !== false) node.append(kid);
    return node;
  };

  const rpc = async (name, body) => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 15000);
    try {
      const response = await fetch(`${BASE}/rest/v1/rpc/${name}`, {
        method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: stop.signal,
      });
      const text = await response.text();
      const answer = text ? JSON.parse(text) : null;
      if (response.ok) return answer;
      throw Object.assign(new Error('refused'), { say: answer?.code === 'P0001' ? answer.message : '' });
    } finally { clearTimeout(timer); }
  };

  // ---------- state ----------
  const state = {
    account: null, chats: [], chat: null, // chat: { id, title, messages: [{role, text, photo}], saved }
    busy: false, aborter: null, photo: null,
  };
  const valid = a => a?.token && a.profile && Date.parse(a.expires_at) > Date.now() ? a : null;
  const nameOf = p => p.display_name || p.username || 'Primegram member';
  const uuid = () => {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };

  // ---------- signing in ----------
  const base64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  const random = n => base64(crypto.getRandomValues(new Uint8Array(n)));
  // On Android's browser, try the Primegram app first (it opens the sign-in there when it can) and fall back to the
  // normal page. Inside an app's own web view, and everywhere else, it is the plain page.
  const connectLink = params => {
    const plain = `${CONNECT}?${params}`;
    if (!/Android/i.test(navigator.userAgent) || /;\s*wv\)/.test(navigator.userAgent) || /Aurora\w*Android/.test(navigator.userAgent)) return plain;
    return `intent://primegramx.co.ke/connect?${params}#Intent;scheme=https;package=com.primegram.app;S.browser_fallback_url=${encodeURIComponent(plain)};end`;
  };
  // Sends the person back to the Aurora page that asked. Their key travels in the address fragment, which is never sent
  // to any server, and that page removes it at once. Pages on this site keep it under another name, so it goes there too.
  const leaveTo = (key, from) => {
    const to = ORIGINS.includes(from) ? from : location.origin;
    let url = to + BACK[key];
    const got = valid(store.get('account', null));
    if (got) {
      const { token, profile, expires_at } = got;
      url += `#ae-account=${base64(new TextEncoder().encode(JSON.stringify({ token, profile, expires_at })))}`;
    }
    location.replace(url);
  };
  const here = () => MAIN.includes(location.origin) && /^\/ai\/?$/.test(location.pathname);

  const start = async (back, from) => {
    $('welcome-problem').textContent = '';
    try {
      const verifier = random(32), st = random(16);
      const challenge = base64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
      store.set('signin', { verifier, state: st, at: Date.now(), back: typeof back === 'string' ? back : '', from: typeof from === 'string' ? from : '' });
      if (store.get('signin', null)?.state !== st) {
        $('welcome-problem').textContent = 'This browser isn’t keeping data, so it can’t sign you in. Leave private browsing and try again.';
        return;
      }
      location.assign(connectLink(new URLSearchParams({ app: 'aurora-ai', channel: 'web', state: st, challenge })));
    } catch { $('welcome-problem').textContent = 'This browser is too old to sign in safely.'; }
  };

  const finish = async answer => {
    const pending = store.get('signin', null);
    if (!pending || answer.get('state') !== pending.state || Date.now() - pending.at > WAIT) {
      showWelcome('That sign-in didn’t start here, or took too long. Press Continue with Primegram again.');
      return;
    }
    store.set('signin', null);
    const back = () => { if (pending.back && BACK[pending.back]) { leaveTo(pending.back, pending.from); return true; } return false; };
    if (answer.get('error')) { if (!back()) showWelcome('Sign-in cancelled.'); return; }
    welcomeBusy('Signing you in…');
    try {
      const got = await rpc('connect_exchange', { p_app: 'aurora-ai', p_code: answer.get('code'), p_verifier: pending.verifier });
      if (!got) { showWelcome('That sign-in didn’t finish. Press Continue with Primegram again.'); return; }
      store.set('account', got);
      state.account = got;
      if (back()) return;
      await openApp();
    } catch (error) { showWelcome(error.say || OFFLINE); }
  };

  const signedOut = text => {
    store.set('account', null);
    state.account = null; state.chats = []; state.chat = null;
    showWelcome(text || '');
  };

  // ---------- screens ----------
  const app = $('app');
  const showWelcome = text => {
    app.dataset.state = 'welcome';
    $('shell').hidden = true;
    $('welcome').hidden = false;
    const action = $('welcome-action');
    if (here()) action.replaceChildren(Object.assign(el('button', { type: 'button', class: 'btn' }, 'Continue with Primegram'), { onclick: start }));
    else action.replaceChildren(el('a', { class: 'btn', href: HOME }, 'Open Aurora AI'));
    $('welcome-problem').textContent = here() ? text : 'Signing in works on the main Aurora AI address.';
  };
  const welcomeBusy = text => {
    $('welcome').hidden = false; $('shell').hidden = true;
    $('welcome-action').replaceChildren(el('p', { role: 'status', class: 'lede' }, text));
  };

  const desktop = matchMedia('(min-width: 860px)');
  const setDrawer = open => {
    const drawer = $('drawer');
    drawer.classList.toggle('open', open);
    $('scrim').hidden = !open || desktop.matches;
    drawer.inert = !open && !desktop.matches;
    if (open && !desktop.matches) $('new-chat').focus({ preventScroll: true });
  };
  desktop.addEventListener?.('change', () => setDrawer(false));

  const openApp = async () => {
    app.dataset.state = 'chat';
    $('welcome').hidden = true;
    $('shell').hidden = false;
    $('drawer').hidden = false;
    setDrawer(false);
    renderWho();
    $('save-toggle').checked = store.get('save', true);
    newChat();
    await loadHistory();
  };

  const renderWho = () => {
    const p = state.account.profile;
    const face = /^https:\/\//.test(p.avatar_url || '')
      ? el('img', { class: 'face', src: p.avatar_url, alt: '', width: 38, height: 38, referrerpolicy: 'no-referrer' })
      : el('span', { class: 'face', 'aria-hidden': 'true' }, nameOf(p).slice(0, 1).toUpperCase());
    if (face.tagName === 'IMG') face.addEventListener('error', () => face.replaceWith(el('span', { class: 'face', 'aria-hidden': 'true' }, nameOf(p).slice(0, 1).toUpperCase())));
    $('who').replaceChildren(face, el('p', {}, el('strong', {}, nameOf(p)), p.username ? el('small', {}, `@${p.username}`) : null));
  };

  // ---------- history ----------
  const arm = (button, label, act) => {
    let timer = 0;
    button.addEventListener('click', event => {
      event.stopPropagation();
      if (!timer) {
        button.dataset.was = button.textContent;
        button.textContent = label;
        timer = setTimeout(() => { timer = 0; button.textContent = button.dataset.was; }, 4000);
        return;
      }
      clearTimeout(timer); timer = 0; button.textContent = button.dataset.was; act();
    });
  };

  const renderHistory = () => {
    const box = $('history');
    if (!state.chats.length) {
      box.replaceChildren(el('p', { class: 'none' }, store.get('save', true) ? 'Your chats show up here.' : 'Saving is off. New chats won’t show up here.'));
      return;
    }
    box.replaceChildren(...state.chats.map(c => {
      const pick = el('button', { type: 'button', class: 'pick', title: c.title }, c.title);
      pick.addEventListener('click', () => openChat(c));
      const del = el('button', { type: 'button', class: 'del', 'aria-label': `Delete chat ${c.title}` }, '✕');
      del.addEventListener('click', event => { event.stopPropagation(); removeChat(c); });
      return el('div', { class: `chat-row${state.chat?.id === c.id ? ' on' : ''}` }, pick, del);
    }));
  };

  const loadHistory = async () => {
    try {
      const list = await rpc('ai_chats_list', { p_token: state.account.token });
      if (list === null) return signedOut('You’ve been signed out. Sign in again.');
      state.chats = list;
    } catch { /* offline: keep what we have */ }
    renderHistory();
    return undefined;
  };

  const removeChat = async c => {
    try {
      const got = await rpc('ai_chat_delete', { p_token: state.account.token, p_chat: c.id });
      if (got === null) return signedOut('You’ve been signed out. Sign in again.');
    } catch { return complain(OFFLINE); }
    state.chats = state.chats.filter(x => x.id !== c.id);
    if (state.chat?.id === c.id) newChat();
    renderHistory();
    return undefined;
  };

  // ---------- the conversation on screen ----------
  const log = $('log');
  const empty = $('empty'); // kept, because it leaves the page once a chat starts and comes back for the next one
  const near = () => log.scrollHeight - log.scrollTop - log.clientHeight < 140;
  const toEnd = () => { log.scrollTop = log.scrollHeight; };

  const IDEAS = [
    'Nisaidie kuandika CV ya kazi ya ofisi',
    'Explain photosynthesis in simple words',
    'Translate “good morning, how is the family?” to Kiswahili',
    'Business ideas I can start with KES 10,000',
    'Sheng ya “how are you” ni gani?',
    'What is in the news in Kenya today?',
  ];
  const hello = () => {
    const h = new Date().getHours();
    const part = h < 12 ? 'ya asubuhi' : h < 17 ? 'ya mchana' : 'ya jioni';
    const first = nameOf(state.account.profile).split(/\s+/)[0];
    return `Habari ${part}, ${first}.`;
  };

  const showEmpty = () => {
    log.replaceChildren(empty);
    empty.hidden = false;
    $('hello').textContent = hello();
    $('ideas').replaceChildren(...IDEAS.map(text => {
      const b = el('button', { type: 'button' }, text);
      b.addEventListener('click', () => { $('text').value = text; submit(); });
      return el('li', {}, b);
    }));
  };

  const newChat = () => {
    if (state.busy) state.aborter?.abort();
    state.chat = { id: uuid(), title: 'New chat', messages: [], saved: false };
    $('chat-title').textContent = 'New chat';
    clearPhoto(); complain('');
    showEmpty();
    renderHistory();
    setDrawer(false);
  };

  const openChat = async c => {
    if (state.busy) state.aborter?.abort();
    setDrawer(false);
    complain('');
    try {
      const rows = await rpc('ai_chat_load', { p_token: state.account.token, p_chat: c.id });
      if (rows === null) return signedOut('You’ve been signed out. Sign in again.');
      state.chat = { id: c.id, title: c.title, saved: true, messages: rows.map(r => ({ role: r.role, text: r.content, photo: r.photo })) };
    } catch { return complain(OFFLINE); }
    $('chat-title').textContent = c.title;
    log.replaceChildren(...state.chat.messages.map(m => bubble(m)));
    toEnd(); renderHistory();
    return undefined;
  };

  const complain = text => { $('problem').textContent = text; };

  // ---------- messages ----------
  // A small, safe reader for what Aurora writes: paragraphs, lists, headings, code, bold and links. Nothing is ever put in as HTML.
  const inline = (parent, text) => {
    for (const part of text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|https:\/\/[^\s<>"')]+)/g)) {
      if (!part) continue;
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2) parent.append(el('code', {}, part.slice(1, -1)));
      else if (part.startsWith('**') && part.endsWith('**') && part.length > 4) parent.append(el('strong', {}, part.slice(2, -2)));
      else if (/^https:\/\//.test(part)) parent.append(el('a', { href: part, target: '_blank', rel: 'noopener noreferrer' }, part));
      else parent.append(part);
    }
  };
  const render = (target, text) => {
    const out = [];
    const lines = text.replace(/\r/g, '').split('\n');
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (/^```/.test(line)) {
        const code = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]);
        i++;
        out.push(el('pre', {}, el('code', {}, code.join('\n'))));
      } else if (/^\s*([-*•])\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
        const ordered = /^\s*\d+[.)]\s+/.test(line);
        const list = el(ordered ? 'ol' : 'ul');
        while (i < lines.length && (ordered ? /^\s*\d+[.)]\s+/ : /^\s*([-*•])\s+/).test(lines[i])) {
          const li = el('li');
          inline(li, lines[i].replace(ordered ? /^\s*\d+[.)]\s+/ : /^\s*([-*•])\s+/, ''));
          list.append(li); i++;
        }
        out.push(list);
      } else if (/^#{1,3}\s+/.test(line)) {
        const h = el('h3'); inline(h, line.replace(/^#{1,3}\s+/, '')); out.push(h); i++;
      } else if (!line.trim()) { i++; } else {
        const p = el('p'); const para = [];
        while (i < lines.length && lines[i].trim() && !/^```|^#{1,3}\s|^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) para.push(lines[i++]);
        para.forEach((l, n) => { if (n) p.append(el('br')); inline(p, l); });
        out.push(p);
      }
    }
    target.replaceChildren(...out);
  };

  const bubble = m => {
    if (m.role === 'user') {
      const body = el('div', { class: 'body' });
      if (m.photo) body.append(m.preview ? el('img', { src: m.preview, alt: 'The photo you sent' }) : el('span', { class: 'tag' }, 'Photo sent'));
      if (m.text && m.text !== '(photo)') body.append(el('div', {}, m.text));
      return el('div', { class: 'msg me' }, body);
    }
    const body = el('div', { class: 'body' });
    render(body, m.text);
    return el('div', { class: 'msg aurora' }, el('div', { class: 'orb orb-s', 'aria-hidden': 'true' }), el('div', { class: 'col' }, body));
  };

  const addTools = (row, getText) => {
    const copy = el('button', { type: 'button' }, 'Copy');
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(getText()); copy.textContent = 'Copied'; } catch { copy.textContent = 'Press and hold to copy'; }
      setTimeout(() => { copy.textContent = 'Copy'; }, 1800);
    });
    row.querySelector('.col').append(el('div', { class: 'tools' }, copy));
  };

  // ---------- sending ----------
  const busy = on => {
    state.busy = on;
    $('send').hidden = on; $('stop').hidden = !on;
    app.classList.toggle('thinking', on);
    log.setAttribute('aria-busy', String(on));
  };

  const submit = async () => {
    const input = $('text');
    const text = input.value.trim();
    if (state.busy || (!text && !state.photo) || !state.account) return;
    const photo = state.photo;
    input.value = ''; grow(); clearPhoto(); complain('');
    empty.remove();

    const mine = { role: 'user', text, photo: !!photo, preview: photo?.url };
    const history = state.chat.messages.slice(-20).map(m => ({ role: m.role, content: m.photo && m.role === 'user' ? `${m.text} (the person had attached a photo)` : m.text }));
    state.chat.messages.push(mine);
    if (state.chat.messages.length === 1) {
      state.chat.title = (text || 'Photo').replace(/\s+/g, ' ').slice(0, 60);
      $('chat-title').textContent = state.chat.title;
    }
    const mineRow = bubble(mine);
    log.append(mineRow);
    const reply = bubble({ role: 'aurora', text: '' });
    const body = reply.querySelector('.body');
    body.classList.add('cursor');
    log.append(reply);
    toEnd();

    const content = photo ? [{ type: 'text', text: text || 'What is in this photo?' }, { type: 'image_url', image_url: { url: photo.url } }] : text;
    const save = store.get('save', true);
    state.aborter = new AbortController();
    busy(true);
    let answer = '', failed = '';
    try {
      const response = await fetch(`${BASE}/functions/v1/aurora-ai-chat`, {
        method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, signal: state.aborter.signal,
        body: JSON.stringify({ token: state.account.token, chat: state.chat.id, save, messages: [...history, { role: 'user', content }] }),
      });
      if (!response.ok) {
        const info = await response.json().catch(() => ({}));
        if (response.status === 401 && info.signin) { failed = 'signin'; throw new Error(info.error); }
        throw Object.assign(new Error(info.error || 'Aurora couldn’t answer just now. Please try again.'), { shown: true });
      }
      const reader = response.body.getReader(), dec = new TextDecoder();
      let buf = '', pending = false;
      const paint = () => { pending = false; const stick = near(); render(body, answer); if (stick) toEnd(); };
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let n;
        while ((n = buf.indexOf('\n')) !== -1) {
          const line = buf.slice(0, n).trim(); buf = buf.slice(n + 1);
          if (!line.startsWith('data: ') || line.slice(6) === '[DONE]') continue;
          let data; try { data = JSON.parse(line.slice(6)); } catch { continue; }
          const piece = data.choices?.[0]?.delta?.content;
          if (piece) { answer += piece; if (!pending) { pending = true; requestAnimationFrame(paint); } }
          if (data.saved) { state.chat.saved = true; state.chat.title = data.saved.title; $('chat-title').textContent = data.saved.title; }
        }
      }
      paint();
    } catch (error) {
      if (error.name === 'AbortError') failed = answer ? '' : 'stopped';
      else if (failed === 'signin') failed = 'signin';
      else failed = error.shown ? error.message : OFFLINE;
    } finally {
      busy(false);
      body.classList.remove('cursor');
    }
    if (failed === 'signin') return signedOut('You’ve been signed out. Sign in again.');
    if (answer) {
      state.chat.messages.push({ role: 'assistant', text: answer });
      addTools(reply, () => answer);
    } else {
      state.chat.messages.pop(); // the question was not answered, so it is not part of the chat
      reply.remove(); mineRow.remove();
      if (failed && failed !== 'stopped') { complain(failed); input.value = text; grow(); }
      if (failed === 'stopped') input.value = text;
    }
    if (failed !== 'signin' && state.chat.saved) await loadHistory();
    return undefined;
  };

  // ---------- the box at the bottom ----------
  const grow = () => { const t = $('text'); t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 160)}px`; };
  $('text').addEventListener('input', grow);
  $('text').addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && matchMedia('(pointer: fine)').matches) { event.preventDefault(); submit(); }
  });
  $('composer').addEventListener('submit', event => { event.preventDefault(); submit(); });
  $('stop').addEventListener('click', () => state.aborter?.abort());

  const clearPhoto = () => { state.photo = null; $('photo').hidden = true; $('file').value = ''; };
  $('photo-remove').addEventListener('click', clearPhoto);
  $('file').addEventListener('change', async () => {
    const file = $('file').files[0];
    if (!file) return;
    complain('');
    if (!/^image\//.test(file.type)) { complain('Choose a photo.'); return; }
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL('image/jpeg', 0.82);
      if (url.length > 3_500_000) { complain('That photo is too big. Try another one.'); return; }
      state.photo = { url };
      $('photo-img').src = url; $('photo').hidden = false;
    } catch { complain('That photo couldn’t be opened. Try another one.'); }
  });

  // ---------- the menu ----------
  $('open-drawer').addEventListener('click', () => setDrawer(true));
  $('close-drawer').addEventListener('click', () => { setDrawer(false); $('open-drawer').focus(); });
  $('scrim').addEventListener('click', () => setDrawer(false));
  addEventListener('keydown', event => { if (event.key === 'Escape' && $('drawer').classList.contains('open')) setDrawer(false); });
  $('new-chat').addEventListener('click', newChat);
  $('new-chat-bar').addEventListener('click', newChat);
  $('save-toggle').addEventListener('change', event => { store.set('save', event.target.checked); renderHistory(); });
  arm($('clear-all'), 'Tap again to delete all', async () => {
    try {
      const got = await rpc('ai_history_clear', { p_token: state.account.token });
      if (got === null) return signedOut('You’ve been signed out. Sign in again.');
    } catch { return complain(OFFLINE); }
    state.chats = []; newChat();
    return undefined;
  });
  $('sign-out').addEventListener('click', async () => {
    const token = state.account?.token;
    signedOut('');
    try { await rpc('ai_sign_out', { p_token: token }); } catch { /* it expires by itself */ }
  });

  // ---------- starting up ----------
  const arrive = () => {
    if (!location.hash.startsWith(ANSWER)) return null;
    const answer = new URLSearchParams(location.hash.slice(ANSWER.length));
    history.replaceState(null, '', location.pathname);
    return answer;
  };

  const boot = async () => {
    const answer = arrive();
    if (answer) return finish(answer);
    const back = wanted(), from = fromWanted();
    if (back) {
      history.replaceState(null, '', location.pathname);
      // Sent here by another Aurora app: go straight to Primegram, or straight back if already signed in.
      if (valid(store.get('account', null))) { leaveTo(back, from); return undefined; }
      store.set('account', null);
      showWelcome('');
      return start(back, from);
    }
    state.account = valid(store.get('account', null));
    if (!state.account) { if (store.get('account', null)) store.set('account', null); showWelcome(''); return undefined; }
    try {
      const me = await rpc('ai_me', { p_token: state.account.token });
      if (me === null) return signedOut('You’ve been signed out. Sign in again.');
      state.account = { ...state.account, ...me };
      store.set('account', state.account);
    } catch { /* offline: carry on with what we know */ }
    return openApp();
  };
  addEventListener('hashchange', () => { const answer = arrive(); if (answer) finish(answer); });
  boot();
})();
