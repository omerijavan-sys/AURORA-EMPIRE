// Sign in with Primegram, and registering as a Prime Store developer.
// The store never sees a password. Primegram asks the person, then sends back a one-time code that only this
// browser can trade for a key, because only it holds the secret the sign-in started with.
(() => {
  const { phone, el, read, write, toast, emit, go, url: STORE } = window.Store;
  const CONNECT = 'https://primegramx.co.ke/connect';
  const API = 'https://nrtvvddlnreqskzqksss.supabase.co/rest/v1/rpc/';
  const KEY = 'sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI'; // public by design
  const OFFLINE = 'That didn’t go through. Check your connection and try again.';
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
    return location.origin + location.pathname === STORE ? 'web' : 'elsewhere';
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
      location.assign(`${CONNECT}?${new URLSearchParams({ app: 'prime-store', channel: place(), state, challenge })}`);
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
      }
    } catch (error) {
      busy = '';
      say(error.say || OFFLINE);
    }
    render();
  };

  const signedOut = text => {
    editing = false;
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
        if (!editing) render();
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
    if (!developer) {
      return el('div', { class: 'developer' },
        el('p', {}, 'Register as a developer to claim your developer name. Sending in apps isn’t open yet.'),
        main('Register as a developer', open));
    }
    const text = {
      pending: `“${developer.name}” was sent to Aurora. The answer appears here.`,
      approved: `“${developer.name}” is registered. Sending in apps isn’t open yet.`,
      rejected: `“${developer.name}” wasn’t approved.`,
    }[developer.status];
    return el('div', { class: 'developer' },
      el('p', { class: `state ${developer.status}` }, STATES[developer.status]),
      el('p', {}, text),
      developer.note ? el('p', { class: 'note' }, `Aurora’s note: ${developer.note}`) : null,
      developer.status === 'rejected' ? main('Fix and send again', open) : null,
      el('div', { class: 'actions' }, developer.status === 'rejected' ? null : link('Edit details', open), remove()));
  };

  const render = () => {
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
  });
  // "For developers" links open the passport at this section.
  document.addEventListener('click', event => {
    if (!event.target.closest?.('[data-developers]')) return;
    requestAnimationFrame(() => section.scrollIntoView({ block: 'start' }));
  });
  // Another tab signed in or out.
  addEventListener('storage', event => {
    if (event.key !== 'store:account') return;
    editing = false;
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
