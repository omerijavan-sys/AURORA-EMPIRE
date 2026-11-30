// Ratings and reviews. Anyone can give stars and a short comment, with no sign-in.
// The database checks the words, limits how often one connection can write, and keeps the rest private.
(() => {
  const { apps, byId, el, read, write, toast, ratings, emit, paint, postLink, away } = window.Store;
  const API = 'https://zvtttwmqrdmsdiwaaqoz.supabase.co/rest/v1/rpc/';
  const KEY = 'sb_publishable_LT2jyQQzZWxGNKwdebVebA_E5OTtL9c'; // public by design
  const OFFLINE = 'That didn’t go through. Check your connection and try again.';

  // The same random code the visit counter uses. It names this browser, not the person.
  const visitor = () => {
    try {
      let id = localStorage.getItem('aurora-vid');
      if (!id) {
        id = crypto.randomUUID?.() || '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c =>
          (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
        localStorage.setItem('aurora-vid', id);
      }
      return id;
    } catch {
      return null;
    }
  };

  const call = async (name, body = {}) => {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 12000);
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

  const when = iso => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const stars = count => el('span', { class: 'stars', role: 'img', 'aria-label': `${count} out of 5 stars` },
    '★'.repeat(count), el('i', {}, '★'.repeat(5 - count)));

  // A button that has to be pressed twice, for things that can't be taken back.
  const twice = (label, sure, act) => {
    const button = el('button', { type: 'button', class: 'link' }, label);
    let armed = 0;
    button.addEventListener('click', async () => {
      if (!armed) {
        button.textContent = sure;
        armed = setTimeout(() => { armed = 0; button.textContent = label; }, 5000);
        return;
      }
      clearTimeout(armed);
      armed = 0;
      button.disabled = true;
      try {
        await act();
      } catch (error) {
        toast(error.say || OFFLINE);
        button.disabled = false;
        button.textContent = label;
      }
    });
    return button;
  };

  // ---------- stars for every app ----------

  let loaded = false;
  const showRatings = summary => {
    apps.forEach(app => {
      const section = app.sheet.querySelector('.reviews');
      const found = summary[section.dataset.reviews];
      ratings[app.id] = found
        ? { count: found.count, average: Number(found.average), stars: found.stars }
        : { count: 0, average: 0, stars: [0, 0, 0, 0, 0] };
      const { count, average } = ratings[app.id];
      const fact = app.sheet.querySelector('.rating-fact');
      fact.hidden = !count;
      fact.querySelector('dt').textContent = count === 1 ? '1 rating' : `${count} ratings`;
      fact.querySelector('dd').textContent = `${average.toFixed(1)} ★`;
      pages[app.id]?.score();
    });
    paint();
    emit('store:ratings');
  };
  const loadRatings = async () => {
    try {
      showRatings(await call('store_summary') || {});
      loaded = true;
    } catch {
      loaded = false;
    }
    apps.forEach(app => { app.sheet.querySelector('.reviews').hidden = false; });
    return loaded;
  };

  // ---------- one app's reviews ----------

  const pages = {};
  const build = app => {
    const section = app.sheet.querySelector('.reviews');
    const key = section.dataset.reviews;
    const title = section.querySelector('h3');
    const score = el('div');
    const own = el('ul', { class: 'review-list' });
    const list = el('ul', { class: 'review-list' });
    const more = el('button', { type: 'button', class: 'link', hidden: true }, 'Show more reviews');
    const heading = el('h4', {}, `Rate ${app.name}`);
    const picker = el('div', { class: 'rate' }, ...[5, 4, 3, 2, 1].flatMap(count => [
      el('input', { type: 'radio', name: `${app.id}-stars`, id: `${app.id}-star-${count}`, value: count }),
      el('label', { for: `${app.id}-star-${count}` }, el('span', { 'aria-hidden': 'true' }, '★'),
        el('span', { class: 'visually-hidden' }, count === 1 ? '1 star' : `${count} stars`)),
    ]));
    const words = el('textarea', { maxlength: 500, rows: 3 });
    const name = el('input', { maxlength: 30, autocomplete: 'nickname' });
    const send = el('button', { type: 'submit', class: 'btn' }, 'Post review');
    const problem = el('p', { class: 'problem', role: 'alert' });
    const form = el('form', { class: 'write', novalidate: true },
      heading,
      el('fieldset', {}, el('legend', { class: 'visually-hidden' }, 'Your rating'), picker),
      el('label', { class: 'field' }, 'Review (optional)', words),
      el('label', { class: 'field' }, 'Your name (optional)', name),
      send,
      el('p', { class: 'small' }, 'Anyone can read your review. Leave out phone numbers, links and insults.'),
      problem);
    const offline = el('p', { hidden: true });
    section.replaceChildren(title, score, own, list, more, form, offline);

    let shown = 0;
    let filled = false;
    const page = {
      score() {
        const rating = ratings[app.id];
        if (!rating?.count) {
          score.replaceChildren(el('p', {}, `No ratings yet. Be the first to rate ${app.name}.`));
          return;
        }
        score.replaceChildren(el('div', { class: 'score' },
          el('p', {}, el('strong', {}, rating.average.toFixed(1)), 'out of 5'),
          el('ul', { class: 'bars', 'aria-label': 'Ratings by number of stars' }, ...[5, 4, 3, 2, 1].map(count => {
            const fill = el('i');
            fill.style.width = `${(rating.stars[count - 1] / rating.count) * 100}%`;
            return el('li', {}, el('span', {}, `${count} ★`), el('span', { class: 'meter', 'aria-hidden': 'true' }, fill),
              el('span', {}, String(rating.stars[count - 1])));
          }))));
      },
      mine(mine) {
        heading.textContent = mine ? 'Change your review' : `Rate ${app.name}`;
        send.textContent = mine ? 'Save changes' : 'Post review';
        if (!filled) {
          // Fill the form once, so nothing being typed is overwritten.
          name.value = mine?.name || read('name', '');
          words.value = mine?.body || '';
          const chosen = mine && form.querySelector(`input[value="${mine.stars}"]`);
          if (chosen) chosen.checked = true;
          filled = true;
        }
        if (!mine) { own.replaceChildren(); return; }
        const text = `I gave ${app.name} ${mine.stars} out of 5 on Prime Store${mine.body ? `: “${mine.body.slice(0, 200)}”` : '.'} ${app.url}`;
        own.replaceChildren(el('li', { class: 'review' },
          el('header', {}, el('strong', {}, 'Your review'), el('time', { datetime: mine.when }, when(mine.when))),
          stars(mine.stars),
          mine.body && el('p', { class: 'body' }, mine.body),
          mine.hidden && el('small', {}, 'Others can’t see this review. It was reported or removed.'),
          el('div', { class: 'acts' },
            twice('Delete', 'Tap again to delete', async () => {
              await call('store_review_remove', { p_app: key, p_visitor: visitor() });
              write('reviewed', read('reviewed', []).filter(id => id !== app.id));
              filled = false;
              form.reset();
              toast('Your review was deleted.');
              await Promise.all([loadRatings(), page.load()]);
              emit('store:changed');
            }),
            !mine.hidden && away(postLink(text), 'Post on Primegram', 'link'))));
      },
      add(reviews) {
        list.append(...reviews.map(review => {
          const item = el('li', { class: 'review' },
            el('header', {}, el('strong', {}, review.name || 'Aurora user'), el('time', { datetime: review.when }, when(review.when))),
            stars(review.stars),
            el('p', { class: 'body' }, review.body),
            el('div', { class: 'acts' }, twice('Report', 'Tap again to report', async () => {
              await call('store_review_report', { p_review: review.id, p_visitor: visitor() });
              item.remove();
              toast('Reported. Thank you.');
              await loadRatings();
            })));
          return item;
        }));
        shown += reviews.length;
      },
      async load(offset = 0) {
        try {
          const answer = await call('store_review_list', { p_app: key, p_visitor: visitor(), p_offset: offset });
          if (!offset) { list.replaceChildren(); shown = 0; }
          page.mine(answer.mine);
          page.add(answer.reviews);
          more.hidden = !answer.more;
          unavailable(false);
        } catch {
          unavailable(true);
        }
      },
    };
    const unavailable = yes => {
      score.hidden = own.hidden = list.hidden = form.hidden = yes;
      if (yes) more.hidden = true;
      offline.hidden = !yes;
      if (!yes) return;
      const again = el('button', { type: 'button', class: 'link' }, 'Try again');
      again.addEventListener('click', () => open(app));
      offline.replaceChildren('Ratings and reviews aren’t available right now. ', again);
    };
    page.unavailable = unavailable;

    more.addEventListener('click', () => page.load(shown));
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (send.getAttribute('aria-disabled') === 'true') return;
      const chosen = form.querySelector('input[type="radio"]:checked');
      const id = visitor();
      problem.textContent = !chosen ? 'Choose from 1 to 5 stars.' : !id ? 'This browser isn’t letting the store save your review.' : '';
      if (problem.textContent) return;
      send.setAttribute('aria-disabled', 'true');
      try {
        await call('store_review_submit', { p_app: key, p_visitor: id, p_stars: Number(chosen.value), p_name: name.value, p_body: words.value });
        write('reviewed', [...new Set([...read('reviewed', []), app.id])]);
        filled = false;
        toast('Thank you. Your review is saved.');
        await Promise.all([loadRatings(), page.load()]);
        emit('store:changed');
      } catch (error) {
        problem.textContent = error.say || OFFLINE;
      } finally {
        send.removeAttribute('aria-disabled');
      }
    });
    return page;
  };

  let first = loadRatings();
  async function open(app) {
    const page = pages[app.id] || (pages[app.id] = build(app));
    if (!(await first) && !loaded) first = loadRatings();
    if (!(await first)) { page.unavailable(true); return; }
    page.score();
    await page.load();
  }
  addEventListener('store:open', event => { if (byId[event.detail]) open(byId[event.detail]); });
})();
