/**
 * Rough count of the mobile data Elite uses this month. Primegram X's server answers and uploads are counted exactly;
 * photos and app files are counted when the phone reports their size (some photo servers don't allow that).
 */
const KEY = "elite_usage";
type Usage = { month: string; bytes: number };
const month = () => new Date().toISOString().slice(0, 7);
let u: Usage = (() => { try { const v = JSON.parse(localStorage.getItem(KEY) || "null"); return v && v.month === month() ? v : { month: month(), bytes: 0 }; } catch { return { month: month(), bytes: 0 }; } })();
let timer: ReturnType<typeof setTimeout> | undefined;
const save = () => { clearTimeout(timer); timer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(u)); } catch { /* ignore */ } }, 1000); };

export function addUsage(bytes: number) {
  if (!(bytes > 0)) return;
  if (u.month !== month()) u = { month: month(), bytes: 0 };
  u.bytes += bytes; save();
}
export const usage = () => (u.month === month() ? u.bytes : 0);
export const resetUsage = () => { u = { month: month(), bytes: 0 }; save(); };
export const mb = (b: number) => b < 1048576 ? `${Math.max(0, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`;

/** Wraps fetch for the Supabase client: counts what goes up and comes down. */
export const countingFetch: typeof fetch = async (input, init) => {
  const body = init?.body;
  if (body instanceof Blob) addUsage(body.size); else if (typeof body === "string") addUsage(body.length);
  let res: Response;
  try { res = await fetch(input, init); }
  catch (e) { setReachable(false); throw e; }
  setReachable(true);
  const len = Number(res.headers.get("content-length"));
  if (len > 0) addUsage(len);
  else if (res.body) res.clone().arrayBuffer().then(b => addUsage(b.byteLength + 300), () => {});
  else addUsage(300); // headers only
  return res;
};

/** Everything else (photos, app files) as the phone reports it. Server calls are skipped: counted above. */
export function watchResources(skipHost: string) {
  try {
    new PerformanceObserver(list => {
      for (const e of list.getEntries() as PerformanceResourceTiming[]) {
        if (e.name.includes(skipHost)) continue;
        addUsage(e.transferSize || e.encodedBodySize || 0);
      }
    }).observe({ type: "resource", buffered: true });
  } catch { /* old browser: photos not counted */ }
}

/** Whether Primegram X's server answered the last request. Phones can say "online" on Wi-Fi with no internet. */
let reachable = true;
function setReachable(v: boolean) { if (v !== reachable) { reachable = v; dispatchEvent(new Event("elite:net")); } }
export const serverReachable = () => reachable;
