import { useState } from "preact/hooks";
import { saverMode, setSaverMode, phoneWantsSaving, useSaver, type SaverMode } from "../lib/saver";
import { usage, resetUsage, mb } from "../lib/usage";

export default function DataSaver() {
  const [mode, setMode] = useState(saverMode);
  const [used, setUsed] = useState(usage);
  const on = useSaver();
  const pick = (m: SaverMode) => { setSaverMode(m); setMode(m); };
  const state = mode === "auto"
    ? (phoneWantsSaving() ? "On now: your phone is saving data or the connection is slow." : "Off now: it turns on by itself on a slow connection or when your phone saves data.")
    : on ? "Photos wait for a tap, unless you've seen them before." : "Photos load as you scroll.";
  return (
    <div class="card saver">
      <b>Data saver</b>
      <div class="seg">
        {(["auto", "on", "off"] as SaverMode[]).map(m => <button key={m} type="button" class={mode === m ? "on" : ""} onClick={() => pick(m)}>{m === "auto" ? "Auto" : m === "on" ? "On" : "Off"}</button>)}
      </div>
      <small class="muted">{state} Videos always wait for a tap.</small>
      <div class="row between">
        <span>Data used this month: <b>{mb(used)}</b></span>
        <button class="link" onClick={() => { resetUsage(); setUsed(0); }}>Reset</button>
      </div>
    </div>
  );
}
