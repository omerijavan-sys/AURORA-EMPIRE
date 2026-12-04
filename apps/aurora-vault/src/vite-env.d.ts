/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_STORAGE_DRIVER?: 'local' | 'supabase';
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_DARAJA_PROXY_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
