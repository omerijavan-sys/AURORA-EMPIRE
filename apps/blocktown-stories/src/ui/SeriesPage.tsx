import { formatStat } from '../../shared/stat';
import type { Series } from '../../shared/series';

export function SeriesPage({ list, working, onContinue, onOpen, onDelete, onNew }: {
  list: Series[]; working: boolean; onContinue: (id: string) => void; onOpen: (id: string, part: number) => void; onDelete: (id: string) => void; onNew: () => void;
}) {
  if (!list.length) return <div className="empty"><p>No series yet. Part 1 is one tap away.</p><button className="primary" onClick={onNew} disabled={working}>New Series</button></div>;
  return (
    <>
      {[...list].reverse().map((s) => {
        const last = s.episodes.at(-1);
        return (
          <article key={s.id} className="series">
            <h2>{s.title || 'New series'}</h2>
            <p className="small">The rule: {s.rule}. Hero: {s.hero.name}.{last?.end && ` Number now: ${formatStat(last.end, last.end.value)}.`}</p>
            <button className="primary" onClick={() => onContinue(s.id)} disabled={working}>Continue Series · Part {s.episodes.length + 1}</button>
            <ol className="episodes">
              {s.episodes.map((e) => (
                <li key={e.part}>
                  <button onClick={() => onOpen(s.id, e.part)} disabled={working} aria-label={`Open ${e.title}`}>
                    {e.thumb ? <img src={e.thumb} alt="" /> : <span className="blank">Part {e.part}</span>}
                    <b>{e.title}</b>
                  </button>
                </li>
              ))}
            </ol>
            {last && <p className="small">Next up: {last.cliffhanger}</p>}
            <details>
              <summary>{s.cast.length} characters</summary>
              <ul>{s.cast.map((c) => <li key={c.id}><i style={{ background: c.look.shirtColor }} /><span><b>{c.name}</b>, {c.role}. {c.relationship}</span></li>)}</ul>
            </details>
            <button className="link danger" onClick={() => { if (confirm(`Delete "${s.title}" and its ${s.episodes.length} parts from this device?`)) onDelete(s.id); }} disabled={working}>Delete series</button>
          </article>
        );
      })}
    </>
  );
}
