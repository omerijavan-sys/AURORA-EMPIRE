// a stand-in Supabase client: the workspace tables don't exist (so the Workspace keeps projects on the device)
const missing = { data: null, error: { code: "PGRST205", message: "Could not find the table" } };
const q: any = new Proxy({}, { get: (_t, k) => k === "then" ? (r: any) => r(missing) : () => q });
export const supabase: any = {
  from: () => q,
  rpc: async () => ({ data: null, error: null }),
  auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getUser: async () => ({ data: { user: null } }) },
  functions: { invoke: async () => ({ data: null, error: null }) },
  channel: () => ({ on: () => ({ subscribe: () => ({}) }), subscribe: () => ({}) }), removeChannel: () => {},
};
