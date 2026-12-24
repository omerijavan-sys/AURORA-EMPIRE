import { useEffect, useRef, useState } from 'react';
import { VOICES, voiceOf, type VoiceId } from '../../shared/voices';

/** The narrator voices. Each can be heard before it is chosen; samples are files of the page, so listening costs nothing. */
export function VoicePicker({ voice, speed, disabled, open, onOpen, onListen, onPick }: { voice: VoiceId; speed: number; disabled: boolean; open: boolean; onOpen: (open: boolean) => void; /** Something else may be playing. */ onListen: () => void; onPick: (id: VoiceId) => void }) {
  const [playing, setPlaying] = useState<VoiceId | null>(null);
  const [silent, setSilent] = useState(false);
  const sound = useRef<HTMLAudioElement | null>(null);
  const stop = () => { sound.current?.pause(); sound.current = null; setPlaying(null); };
  useEffect(() => stop, []);
  useEffect(() => { if (!open || disabled) stop(); }, [open, disabled]);
  useEffect(() => { if (sound.current) sound.current.playbackRate = speed; }, [speed]);

  const listen = (id: VoiceId) => {
    const again = playing === id;
    stop();
    if (again) return;
    onListen();
    setSilent(false);
    const audio = new Audio(`./voices/${id}.mp3`);
    sound.current = audio;
    // The speed of the video, with the voice still at its own pitch.
    audio.defaultPlaybackRate = audio.playbackRate = speed;
    const over = () => { if (sound.current === audio) stop(); };
    audio.onended = over;
    setPlaying(id);
    audio.play().catch(() => { if (sound.current === audio) { stop(); setSilent(true); } });
  };
  const chosen = voiceOf(voice);
  return (
    <div className="voices">
      <div className="chosen">
        <button className="play" onClick={() => listen(voice)} disabled={disabled} aria-label={`${playing === voice ? 'Stop' : 'Listen to'} the chosen voice`}>{playing === voice ? '■' : '▶'}</button>
        <span><b>{chosen.label}</b><small>{chosen.about}</small></span>
        <button onClick={() => onOpen(!open)} aria-expanded={open} disabled={disabled}>{open ? 'Done' : 'Change voice'}</button>
      </div>
      {open && (
        <>
          <p className="small">Tap ▶ to listen, tap a name to choose it.</p>
          <ul aria-label="Narrator voices">
            {VOICES.map((v) => (
              <li key={v.id} className={v.id === voice ? 'on' : ''}>
                <button className="play" onClick={() => listen(v.id)} disabled={disabled} aria-label={`${playing === v.id ? 'Stop' : 'Listen to'} ${v.label}`}>{playing === v.id ? '■' : '▶'}</button>
                <button className="name" aria-pressed={v.id === voice} disabled={disabled} onClick={() => onPick(v.id)}><b>{v.label}</b><small>{v.about}</small></button>
              </li>
            ))}
          </ul>
        </>
      )}
      {silent && <p className="small" role="alert">The sample did not play. Check your internet and the sound of your phone.</p>}
    </div>
  );
}
