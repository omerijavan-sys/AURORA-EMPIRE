import { useRef, useState } from 'react';
import { BatteryFull, Plus, Signal, Trash2, Wifi } from 'lucide-react';
import type { ModeProps } from '../App';
import { GlassCard, ModeIntro, ResultActions, ScaledFrame, SectionTitle, ShareFrame } from '../components/ui';
import { buildLink, setUrl } from '../utils/urlState';

type Theme = 'ios' | 'wa';
interface Bubble {
  me: boolean; // right side (sender = "me")
  t: string;
  time: string;
  read: boolean;
}
interface Chat {
  th: Theme;
  n: string; // contact name
  st: string; // online status
  bat: number;
  clk: string;
  b: Bubble[];
}

const MAX_BUBBLES = 6;

const PRESETS: { name: string; chat: Chat }[] = [
  {
    name: 'Plot Twist Text',
    chat: {
      th: 'ios', n: 'Bae 💕', st: 'online', bat: 12, clk: '23:47',
      b: [
        { me: false, t: 'we need to talk', time: '23:41', read: false },
        { me: true, t: 'is this about the thing??', time: '23:42', read: true },
        { me: false, t: 'no. it is about the OTHER thing', time: '23:43', read: false },
        { me: true, t: 'there is another thing???', time: '23:43', read: true },
        { me: false, t: 'i ate your leftovers', time: '23:44', read: false },
        { me: true, t: 'we are done. goodbye.', time: '23:47', read: true },
      ],
    },
  },
  {
    name: 'Savage Comeback',
    chat: {
      th: 'wa', n: 'Ex (do not answer)', st: 'typing…', bat: 38, clk: '02:13',
      b: [
        { me: false, t: 'u up? i miss u', time: '02:09', read: false },
        { me: true, t: 'wrong number. this is your conscience.', time: '02:11', read: true },
        { me: false, t: 'lol be serious', time: '02:12', read: false },
        { me: true, t: 'i am. i would not date you either', time: '02:13', read: true },
      ],
    },
  },
  {
    name: 'Mum Energy',
    chat: {
      th: 'wa', n: 'Mum ❤️', st: 'online', bat: 71, clk: '18:30',
      b: [
        { me: false, t: 'Have you eaten?', time: '18:21', read: false },
        { me: true, t: 'yes mum', time: '18:25', read: true },
        { me: false, t: 'What did you eat', time: '18:26', read: false },
        { me: true, t: '…', time: '18:28', read: true },
        { me: false, t: 'Come home. I am cooking.', time: '18:30', read: false },
      ],
    },
  },
];

const DEFAULT_CHAT = PRESETS[0].chat;

function isChat(v: unknown): v is Chat {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    (o.th === 'ios' || o.th === 'wa') &&
    typeof o.n === 'string' &&
    typeof o.st === 'string' &&
    typeof o.bat === 'number' &&
    typeof o.clk === 'string' &&
    Array.isArray(o.b) &&
    o.b.every((x) => {
      const q = x as Record<string, unknown>;
      return typeof q === 'object' && q !== null && typeof q.me === 'boolean' && typeof q.t === 'string' && typeof q.time === 'string' && typeof q.read === 'boolean';
    })
  );
}

const PALETTE = {
  ios: { bg: '#000000', bar: '#1c1c1e', inBub: '#262629', outBub: '#0a84ff', text: '#ffffff', sub: 'rgba(235,235,245,0.6)', tick: '#0a84ff' },
  wa: { bg: '#0b141a', bar: '#1f2c34', inBub: '#202c33', outBub: '#005c4b', text: '#e9edef', sub: 'rgba(233,237,239,0.6)', tick: '#53bdeb' },
};

