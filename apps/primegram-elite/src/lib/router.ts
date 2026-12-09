import { useEffect, useState } from "preact/hooks";

// Hash routes (#/feed, #/profile/abc) work from any folder and inside the Android app without server rewrites.
export const route = () => location.hash.replace(/^#\/?/, "") || "feed";
export const go = (to: string) => { location.hash = `/${to}`; };

export function useRoute() {
  const [current, setCurrent] = useState(route);
  useEffect(() => {
    const update = () => setCurrent(route());
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  return current;
}
