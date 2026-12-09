// PrimeGram Elite: Aurora AI. A plain chat with PrimeGram's own assistant (prime-ai-chat), signed in with the normal
// PrimeGram login. Answers appear as they arrive. The last 20 messages are kept on the phone only.
import * as api from './api.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const STORE = 'elite:ai';
const KEEP = 20, SEND = 12;

const load = () => { try { return JSON.parse(localStorage.getItem(STORE)) || []; } catch { return []; } };
const save = h => { try { localStorage.setItem(STORE, JSON.stringify(h.slice(-KEEP))); } catch { /* full or private */ } };
// Plain text with **bold** only; app commands meant for PrimeGram X are removed.
const tidy = t => t.replace(/\[\[ACTION:[^\]]*\]\]/g, '').trim();
const render = t => esc(tidy(t)).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

let busy = null; // the AbortController of the answer being received

export function aiView(main) {
  busy?.abort();
  const history = load();
  main.innerHTML = `<div class="view chat">
    <div class="chat-head"><span class="grow"><b>Aurora AI</b><br><span class="muted small">Your PrimeGram assistant</span></span>
      <button class="btn line small" id="newChat">New chat</button></div>
    <div class="msgs" id="aiMsgs"></div>
    <form class="composer" id="aiForm"><input class="field" name="t" placeholder="Ask Aurora anything…" autocomplete="off" maxlength="2000" enterkeyhint="send"><button class="btn small" type="submit">Send</button></form>
  </div>`;
  const box = document.getElementById('aiMsgs'), form = document.getElementById('aiForm');
  const bubble = m => `<div class="msg${m.role === 'user' ? ' me' : ''}">${render(m.content)}</div>`;
  const paint = () => {
    box.innerHTML = history.length ? history.map(bubble).join('') : '<p class="empty">Hi! I\'m Aurora 👋 Ask me anything: ideas, captions, homework, news.</p>';
    window.scrollTo(0, document.body.scrollHeight);
  };
  paint();

  document.getElementById('newChat').onclick = () => { busy?.abort(); history.length = 0; save(history); paint(); };

  form.onsubmit = async e => {
    e.preventDefault();
    const q = form.t.value.trim();
    if (!q || busy) return;
    form.t.value = '';
    history.push({ role: 'user', content: q });
    paint();
    box.insertAdjacentHTML('beforeend', '<div class="msg"><span class="muted">Aurora is thinking…</span></div>');
    const out = box.lastElementChild;
    window.scrollTo(0, document.body.scrollHeight);
    const btn = form.querySelector('button');
    btn.disabled = true;
    busy = new AbortController();
    let answer = '';
    try {
      const res = await fetch(`${api.SUPABASE}/functions/v1/prime-ai-chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: api.KEY, Authorization: `Bearer ${await api.token()}` },
        body: JSON.stringify({ messages: history.slice(-SEND) }),
        signal: busy.signal,
      });
      if (!res.ok) {
        let say = '';
        try { say = (await res.json())?.error ?? ''; } catch { /* not JSON */ }
        throw new Error(say || (res.status === 401 ? 'Please log in again.' : 'Aurora is busy right now. Try again in a moment.'));
      }
      const reader = res.body.getReader(), dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) !== -1) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line.startsWith('data: ') || line === 'data: [DONE]') continue;
          try { answer += JSON.parse(line.slice(6)).choices?.[0]?.delta?.content ?? ''; } catch { /* partial line */ }
        }
        if (document.body.contains(out)) {
          out.innerHTML = render(answer) || '<span class="muted">Aurora is thinking…</span>';
          window.scrollTo(0, document.body.scrollHeight);
        }
      }
      answer = tidy(answer);
      if (!answer) throw new Error('Aurora had no answer. Try asking another way.');
      history.push({ role: 'assistant', content: answer });
      save(history);
    } catch (x) {
      if (x.name === 'AbortError') return;
      history.pop(); // the question goes back in the box so it can be sent again
      form.t.value = q;
      out.innerHTML = `<span class="muted">${esc(x.message === 'Failed to fetch' ? 'No connection. Check your data and try again.' : x.message)}</span>`;
      out.classList.add('ai-error');
    } finally {
      busy = null;
      btn.disabled = false;
    }
  };
}
