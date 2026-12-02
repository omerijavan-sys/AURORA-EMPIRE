// Prime Store: Today, Games, charts, search, your library, Ask Aurora and the Aurora Passport.
(() => {
  const { phone, apps, byId, el, icon, read, write, row, pill, toast, status, has, saved, updates, updateAll, postLink, away, url } = window.Store;
  const $ = selector => document.querySelector(selector);
  // Everything in the store except the store itself.
  const listed = apps.filter(app => app.id !== 'app');
  const latest = (list, key) => [...list].sort((a, b) => b[key].localeCompare(a[key]) || a.name.localeCompare(b.name));
  const opens = { 'aria-haspopup': 'dialog' };

  const tile = app => el('li', { class: 'tile glint' },
    el('a', { href: `#${app.id}`, ...opens },
      el('img', { src: app.icon, alt: '', width: 66, height: 66, loading: 'lazy' }),
      el('strong', {}, app.name), app.kind),
    pill(app));
  const heading = text => el('h2', { class: 'shelf-title' }, text);

  // ---------- Today ----------

  const now = new Date();
  $('.date').textContent = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  const greet = () => {
    const hour = new Date().getHours();
    const part = hour < 5 ? 'Hello' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    // A name typed on the passport comes first, then the Primegram name of whoever is signed in.
    const profile = read('account', null)?.profile;
    const name = read('name', '') || profile?.display_name || '';
    $('.greeting').textContent = `${part}${name ? `, ${name}` : ''}. Official apps from AURORA EMPIRE.`;
    const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0] || '').join('').toUpperCase();
    const mark = () => $('.me-mark').replaceChildren(initials || icon('spark'));
    mark();
    if (!/^https:\/\//.test(profile?.avatar_url || '')) return;
    const photo = el('img', { src: profile.avatar_url, alt: '', width: 46, height: 46, referrerpolicy: 'no-referrer' });
    photo.addEventListener('error', mark);
    $('.me-mark').replaceChildren(photo);
  };
  greet();
  addEventListener('store:account', greet);

  // A different app each day, in turn.
  const PICKS = ['studio', 'launcher', 'aura', 'dare', 'chase', 'vibe', 'football', 'motion', 'crush'];
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 86400000);
  const pick = byId[PICKS[day % PICKS.length]];
  $('.pick').append(el('a', { class: 'hero glint', href: `#${pick.id}`, ...opens },
    el('span', { class: 'screens', 'aria-hidden': 'true' }, ...pick.shots.slice(0, 2).map(shot =>
      el('img', { src: shot.getAttribute('src'), alt: '', class: shot.classList.contains('wide') ? 'wide' : false }))),
    el('span', { class: 'when' }, 'Today’s pick'),
    el('span', { class: 'caption' },
      el('img', { src: pick.icon, alt: '', width: 58, height: 58 }),
      el('span', {}, el('strong', {}, pick.name), pick.tagline),
      el('span', { class: 'pill' }, 'View'))));

  const shelf = (title, ids) => [heading(title), el('ul', { class: 'shelf' }, ...ids.map(id => tile(byId[id])))];
  const note = app => app.sheet.querySelector('.news li p + p')?.textContent || app.tagline;
  $('.shelves').append(
    ...shelf('Made for creators', ['studio', 'motion', 'future', 'primegram']),
    ...shelf('Movie night', ['cinema', 'football', 'chase']),
    heading('New and updated'),
    el('ul', { class: 'rows' }, ...latest(listed, 'updated').slice(0, 4).map(app => row(app, note(app)))),
    ...shelf('Play with friends', ['dare', 'aura', 'football', 'chase']),
    ...shelf('Stay in touch', ['chat', 'primegram', 'vibe']),
    ...shelf('Anonymous, and kind', ['vibe', 'crush']),
    ...shelf('Make your phone yours', ['launcher', 'app']));

  // ---------- Ask Aurora: matches what you want to do with an app. It runs on this device. ----------

  const NEEDS = [
    { label: 'Ask an AI', words: 'ai assistant chat chatbot ask question questions answer homework study revise school exam cv letter write writing translate translation swahili kiswahili sheng code coding explain', picks: [['ai', 'Ask anything, in English, Kiswahili or Sheng.']] },
    { label: 'Chat with friends', words: 'chat chats message messages messaging text texting sms whatsapp call calls calling video voice note notes group groups status stories ongea piga simu', picks: [['chat', 'Messages, voice notes, status and calls, with Aurora AI built in.'], ['primegram', 'Posts, reels and DMs on Primegram X.']] },
    { label: 'Find something to watch', words: 'movie movies film films watch tv series show shows netflix trailer trailers cinema binge tonight bored filamu', picks: [['cinema', 'Trending titles, AI mood picks and trailers with friends.']] },
    { label: 'Browse the web', words: 'browser browse web internet website websites search tabs private incognito reader summarize summarise safari chrome google', picks: [['browser', 'A glass browser with Aurora AI beside every page.']] },
    { label: 'See my future self', words: 'future selfie photo picture poster older billionaire president dubai superstar', picks: [['future', 'Turn one selfie into posters of your future.']] },
    { label: 'Edit a video', words: 'edit editing editor cut trim reel reels tiktok shorts caption captions subtitle subtitles beat video videos clip clips', picks: [['studio', 'Cut, caption and time your clips to a beat.'], ['primegram', 'Post the finished video as a Reel.']] },
    { label: 'Make an AI video', words: 'ai generate generator create make movie film animation video videos', picks: [['motion', 'Describe a scene and get a short video. Needs an access code.'], ['studio', 'Or edit clips you filmed yourself.']] },
    { label: 'Play a game', words: 'game games gaming play fun bored race racing car cars drive police mchezo cheza', picks: [['chase', 'Race on Kenyan roads and outrun the police. Plays offline.'], ['aura', 'Ten quick questions, then compare with friends.'], ['football', 'Predict scores against your squad. No money involved.']] },
    { label: 'Find my crush', words: 'crush love like likes dating date relationship girlfriend boyfriend', picks: [['crush', 'Share your link and read the notes. For 18 and over.']] },
    { label: 'Get anonymous messages', words: 'anonymous secret secrets confession confessions question questions ask reply replies honest', picks: [['vibe', 'Share your link and read anonymous replies.'], ['crush', 'Crush notes, for 18 and over.']] },
    { label: 'Customise my phone', words: 'phone home screen launcher wallpaper wallpapers theme themes widget widgets weather focus customise customize look icons', picks: [['launcher', 'A glass home screen with themes, widgets and Focus Mode.']] },
    { label: 'Post and chat', words: 'post posts chat message messages friends social share live stories music', picks: [['primegram', 'Posts, Reels, messages and music in one app.']] },
    { label: 'Predict football', words: 'football soccer predict prediction predictions score scores league match sport sports mpira', picks: [['football', 'Predict every score and climb your private league.']] },
    { label: 'Check my aura', words: 'aura quiz personality celebrity twin roast hype', picks: [['aura', 'Answer ten questions and get your Aura Score.']] },
  ];
  const answers = $('.ask .answers');
  const askInput = $('.ask input');
  const answer = (app, why) => el('a', { class: 'answer', href: `#${app.id}`, ...opens },
    el('img', { src: app.icon, alt: '', width: 46, height: 46 }),
    el('span', {}, el('strong', {}, app.name), why));
  const suggestFor = need => answers.replaceChildren(...need.picks.map(([id, why]) => answer(byId[id], why)));
  const askButtons = NEEDS.map(need => {
    const button = el('button', { type: 'button', class: 'chip', 'aria-pressed': 'false' }, need.label);
    button.addEventListener('click', () => {
      const again = button.getAttribute('aria-pressed') === 'true';
      askButtons.forEach(other => other.setAttribute('aria-pressed', 'false'));
      askInput.value = '';
      if (again) { answers.replaceChildren(); return; }
      button.setAttribute('aria-pressed', 'true');
      suggestFor(need);
    });
    return button;
  });
  $('.ask .chips').append(...askButtons);

  const understand = text => {
    const words = text.toLowerCase().match(/[a-z]+/g) || [];
    let best = null;
    let top = 0;
    for (const need of NEEDS) {
      const keys = need.words.split(' ');
      const score = words.filter(word => keys.includes(word)).length;
      if (score > top) [best, top] = [need, score];
    }
    return best;
  };
  askInput.addEventListener('input', () => {
    const text = askInput.value.trim();
    askButtons.forEach(button => button.setAttribute('aria-pressed', 'false'));
    if (text.length < 3) { answers.replaceChildren(); return; }
    const need = understand(text);
    if (need) { suggestFor(need); return; }
    const close = search(text).slice(0, 3);
    answers.replaceChildren(...(close.length
      ? close.map(app => answer(app, app.tagline))
      : [el('p', {}, 'I couldn’t match that yet. Try one of the buttons.')]));
  });

  // ---------- Games ----------

  const games = apps.filter(app => app.group === 'game');
  // The Aura poster shows the score card, which says more than its opening screen.
  const cover = app => app.shots[app.id === 'aura' ? 2 : 0].getAttribute('src');
  $('.posters').append(...games.map(app => el('a', { class: 'poster glint', href: `#${app.id}`, ...opens },
    el('img', { src: cover(app), alt: '', loading: 'lazy' }),
    el('span', {}, el('strong', {}, app.name), app.tagline))));
  $('.game-rows').append(...games.map(app => row(app)));

  // ---------- Apps: categories and charts ----------

  const categories = ['All', ...new Set(apps.map(app => app.category))];
  const categoryButtons = categories.map(category => {
    const button = el('button', { type: 'button', class: 'chip', 'aria-pressed': String(category === 'All') }, category);
    button.addEventListener('click', () => {
      categoryButtons.forEach(other => other.setAttribute('aria-pressed', String(other === button)));
      apps.forEach(app => { app.row.hidden = category !== 'All' && app.category !== category; });
      $('.charts').hidden = category !== 'All';
    });
    return button;
  });
  $('.categories').append(...categoryButtons);

  const chart = (title, list) => {
    const rows = list.map((app, place) => {
      const line = row(app);
      line.querySelector('a').prepend(el('span', { class: 'rank' }, String(place + 1)));
      return line;
    });
    return [heading(title), el('ul', { class: 'rows' }, ...rows)];
  };
  const charts = () => {
    // An app needs three ratings before it can be ranked.
    const { ratings } = window.Store;
    const rated = listed.filter(app => ratings[app.id]?.count >= 3)
      .sort((a, b) => ratings[b.id].average - ratings[a.id].average || ratings[b.id].count - ratings[a.id].count)
      .slice(0, 5);
    $('.charts').replaceChildren(
      ...(rated.length ? chart('Top rated', rated) : []),
      ...chart('Newest', latest(listed, 'added').slice(0, 5)));
  };
  charts();
  addEventListener('store:ratings', charts);

  // ---------- Search ----------

  const input = $('.search input');
  const text = app => [app.name, app.tagline, app.kind, app.category, app.tags, app.about].join(' ').toLowerCase();
  function search(query) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return apps
      .map(app => {
        const all = text(app);
        if (!words.every(word => all.includes(word))) return null;
        const score = words.reduce((sum, word) => sum + (app.name.toLowerCase().includes(word) ? 10 : app.tags.includes(word) ? 3 : 1), 0);
        return { app, score };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)
      .map(match => match.app);
  }
  const recent = () => read('recent', []);
  const remember = query => {
    const words = query.trim().slice(0, 40);
    if (words.length < 2) return;
    write('recent', [words, ...recent().filter(other => other.toLowerCase() !== words.toLowerCase())].slice(0, 5));
  };
  const term = words => {
    const button = el('button', { type: 'button', class: 'chip' }, words);
    button.addEventListener('click', () => { input.value = words; find(); });
    return button;
  };
  function find() {
    const query = input.value.trim();
    const matches = search(query);
    $('.results').replaceChildren(...matches.map(app => row(app)));
    $('.found').textContent = !query ? ''
      : matches.length ? `${matches.length} ${matches.length === 1 ? 'result' : 'results'}`
        : `No apps match “${query}”. Try a shorter word.`;
    const box = $('.suggest');
    box.hidden = Boolean(query);
    if (query) return;
    const before = recent();
    const clear = el('button', { type: 'button', class: 'link' }, 'Clear recent searches');
    clear.addEventListener('click', () => { write('recent', []); find(); });
    box.replaceChildren(
      ...(before.length ? [el('h2', {}, 'Recent'), el('div', { class: 'chips' }, ...before.map(term)), el('div', {}, clear)] : []),
      el('h2', {}, 'Try'), el('div', { class: 'chips' }, ...['video', 'game', 'anonymous', 'wallpaper', 'football', 'music'].map(term)));
  }
  input.addEventListener('input', find);
  input.addEventListener('keydown', event => { if (event.key === 'Enter') { remember(input.value); input.blur(); } });
  $('.results').addEventListener('click', () => remember(input.value));
  find();

  // ---------- Library ----------

  const library = () => {
    const box = $('.library');
    const focused = box.contains(document.activeElement) ? document.activeElement.dataset?.pill : null;
    const parts = [];
    const section = (title, list, detail, action) => {
      if (!list.length) return;
      parts.push(el('div', { class: 'head' }, heading(title), action),
        el('ul', { class: 'rows' }, ...list.map(app => row(app, detail))));
    };
    if (phone) {
      const waiting = updates();
      let all = null;
      if (waiting.length > 1) {
        all = el('button', { type: 'button', class: 'pill gold' }, 'Update all');
        all.addEventListener('click', updateAll);
      }
      section('Updates', waiting, 'Update available', all);
      section('Installed', apps.filter(app => status(app)?.here && !status(app).outdated));
    }
    section('Saved', saved().map(id => byId[id]));
    if (!phone) section('Got on this device', Object.keys(read('got', {})).map(id => byId[id]).filter(Boolean));
    if (!parts.length) {
      parts.push(el('div', { class: 'empty' },
        el('p', {}, 'Tap the heart on an app’s page to keep it here. Apps you get show up here too.'),
        el('p', {}, el('a', { href: '#apps' }, 'Browse all apps'))));
    }
    box.replaceChildren(...parts);
    if (focused) box.querySelector(`[data-pill="${focused}"]`)?.focus();
  };

  // ---------- Aurora Passport ----------

  const BADGES = [
    { name: 'First app', how: 'Get your first app.', won: got => got.length >= 1 },
    { name: 'Creator', how: 'Get Aurora Studio or Aurora Motion.', won: got => got.includes('studio') || got.includes('motion') },
    { name: 'Player', how: 'Get one of the games.', won: got => got.some(id => byId[id].group === 'game') },
    { name: 'Connected', how: 'Get Primegram X.', won: got => got.includes('primegram') },
    { name: 'Reviewer', how: 'Rate an app.', won: () => read('reviewed', []).length > 0 },
    { name: 'Collector', how: 'Get five apps.', won: got => got.length >= 5 },
    { name: 'Full aurora', how: 'Get every app.', won: got => got.length === listed.length },
  ];
  const collected = () => listed.filter(has).map(app => app.id);
  const summary = () => {
    const got = collected();
    return { got, won: BADGES.filter(badge => badge.won(got)), name: read('name', '') };
  };

  // The passport as a picture, to send to friends.
  const picture = async () => {
    const { got, won, name } = summary();
    const canvas = el('canvas', { width: 1080, height: 1350 });
    const ctx = canvas.getContext('2d');
    await Promise.all([document.fonts.load('700 80px "Space Grotesk"'), document.fonts.load('600 32px "Plus Jakarta Sans"')]).catch(() => {});
    const images = await Promise.all(listed.map(async app => {
      const image = new Image();
      image.src = app.icon;
      await image.decode().catch(() => {});
      return image;
    }));
    const base = ctx.createLinearGradient(0, 0, 600, 1350);
    base.addColorStop(0, '#112a63');
    base.addColorStop(1, '#070b25');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 1080, 1350);
    for (const [x, y, radius, colour] of [[80, 0, 760, 'rgba(49,230,181,.7)'], [1080, 330, 720, 'rgba(139,92,255,.75)']]) {
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, colour);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 1080, 1350);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = '700 80px "Space Grotesk", sans-serif';
    ctx.fillText('Aurora Passport', 540, 150);
    ctx.font = '600 44px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(name || 'Aurora explorer', 540, 225, 940);
    ctx.fillStyle = '#dbe4ff';
    ctx.font = '600 32px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`${got.length} of ${listed.length} apps collected`, 540, 280);
    listed.forEach((app, index) => {
      // Four across; a short last row sits in the middle.
      const inRow = Math.min(4, listed.length - Math.floor(index / 4) * 4);
      const x = 540 + ((index % 4) - (inRow - 1) / 2) * 252;
      const y = 430 + Math.floor(index / 4) * 240;
      const mine = got.includes(app.id);
      ctx.save();
      ctx.globalAlpha = mine ? 1 : 0.28;
      ctx.beginPath();
      ctx.arc(x, y, 80, 0, Math.PI * 2);
      ctx.clip();
      if (!mine) ctx.filter = 'grayscale(1)';
      ctx.fillStyle = '#0b1028';
      ctx.fillRect(x - 80, y - 80, 160, 160);
      const image = images[index];
      if (image.naturalWidth) ctx.drawImage(image, x - 80, y - 80, 160, 160);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(x, y, 84, 0, Math.PI * 2);
      ctx.strokeStyle = mine ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.35)';
      ctx.lineWidth = 4;
      ctx.setLineDash(mine ? [] : [10, 10]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = mine ? '#fff' : '#9fabd8';
      ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(app.name, x, y + 128, 240);
    });
    ctx.fillStyle = '#ffc93c';
    ctx.font = '600 30px "Plus Jakarta Sans", sans-serif';
    const names = won.map(badge => badge.name);
    const lines = [names.slice(0, 4).join(', '), names.slice(4).join(', ')].filter(Boolean);
    lines.forEach((line, index) => ctx.fillText(line, 540, 1180 + index * 42, 980));
    ctx.fillStyle = '#dbe4ff';
    ctx.fillText('Prime Store by AURORA EMPIRE', 540, 1300);
    return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  };
  const sendPicture = async () => {
    const blob = await picture();
    const file = new File([blob], 'aurora-passport.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'My Aurora Passport', text: url }); } catch { /* closed */ }
      return;
    }
    const link = el('a', { href: URL.createObjectURL(blob), download: file.name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    toast('Passport picture saved to your downloads.');
  };

  const passport = () => {
    const { got, won, name } = summary();
    const title = el('h3', {}, name || 'Aurora explorer');
    const card = el('div', { class: 'passport-card' },
      title,
      el('p', { class: 'count' }, `${got.length} of ${listed.length} apps collected`),
      el('ul', { class: 'stamps' }, ...listed.map(app => el('li', {},
        el('a', { class: got.includes(app.id) ? 'stamp got' : 'stamp', href: `#${app.id}`, 'aria-label': `${app.name}, ${got.includes(app.id) ? 'collected' : 'not collected yet'}` },
          el('img', { src: app.icon, alt: '', width: 50, height: 50 }), app.name)))));
    const field = el('input', { maxlength: 30, value: name, autocomplete: 'nickname' });
    const message = () => `My Aurora Passport: ${got.length} of ${listed.length} apps collected${won.length ? `. Badges: ${won.map(badge => badge.name).join(', ')}` : ''}. ${url}`;
    const post = away(postLink(message()), 'Post on Primegram', 'pill');
    field.addEventListener('input', () => {
      write('name', field.value.trim());
      title.textContent = field.value.trim() || 'Aurora explorer';
      greet();
    });
    const actions = el('div', { class: 'actions' });
    if (!phone) {
      const send = el('button', { type: 'button', class: 'btn' }, 'Share my passport');
      send.addEventListener('click', sendPicture);
      actions.append(send);
    }
    actions.append(post);
    $('.passport').replaceChildren(
      card,
      el('label', { class: 'field' }, 'Your name on the passport', field),
      actions,
      el('p', { class: 'small' }, phone ? 'To send the card itself, take a screenshot.' : 'Apps you get through this store on this device are stamped.'),
      el('ul', { class: 'badges', 'aria-label': 'Badges' }, ...BADGES.map(badge => {
        const mine = won.includes(badge);
        return el('li', { class: mine ? 'won' : false },
          el('span', {}, el('strong', {}, badge.name), mine ? 'Earned' : badge.how));
      })));
  };

  addEventListener('store:open', event => { if (event.detail === 'passport') passport(); });
  addEventListener('store:tab', event => { if (event.detail === 'library') library(); });
  addEventListener('store:changed', () => {
    library();
    if (document.getElementById('passport').open && !document.activeElement?.closest('.passport')) passport();
  });
  library();
})();
