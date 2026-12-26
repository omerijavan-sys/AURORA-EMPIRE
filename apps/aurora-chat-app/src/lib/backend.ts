// Everything Aurora Chat says to Supabase: the ac_ tables, storage buckets, realtime channels and edge functions.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { sha256, uuid } from "./util";
import { e2eSupported, Keys, type PubKey } from "./e2e";
import { cache, isOffline } from "./offline";
import type {
  AiMessage, Call, Conversation, ConvHandlers, LinkPreview, MediaMeta, Member, Message, Profile, Reaction, SendInput, Signal, StatusGroup, StatusViewer,
} from "./types";
import { t } from "./i18n";
import { prefs } from "./prefs";
import { matches } from "./search";

export const SUPABASE_URL = "https://nrtvvddlnreqskzqksss.supabase.co";
// The anon key is public by design; row-level security protects the data.
export const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ydHZ2ZGRsbnJlcXNrenFrc3NzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2NDU5MzUsImV4cCI6MjExMTIyMTkzNX0.Z6MFpPUTTnoL_hRrHXL6rnyZqogyrz7YNLPTiwof9tA";

const CONNECT = "https://primegramx.co.ke/connect";
const SIGNIN_KEY = "aurora-chat-signin";
const OFFLINE = "That didn’t go through. Check your connection and try again.";

// With the 2026-12-10 "important features" database update, about, photo and read times come through
// privacy-aware computed columns. Before it, the plain columns are used.
const COLS_V3 = {
  profile: "id, username, display_name, about:ac_visible_about, avatar_url:ac_visible_avatar, is_verified, accent_color, last_seen, hide_last_seen",
  message: "id, conversation_id, sender_id, kind, body, media_path, media_meta, reply_to_id, created_at, edited_at, deleted_at, expires_at, reactions:ac_message_reactions(user_id, emoji)",
  readAt: "last_read_at:ac_seen_at",
};
const COLS_V2 = {
  profile: "id, username, display_name, about, avatar_url, is_verified, accent_color, last_seen, hide_last_seen",
  message: "id, conversation_id, sender_id, kind, body, media_path, media_meta, reply_to_id, created_at, edited_at, deleted_at, reactions:ac_message_reactions(user_id, emoji)",
  readAt: "last_read_at",
};
// With the 2026-12-10 "privacy views" update, people and chat members are read through ac_people and
// ac_members, which apply each person's privacy settings on the server. Before it, the tables are read directly.
const PLAIN_PROFILE = COLS_V2.profile;
export let PROFILE_COLS = PLAIN_PROFILE;
let MESSAGE_COLS = COLS_V3.message;
let READ_AT = "last_read_at";
/** Where people and chat members are read from. Writes and Realtime always use the tables. */
let PEOPLE = "ac_people";
let MEMBERS = "ac_members";
const useViews = () => {
  PEOPLE = "ac_people";
  MEMBERS = "ac_members";
  PROFILE_COLS = PLAIN_PROFILE;
  MESSAGE_COLS = COLS_V3.message;
  READ_AT = "last_read_at";
};
const useTables = (v3: boolean) => {
  PEOPLE = "ac_profiles";
  MEMBERS = "ac_conversation_members";
  const cols = v3 ? COLS_V3 : COLS_V2;
  PROFILE_COLS = cols.profile;
  MESSAGE_COLS = cols.message;
  READ_AT = cols.readAt;
};

type Row = Record<string, unknown>;
const asMessage = (r: Row): Message => ({ ...(r as unknown as Message), media_meta: (r.media_meta as Message["media_meta"]) ?? {}, reactions: (r.reactions as Reaction[]) ?? [] });

interface PrimegramPerson {
  id: string;
  username?: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
  is_verified?: boolean;
  mutual?: boolean;
}

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

/** Inside the Android app (version 1.5 and up), Google sign-in runs in the phone's browser and returns here. */
export const IN_APP_GOOGLE = /AetherAndroid\//.test(navigator.userAgent);
// Supabase only sends people back to addresses under auroraprime.co.ke/ai/ (anything else lands on Primegram), so both
// returns go through /ai/nuron-auth/: the website's on to /chat/, the app's on to ke.co.primegramx.aether://google.
const AUTH_PAGE = "https://auroraprime.co.ke/ai/nuron-auth/";
const GOOGLE_RETURN = `${AUTH_PAGE}?app=1`;
const GOOGLE_KEY = "aurora-chat-google";

const isMissing = (e: { code?: string }) => e.code === "42P01" || e.code === "PGRST205";

export interface BadgeInfo {
  price_kes: number;
  days: number;
  expires_at: string | null;
  blocker?: string | null;
  url?: string;
  granted?: boolean;
}

export class Backend {
  sb: SupabaseClient;
  me: Profile | null = null;
  notice: string | null = null;
  private urlCache = new Map<string, { url: string; exp: number }>();
  private ice: RTCIceServer[] | null = null;
  // ---------- end-to-end encryption state ----------
  private keys: Keys | null = null;
  /** Direct chat id -> the other person's id. */
  private directPeer = new Map<string, string>();
  private peerKeys = new Map<string, PubKey | null>();

