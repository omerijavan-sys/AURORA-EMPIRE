/** Short, plain notices at the bottom of the screen. */
export function toast(text: string) {
  let el = document.getElementById("toast");
  if (!el) { el = document.createElement("div"); el.id = "toast"; el.setAttribute("role", "status"); document.body.appendChild(el); }
  el.textContent = text;
  el.className = "show";
  clearTimeout((el as any)._t);
  (el as any)._t = setTimeout(() => { el!.className = ""; }, 2800);
}

export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export const count = (n: number) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n);

export const errorText = (e: unknown) => {
  const m = (e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as any).message) : String(e)) || "Something went wrong";
  if (!navigator.onLine || /failed to fetch|networkerror|load failed|network request failed/i.test(m)) return "Can't reach Primegram right now. Check your connection.";
  if (/invalid login credentials/i.test(m)) return "Wrong email, phone or password.";
  if (/email not confirmed/i.test(m)) return "Confirm your email first: check your inbox for the code.";
  if (/rate limit|too many/i.test(m)) return "Too many tries. Wait a minute and try again.";
  return m;
};
