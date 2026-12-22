// Stands in for npm:@composio/core in the connectors tests. Keeps connected accounts in memory (globalThis.__composio)
// and records every call, so a test can check that only the signed-in person's accounts are touched.
const S = (globalThis.__composio ??= { accounts: [], authConfigs: [], calls: [], tools: {}, execute: null, fail: null, n: 0 });
const rec = (name, args) => { S.calls.push({ name, args }); if (S.fail?.[name]) { const e = S.fail[name]; throw typeof e === 'function' ? e(args) : e; } };
export class Composio {
  constructor(opts) {
    S.opts = opts;
    this.authConfigs = {
      list: async (q) => { rec('authConfigs.list', q); return { items: S.authConfigs.filter((c) => c.toolkit === q.toolkit) }; },
      create: async (toolkit, o) => { rec('authConfigs.create', { toolkit, o }); const c = { id: `ac_${toolkit}`, toolkit, isComposioManaged: true, authScheme: 'OAUTH2', isDisabled: false }; S.authConfigs.push(c); return c; },
    };
    this.connectedAccounts = {
      list: async (q) => { rec('connectedAccounts.list', q); return { items: S.accounts.filter((a) => q.userIds.includes(a.userId) && (!q.toolkitSlugs || q.toolkitSlugs.includes(a.toolkit.slug))), nextCursor: null, totalPages: 1 }; },
      link: async (userId, authConfigId, o) => { rec('connectedAccounts.link', { userId, authConfigId, o }); const a = { id: `ca_${++S.n}`, userId, authConfigId, toolkit: { slug: authConfigId.replace(/^ac_/, '') }, status: 'INITIATED', isDisabled: false, createdAt: new Date().toISOString(), callbackUrl: o?.callbackUrl }; S.accounts.push(a); return { id: a.id, status: 'INITIATED', redirectUrl: `https://connect.composio.dev/link/${a.id}` }; },
      delete: async (id) => { rec('connectedAccounts.delete', { id }); const i = S.accounts.findIndex((a) => a.id === id); if (i < 0) { const e = new Error('Not found'); e.status = 404; throw e; } S.accounts.splice(i, 1); return { success: true }; },
    };
    this.tools = {
      getRawComposioTools: async (q) => { rec('tools.getRawComposioTools', q); return q.tools.filter((t) => S.tools[t]).map((t) => ({ slug: t, name: t, description: `Does ${t}`, inputParameters: S.tools[t] })); },
      getRawComposioToolBySlug: async (t) => { rec('tools.getRawComposioToolBySlug', t); if (!S.tools[t]) throw new Error('no tool'); return { slug: t, description: t, inputParameters: S.tools[t] }; },
      execute: async (slug, body) => { rec('tools.execute', { slug, body }); return S.execute ? S.execute(slug, body) : { successful: true, data: { ok: slug }, error: null }; },
    };
  }
}
