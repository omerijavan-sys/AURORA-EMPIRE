/// <reference types="vite/client" />

interface AuroraSession { token: string; expires_at: string; profile: { username?: string; display_name?: string; avatar_url?: string } }
interface Window {
  /** From /signin.js, shared by all Aurora pages. */
  AuroraAccount: {
    get(): AuroraSession | null; signIn(back: string): void; google(back: string, say?: (text: string) => void): Promise<void>;
    signOut(): Promise<void>; onChange(f: (a: AuroraSession | null) => void): void;
  };
}
declare module '*/signin.js';
