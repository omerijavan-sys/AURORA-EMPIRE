import { useState } from 'react';
import { MAX_WORDS, NARRATOR, checkPlay, gesture, tuneLine, wordsIn, type Check, type Play } from '../../shared/play';
import { THING_ACTIONS, canDo } from '../../shared/things';
import { ACTIONS, FREE_LOCATIONS, LINE_SHOTS, LOCATIONS, PROPS, type Action, type Line, type LineShot, type Location, type Prop } from '../../shared/types';

const SPLIT = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace('trashcan', 'trash can').replace('icecream', 'ice cream');
/** What a person may choose; the rest only makes sense for monsters or the narrator. */
const CHOICES = ACTIONS.filter((a) => !['mew', 'handPaper', 'stomp', 'fly', 'hop', 'standUp', 'walkAway', 'idle'].includes(a));

/** The script line by line, each with its speaker, action, prop, place and shot. */
export function LineEditor({ play, disabled, allPlaces, strict = true, onChange, onLocked }: { play: Play; /** Show what the checker thinks of each line. */ strict?: boolean; disabled: boolean; /** Otherwise only the places of the free plan. */ allPlaces: boolean; onChange: (next: Play) => void; onLocked: () => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const wrong = (strict ? checkPlay(play) : []).filter((c) => !c.ok && c.line !== undefined);
  const set = (i: number, more: Partial<Line>, tune = false) => onChange({ ...play, lines: play.lines.map((l, k) => (k !== i ? l : tune ? tuneLine({ ...l, ...more }) : { ...l, ...more })) });
  const add = (i: number) => {
    const l = play.lines[i], speaker = l.to || play.people.find((p) => p.name !== l.speaker)?.name || play.people[0].name;
    const fresh: Line = { ...l, speaker, to: l.speaker === NARRATOR ? '' : l.speaker, line: '', action: 'talk', prop: 'none', emotion: 'happy', react: 'none', rule: '', delta: 0, shot: 'medium' };
    onChange({ ...play, lines: [...play.lines.slice(0, i + 1), fresh, ...play.lines.slice(i + 1)] });
    setOpen(i + 1);
  };
  return (
    <ol className="lines" aria-label="Lines of the script">
      {play.lines.map((l, i) => {
        const n = wordsIn(l.line), bad = wrong.filter((c) => c.line === i);
        const place = i === 0 || play.lines[i - 1].location !== l.location;
        return (
          <li key={i} className={bad.length ? 'bad' : ''}>
            {place && <p className="place">{SPLIT(l.location)}</p>}
            <div className="say">
              <select aria-label={`Speaker of line ${i + 1}`} value={l.speaker} disabled={disabled} onChange={(e) => set(i, { speaker: e.target.value, to: e.target.value === l.to ? l.speaker : l.to })}>
                {[...play.people.map((p) => p.name), NARRATOR].map((name) => <option key={name}>{name}</option>)}
              </select>
              <span className={`count${strict && n > MAX_WORDS ? ' over' : ''}`}>{n} {n === 1 ? 'word' : 'words'}</span>
              <button className="link" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>{SPLIT(l.action)}{l.prop !== 'none' && ` · ${SPLIT(l.prop)}`}{l.rule && ' · rule!'}</button>
            </div>
            <textarea aria-label={`Line ${i + 1}`} rows={Math.min(8, Math.ceil(l.line.length / 38) || 1)} value={l.line} maxLength={300} disabled={disabled} onChange={(e) => set(i, { line: e.target.value.replace(/\n/g, ' ') })}
              onBlur={() => { if (l.line.trim()) set(i, { action: l.action === 'talk' && l.prop === 'none' ? gesture(l.line) : l.action }, true); }} />
            {bad.map((c) => <p key={c.text} className="why">{c.text}</p>)}
            {open === i && (
              <div className="stage">
                <label>Action<select value={l.action} disabled={disabled} onChange={(e) => { const action = e.target.value as Action; set(i, { action, ...(action === 'ride' ? { prop: 'bike' as Prop } : THING_ACTIONS.has(action) && !canDo(action, l.prop) ? { prop: PROPS.find((p) => p !== 'none' && canDo(action, p))! } : {}) }); }}>{CHOICES.map((a) => <option key={a} value={a}>{SPLIT(a)}</option>)}</select></label>
                <label>Prop<select value={l.prop} disabled={disabled} onChange={(e) => set(i, { prop: e.target.value as Prop, action: canDo(l.action, e.target.value as Prop) ? l.action : 'talk' }, true)}>{PROPS.map((p) => <option key={p} value={p}>{SPLIT(p)}</option>)}</select></label>
                <label>Place<select value={l.location} disabled={disabled} onChange={(e) => { const location = e.target.value as Location; if (allPlaces || FREE_LOCATIONS.includes(location)) set(i, { location }); else onLocked(); }}>{LOCATIONS.map((p) => <option key={p} value={p}>{SPLIT(p)}{allPlaces || FREE_LOCATIONS.includes(p) ? '' : ' 🔒'}</option>)}</select></label>
                <label>Shot<select value={l.shot} disabled={disabled} onChange={(e) => set(i, { shot: e.target.value as LineShot })}>{LINE_SHOTS.map((p) => <option key={p} value={p}>{SPLIT(p)}</option>)}</select></label>
                <label className="check"><input type="checkbox" checked={!!l.rule} disabled={disabled} onChange={(e) => set(i, { rule: e.target.checked ? (play.effect === 'monster' ? play.people.find((p) => p.look.creatureType !== 'human')?.name : l.speaker === NARRATOR ? play.people[0].name : l.speaker) ?? l.speaker : '' })} /> The rule strikes here</label>
                <div className="grid2"><button onClick={() => add(i)} disabled={disabled}>Add a line below</button><button onClick={() => { setOpen(null); onChange({ ...play, lines: play.lines.filter((_, k) => k !== i) }); }} disabled={disabled || play.lines.length < 3}>Delete line</button></div>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** What the checker looked at, and what it found. */
export function CheckLog({ log }: { log: Check[] }) {
  const bad = log.filter((c) => !c.ok).length;
  return (
    <details className="shots" open={bad > 0}>
      <summary>Script check · {bad ? `${bad} to fix` : 'all passed'}</summary>
      <ul>{log.map((c, i) => <li key={i} className={c.ok ? 'ok' : 'bad'}>{c.line !== undefined && `Line ${c.line + 1}: `}{c.text}</li>)}</ul>
    </details>
  );
}
