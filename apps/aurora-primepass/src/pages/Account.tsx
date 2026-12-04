import { useRef, useState } from 'react';
import { Cloud, Download, FlaskConical, KeyRound, Link2, Trash2, Upload, Zap } from 'lucide-react';
import type { Studio } from '../hooks/useStudio';
import { DEFAULT_LINK_BASE } from '../lib/payLink';
import { sellerIdOf, type StoredKey } from '../lib/crypto';
import { getOrderStore } from '../lib/orders';
import { saveBlob } from '../lib/files';
import { isLive } from '../services/payments';
import { Badge, Card, CardHeader, CopyButton, toast } from '../components/ui';

export function Account({ studio }: { studio: Studio }) {
  const file = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState(false);
  const hasSupabase = Boolean(import.meta.env.VITE_SUPABASE_URL);

  const backup = () => {
    void saveBlob(new Blob([JSON.stringify({ app: 'primepass', sellerId: studio.sellerId, key: studio.key }, null, 2)], { type: 'application/json' }), `primepass-key-${studio.sellerId}.json`, 'PrimePass key backup').catch(() => toast('Could not export', 'error'));
  };

  const restore = async (f: File) => {
    try {
      const data = JSON.parse(await f.text()) as { app?: string; key?: StoredKey };
      const k = data.key;
      if (data.app !== 'primepass' || !k?.priv?.d || !k.pub?.x || !k.pub?.y) throw new Error('bad file');
      if (!confirmReplace()) return;
      studio.resetKey(k, await sellerIdOf(k.pub));
      toast('Signing key restored. Links made with this key are valid again.', 'success');
    } catch { toast('That is not a PrimePass key backup', 'error'); }
  };
  const confirmReplace = () => window.confirm('Replace this device\'s signing key? Links made with the current key will still work for buyers, but you will sign new links as the restored seller.');

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader icon={KeyRound} title="Seller ID and signing key" subtitle="Proves a link came from you and was not edited" />
        <div className="glass-inset rounded-2xl p-4">
          <p className="label">Your seller ID</p>
          <p className="font-mono text-lg font-bold text-amber-200">{studio.sellerId || '…'}</p>
          <p className="mt-1 text-[11px] text-zinc-500">Put this on your Primegram profile so buyers can compare it with the ID on your checkout page.</p>
          <div className="mt-3"><CopyButton text={studio.sellerId} label="Copy ID" /></div>
        </div>
        <p className="mt-4 text-xs leading-relaxed text-zinc-400">Your key lives only in this browser. If you clear site data or change phone without a backup, you get a new seller ID and old links keep working but no longer match your profile.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn-primary" onClick={backup} disabled={!studio.key}><Download className="size-4" /> Back up key</button>
          <button className="btn-ghost" onClick={() => file.current?.click()}><Upload className="size-4" /> Restore</button>
          <input ref={file} type="file" accept="application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void restore(f); e.target.value = ''; }} />
        </div>
        <p className="mt-2 text-[11px] text-zinc-600">The backup file can sign links as you. Keep it private.</p>
      </Card>

      <Card>
        <CardHeader icon={Link2} title="Link address" subtitle="Where buyers open your checkout" />
        <label className="block"><span className="label">Base address</span>
          <input className="field" value={studio.settings.linkBase} onChange={(e) => studio.setSettings({ linkBase: e.target.value.trim() })} /></label>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={() => studio.setSettings({ linkBase: DEFAULT_LINK_BASE })}>Use {new URL(DEFAULT_LINK_BASE).host}</button>
          <button className="btn-ghost" onClick={() => studio.setSettings({ linkBase: `${location.origin}${location.pathname}` })}>Use this site</button>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">Whatever address you pick must serve this app, because the buyer's phone opens it and reads the <code>?pay=</code> part.</p>
      </Card>

      <Card>
        <CardHeader icon={Zap} title="Payments" subtitle="How checkouts are processed" />
        <div className="flex flex-wrap gap-2">
          {isLive ? <Badge tone="green">Live: payments server connected</Badge> : <Badge icon={FlaskConical} tone="amber">Test mode: simulator</Badge>}
          <Badge icon={Cloud} tone={hasSupabase ? 'green' : 'zinc'}>{hasSupabase ? 'Supabase configured' : 'Local storage only'}</Badge>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-zinc-400">{isLive ? 'Checkouts call your payments server for M-Pesa STK Push and Paystack.' : 'No money moves. Receipts are labelled TEST MODE. To go live, deploy a payments server and set VITE_PAYMENTS_PROXY_URL (contract in the README). Daraja and Paystack secrets must stay on that server.'}</p>
      </Card>

      <Card>
        <CardHeader icon={Trash2} title="Data on this device" subtitle="Products, orders and settings" />
        {confirm ? (
          <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-300">Delete orders and products? Your key stays.
            <button className="btn-danger" onClick={async () => { await getOrderStore().clear(); studio.setItems([]); await studio.refreshOrders(); setConfirm(false); toast('Cleared', 'info'); }}>Yes, delete</button>
            <button className="btn-ghost" onClick={() => setConfirm(false)}>Cancel</button></div>
        ) : <button className="btn-danger" onClick={() => setConfirm(true)}>Delete orders and products</button>}
      </Card>
    </div>
  );
}
