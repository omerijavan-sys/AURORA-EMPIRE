import type { ReactNode } from 'react';

/** One setting on one line: its name and what is chosen. A tap opens the choices below it. */
export function Setting({ id, name, value, open, disabled = false, onOpen, children }: { id: string; name: string; value: string; open: boolean; disabled?: boolean; onOpen: (open: boolean) => void; children: ReactNode }) {
  return (
    <div className={`setting${open ? ' open' : ''}`} id={`set-${id}`}>
      <button className="line" aria-expanded={open} aria-controls={`set-${id}-list`} disabled={disabled} onClick={() => onOpen(!open)}><span>{name}</span><b>{value}</b><i aria-hidden>▾</i></button>
      {open && !disabled && <div className="choices" id={`set-${id}-list`}>{children}</div>}
    </div>
  );
}

export function Choices<T extends string | number>({ name, options, value, onPick }: { name: string; options: Array<{ id: T; label: string; about?: string }>; value: T; onPick: (id: T) => void }) {
  return (
    <ul className="picks" aria-label={name}>
      {options.map((o) => (
        <li key={o.id} className={o.id === value ? 'on' : ''}>
          <button className="name" aria-pressed={o.id === value} onClick={() => onPick(o.id)}><b>{o.label}</b>{o.about && <small>{o.about}</small>}</button>
        </li>
      ))}
    </ul>
  );
}
