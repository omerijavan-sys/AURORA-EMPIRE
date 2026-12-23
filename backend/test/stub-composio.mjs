// Stands in for npm:@composio/core in the connectors tests. Keeps connected accounts in memory (globalThis.__composio)
// and records every call, so a test can check that only the signed-in person's accounts are touched.
const S = (globalThis.__composio ??= { accounts: [], authConfigs: [], calls: [], tools: {}, execute: null, fail: null, n: 0 });
S.catalog ??= []; S.kitTools ??= {};   // catalog: raw toolkit items; kitTools: toolkit slug -> [{slug, name, tags, inputParameters}]
const rec = (name, args) => { S.calls.push({ name, args }); if (S.fail?.[name]) { const e = S.fail[name]; throw typeof e === 'function' ? e(args) : e; } };
export class Composio {
  constructor(opts) {
    S.opts = opts;
    this.authConfigs = {
      list: async (q) => { rec('authConfigs.list', q); return { items: S.authConfigs.filter((c) => !q?.toolkit || c.toolkit === q.toolkit).map((c) => ({ ...c, toolkit: { slug: c.toolkit } })), nextCursor: null }; },
      create: async (toolkit, o) => { rec('authConfigs.create', { toolkit, o }); const c = { id: `ac_${toolkit}`, toolkit, isComposioManaged: o.type === 'use_composio_managed_auth', authScheme: o.authScheme ?? 'OAUTH2', status: 'ENABLED' }; S.authConfigs.push(c); return c; },
    };
    this.connectedAccounts = {
      list: async (q) => { rec('connectedAccounts.list', q); return { items: S.accounts.filter((a) => q.userIds.includes(a.userId) && (!q.toolkitSlugs || q.toolkitSlugs.includes(a.toolkit.slug))), nextCursor: null, totalPages: 1 }; },
      link: async (userId, authConfigId, o) => { rec('connectedAccounts.link', { userId, authConfigId, o }); if (S.linkFail?.[authConfigId]) throw S.linkFail[authConfigId]; const a = { id: `ca_${++S.n}`, userId, authConfigId, toolkit: { slug: authConfigId.replace(/^ac_/, '') }, status: 'INITIATED', isDisabled: false, createdAt: new Date().toISOString(), callbackUrl: o?.callbackUrl }; S.accounts.push(a); return { id: a.id, status: 'INITIATED', redirectUrl: `https://connect.composio.dev/link/${a.id}` }; },
      delete: async (id) => { rec('connectedAccounts.delete', { id }); const i = S.accounts.findIndex((a) => a.id === id); if (i < 0) { const e = new Error('Not found'); e.status = 404; throw e; } S.accounts.splice(i, 1); return { success: true }; },
    };
    const raw = {
      toolkits: {
        list: async (q) => { rec('raw.toolkits.list', q); if (S.fail?.['raw.toolkits.list']) throw S.fail['raw.toolkits.list'];
          const f = S.catalog.filter((t) => !q.search || `${t.slug} ${t.name} ${t.meta.description}`.toLowerCase().includes(q.search.toLowerCase()));
          const start = q.cursor ? Number(q.cursor) : 0, page = f.slice(start, start + (q.limit ?? 20));
          return { items: page, next_cursor: start + page.length < f.length ? String(start + page.length) : null, total_items: f.length, total_pages: 1, current_page: 1 }; },
        retrieveMulti: async (b) => { rec('raw.toolkits.retrieveMulti', b); return { items: S.catalog.filter((t) => b.toolkits.includes(t.slug)) }; },
      },
    };
    this.getClient = () => raw;
    this.tools = {
      getRawComposioTools: async (q) => { rec('tools.getRawComposioTools', q);
        if (q.toolkits) return q.toolkits.flatMap((k) => (S.kitTools[k] ?? []).filter((t) => !q.important || t.important)).slice(0, q.limit ?? 20).map((t) => ({ ...t, toolkit: { slug: t.slug.split('_')[0].toLowerCase() } }));
        return q.tools.filter((t) => S.tools[t]).map((t) => ({ slug: t, name: t, description: `Does ${t}`, inputParameters: S.tools[t], toolkit: { slug: t.split('_')[0].toLowerCase() } })); },
      getRawComposioToolBySlug: async (t) => { rec('tools.getRawComposioToolBySlug', t);
        const k = Object.values(S.kitTools).flat().find((x) => x.slug === t); if (k) return { ...k, toolkit: { slug: t.split('_')[0].toLowerCase() } };
        if (!S.tools[t]) throw new Error('no tool'); return { slug: t, description: t, inputParameters: S.tools[t], toolkit: { slug: t.split('_')[0].toLowerCase() } }; },
      execute: async (slug, body) => { rec('tools.execute', { slug, body }); return S.execute ? S.execute(slug, body) : { successful: true, data: { ok: slug }, error: null }; },
    };
  }
}
