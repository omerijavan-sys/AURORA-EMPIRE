// Translations. The English text is the key: t("Chats") gives "Gumzo" in Kiswahili, and anything not yet
// translated stays in English. {name} placeholders are filled from vars: t("{n} members", { n: 3 }).
import { prefs } from "./prefs";
import { SW } from "./sw";

export function t(en: string, vars?: Record<string, string | number>): string {
  let s = prefs().lang === "sw" ? (SW[en] ?? en) : en;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

/** Plural helper: tn(n, "{n} member", "{n} members"). Kiswahili keys are the English forms. */
export const tn = (n: number, one: string, many: string) => t(n === 1 ? one : many, { n });

/** Locale for dates: Kiswahili month and day names when the app is in Kiswahili. */
export const locale = (): string | undefined => (prefs().lang === "sw" ? "sw-KE" : undefined);
