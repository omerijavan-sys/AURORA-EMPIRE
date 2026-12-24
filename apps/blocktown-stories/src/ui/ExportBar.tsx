import type { Progress } from '../export';

export interface Finished { id: number; url: string; name: string; size: number; title: string; file: File }
export interface Exporting { title: string; progress: Progress; hint: string }

export const timeLeft = (s: number) => (s < 90 ? `about ${Math.max(5, Math.ceil(s / 5) * 5)} seconds left` : `about ${Math.round(s / 60)} minutes left`);
const canShare = (file: File) => { try { return !!navigator.canShare?.({ files: [file] }); } catch { return false; } };

/** Follows the export wherever you are in the app. */
export function ExportBar({ exporting, finished, toast, onCancel, onCloseToast }: { exporting: Exporting | null; finished: Finished[]; toast: Finished | null; onCancel: () => void; onCloseToast: () => void }) {
  if (!exporting && !finished.length) return null;
  const p = exporting?.progress;
  const percent = p ? Math.floor((p.done / Math.max(1, p.total)) * 100) : 0;
  return (
    <section className="exports" aria-label="Exports">
      {toast && <p className="toast" role="status">✓ Your video is ready: {toast.title}<button className="link" onClick={onCloseToast} aria-label="Close message">✕</button></p>}
      {exporting && p && (
        <div className="exporting">
          <div className="row"><b>Exporting: {exporting.title}</b><span className="percent">{percent}%</span></div>
          <div className="bar" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Export"><i style={{ width: `${(p.done / Math.max(1, p.total)) * 100}%` }} /></div>
          <div className="row small"><span>{p.total ? `Frame ${p.done.toLocaleString('en-US')} of ${p.total.toLocaleString('en-US')}` : 'Getting ready'}{p.left !== null && ` · ${timeLeft(p.left)}`}</span><button className="link" onClick={onCancel}>Cancel</button></div>
          <p className="small">{exporting.hint}</p>
        </div>
      )}
      {finished.map((f) => (
        <div key={f.id} className="ready">
          <a className="download" href={f.url} download={f.name}>Download {f.name.split('.').pop()!.toUpperCase()} · {(f.size / 1e6).toFixed(1)} MB<small>{f.title}</small></a>
          {canShare(f.file) && <button onClick={() => void navigator.share({ files: [f.file], title: f.title }).catch(() => undefined)}>Share</button>}
        </div>
      ))}
    </section>
  );
}
