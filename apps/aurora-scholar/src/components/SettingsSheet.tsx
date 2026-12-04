import { useState } from 'react';
import { Sparkles, Trash2, X } from 'lucide-react';
import type { AiConfig } from '../services/aiTutor';

interface Props {
  ai: AiConfig;
  onAi: (c: AiConfig) => void;
  onReset: () => void;
  onClose: () => void;
}

export function SettingsSheet({ ai, onAi, onReset, onClose }: Props) {
  const [confirm, setConfirm] = useState(false);
  const set = (p: Partial<AiConfig>) => onAi({ ...ai, ...p });
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70" onClick={onClose}>
      <div className="glass max-h-[92%] w-full max-w-lg overflow-y-auto !rounded-b-none p-4" style={{ background: 'rgba(10,11,16,0.96)', paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }} onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[13px] font-bold tracking-[0.18em]">SETTINGS</h2>
          <button className="chip !p-2" onClick={onClose} aria-label="Close"><X size={15} /></button>
        </div>

        <div className="mb-1 flex items-center gap-2 text-[12px] font-bold tracking-[0.12em] text-white/55"><Sparkles size={14} /> OPTIONAL AI TUTOR</div>
        <p className="mb-3 text-[12px] leading-relaxed text-white/45">
          Everything works offline. If you want custom breakdowns, add your own AI service. Nothing is sent until you tap “Ask AI tutor” on a question, and only that problem’s text is sent. Your key stays on this device.
        </p>
        <label className="mb-3 flex items-center justify-between rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-[13.5px]">
          Enable AI tutor
          <input type="checkbox" className="h-5 w-5 accent-violet-400" checked={ai.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
        </label>
        <div className={ai.enabled ? 'space-y-2.5' : 'pointer-events-none space-y-2.5 opacity-40'}>
          <div className="grid grid-cols-2 gap-2">
            {(['openai', 'anthropic'] as const).map((s) => (
              <button key={s} className="btn" onClick={() => set({ style: s })} style={ai.style === s ? { borderColor: '#8b7bff', background: 'rgba(139,123,255,0.2)' } : undefined}>{s === 'openai' ? 'Chat Completions' : 'Messages API'}</button>
            ))}
          </div>
          <input className="field" placeholder="https://…/v1/chat/completions" value={ai.endpoint} onChange={(e) => set({ endpoint: e.target.value })} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          <input className="field" placeholder="Model name" value={ai.model} onChange={(e) => set({ model: e.target.value })} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          <input className="field" type="password" placeholder="API key" value={ai.apiKey} onChange={(e) => set({ apiKey: e.target.value })} autoComplete="off" />
          <p className="text-[11px] leading-relaxed text-white/35">Use an https endpoint that allows browser requests. Prefer a key with a low spending limit, since it is stored in this app on your phone.</p>
        </div>

        <div className="mt-5 border-t border-white/10 pt-4">
          {confirm ? (
            <div className="flex items-center gap-2">
              <span className="flex-1 text-[12.5px] text-white/60">Erase all progress and the heatmap?</span>
              <button className="btn" onClick={() => setConfirm(false)}>Cancel</button>
              <button className="btn !border-rose-500/60 !text-rose-300" onClick={() => { onReset(); setConfirm(false); onClose(); }}>Erase</button>
            </div>
          ) : (
            <button className="btn w-full !text-rose-300" onClick={() => setConfirm(true)}><Trash2 size={15} /> Reset all progress</button>
          )}
        </div>
        <p className="mt-4 text-center text-[10.5px] tracking-wider text-white/30">AURORA SCHOLAR · BY AURORA EMPIRE · works offline</p>
      </div>
    </div>
  );
}
