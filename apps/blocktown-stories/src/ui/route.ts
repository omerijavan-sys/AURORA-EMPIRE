import { useSyncExternalStore } from 'react';

/** The pages besides the studio itself. They lie beside index.html: /blocktown/pricing. */
export const PAGES = ['pricing', 'account', 'payment', 'admin'] as const;
export type PageName = (typeof PAGES)[number] | '';
const END = new RegExp(`(${PAGES.join('|')})/?$`);
const base = location.pathname.replace(END, '');
const current = (): PageName => (location.pathname.match(END)?.[1] as PageName | undefined) ?? '';
const listeners = new Set<() => void>();
addEventListener('popstate', () => listeners.forEach((f) => f()));
export function go(page: PageName) {
  history.pushState(null, '', base + page);
  scrollTo(0, 0);
  listeners.forEach((f) => f());
}
export const useRoute = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, current);
