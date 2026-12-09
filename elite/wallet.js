// PrimeGram Elite: Wallet (view only). Balance and history; sending, top-up and withdrawals stay in PrimeGram X.
import * as api from './api.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const PAGE = 20;
const kes = n => `KES ${Number(n).toLocaleString('en-KE', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

// Same wording as PrimeGram X's wallet.
const label = t => {
  const note = t.note || '';
  if (/^Withdrawal (cancelled|rejected)/.test(note)) return 'Withdrawal refund';
  if (note.startsWith('Withdrawal')) return 'Withdrawal';
  if (t.type === 'topup') return t.counterparty === 'Paystack' ? 'Top Up (Paystack)' : 'M-Pesa Top Up';
  if (note) return note.replace(/\s*\(5% fee\)$/, '');
  return t.type === 'send' ? 'Sent' : t.type === 'receive' ? 'Received' : t.type;
};

export async function walletView(main) {
  main.innerHTML = `<div class="view"><h2>Wallet</h2>
    <div class="balance"><span class="muted small">Balance</span><b id="bal">…</b></div>
    <p class="note small">To top up, send or withdraw money, use PrimeGram X.</p>
    <h3 class="sub-h">Transactions</h3>
    <ul class="list" id="txs"></ul><p class="empty" id="txMore">Loading…</p></div>`;
  const bal = document.getElementById('bal'), list = document.getElementById('txs'), more = document.getElementById('txMore');

  api.rpc('wallet_my_balance').then(n => { bal.textContent = kes(n ?? 0); }, () => { bal.textContent = 'Could not load'; });

  let before = null;
  const load = async () => {
    more.textContent = 'Loading…';
    try {
      const rows = await api.db(`wallet_transactions?select=id,type,amount,counterparty,note,created_at&order=created_at.desc&limit=${PAGE}`
        + (before ? `&created_at=lt.${encodeURIComponent(before)}` : ''));
      if (!document.body.contains(list)) return;
      list.insertAdjacentHTML('beforeend', rows.map(t => {
        const out = t.type === 'send';
        return `<li class="row"><span class="grow"><b>${esc(label(t))}</b><br>
          <span class="muted small">${t.counterparty ? `${out ? 'To' : 'From'}: ${esc(t.counterparty)} · ` : ''}${new Date(t.created_at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></span>
          <b class="${out ? 'minus' : 'plus'}">${out ? '−' : '+'}${kes(t.amount)}</b></li>`;
      }).join(''));
      before = rows.at(-1)?.created_at ?? before;
      if (!list.children.length) more.textContent = 'No transactions yet.';
      else if (rows.length === PAGE) { more.innerHTML = '<button class="btn line">Load more</button>'; more.firstChild.onclick = load; }
      else more.textContent = '';
    } catch (e) {
      more.innerHTML = `${esc(e.message)}<br><br><button class="btn line small">Try again</button>`;
      more.querySelector('button').onclick = load;
    }
  };
  await load();
}
