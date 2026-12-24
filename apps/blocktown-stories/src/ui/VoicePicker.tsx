import { useEffect, useRef, useState } from 'react';
import { VOICES, type VoiceId } from '../../shared/voices';

const GROUPS = [...new Set(VOICES.map((v) => v.group))];

/** The list of narrator voices. Each can be heard before it is chosen; samples are files of the page, so listening costs nothing. */
export function VoicePicker({ voice, speed, onListen, onPick }: { voice: VoiceId; speed: number; /** Something else may be playing. */ onListen: () => void; onPick: (id: VoiceId) => void }) {
  const [playing, setPlaying] = useState<VoiceId | null>(null);
  const [silent, setSilent] = useState(false);
  const sound = useRef<HTMLAudioElement | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const stop = () => { sound.current?.pause(); sound.current = null; setPlaying(null); };
  useEffect(() => {
    // The list opens at the voice that is chosen.
    const on = list.current?.querySelector<HTMLElement>('.on');
    if (on && list.current) list.current.scrollTop = on.offsetTop - list.current.clientHeight / 2;
    return stop;
  }, []);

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
    audio.onended = () => { if (sound.current === audio) stop(); };
    setPlaying(id);
    audio.play().catch(() => { if (sound.current === audio) { stop(); setSilent(true); } });
  };
  return (
    <>
      <p className="small">Tap ▶ to listen, tap a name to choose it.</p>
      <div className="voices" ref={list}>
        {GROUPS.map((g) => (
          <section key={g} aria-label={g}>
            <h4>{g}</h4>
            <ul className="picks">
              {VOICES.filter((v) => v.group === g).map((v) => (
                <li key={v.id} className={v.id === voice ? 'on' : ''}>
                  <button className="play" onClick={() => listen(v.id)} aria-label={`${playing === v.id ? 'Stop' : 'Listen to'} ${v.label}`}>{playing === v.id ? '■' : '▶'}</button>
                  <button className="name" aria-pressed={v.id === voice} onClick={() => onPick(v.id)}><b>{v.label}</b><small>{v.about}</small></button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {silent && <p className="small" role="alert">The sample did not play. Check your internet and the sound of your phone.</p>}
    </>
  );
}
