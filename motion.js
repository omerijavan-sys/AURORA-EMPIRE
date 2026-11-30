// Aurora Motion: starts a video job, waits for it, then shows the result.
// The job is saved on the device while it runs, so reloading the page does not lose a paid video.
(() => {
  const $ = id => document.getElementById(id);
  const form = $('form'), make = $('make'), status = $('status'), video = $('video'), screen = $('screen');
  const post = $('post'), posted = $('posted'), share = $('share');
  let file = null;
  const save = $('save'), again = $('again'), forget = $('forget'), code = $('code'), remember = $('remember');
  const JOB = 'motion-job', CODE = 'motion-code';
  const WAIT_MS = 6000, GIVE_UP_MS = 10 * 60 * 1000;
  const store = {
    get: key => { try { return localStorage.getItem(key); } catch { return null; } },
    set: (key, value) => { try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* private mode */ } },
  };
  let job = null, timer = null, videoUrl = null, run = 0, described = '';

  const say = (message, isError = false) => {
    status.textContent = message;
    status.hidden = false;
    screen.classList.toggle('error', isError);
  };
  const choice = name => form.querySelector(`input[name="${name}"]:checked`).value;
  const price = () => {
    $('cost').textContent = `$${(Number(choice('duration')) * (choice('audio') === 'on' ? 0.05 : 0.03)).toFixed(2)}`;
  };
  const controls = ({ busy = false, retry = false } = {}) => {
    make.disabled = busy || job !== null;
    again.hidden = !retry;
    forget.hidden = job === null;
  };
  const keep = value => {
    job = value;
    store.set(JOB, value && JSON.stringify(value));
  };

  const call = payload => fetch('api/motion', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, code: code.value }),
  });
  const problem = async response => {
    try { return (await response.json()).error || `Request failed (${response.status}).`; }
    catch { return response.status === 404 ? 'The video server is not available on this address yet.' : `Request failed (${response.status}).`; }
  };

  const check = async (mine, failures = 0) => {
    if (mine !== run || !job) return;
    const seconds = Math.round((Date.now() - job.started) / 1000);
    try {
      const response = await call({ action: 'status', operation: job.operation });
      if (mine !== run) return;
      if (response.status === 401) { say(await problem(response), true); controls({ retry: true }); return; }
      if (!response.ok) throw new Error(await problem(response));
      if ((response.headers.get('content-type') || '').startsWith('video/')) {
        const blob = await response.blob();
        if (mine !== run) return;
        if (videoUrl) URL.revokeObjectURL(videoUrl);
        videoUrl = URL.createObjectURL(blob);
        video.src = videoUrl;
        save.href = videoUrl;
        video.hidden = save.hidden = post.hidden = false;
        file = new File([blob], 'aurora-motion.mp4', { type: 'video/mp4' });
        share.hidden = !navigator.canShare?.({ files: [file] });
        described = job.prompt || '';
        status.hidden = true;
        screen.classList.remove('error');
        keep(null);
        controls();
        return;
      }
      const data = await response.json();
      if (data.status === 'failed') { keep(null); say(data.error, true); controls(); return; }
      failures = 0;
    } catch (error) {
      failures += 1;
      if (failures >= 4) { say(`${error.message} Your video job is saved, so you can check again.`, true); controls({ retry: true }); return; }
    }
    if (Date.now() - job.started > GIVE_UP_MS) {
      say('This is taking longer than expected. You can check again or stop waiting.', true);
      controls({ retry: true });
      return;
    }
    say(`Making your video. ${seconds} seconds so far.`);
    controls({ busy: true });
    timer = setTimeout(() => check(mine, failures), WAIT_MS);
  };
  const watch = () => { clearTimeout(timer); run += 1; check(run); };

  form.addEventListener('change', price);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (job || make.disabled) return;
    store.set(CODE, remember.checked ? code.value : null);
    video.hidden = save.hidden = post.hidden = posted.hidden = share.hidden = true;
    video.removeAttribute('src');
    say('Sending your description.');
    controls({ busy: true });
    try {
      const response = await call({
        action: 'start',
        prompt: $('prompt').value,
        duration: Number(choice('duration')),
        aspect: choice('aspect'),
        audio: choice('audio') === 'on',
      });
      if (!response.ok) { say(await problem(response), true); controls(); return; }
      keep({ operation: (await response.json()).operation, started: Date.now(), prompt: $('prompt').value.trim() });
      watch();
    } catch {
      say('The connection dropped. Check your AI Gateway usage before trying again, in case the video was already started.', true);
      controls();
    }
  });
  again.addEventListener('click', () => {
    if (!code.value) { say('Enter your access code first.', true); code.focus(); return; }
    job.started = Date.now();
    controls({ busy: true });
    watch();
  });
  forget.addEventListener('click', () => {
    clearTimeout(timer);
    run += 1;
    keep(null);
    say('Stopped waiting. A video that was already started may still be charged.');
    controls();
  });
  // The phone's own share list: Primegram X, Aurora Studio and any other app that takes videos.
  share.addEventListener('click', () => { navigator.share({ files: [file] }).catch(() => {}); });
  // Saves the video, then offers a new Primegram X post with the caption written, ready for the video to be picked.
  post.addEventListener('click', () => {
    const caption = [described, 'Made with Aurora Motion'].filter(Boolean).join('\n\n');
    // a spare copy, started inside the tap so the browser allows it
    Promise.resolve().then(() => navigator.clipboard.writeText(caption)).catch(() => {});
    save.click();
    posted.querySelector('a').href = `https://primegramx.co.ke/create?text=${encodeURIComponent(Array.from(caption).slice(0, 1000).join(''))}`;
    posted.querySelector('span').textContent = 'Video download started. Your caption is already written in Primegram X: just pick the video.';
    posted.hidden = false;
  });
  remember.addEventListener('change', () => { if (!remember.checked) store.set(CODE, null); });

  const saved = store.get(CODE);
  if (saved) { code.value = saved; remember.checked = true; }
  try { job = JSON.parse(store.get(JOB)); } catch { job = null; }
  price();
  controls();
  if (job) {
    if (code.value) watch();
    else { say('A video is still waiting. Enter your access code, then choose Check again.'); controls({ retry: true }); }
  }
})();
