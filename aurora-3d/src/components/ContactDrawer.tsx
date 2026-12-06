import { useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { BRAND } from '../data/auroraChapters';
import { setLocked } from '../state/stage';

interface Props {
  open: boolean;
  onClose: () => void;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Inquiry drawer. There is no backend: submitting composes a pre-filled email to the studio
 * inbox in the visitor's own mail app, and the address is always shown so it can be copied.
 */
export default function ContactDrawer({ open, onClose }: Props) {
  const panelRef = useRef<HTMLElement>(null);
  const firstRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState(BRAND.topics[0]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLocked(true);
    const previous = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => firstRef.current?.focus(), 60);
    return () => {
      window.clearTimeout(t);
      setLocked(false);
      previous?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  const onKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== 'Tab' || !panelRef.current) return;
    const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.offsetParent !== null,
    );
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Please add your name.');
    if (!EMAIL_RE.test(email.trim())) return setError('Please enter a valid email address.');
    if (message.trim().length < 10) return setError('Tell us a little more (at least a sentence).');
    setError('');

    const subject = `[AURORA EMPIRE] ${topic} inquiry from ${name.trim()}`;
    const body = [
      `Name: ${name.trim()}`,
      `Email: ${email.trim()}`,
      `Looking for: ${topic}`,
      '',
      message.trim().slice(0, 1500),
    ].join('\n');
    window.location.href = `mailto:${BRAND.contactEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    setSent(true);
  };

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(BRAND.contactEmail);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="drawer-wrap">
      <div className="drawer-scrim" onClick={onClose} aria-hidden="true" />
      <aside
        ref={panelRef}
        className="drawer"
        data-scroll
        role="dialog"
        aria-modal="true"
        aria-labelledby="contact-title"
        onKeyDown={onKeyDown}
      >
        <header className="drawer-head">
          <div>
            <p className="eyebrow">CONTACT</p>
            <h2 id="contact-title">Talk to us</h2>
          </div>
          <button type="button" className="pill icon" onClick={onClose} aria-label="Close contact drawer">
            ✕
          </button>
        </header>

        <p className="drawer-lede">
          For partnerships, press and support, email the company. Tell us what you need and we will reply by email.
        </p>

        {sent ? (
          <div className="drawer-sent" role="status">
            <p className="sent-title">Your email app should be opening.</p>
            <p>
              If nothing opened, write to{' '}
              <a href={`mailto:${BRAND.contactEmail}`}>{BRAND.contactEmail}</a> directly.
            </p>
            <div className="drawer-actions">
              <button type="button" className="pill" onClick={copyEmail}>
                {copied ? 'COPIED' : 'COPY EMAIL'}
              </button>
              <button type="button" className="pill" onClick={() => setSent(false)}>
                EDIT MESSAGE
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} noValidate>
            <label>
              <span>NAME</span>
              <input
                ref={firstRef}
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                required
              />
            </label>
            <label>
              <span>EMAIL</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                required
              />
            </label>
            <label>
              <span>WHAT ARE YOU LOOKING FOR?</span>
              <select value={topic} onChange={(e) => setTopic(e.target.value)}>
                {BRAND.topics.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>MESSAGE</span>
              <textarea rows={5} value={message} onChange={(e) => setMessage(e.target.value)} required />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="cta">
              <span>SEND INQUIRY</span>
              <i aria-hidden="true">→</i>
            </button>
          </form>
        )}

        <footer className="drawer-foot">
          <a href={`mailto:${BRAND.contactEmail}`}>{BRAND.contactEmail}</a>
        </footer>
      </aside>
    </div>
  );
}