function Ticks({ color }: { color: string }) {
  return (
    <svg width="16" height="10" viewBox="0 0 16 10" style={{ display: 'inline-block' }}>
      <path d="M1 5.5 L4 8.5 L9.5 1.5 M6 8.5 L7.2 9 L13.5 1.5" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PhoneCard({ chat }: { chat: Chat }) {
  const p = PALETTE[chat.th];
  const ios = chat.th === 'ios';
  const bat = Math.max(1, Math.min(100, chat.bat));
  return (
    <div style={{ position: 'absolute', inset: 0, background: p.bg, color: p.text, display: 'flex', flexDirection: 'column' }}>
      {/* status bar */}
      <div style={{ height: 34, padding: '0 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13, fontWeight: 700, background: p.bar }}>
        <span>{chat.clk}</span>
        <span style={{ width: 70, height: 20, borderRadius: 12, background: '#000' }} />
        <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          <Signal size={13} />
          <Wifi size={13} />
          <span style={{ display: 'flex', alignItems: 'center', gap: 2, fontSize: 11 }}>
            {bat}
            <BatteryFull size={17} color={bat <= 15 ? '#ef4444' : '#fff'} />
          </span>
        </span>
      </div>
      {/* header */}
      <div style={{ padding: '8px 14px 10px', background: p.bar, display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
        <span style={{ fontSize: 22, color: ios ? '#0a84ff' : p.text }}>‹</span>
        <div style={{ width: 34, height: 34, borderRadius: 999, background: 'linear-gradient(135deg,#8b5cf6,#06b6d4)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 15 }}>
          {(chat.n.trim()[0] ?? '?').toUpperCase()}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{chat.n || 'Contact'}</div>
          <div style={{ fontSize: 11, color: chat.st.toLowerCase().includes('typ') || chat.st.toLowerCase() === 'online' ? (ios ? '#30d158' : '#25d366') : p.sub }}>{chat.st}</div>
        </div>
      </div>
      {/* thread */}
      <div
        style={{
          flex: 1,
          overflow: 'hidden',
          padding: '12px 12px 6px',
          display: 'flex',
          flexDirection: 'column',
          gap: 7,
          justifyContent: 'flex-end',
          backgroundImage: ios ? undefined : 'radial-gradient(rgba(255,255,255,0.035) 1px, transparent 1px)',
          backgroundSize: '14px 14px',
        }}
      >
        {chat.b.map((m, i) => (
          <div key={i} style={{ display: 'flex', justifyContent: m.me ? 'flex-end' : 'flex-start' }}>
            <div
              style={{
                maxWidth: '78%',
                padding: ios ? '8px 12px' : '6px 9px 5px 10px',
                borderRadius: ios ? 19 : 10,
                background: m.me ? p.outBub : p.inBub,
                fontSize: 14.5,
                lineHeight: 1.3,
                wordBreak: 'break-word',
              }}
            >
              {m.t || '…'}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, marginLeft: 8, fontSize: 9.5, opacity: 0.7, float: 'right', marginTop: 5 }}>
                {!ios || m.me ? m.time : ''}
                {m.me && !ios && <Ticks color={m.read ? p.tick : 'rgba(255,255,255,0.6)'} />}
              </span>
            </div>
          </div>
        ))}
        {ios && chat.b.length > 0 && chat.b[chat.b.length - 1].me && (
          <div style={{ textAlign: 'right', fontSize: 10.5, color: p.sub, paddingRight: 4 }}>
            {chat.b[chat.b.length - 1].read ? `Read ${chat.b[chat.b.length - 1].time}` : 'Delivered'}
          </div>
        )}
      </div>
      {/* input bar */}
      <div style={{ padding: '8px 12px 12px', display: 'flex', gap: 8, alignItems: 'center', background: p.bg }}>
        <div style={{ flex: 1, height: 34, borderRadius: ios ? 17 : 18, background: ios ? '#1c1c1e' : '#1f2c34', border: ios ? '1px solid rgba(255,255,255,0.18)' : 'none', display: 'flex', alignItems: 'center', padding: '0 12px', fontSize: 13, color: p.sub }}>
          {ios ? 'iMessage' : 'Message'}
        </div>
        <div style={{ width: 34, height: 34, borderRadius: 999, background: ios ? '#0a84ff' : '#00a884', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>↑</div>
      </div>
    </div>
  );
}

export default function LeakedChat({ seed }: ModeProps) {
  const seeded = seed && isChat(seed.d) ? seed.d : null;
  const [chat, setChat] = useState<Chat>(seeded ?? DEFAULT_CHAT);
  const frameRef = useRef<HTMLDivElement>(null);

  const update = (patch: Partial<Chat>) => setChat((c) => ({ ...c, ...patch }));
  const setBubble = (i: number, patch: Partial<Bubble>) =>
    setChat((c) => ({ ...c, b: c.b.map((b, j) => (j === i ? { ...b, ...patch } : b)) }));
  const addBubble = () =>
    setChat((c) =>
      c.b.length >= MAX_BUBBLES
        ? c
        : { ...c, b: [...c.b, { me: c.b.length % 2 === 0 ? false : true, t: '', time: c.clk, read: false }] },
    );
  const removeBubble = (i: number) => setChat((c) => ({ ...c, b: c.b.filter((_, j) => j !== i) }));

  const link = buildLink('leaked', chat);
  const sync = () => setUrl('leaked', chat);

  return (
    <div className="mx-auto max-w-4xl">
      <ModeIntro emoji="💬" title="LEAKED CHAT STUDIO" sub="Fake iMessage / WhatsApp thread. For laughs only." />
      <div className="grid gap-6 md:grid-cols-2 md:items-start">
        <div>
          <ScaledFrame>
            <ShareFrame ref={frameRef} bg="linear-gradient(180deg,#0b0b12,#000)">
              <PhoneCard chat={chat} />
            </ShareFrame>
          </ScaledFrame>
          <ResultActions
            targetRef={frameRef}
            link={link}
            filename={`vibelabx-leaked-chat-${chat.th}`}
            shareText="Leaked chat 👀 make yours in VIBE LAB X:"
          />
        </div>

        <div className="grid gap-3" onBlur={sync}>
          <GlassCard>
            <SectionTitle>Presets (1 tap)</SectionTitle>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button key={p.name} onClick={() => { setChat(p.chat); setUrl('leaked', p.chat); }} className="btn-ghost spring noselect px-3 py-2 text-[13px]">
                  {p.name}
                </button>
              ))}
            </div>
          </GlassCard>

          <GlassCard>
            <SectionTitle>Look</SectionTitle>
            <div className="mb-3 grid grid-cols-2 gap-1 rounded-2xl border border-white/12 bg-white/5 p-1">
              {(['ios', 'wa'] as Theme[]).map((t) => (
                <button key={t} onClick={() => update({ th: t })} className={`spring noselect rounded-xl py-2 text-sm font-bold ${chat.th === t ? 'bg-white text-black' : 'text-white/60'}`}>
                  {t === 'ios' ? 'iOS Dark' : 'WhatsApp Dark'}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs text-white/50">Contact name</label>
                <input className="input" maxLength={22} value={chat.n} onChange={(e) => update({ n: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-xs text-white/50">Status</label>
                <input className="input" maxLength={20} value={chat.st} onChange={(e) => update({ st: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-xs text-white/50">Battery % ({chat.bat})</label>
                <input type="range" min={1} max={100} value={chat.bat} onChange={(e) => update({ bat: Number(e.target.value) })} className="w-full accent-violet-400" />
              </div>
              <div>
                <label className="mb-1 block text-xs text-white/50">Clock</label>
                <input type="time" className="input" value={chat.clk} onChange={(e) => update({ clk: e.target.value || chat.clk })} />
              </div>
            </div>
          </GlassCard>

          <GlassCard>
            <SectionTitle hint={`${chat.b.length}/${MAX_BUBBLES}`}>Bubbles</SectionTitle>
            <div className="grid gap-3">
              {chat.b.map((b, i) => (
                <div key={i} className="rounded-2xl border border-white/10 bg-white/[0.04] p-2.5">
                  <textarea className="input resize-none" rows={2} maxLength={90} value={b.t} placeholder="Message…" onChange={(e) => setBubble(i, { t: e.target.value })} />
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <button onClick={() => setBubble(i, { me: !b.me })} className={`spring noselect rounded-full px-3 py-1.5 font-semibold ${b.me ? 'bg-cyan-500/25 text-cyan-200' : 'bg-white/10 text-white/70'}`}>
                      {b.me ? 'Right (me)' : 'Left (them)'}
                    </button>
                    <input type="time" className="input !w-auto !py-1.5 !text-[13px]" value={b.time} onChange={(e) => setBubble(i, { time: e.target.value || b.time })} />
                    <button onClick={() => setBubble(i, { read: !b.read })} className={`spring noselect rounded-full px-3 py-1.5 font-semibold ${b.read ? 'bg-sky-500/25 text-sky-200' : 'bg-white/10 text-white/60'}`}>
                      {b.read ? '✓✓ Read' : '✓ Sent'}
                    </button>
                    <button onClick={() => removeBubble(i)} aria-label="Remove bubble" className="ml-auto rounded-full p-2 text-white/50">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button onClick={addBubble} disabled={chat.b.length >= MAX_BUBBLES} className={`btn-ghost spring noselect mt-3 flex w-full items-center justify-center gap-2 text-sm ${chat.b.length >= MAX_BUBBLES ? 'opacity-40' : ''}`}>
              <Plus size={16} /> Add bubble
            </button>
          </GlassCard>
        </div>
      </div>
    </div>
  );
}