  constructor(private url: string, private key: string) {
    this.sb = createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: "aurora-chat-auth" },
    });
  }

  get uid(): string {
    if (!this.me) throw Error(t("Not signed in"));
    return this.me.id;
  }

  // ---------- account ----------
  async loadMe(): Promise<Profile> {
    const { data, error } = await this.sb.rpc("ac_ensure_profile");
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw Error(t("Could not load your Primegram profile"));
    const { phone_hash: _p, created_at: _c, ...me } = row as Row;
    this.me = me as unknown as Profile;
    const views = await this.sb.from("ac_people").select(`${PLAIN_PROFILE}, privacy`).eq("id", this.me.id).maybeSingle();
    if (views.error) {
      const probe = await this.sb.from("ac_profiles").select(`${COLS_V3.profile}, privacy`).eq("id", this.me.id).maybeSingle();
      this.v3 = !probe.error;
      useTables(this.v3);
    } else {
      useViews();
      this.v3 = true;
      if (views.data) this.me = { ...this.me, ...(views.data as unknown as Profile) };
    }
    if (this.v3) void this.sb.rpc("ac_purge_expired");
    await this.sb.realtime.setAuth();
    void this.sb.rpc("ac_mark_all_delivered");
    await this.setupKeys();
    cache.saveMe(this.me);
    return this.me;
  }

  /** True when the app started without a connection, from the copy kept on this device. */
  startedOffline = false;

  async getSession(): Promise<Profile | null> {
    if (location.hash.startsWith("#signin&")) await this.finishConnect();
    if (location.hash.startsWith("#google&")) await this.finishGoogle();
    const back = new URLSearchParams(location.hash.slice(1));
    const { data } = await this.sb.auth.getSession();
    if (back.has("error") || back.has("error_description")) {
      // Coming back from Google without a sign-in (cancelled, or the account was refused).
      history.replaceState(null, "", location.pathname + location.search);
      this.notice = /denied|cancel/i.test(back.get("error") ?? "") ? t("Sign-in cancelled.") : (back.get("error_description") ?? t("Google sign-in didn’t finish. Try again."));
    }
    if (!data.session) return null;
    try {
      return await this.loadMe();
    } catch (e) {
      const saved = cache.me();
      if (!saved || saved.id !== data.session.user.id || !isOffline(e)) return null;
      this.me = saved;
      this.startedOffline = true;
      return saved;
    }
  }

  takeNotice(): string | null {
    const n = this.notice;
    this.notice = null;
    return n;
  }

  /** Sends the person to Primegram to approve the sign-in (PKCE: only this browser holds the verifier). */
  async connectPrimegram(): Promise<null> {
    const random = (n: number) => b64url(crypto.getRandomValues(new Uint8Array(n)));
    const verifier = random(32);
    const state = random(16);
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    localStorage.setItem(SIGNIN_KEY, JSON.stringify({ verifier, state, at: Date.now() }));
    if (!localStorage.getItem(SIGNIN_KEY)) throw Error(t("This browser isn’t keeping data, so it can’t sign you in."));
    location.assign(
      `${CONNECT}?` +
        new URLSearchParams({
          app: "aurora-chat",
          channel: /AuroraChatAndroid/.test(navigator.userAgent) ? "android" : "web",
          state,
          challenge,
        }),
    );
    return null;
  }

  /** Google sign-in on the Primegram account (the same Supabase project Primegram uses). Leaves the page; Supabase brings the person back to /chat/ signed in. */
  async googleSignIn(): Promise<void> {
    if (IN_APP_GOOGLE) {
      // Google refuses WebViews, so the app opens this in the phone's browser. Supabase then sends the browser to
      // GOOGLE_RETURN with a one-time code; /ai/nuron-auth/ passes it to the app, which hands it back here (#google&code=...) for finishGoogle().
      const { data, error } = await this.googleClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: GOOGLE_RETURN, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } },
      });
      if (error || !data?.url) throw Error(error && isOffline(error) ? t(OFFLINE) : (error?.message ?? t("Google sign-in didn’t finish. Try again.")));
      location.href = data.url;
      return;
    }
    const { error } = await this.sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: AUTH_PAGE, queryParams: { prompt: "select_account" } },
    });
    if (error) throw Error(isOffline(error) ? t(OFFLINE) : error.message);
  }

  /** A PKCE client just for the app's Google sign-in: its code verifier stays in this WebView, so the code that comes
   *  back through the app link is useless to anyone else. Its own storage key keeps it apart from the main session. */
  private googleClient(): SupabaseClient {
    return createClient(this.url, this.key, {
      auth: { flowType: "pkce", storageKey: GOOGLE_KEY, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }

  private async finishGoogle(): Promise<void> {
    const answer = new URLSearchParams(location.hash.slice(8));
    history.replaceState(null, "", location.pathname);
    const code = answer.get("code");
    try {
      if (!code) {
        this.notice = /denied|cancel/i.test(answer.get("error") ?? "") ? t("Sign-in cancelled.") : (answer.get("error_description") ?? t("Google sign-in didn’t finish. Try again."));
        return;
      }
      const { data, error } = await this.googleClient().auth.exchangeCodeForSession(code);
      if (error || !data.session) {
        this.notice = error && isOffline(error) ? t(OFFLINE) : t("Google sign-in didn’t finish. Try again.");
        return;
      }
      const { error: e2 } = await this.sb.auth.setSession({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
      if (e2) this.notice = e2.message;
    } finally {
      // the helper's copy of the session and its verifier are no longer needed
      Object.keys(localStorage).filter((k) => k.startsWith(GOOGLE_KEY)).forEach((k) => localStorage.removeItem(k));
    }
  }

  private async finishConnect(): Promise<boolean> {
    const answer = new URLSearchParams(location.hash.slice(8));
    history.replaceState(null, "", location.pathname + location.search);
    let pending: { verifier: string; state: string; at: number } | null = null;
    try {
      pending = JSON.parse(localStorage.getItem(SIGNIN_KEY) ?? "null");
    } catch { /* unreadable */ }
    localStorage.removeItem(SIGNIN_KEY);
    if (!pending || answer.get("state") !== pending.state || Date.now() - pending.at > 12e5) {
      this.notice = t("That sign-in didn’t start here, or took too long. Try again.");
      return false;
    }
    if (answer.get("error")) {
      this.notice = t("Sign-in cancelled.");
      return false;
    }
    try {
      const res = await fetch(`${this.url}/functions/v1/chat-connect-session`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: this.key },
        body: JSON.stringify({ code: answer.get("code"), verifier: pending.verifier }),
      });
      const got = await res.json().catch(() => ({}));
      if (!res.ok || !got.access_token) {
        this.notice = got.error || t("That sign-in didn’t finish. Try again.");
        return false;
      }
      const { error } = await this.sb.auth.setSession({ access_token: got.access_token, refresh_token: got.refresh_token });
      if (error) {
        this.notice = error.message;
        return false;
      }
      return true;
    } catch {
      this.notice = t(OFFLINE);
      return false;
    }
  }

  /** Email and password sign-in or sign-up with the Primegram account. Returns null when the email needs confirming. */
  async primegramAuth(mode: "signin" | "signup", email: string, password: string, name?: string): Promise<Profile | null> {
    const e = email.trim().toLowerCase();
    if (mode === "signin") {
      const { data, error } = await this.sb.auth.signInWithPassword({ email: e, password });
      if (error || !data.user) {
        throw Error(/invalid login/i.test(error?.message ?? "") ? t("Wrong email or password.") : (error?.message ?? t("Sign-in failed")));
      }
      return this.loadMe();
    }
    const n = (name ?? "").trim();
    const { data, error } = await this.sb.auth.signUp({
      email: e,
      password,
      options: {
        data: {
          display_name: n || undefined,
          username: n.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20) || undefined,
        },
      },
    });
    if (error) throw Error(error.message);
    return !data.session || !data.user ? null : this.loadMe();
  }

  // ---------- phone check over WhatsApp (free: the person messages us, no SMS is sent) ----------
  private wa: { id: string; nonce: string } | null = null;

  /** The phone number verified on this Primegram account, if any. */
  async phoneStatus(): Promise<string | null> {
    const { data } = await this.sb.from("user_verifications").select("phone_e164, phone_verified_at").eq("user_id", this.uid).maybeSingle();
    return data?.phone_verified_at && data.phone_e164 ? (data.phone_e164 as string) : null;
  }

  private async waLink(body: Record<string, unknown>): Promise<Record<string, unknown>> {
    const { data, error } = await this.sb.functions.invoke("wa-link", { body });
    if (error) {
      const ctx = (error as { context?: Response }).context;
      const out = ctx && typeof ctx.json === "function" ? await ctx.json().catch(() => ({})) : {};
      throw Error(out?.error ? t(out.error as string) : isOffline(error) ? t(OFFLINE) : t("Something went wrong. Try again."));
    }
    return (data ?? {}) as Record<string, unknown>;
  }

  /** Starts a check for +<country><number>. Returns the code and the WhatsApp link that sends it. */
  async waStart(e164: string): Promise<{ code: string; link: string }> {
    const nonce = b64url(crypto.getRandomValues(new Uint8Array(24)));
    const out = await this.waLink({ action: "start", phone: e164, nonce });
    this.wa = { id: String(out.id), nonce };
    return { code: String(out.code), link: String(out.link) };
  }

  /** pending | verified | expired | used. Once WhatsApp has the message, this saves the number to the account. */
  async waCheck(): Promise<{ status: string; phone?: string }> {
    if (!this.wa) return { status: "expired" };
    const { status } = (await this.waLink({ action: "check", ...this.wa })) as { status: string };
    if (status !== "verified") return { status };
    const done = await this.waLink({ action: "complete", ...this.wa });
    this.wa = null;
    return { status: "verified", phone: String(done.phone ?? "") };
  }

  async updateProfile(patch: Partial<Profile>): Promise<Profile> {
    const cols = this.v3 ? `${PROFILE_COLS}, privacy` : PROFILE_COLS;
    // Write to the table, read back through the privacy view (the table's private columns may be unreadable).
    const { error: writeError } = await this.sb.from("ac_profiles").update(patch).eq("id", this.uid);
    if (writeError) throw friendly(writeError);
    const { data, error } = await this.sb.from(PEOPLE).select(cols).eq("id", this.uid).single();
    if (error) throw friendly(error);
    this.me = data as unknown as Profile;
    return this.me;
  }

  async signOut(): Promise<void> {
    // This phone stops getting the account's notifications.
    const token = localStorage.getItem("nuron-push-token");
    if (token) {
      await this.deleteNativePush(token).catch(() => undefined);
      localStorage.removeItem("nuron-push-token");
    }
    await this.sb.auth.signOut();
    this.me = null;
    cache.clear();
  }

  // ---------- chats ----------
  /** False until the 2026-12-10 database update (archive, invite links, delete for me) is applied. */
  private v2 = true;
  /** False until the 2026-12-26 update (message requests) is applied. */
  private requests = true;
  /** False until the "important features" update (stars, pins, disappearing, view once, privacy). */
  v3 = true;

  async listConversations(): Promise<Conversation[]> {
    const pick = (v2: boolean) =>
      this.sb
        .from("ac_conversations")
        .select(
          `id, is_group, title, avatar_url, accent_color, wallpaper, last_message_at${this.v3 ? ", disappear_after" : ""}${this.requests ? ", pending_for, request_sent, declined" : ""},
           members:${MEMBERS}(user_id, role, ${READ_AT}, last_delivered_at, pinned, muted${v2 ? ", archived" : ""}, profile:${PEOPLE}(${PROFILE_COLS}))`,
        )
        .order("last_message_at", { ascending: false });
    let { data, error } = await pick(this.v2);
    if (error && this.requests && error.code === "42703") {
      this.requests = false;
      ({ data, error } = await pick(this.v2));
    }
    if (error && this.v2 && error.code === "42703") {
      this.v2 = false;
      ({ data, error } = await pick(false));
    }
    if (error) throw error;
    const convs = (data ?? []) as unknown as Conversation[];
    return Promise.all(
      convs.map(async (c) => {
        const mine = c.members.find((m) => m.user_id === this.uid);
        const [{ data: last }, { count }] = await Promise.all([
          this.sb.from("ac_messages").select(MESSAGE_COLS).eq("conversation_id", c.id)
            .order("created_at", { ascending: false }).limit(1).maybeSingle(),
          this.sb.from("ac_messages").select("id", { count: "exact", head: true }).eq("conversation_id", c.id)
            .neq("sender_id", this.uid).gt("created_at", mine?.last_read_at ?? "epoch"),
        ]);
        if (c.pending_for === this.uid) this.waiting.add(c.id);
        else this.waiting.delete(c.id);
        if (!c.is_group) {
          const other = c.members.find((m) => m.user_id !== this.uid);
          if (other) this.directPeer.set(c.id, other.user_id);
        }
        return { ...c, last: last ? await this.reveal(asMessage(last as unknown as Row)) : null, unread: count ?? 0 };
      }),
    );
  }

  /** Calls cb when chats change; onIncoming gets each new message someone else sent. */
  onInboxChange(cb: () => void, onIncoming?: (m: { conversation_id: string; sender_id: string | null; kind: string }) => void): () => void {
    let t = 0;
    const later = () => {
      clearTimeout(t);
      t = window.setTimeout(cb, 250);
    };
    const ch = this.sb
      .channel(`inbox:${uuid()}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ac_messages" }, (p) => {
        const m = p.new as { conversation_id: string; sender_id: string | null; kind: string };
        if (onIncoming && m.sender_id && m.sender_id !== this.me?.id && m.kind !== "system") onIncoming(m);
        later();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "ac_conversation_members", filter: `user_id=eq.${this.uid}` }, later)
      .subscribe();
    return () => {
      void this.sb.removeChannel(ch);
    };
  }

  async listMessages(conv: string): Promise<Message[]> {
    const { data, error } = await this.sb.from("ac_messages").select(MESSAGE_COLS).eq("conversation_id", conv)
      .order("created_at", { ascending: false }).limit(200);
    if (error) throw error;
    void this.sb.rpc("ac_mark_conversation", { conv, read: false });
    const ids = ((data ?? []) as unknown as Row[]).map((r) => String(r.id));
    const onceIds = ((data ?? []) as unknown as Row[]).filter((r) => (r.media_meta as Row | null)?.view_once === true).map((r) => String(r.id));
    const pollIds = ((data ?? []) as unknown as Row[]).filter((r) => !!(r.media_meta as Row | null)?.poll).map((r) => String(r.id));
    const [hidden, starred, opened, votes] = await Promise.all([
      this.hiddenIds(ids), this.idsIn("ac_message_stars", ids), this.idsIn("ac_view_once_opened", onceIds), this.pollVotes(pollIds),
    ]);
    const list = ((data ?? []) as unknown as Row[]).reverse().map(asMessage).filter((m) => !hidden.has(m.id))
      .map((m) => ({ ...m, starred: starred.has(m.id), opened: opened.has(m.id), votes: votes.get(m.id) }));
    return Promise.all(list.map((m) => this.reveal(m)));
  }

  /** Which of these messages have a row in a per-person table (stars, view-once opens). */
  private async idsIn(table: "ac_message_stars" | "ac_view_once_opened", ids: string[]): Promise<Set<string>> {
    if (!this.v3 || !ids.length) return new Set();
    const { data, error } = await this.sb.from(table).select("message_id").in("message_id", ids);
    if (error) return new Set();
    return new Set(((data ?? []) as { message_id: string }[]).map((r) => r.message_id));
  }

  // ---------- polls ----------
  async pollVotes(ids: string[]): Promise<Map<string, { user_id: string; option: number }[]>> {
    const out = new Map<string, { user_id: string; option: number }[]>();
    if (!ids.length) return out;
    const { data, error } = await this.sb.from("ac_poll_votes").select("message_id, user_id, option").in("message_id", ids);
    if (error) return out;
    for (const r of (data ?? []) as { message_id: string; user_id: string; option: number }[]) {
      out.set(r.message_id, [...(out.get(r.message_id) ?? []), { user_id: r.user_id, option: r.option }]);
    }
    return out;
  }

  /** Votes for an option, or takes the vote back. Single-choice polls move your vote. */
  async vote(m: Message, option: number, on: boolean): Promise<void> {
    const t = this.sb.from("ac_poll_votes");
    if (!on) {
      const { error } = await t.delete().eq("message_id", m.id).eq("user_id", this.uid).eq("option", option);
      if (error) throw friendly(error);
      return;
    }
    if (!m.media_meta.poll?.multi) await t.delete().eq("message_id", m.id).eq("user_id", this.uid);
    const { error } = await this.sb.from("ac_poll_votes").insert({ message_id: m.id, user_id: this.uid, option });
    if (error && error.code !== "23505") throw friendly(error);
  }

  // ---------- starred and pinned messages ----------
  async star(m: Message, on: boolean): Promise<void> {
    const q = on
      ? this.sb.from("ac_message_stars").insert({ user_id: this.uid, message_id: m.id })
      : this.sb.from("ac_message_stars").delete().eq("user_id", this.uid).eq("message_id", m.id);
    const { error } = await q;
    if (error && error.code !== "23505") throw friendly(error);
  }

  /** Your starred messages, newest star first, from every chat. */
  async listStarred(): Promise<Message[]> {
    const { data, error } = await this.sb.from("ac_message_stars").select(`starred_at, message:ac_messages(${MESSAGE_COLS})`)
      .eq("user_id", this.uid).order("starred_at", { ascending: false }).limit(200);
    if (error) throw friendly(error);
    const rows = ((data ?? []) as unknown as { message: Row | null }[]).filter((r) => r.message && !r.message.deleted_at);
    return Promise.all(rows.map((r) => this.reveal({ ...asMessage(r.message!), starred: true })));
  }

  /** Pinned message ids in this chat, newest first. */
  async listPins(conv: string): Promise<string[]> {
    if (!this.v3) return [];
    const { data, error } = await this.sb.from("ac_pinned_messages").select("message_id").eq("conversation_id", conv).order("pinned_at", { ascending: false });
    if (error) return [];
    return ((data ?? []) as { message_id: string }[]).map((r) => r.message_id);
  }

  async pin(m: Message, on: boolean): Promise<void> {
    const { error } = await this.sb.rpc("ac_pin_message", { msg: m.id, pin: on });
    if (error) throw friendly(error);
  }

  // ---------- disappearing messages and view once ----------
  async setDisappearing(conv: string, seconds: number | null): Promise<void> {
    const { error } = await this.sb.rpc("ac_set_disappearing", { conv, seconds });
    if (error) throw friendly(error);
  }

  /** Records that you opened a view-once photo or video and returns a short-lived link to it. */
  async openViewOnce(m: Message): Promise<string> {
    if (!m.media_path) throw new Error(t("This photo is no longer available."));
    if (m.sender_id !== this.uid) {
      const { error } = await this.sb.from("ac_view_once_opened").insert({ message_id: m.id, user_id: this.uid });
      if (error && error.code !== "23505") throw friendly(error);
    }
    const { data, error } = await this.sb.storage.from("ac-chat-media").createSignedUrl(m.media_path, 60);
    if (error || !data) throw new Error(t("Already opened."));
    return data.signedUrl;
  }

  /** Messages you deleted just for yourself. */
  private async hiddenIds(ids: string[]): Promise<Set<string>> {
    if (!this.v2 || !ids.length) return new Set();
    const { data, error } = await this.sb.from("ac_message_hidden").select("message_id").in("message_id", ids);
    if (error) return new Set();
    return new Set(((data ?? []) as { message_id: string }[]).map((r) => r.message_id));
  }

  async deleteForMe(id: string): Promise<void> {
    const { error } = await this.sb.from("ac_message_hidden").insert({ user_id: this.uid, message_id: id });
    if (error && error.code !== "23505") throw friendly(error);
  }

  /** A link preview for the first URL in the text, or null. Needs the ac-link-preview function. */
  async linkPreview(text: string): Promise<LinkPreview | null> {
    const url = firstUrl(text);
    if (!url) return null;
    if (this.previews.has(url)) return this.previews.get(url)!;
    let out: LinkPreview | null = null;
    try {
      const { data, error } = await withTimeout(this.sb.functions.invoke("ac-link-preview", { body: { url } }), 4000);
      if (!error && data && typeof data.title === "string") {
        out = { url, title: clip(data.title, 120), description: clip(data.description, 200), site: clip(data.site, 60) };
        if (typeof data.image === "string") out.image = (await shrinkImage(data.image)) ?? undefined;
      }
    } catch { /* no preview */ }
    this.previews.set(url, out);
    return out;
  }
  private previews = new Map<string, LinkPreview | null>();

  async sendMessage(conv: string, input: SendInput): Promise<Message> {
    let path: string | null = null;
    if (input.file) {
      const ext = (input.meta?.name?.split(".").pop() ?? input.file.type.split("/")[1] ?? "bin").replace(/[^a-z0-9]/gi, "").slice(0, 8);
      path = `${conv}/${uuid()}.${ext}`;
      const { error } = await this.sb.storage.from("ac-chat-media").upload(path, input.file, { contentType: input.file.type, upsert: false });
      if (error) throw error;
    }
    const sealed = await this.seal(conv, input.body ?? null);
    // Link preview made here, so it matches the text. In encrypted chats the preview, poll options,
    // location and contact card are sealed together and only markers stay readable.
    const { link: _l, extra_e2e: _x, e2e: _e, ...rest }: MediaMeta = input.meta ?? {};
    const meta: MediaMeta = rest;
    const special = !!(meta.poll || meta.location || meta.contact);
    const link = input.kind === "text" && input.body && !special && this.v3 ? await this.linkPreview(input.body) : null;
    if (sealed) {
      const extra = { link: link ?? undefined, poll: meta.poll, location: meta.location, contact: meta.contact };
      if (link || special) meta.extra_e2e = (await this.seal(conv, JSON.stringify(extra))) ?? undefined;
      if (meta.poll) meta.poll = { sealed: true, multi: meta.poll.multi };
      if (meta.location) meta.location = { sealed: true };
      if (meta.contact) meta.contact = { sealed: true };
    } else if (link) meta.link = link;
    const { data, error } = await this.sb
      .from("ac_messages")
      .insert({
        conversation_id: conv,
        sender_id: this.uid,
        kind: input.kind,
        body: sealed ? null : (input.body ?? null),
        media_path: path,
        media_meta: sealed ? { ...meta, e2e: sealed } : meta,
        reply_to_id: input.reply_to_id ?? null,
      })
      .select(MESSAGE_COLS)
      .single();
    if (error) throw error;
    return this.reveal(asMessage(data as unknown as Row));
  }

  async deleteMessage(id: string): Promise<void> {
    await this.sb.from("ac_messages").update({ deleted_at: new Date().toISOString(), body: null, media_path: null }).eq("id", id);
  }

  /** Changes the text of your own message. The database stamps edited_at. */
  async editMessage(m: Message, body: string): Promise<void> {
    const sealed = m.media_meta.e2e ? await this.seal(m.conversation_id, body) : null;
    if (m.media_meta.e2e && !sealed) throw new Error(t("Can't edit: this chat's encryption key isn't available on this device."));
    // The old link preview no longer matches the new text.
    const { link: _l, extra_e2e: _x, ...meta } = m.media_meta;
    const patch = sealed ? { body: null, media_meta: { ...meta, e2e: sealed } } : { body, media_meta: meta };
    const { error } = await this.sb.from("ac_messages").update(patch).eq("id", m.id);
    if (error) throw error;
  }

  /** Sends a copy of a message to another chat. Media is downloaded and uploaded again, because files live in each chat's own folder. */
  async forward(m: Message, conv: string): Promise<void> {
    let file: Blob | undefined;
    if (m.media_path) {
      const url = await this.mediaUrl("chat-media", m.media_path);
      file = await (await fetch(url)).blob();
    }
    const { e2e: _sealed, extra_e2e: _x, ...meta } = m.media_meta;
    if (m.unreadable) throw new Error(t("This message can't be read on this device."));
    if (meta.poll) throw new Error(t("Polls can't be forwarded."));
    await this.sendMessage(conv, { kind: m.kind, body: m.body, file, meta: { ...meta, forwarded: true } });
  }

  // ---------- your own settings for a chat ----------
  async setChatFlags(conv: string, flags: { pinned?: boolean; muted?: boolean; archived?: boolean }): Promise<void> {
    const { error } = await this.sb.from("ac_conversation_members").update(flags).eq("conversation_id", conv).eq("user_id", this.uid);
    if (error) throw friendly(error);
  }

  // ---------- groups ----------
  async renameGroup(conv: string, title: string): Promise<void> {
    const { error } = await this.sb.from("ac_conversations").update({ title: title.slice(0, 80) }).eq("id", conv);
    if (error) throw error;
  }

  /** Admins only. The server function also brings in people who never opened Aurora Chat. */
  async addMembers(conv: string, ids: string[]): Promise<{ added: string[]; missing: string[] }> {
    const { data, error } = await this.sb.rpc("ac_add_members", { conv, member_ids: ids });
    if (!error) return { added: ids.slice(0, Number(data ?? 0)), missing: [] };
    if (error.code !== "PGRST202") throw error;
    // Older database: add rows directly; people without a chat profile can't be added.
    const added: string[] = [];
    const missing: string[] = [];
    for (const id of ids) {
      const { error } = await this.sb.from("ac_conversation_members").insert({ conversation_id: conv, user_id: id });
      if (!error || error.code === "23505") added.push(id);
      else if (error.code === "23503") missing.push(id);
      else throw error;
    }
    return { added, missing };
  }

  /** People whose privacy settings stop you adding them to groups. */
  async cannotAdd(ids: string[]): Promise<string[]> {
    if (!this.v3 || !ids.length) return [];
    const { data, error } = await this.sb.rpc("ac_cannot_add", { ids });
    return error ? [] : ((data ?? []) as string[]);
  }

  async setRole(conv: string, userId: string, role: "admin" | "member"): Promise<void> {
    const { error } = await this.sb.rpc("ac_set_role", { conv, target: userId, new_role: role });
    if (error) throw friendly(error);
  }

  async inviteCode(conv: string, reset = false): Promise<string> {
    const { data, error } = await this.sb.rpc("ac_invite_code", { conv, reset });
    if (error) throw friendly(error);
    return data as string;
  }

  inviteLink(code: string): string {
    return `${location.origin}/chat/?join=${encodeURIComponent(code)}`;
  }

  async invitePreview(code: string): Promise<InvitePreview | null> {
    const { data, error } = await this.sb.rpc("ac_invite_preview", { code });
    if (error) throw friendly(error);
    return ((data ?? []) as InvitePreview[])[0] ?? null;
  }

  async joinByInvite(code: string): Promise<string> {
    const { data, error } = await this.sb.rpc("ac_join_by_invite", { code });
    if (error) throw friendly(error);
    return data as string;
  }

  async removeMember(conv: string, userId: string): Promise<void> {
    const { error } = await this.sb.from("ac_conversation_members").delete().eq("conversation_id", conv).eq("user_id", userId);
    if (error) throw error;
  }

  async leaveGroup(conv: string): Promise<void> {
    await this.removeMember(conv, this.uid);
  }

  // ---------- end-to-end encryption ----------
  /** Loads or makes this device's key, and publishes its public half if the server has a different one. */
  private async setupKeys(): Promise<void> {
    if (!e2eSupported() || !this.me) return;
    try {
      this.keys = await Keys.load(this.me.id);
      const { data, error } = await this.sb.from(PEOPLE).select("e2e_key").eq("id", this.me.id).maybeSingle();
      if (error) return; // server not updated yet: stay unencrypted
      const have = (data as { e2e_key: PubKey | null } | null)?.e2e_key;
      if (!have || have.x !== this.keys.pub.x || have.y !== this.keys.pub.y) {
        await this.sb.from("ac_profiles").update({ e2e_key: this.keys.pub }).eq("id", this.me.id);
      }
    } catch (e) {
      console.warn("e2e setup", e);
      this.keys = null;
    }
  }

  private async peerKey(userId: string, fresh = false): Promise<PubKey | null> {
    if (!fresh && this.peerKeys.has(userId)) return this.peerKeys.get(userId)!;
    const { data, error } = await this.sb.from(PEOPLE).select("e2e_key").eq("id", userId).maybeSingle();
    const k = error ? null : ((data as { e2e_key: PubKey | null } | null)?.e2e_key ?? null);
    this.peerKeys.set(userId, k);
    return k;
  }

  /** True when this 1:1 chat is end-to-end encrypted on this device. */
  async encryptedChat(conv: string): Promise<boolean> {
    const peer = this.directPeer.get(conv);
    return !!(this.keys && peer && (await this.peerKey(peer)));
  }

  /** The security code to compare with the other person, or null if the chat isn't encrypted. */
  async safetyCode(conv: string): Promise<string | null> {
    const peer = this.directPeer.get(conv);
    const k = peer ? await this.peerKey(peer, true) : null;
    if (!this.keys || !k) return null;
    const { securityCode } = await import("./e2e");
    return securityCode(this.keys.pub, k);
  }

  private async seal(conv: string, text: string | null) {
    if (!text || !this.keys) return null;
    const peer = this.directPeer.get(conv);
    if (!peer) return null;
    const k = await this.peerKey(peer, true);
    return k ? this.keys.seal(text, k) : null;
  }

  private async reveal(m: Message): Promise<Message> {
    const sealed = m.media_meta?.e2e;
    const sealedExtra = m.media_meta?.extra_e2e;
    if ((!sealed && !sealedExtra) || m.deleted_at) return m;
    let out = m;
    if (sealed) {
      const text = this.keys ? await this.keys.open(sealed) : null;
      out = text === null ? { ...m, body: null, encrypted: true, unreadable: true } : { ...m, body: text, encrypted: true };
    }
    const extra = sealedExtra && this.keys ? await this.keys.open(sealedExtra) : null;
    if (extra) {
      try {
        const x = JSON.parse(extra) as Pick<MediaMeta, "link" | "poll" | "location" | "contact">;
        const meta = { ...out.media_meta };
        if (x.link) meta.link = x.link;
        if (x.poll) meta.poll = x.poll;
        if (x.location) meta.location = x.location;
        if (x.contact) meta.contact = x.contact;
        out = { ...out, media_meta: meta };
      } catch { /* not ours */ }
    }
    return out;
  }

  // ---------- push ----------
  async savePushSubscription(endpoint: string, p256dh: string, auth: string): Promise<void> {
    const { error } = await this.sb.from("push_subscriptions").upsert({ user_id: this.uid, endpoint, p256dh, auth }, { onConflict: "endpoint" });
    if (error) throw error;
  }

  /** The Android app's push token, kept apart from Primegram's so each app gets only its own alerts. */
  async saveNativePush(token: string): Promise<void> {
    const { error } = await this.sb.rpc("nuron_register_push", { _token: token });
    if (error) throw error;
  }

  async deleteNativePush(token: string): Promise<void> {
    const { error } = await this.sb.from("nuron_push_tokens").delete().eq("token", token);
    if (error) throw error;
  }

  async deletePushSubscription(endpoint: string): Promise<void> {
    await this.sb.from("push_subscriptions").delete().eq("endpoint", endpoint);
  }

  // ---------- safety ----------
  /** The people you have blocked (shared with Primegram). */
  async blockedIds(): Promise<Set<string>> {
    const { data } = await this.sb.from("user_blocks").select("blocked_id").eq("blocker_id", this.uid);
    return new Set(((data ?? []) as { blocked_id: string }[]).map((r) => r.blocked_id));
  }

  async profiles(ids: string[]): Promise<Profile[]> {
    if (!ids.length) return [];
    const { data } = await this.sb.from(PEOPLE).select(PROFILE_COLS).in("id", ids);
    return (data ?? []) as unknown as Profile[];
  }

  async block(userId: string): Promise<void> {
    const { error } = await this.sb.from("user_blocks").upsert({ blocker_id: this.uid, blocked_id: userId }, { ignoreDuplicates: true });
    if (error) throw error;
  }

  async unblock(userId: string): Promise<void> {
    const { error } = await this.sb.from("user_blocks").delete().eq("blocker_id", this.uid).eq("blocked_id", userId);
    if (error) throw error;
  }

  /** Files a report in Primegram's moderation queue. */
  async report(userId: string, reason: string, details?: string): Promise<void> {
    const { error } = await this.sb.from("reports").insert({
      reporter_id: this.uid,
      target_type: "user",
      target_id: userId,
      reason,
      details: `Aurora Chat${details ? `: ${details}` : ""}`.slice(0, 500),
    });
    if (error) throw error;
  }

  async react(m: Message, emoji: string | null): Promise<void> {
    if (emoji) await this.sb.from("ac_message_reactions").upsert({ message_id: m.id, user_id: this.uid, emoji });
    else await this.sb.from("ac_message_reactions").delete().eq("message_id", m.id).eq("user_id", this.uid);
  }

  /** Accept or decline a message request. */
  async answerRequest(conv: string, accept: boolean): Promise<void> {
    const { error } = await this.sb.rpc("nuron_answer_request", { conv, accept });
    if (error) throw friendly(error);
    this.waiting.delete(conv);
  }

  /** Chats whose request you haven't accepted: the sender doesn't get read receipts from them. */
  private waiting = new Set<string>();

  async markRead(conv: string): Promise<void> {
    if (this.waiting.has(conv)) return;
    await this.sb.rpc("ac_mark_conversation", { conv, read: true });
  }

  joinConversation(conv: string, h: ConvHandlers): { typing(on: boolean): void; leave(): void } {
    const reload = async (messageId: string) => {
      const { data } = await this.sb.from("ac_message_reactions").select("user_id, emoji").eq("message_id", messageId);
      h.onReactions(messageId, (data ?? []) as Reaction[]);
    };
    const rows = this.sb
      .channel(`rows:${conv}:${uuid()}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ac_messages", filter: `conversation_id=eq.${conv}` }, (p) => {
        void this.reveal(asMessage(p.new as Row)).then(h.onMessage);
        if ((p.new as Row).sender_id !== this.uid) void this.markRead(conv);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "ac_messages", filter: `conversation_id=eq.${conv}` }, (p) =>
        void this.reveal(asMessage(p.new as Row)).then(h.onMessageUpdate),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "ac_message_reactions" }, (p) => {
        const id = ((p.new as Row)?.message_id ?? (p.old as Row)?.message_id) as string | undefined;
        if (id) void reload(id);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "ac_pinned_messages", filter: `conversation_id=eq.${conv}` }, () => h.onPins?.())
      .on("postgres_changes", { event: "*", schema: "public", table: "ac_poll_votes" }, async (p) => {
        const id = ((p.new as Row)?.message_id ?? (p.old as Row)?.message_id) as string | undefined;
        if (!id || !h.onVotes) return;
        const votes = await this.pollVotes([id]);
        h.onVotes(id, votes.get(id) ?? []);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "ac_conversation_members", filter: `conversation_id=eq.${conv}` }, async () => {
        const { data } = await this.sb.from(MEMBERS)
          .select(`user_id, role, ${READ_AT}, last_delivered_at, profile:${PEOPLE}(${PROFILE_COLS})`).eq("conversation_id", conv);
        h.onReceipts((data ?? []) as unknown as Member[]);
      })
      .subscribe();
    const live = this.sb
      .channel(`ac-conv:${conv}`, { config: { private: true, broadcast: { self: false } } })
      .on("broadcast", { event: "typing" }, ({ payload }) => h.onTyping(payload.user_id, payload.typing))
      .subscribe();
    return {
      typing: (on) => {
        void live.send({ type: "broadcast", event: "typing", payload: { user_id: this.uid, typing: on } });
      },
      leave: () => {
        void this.sb.removeChannel(rows);
        void this.sb.removeChannel(live);
      },
    };
  }

  onPresence(cb: (online: Set<string>) => void): () => void {
    const ch = this.sb.channel("ac-presence", { config: { private: true, presence: { key: this.uid } } });
    ch.on("presence", { event: "sync" }, () => cb(new Set(Object.keys(ch.presenceState())))).subscribe((s) => {
      if (s === "SUBSCRIBED") void ch.track({ at: Date.now() });
    });
    const beat = window.setInterval(
      () => void this.sb.from("ac_profiles").update({ last_seen: new Date().toISOString() }).eq("id", this.uid),
      6e4,
    );
    return () => {
      clearInterval(beat);
      void this.sb.removeChannel(ch);
    };
  }

  async searchMessages(q: string): Promise<Message[]> {
    const query = q.trim().split(/\s+/).map((w) => `${w.replace(/[^\p{L}\p{N}]/gu, "")}:*`).filter((w) => w.length > 2).join(" & ");
    if (!query) return [];
    const [{ data }, sealed] = await Promise.all([
      this.sb.from("ac_messages").select(MESSAGE_COLS).textSearch("search", query).order("created_at", { ascending: false }).limit(50),
      this.encryptedHistory(),
    ]);
    const found = new Map(((data ?? []) as unknown as Row[]).map((r) => [String(r.id), asMessage(r)]));
    for (const m of sealed) if (m.body && matches(m.body, q)) found.set(m.id, m);
    const hidden = await this.hiddenIds([...found.keys()]);
    const now = Date.now();
    return [...found.values()]
      .filter((m) => !m.deleted_at && !hidden.has(m.id) && !(m.expires_at && Date.parse(m.expires_at) <= now))
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, 50);
  }

  private sealedCache?: { uid: string; at: number; list: Promise<Message[]> };

  /** Your newest encrypted messages, opened on this device so they can be searched. Kept for 30 seconds while you type. */
  private encryptedHistory(): Promise<Message[]> {
    const c = this.sealedCache;
    if (c && c.uid === this.uid && Date.now() - c.at < 30e3) return c.list;
    const load = async () => {
      const out: Message[] = [];
      // The newest 2,000 only, a page at a time (the server returns at most 1,000 rows at once).
      for (let from = 0; from < 2000; from += 500) {
        const { data, error } = await this.sb.from("ac_messages").select(MESSAGE_COLS).not("media_meta->e2e", "is", null)
          .is("deleted_at", null).order("created_at", { ascending: false }).range(from, from + 499);
        if (error) throw error;
        out.push(...(await Promise.all(((data ?? []) as unknown as Row[]).map((r) => this.reveal(asMessage(r))))));
        if ((data?.length ?? 0) < 500) break;
      }
      return out;
    };
    // If this fails, plain messages are still searched, and the next keystroke tries again.
    const list = load().catch(() => { this.sealedCache = undefined; return [] as Message[]; });
    this.sealedCache = { uid: this.uid, at: Date.now(), list };
    return list;
  }

  // ---------- channels (only admins post) ----------
  /** Ids of your groups where only admins post, or null when the server doesn't support that yet. */
  async announceIds(): Promise<Set<string> | null> {
    const { data, error } = await this.sb.from("ac_conversations").select("id").eq("announce", true);
    return error ? null : new Set(((data ?? []) as { id: string }[]).map((r) => r.id));
  }

  async setAnnounce(conv: string, on: boolean): Promise<void> {
    const { error } = await this.sb.from("ac_conversations").update({ announce: on }).eq("id", conv);
    if (error) throw friendly(error);
  }

  // ---------- scheduled messages ----------
  async scheduleText(conv: string, body: string, at: Date): Promise<void> {
    // Sealed now, on this device, so the server never holds an encrypted chat's words.
    const sealed = await this.seal(conv, body);
    const { error } = await this.sb.from("ac_scheduled").insert({
      conversation_id: conv, body: sealed ? null : body, media_meta: sealed ? { e2e: sealed } : {}, send_at: at.toISOString(),
    });
    if (error) throw isMissing(error) ? new Error(t("This needs the latest Nuron server update. Try again later.")) : friendly(error);
  }

  async scheduled(conv: string): Promise<{ id: string; text: string; send_at: string }[]> {
    const { data, error } = await this.sb.from("ac_scheduled").select("id, body, media_meta, send_at").eq("conversation_id", conv).order("send_at");
    if (error) return [];
    return Promise.all(((data ?? []) as unknown as (Row & { id: string; send_at: string })[]).map(async (r) => {
      const m = await this.reveal(asMessage(r));
      return { id: r.id, send_at: r.send_at, text: m.body ?? t("Encrypted message") };
    }));
  }

  async cancelScheduled(id: string): Promise<void> {
    const { error } = await this.sb.from("ac_scheduled").delete().eq("id", id);
    if (error) throw friendly(error);
  }

  // ---------- extras ----------
  async translate(text: string): Promise<string> {
    const into = prefs().lang === "sw" ? "Kiswahili" : "English";
    return this.aurora([{ role: "user", content: `Translate this message into ${into}. Reply with the translation only.\n\n${text}` }], "tool");
  }

  /** The words in a voice note. */
  async transcribe(m: Message): Promise<string> {
    if (!m.media_path) return "";
    const audio = await (await fetch(await this.mediaUrl("chat-media", m.media_path))).blob();
    const { data, error } = await this.sb.functions.invoke("aurora-stt", { body: audio });
    if (error) throw new Error(t("Something went wrong. Try again."));
    return String((data as { text?: string })?.text ?? "");
  }

  async gifs(q: string): Promise<{ id: string; url: string; preview: string }[]> {
    const { data, error } = await this.sb.functions.invoke("gif-search", { body: { q } });
    if (error) throw new Error(t("Couldn't load GIFs"));
    return (data as { gifs?: { id: string; url: string; preview: string }[] })?.gifs ?? [];
  }

  /** Every chat's messages, opened on this device, for a backup file. */
  async backup(convs: Conversation[]): Promise<{ chat: string; messages: Message[] }[]> {
    const out: { chat: string; messages: Message[] }[] = [];
    for (const c of convs) {
      const all: Message[] = [];
      for (let from = 0; from < 20000; from += 500) {
        const { data, error } = await this.sb.from("ac_messages").select(MESSAGE_COLS).eq("conversation_id", c.id)
          .is("deleted_at", null).order("created_at").range(from, from + 499);
        if (error) throw error;
        const hidden = await this.hiddenIds((data ?? []).map((r) => String((r as unknown as Row).id)));
        all.push(...(await Promise.all(((data ?? []) as unknown as Row[]).map(asMessage).filter((m) => !hidden.has(m.id) && !m.media_meta.view_once).map((m) => this.reveal(m)))));
        if ((data?.length ?? 0) < 500) break;
      }
      out.push({ chat: c.title ?? c.members.find((m) => m.user_id !== this.uid)?.profile?.display_name ?? "Chat", messages: all });
    }
    return out;
  }

  // ---------- Nuron Verified ----------
  async badge(action: "info" | "start" | "check"): Promise<BadgeInfo> {
    const { data, error } = await this.sb.functions.invoke("nuron-badge", { body: { action } });
    if (error) {
      const res = (error as { context?: Response }).context;
      const out = res && typeof res.json === "function" ? await res.json().catch(() => ({})) : {};
      throw new Error(out?.error ? t(out.error as string) : t("Nuron Verified isn't switched on yet. Try again later."));
    }
    return data as BadgeInfo;
  }

  // ---------- two-step verification ----------
  async twoStepFactor(): Promise<string | null> {
    const { data, error } = await this.sb.auth.mfa.listFactors();
    if (error) throw error;
    return data.totp.find((f) => f.status === "verified")?.id ?? null;
  }

  /** True when this account has two-step verification and this sign-in hasn't passed it. */
  async needsTwoStep(): Promise<boolean> {
    const { data } = await this.sb.auth.mfa.getAuthenticatorAssuranceLevel();
    return !!data && data.nextLevel === "aal2" && data.currentLevel !== "aal2";
  }

  async enrollTwoStep(): Promise<{ factorId: string; qr: string; secret: string }> {
    // A half-finished setup blocks a new one, so clear it first.
    const { data: all } = await this.sb.auth.mfa.listFactors();
    for (const f of all?.all ?? []) if (f.status === "unverified") await this.sb.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await this.sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `Nuron ${Date.now()}` });
    if (error) throw error;
    return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
  }

  async verifyTwoStep(factorId: string, code: string): Promise<void> {
    const { error } = await this.sb.auth.mfa.challengeAndVerify({ factorId, code });
    if (error) throw new Error(t("That code didn't work. Try the newest one."));
  }

  async disableTwoStep(factorId: string): Promise<void> {
    const { error } = await this.sb.auth.mfa.unenroll({ factorId });
    if (error) throw error;
  }

  // ---------- people ----------
  async matchContacts(phones: string[]): Promise<Profile[]> {
    const hashes = await Promise.all([...new Set(phones)].map(sha256));
    const { data, error } = await this.sb.rpc("ac_match_contacts", { hashes });
    if (error) throw error;
    return (data ?? []) as Profile[];
  }

  static person(p: PrimegramPerson): Profile {
    return {
      id: p.id,
      username: p.username ?? null,
      display_name: p.display_name ?? p.username ?? t("Primegram user"),
      about: null,
      avatar_url: p.avatar_url ?? null,
      accent_color: "#d4a24c",
      last_seen: new Date(0).toISOString(),
      is_verified: !!p.is_verified,
      mutual: !!p.mutual,
    };
  }

  async findPeople(q: string): Promise<Profile[]> {
    if (q.trim().replace(/^@/, "").length < 2) return [];
    const { data, error } = await this.sb.rpc("ac_find_people", { q });
    if (error) throw error;
    return ((data ?? []) as PrimegramPerson[]).map(Backend.person);
  }

  async startDirect(other: string): Promise<string> {
    const { data, error } = await this.sb.rpc("ac_start_direct_chat", { other });
    if (error) throw error;
    return data as string;
  }

  async createGroup(title: string, memberIds: string[]): Promise<string> {
    const { data, error } = await this.sb.rpc("ac_create_group", { p_title: title, member_ids: memberIds });
    if (error) throw error;
    return data as string;
  }

  /** People this person follows on Primegram, plus everyone they already chat with. */
  async knownProfiles(): Promise<Profile[]> {
    const [{ data: follows }, { data: members }] = await Promise.all([
      this.sb.rpc("ac_primegram_contacts"),
      this.sb.from(MEMBERS).select(`profile:${PEOPLE}(${PROFILE_COLS})`).neq("user_id", this.uid),
    ]);
    const byId = new Map<string, Profile>();
    ((follows ?? []) as PrimegramPerson[]).forEach((p) => byId.set(p.id, Backend.person(p)));
    ((members ?? []) as unknown as { profile: Profile | null }[]).forEach((m) => {
      if (m.profile && !byId.has(m.profile.id)) byId.set(m.profile.id, m.profile);
    });
    return [...byId.values()];
  }

  // ---------- media ----------
  async iceServers(): Promise<RTCIceServer[]> {
    if (this.ice) return this.ice;
    const stun: RTCIceServer[] = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
    try {
      const { data } = await this.sb.functions.invoke("turn-credentials", { body: {} });
      const turn = Array.isArray(data?.iceServers) ? (data.iceServers as RTCIceServer[]) : [];
      this.ice = [...stun, ...turn];
    } catch {
      this.ice = stun;
    }
    return this.ice;
  }

  /** A signed URL for a file in the ac-chat-media or ac-statuses bucket, cached for 50 minutes. */
  async mediaUrl(bucket: "chat-media" | "statuses", path: string): Promise<string> {
    const k = bucket + path;
    const hit = this.urlCache.get(k);
    if (hit && hit.exp > Date.now()) return hit.url;
    const { data, error } = await this.sb.storage.from("ac-" + bucket).createSignedUrl(path, 3600);
    if (error) throw error;
    this.urlCache.set(k, { url: data.signedUrl, exp: Date.now() + 3e6 });
    return data.signedUrl;
  }

  // ---------- status ----------
  async listStatuses(): Promise<StatusGroup[]> {
    const [{ data: rows }, { data: seen }] = await Promise.all([
      this.sb.from("ac_statuses").select(`*, profile:${PEOPLE}(${PROFILE_COLS})`).gt("expires_at", new Date().toISOString()).order("created_at"),
      this.sb.from("ac_status_views").select("status_id").eq("viewer_id", this.uid),
    ]);
    const viewed = new Set(((seen ?? []) as unknown as Row[]).map((r) => r.status_id as string));
    const byUser = new Map<string, StatusGroup>();
    ((rows ?? []) as unknown as Row[]).forEach((r) => {
      const { profile, ...s } = r as Row & { profile: Profile };
      const uid = s.user_id as string;
      if (!byUser.has(uid)) byUser.set(uid, { profile, items: [] });
      byUser.get(uid)!.items.push({ ...(s as unknown as StatusGroup["items"][number]), viewed: uid === this.uid || viewed.has(s.id as string) });
    });
    if (!byUser.has(this.uid)) byUser.set(this.uid, { profile: this.me!, items: [] });
    return [...byUser.values()];
  }

  /** Posts a status and returns its id. */
  async postStatus(s: { kind: "text" | "photo" | "video"; body?: string | null; bg_gradient?: string | null; file?: Blob }): Promise<string | null> {
    let path: string | null = null;
    if (s.file) {
      path = `${this.uid}/${uuid()}.${s.file.type.split("/")[1]?.slice(0, 5) ?? "bin"}`;
      const { error } = await this.sb.storage.from("ac-statuses").upload(path, s.file, { contentType: s.file.type });
      if (error) throw error;
    }
    const { data, error } = await this.sb.from("ac_statuses").insert({
      user_id: this.uid, kind: s.kind, body: s.body ?? null, bg_gradient: s.bg_gradient ?? null, media_path: path,
    }).select("id").single();
    if (error) throw error;
    return (data as { id?: string } | null)?.id ?? null;
  }

  async viewStatus(id: string): Promise<void> {
    await this.sb.from("ac_status_views").upsert({ status_id: id, viewer_id: this.uid }, { ignoreDuplicates: true });
  }

  async statusViewers(id: string): Promise<StatusViewer[]> {
    const { data } = await this.sb.from("ac_status_views").select(`viewer_id, viewed_at, profile:${PEOPLE}(${PROFILE_COLS})`)
      .eq("status_id", id).order("viewed_at", { ascending: false });
    return (data ?? []) as unknown as StatusViewer[];
  }

  onStatusChange(cb: () => void): () => void {
    const ch = this.sb.channel(`statuses:${uuid()}`).on("postgres_changes", { event: "*", schema: "public", table: "ac_statuses" }, cb).subscribe();
    return () => {
      void this.sb.removeChannel(ch);
    };
  }

  // ---------- calls ----------
  async startCall(conv: string, callee: string, video: boolean): Promise<Call> {
    const { data, error } = await this.sb.from("ac_calls").insert({ conversation_id: conv, caller_id: this.uid, callee_id: callee, video }).select("*").single();
    if (error) throw error;
    return data as Call;
  }

  // ---------- group calls ----------
  async startGroupCall(conv: string, video: boolean): Promise<Call> {
    const { data, error } = await this.sb.from("ac_calls").insert({ conversation_id: conv, caller_id: this.uid, callee_id: null, video }).select("*").single();
    if (error) throw friendly(error);
    return data as Call;
  }

  async joinGroupCall(call: string): Promise<string[]> {
    const { error } = await this.sb.from("ac_call_participants").upsert({ call_id: call, user_id: this.uid, left_at: null }, { onConflict: "call_id,user_id" });
    if (error) throw friendly(error);
    const { data } = await this.sb.from("ac_call_participants").select("user_id").eq("call_id", call).is("left_at", null);
    return ((data ?? []) as { user_id: string }[]).map((r) => r.user_id).filter((id) => id !== this.uid);
  }

  /** Leaves; the last one out marks the call ended. */
  async leaveGroupCall(call: string): Promise<void> {
    const now = new Date().toISOString();
    await this.sb.from("ac_call_participants").update({ left_at: now }).eq("call_id", call).eq("user_id", this.uid);
    const { count } = await this.sb.from("ac_call_participants").select("user_id", { count: "exact", head: true }).eq("call_id", call).is("left_at", null);
    if (!count) await this.sb.from("ac_calls").update({ status: "ended", ended_at: now }).eq("id", call).is("ended_at", null);
  }

  async updateCall(id: string, patch: Partial<Call>): Promise<void> {
    await this.sb.from("ac_calls").update(patch).eq("id", id);
  }

  async sendSignal(s: Signal): Promise<void> {
    const { error } = await this.sb.from("ac_call_signals").insert(s);
    if (error) throw error;
  }

  onSignal(cb: (s: Signal) => void): () => void {
    const ch = this.sb
      .channel(`signals:${uuid()}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ac_call_signals", filter: `to_user=eq.${this.uid}` }, (p) => {
        const s = p.new as Signal;
        if (s.type === "ring") {
          if (this.rang.has(s.call_id)) return;
          this.rang.add(s.call_id);
        }
        cb(s);
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void this.missedRings(cb);
      });
    return () => {
      void this.sb.removeChannel(ch);
    };
  }

  private rang = new Set<string>();

  /** A call that started while the app was closed is still ringing: opening the app from its notification shows it. */
  private async missedRings(cb: (s: Signal) => void): Promise<void> {
    const since = new Date(Date.now() - 35_000).toISOString();
    const { data } = await this.sb.from("ac_call_signals").select("*").eq("to_user", this.uid).eq("type", "ring").gte("created_at", since);
    for (const s of (data ?? []) as Signal[]) {
      const { data: call } = await this.sb.from("ac_calls").select("status").eq("id", s.call_id).maybeSingle();
      if (call?.status !== "ringing" || this.rang.has(s.call_id)) continue;
      this.rang.add(s.call_id);
      cb(s);
    }
  }

  async listCalls(): Promise<Call[]> {
    const { data } = await this.sb.from("ac_calls").select("*").order("started_at", { ascending: false }).limit(100);
    return (data ?? []) as Call[];
  }

  // ---------- Aurora AI ----------
  /** Streams an answer from Primegram's prime-ai-chat function and returns it whole. */
  private async aurora(messages: AiMessage[], mode: "chat" | "tool"): Promise<string> {
    const { data: { session } } = await this.sb.auth.getSession();
    if (!session) throw Error(t("Sign in to use Aurora."));
    const res = await fetch(`${this.url}/functions/v1/prime-ai-chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: this.key, Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ messages, mode }),
    });
    if (!res.ok || !res.body) {
      const info = await res.json().catch(() => ({}));
      throw Error(info.error || t("Aurora is unavailable right now."));
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    let out = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let n: number;
      while ((n = buf.indexOf("\n")) !== -1) {
        const line = buf.slice(0, n).trim();
        buf = buf.slice(n + 1);
        if (!line.startsWith("data: ") || line === "data: [DONE]") continue;
        try {
          out += JSON.parse(line.slice(6)).choices?.[0]?.delta?.content ?? "";
        } catch { /* partial line */ }
      }
    }
    return out.replace(/\[\[ACTION:[\s\S]*?\]\]/g, "").trim();
  }

  /** The chat as plain lines, for Aurora. unreadOnly: just what came in since this person last read it. */
  private async transcript(conv: string, unreadOnly: boolean, decrypt: boolean): Promise<string> {
    const { data: row } = await this.sb.from(MEMBERS).select(READ_AT).eq("conversation_id", conv).eq("user_id", this.uid).maybeSingle();
    const mine = row as unknown as { last_read_at: string | null } | null;
    let q = this.sb.from("ac_messages").select(`body, media_meta, deleted_at, kind, created_at, sender_id, sender:${PEOPLE}(display_name)`)
      .eq("conversation_id", conv).is("deleted_at", null).neq("kind", "system")
      .order("created_at", { ascending: false }).limit(unreadOnly ? 150 : 14);
    if (unreadOnly && mine?.last_read_at) q = q.gt("created_at", mine.last_read_at).neq("sender_id", this.uid);
    const { data } = await q;
    type Line = Message & { sender: { display_name: string } | null };
    const lines = await Promise.all(((data ?? []) as unknown as Line[]).reverse().map(async (m) => {
      const open = decrypt ? await this.reveal(m) : m;
      // Encrypted text that wasn't opened (or can't be on this device) has no body: leave it out.
      if (m.kind === "text" && !open.body) return "";
      return `${m.sender_id === this.uid ? "Me" : (m.sender?.display_name ?? "Someone")}: ${m.kind === "text" ? open.body : `[${m.kind}]`}`;
    }));
    return lines.filter(Boolean).join("\n");
  }

  async ai(req: { mode: "chat"; messages: AiMessage[] }): Promise<{ text: string }>;
  async ai(req: { mode: "summarize"; conversation_id: string }): Promise<{ text: string }>;
  async ai(req: { mode: "smart_replies"; conversation_id: string }): Promise<{ replies: string[] }>;
  async ai(
    req: { mode: "chat"; messages: AiMessage[] } | { mode: "summarize" | "smart_replies"; conversation_id: string },
  ): Promise<{ text: string } | { replies: string[] }> {
    const name = this.me?.display_name ?? "me";
    if (req.mode === "chat") return { text: await this.aurora(req.messages.slice(-20), "chat") };
    if (req.mode === "summarize") {
      let chat = await this.transcript(req.conversation_id, true, true);
      chat ||= await this.transcript(req.conversation_id, false, true);
      if (!chat) return { text: t("You’re all caught up — nothing to summarise.") };
      return {
        text: await this.aurora(
          [{
            role: "user",
            content: `Summarise these chat messages for ${name} in 3-6 short bullet points starting with "• ". Put each sender's first name in **bold**. End with a line starting "⚠️" if anyone asked ${name} something directly.${prefs().lang === "sw" ? " Write the summary in Kiswahili." : ""}\n\n${chat}`,
          }],
          "tool",
        ),
      };
    }
    // Suggestions run on their own, so they never open encrypted messages.
    const recent = await this.transcript(req.conversation_id, false, false);
    if (!recent) return { replies: [] };
    const raw = await this.aurora(
      [{
        role: "user",
        content: `Suggest exactly 3 short, natural replies (max 8 words each) that ${name} ("Me") could send next in this chat. Match the chat's language (English, Swahili or Sheng) and tone. Output ONLY a JSON array of 3 strings.\n\n${recent}`,
      }],
      "tool",
    );
    let list: unknown[] = [];
    try {
      list = JSON.parse(raw.slice(raw.indexOf("["), raw.lastIndexOf("]") + 1));
    } catch { /* not JSON */ }
    return { replies: list.filter((s): s is string => typeof s === "string" && !!s.trim()).map((s) => s.trim()).slice(0, 3) };
  }
}

export const backend = new Backend(SUPABASE_URL, SUPABASE_ANON_KEY);

export interface InvitePreview {
  id: string;
  title: string | null;
  avatar_url: string | null;
  accent_color: string;
  members: number;
  is_member: boolean;
}

/** Turns "function not found" and "column missing" into a message a person can act on. */
function friendly(e: { code?: string; message: string }): Error {
  if (e.code === "PGRST202" || e.code === "42703" || e.code === "42P01" || e.code === "PGRST205")
    return new Error(t("This needs the latest Nuron server update. Try again later."));
  return new Error(e.message);
}

const clip = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : undefined);

export const firstUrl = (text: string): string | null => text.match(/https?:\/\/[^\s<>"']+/)?.[0]?.replace(/[.,!?)]+$/, "") ?? null;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);
}

/** Shrinks a preview image to a small JPEG so it can travel inside the message. */
async function shrinkImage(src: string): Promise<string | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const scale = Math.min(1, 160 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * scale));
    c.height = Math.max(1, Math.round(img.naturalHeight * scale));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const out = c.toDataURL("image/jpeg", 0.7);
    return out.length < 24000 ? out : null;
  } catch {
    return null;
  }
}
