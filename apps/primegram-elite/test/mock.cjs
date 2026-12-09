// A pretend Primegram X backend for the browser tests: answers the requests Elite makes, from data kept in memory.
const SB = 'https://nrtvvddlnreqskzqksss.supabase.co';
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 3600;
const JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', exp, role: 'authenticated', aud: 'authenticated' })}.sig`;
const user = { id: 'u1', email: 'me@x.co', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const eqOf = (q, k) => { const v = q.get(k); return v && v.startsWith('eq.') ? v.slice(3) : null; };
const inOf = (q, k) => { const v = q.get(k); return v && v.startsWith('in.(') ? v.slice(4, -1).split(',').map(s => s.replace(/"/g, '')) : null; };


function data() {
const ago = s => new Date(Date.now() - s * 1000).toISOString();
  const profiles = [
  { user_id: 'u1', display_name: 'Java Prime', username: 'javaprime', avatar_url: null, is_verified: true, is_official: false, bio: null, created_at: ago(9e5) },
  { user_id: 'u2', display_name: 'Amani Wanjiru', username: 'amani', avatar_url: null, is_verified: false, is_official: false, bio: null, created_at: ago(100) },
  { user_id: 'u3', display_name: 'Baraka', username: 'baraka_ke', avatar_url: null, is_verified: false, is_official: false, bio: null, created_at: ago(200) },
  { user_id: 'u4', display_name: 'Blocked Person', username: 'amani_fake', avatar_url: null, is_verified: false, is_official: false, bio: null, created_at: ago(50) },
];
  const posts = [
  { id: 'p1', user_id: 'u1', caption: 'Sunset in Nairobi', media_url: 'https://cdn.test/1.png', media_type: 'image', media_items: null, thumbnail_url: null, likes_count: 1, views_count: 0, created_at: ago(5000), allow_comments: true, hide_likes: false, is_adult: false },
  { id: 'p2', user_id: 'u3', caption: 'Nairobi traffic', media_url: null, media_type: 'text', media_items: null, thumbnail_url: null, likes_count: 0, views_count: 0, created_at: ago(4000), allow_comments: true, hide_likes: false, is_adult: false },
];
let messages = [
  { id: 'm1', sender_id: 'u1', receiver_id: 'u2', content: 'Habari Amani', created_at: ago(3600), read: true, media_url: null, media_type: null, deleted_at: null, hidden_by: [] },
  { id: 'm2', sender_id: 'u2', receiver_id: 'u1', content: 'Poa sana!', created_at: ago(1800), read: false, media_url: null, media_type: null, deleted_at: null, hidden_by: [] },
  { id: 'm3', sender_id: 'u2', receiver_id: 'u1', content: '📷 Photo', created_at: ago(1700), read: false, media_url: 'https://cdn.test/dm.png', media_type: 'image', deleted_at: null, hidden_by: [] },
  { id: 'm4', sender_id: 'u2', receiver_id: 'u1', content: 'secret', created_at: ago(1600), read: true, media_url: null, media_type: null, deleted_at: null, hidden_by: ['u1'] },
  { id: 'm5', sender_id: 'u3', receiver_id: 'u1', content: 'Niaje', created_at: ago(7200), read: true, media_url: null, media_type: null, deleted_at: null, hidden_by: [] },
];
  const follows = [{ follower_id: 'u3', following_id: 'u1', created_at: ago(600) }];
  const comments = [{ post_id: 'p1', user_id: 'u2', content: 'Beautiful!', created_at: ago(300) }];
  const likes = [{ post_id: 'p1', user_id: 'u3', created_at: ago(900) }];
  return { ago, profiles, posts, messages, follows, comments, likes };
}

async function install(ctx, d, log) {
  let { profiles, posts, messages, follows, comments, likes } = d;
  await ctx.route('https://cdn.test/**', r => { if (d.offline) return r.abort('internetdisconnected'); log.push('IMG ' + r.request().url()); return r.fulfill({ body: PNG, contentType: 'image/png' }); });
  await ctx.route('https://primegramx.co.ke/**', r => r.abort('failed'));
  await ctx.route(SB + '/**', async r => {
    if (d.offline) return r.abort('internetdisconnected'); // like a phone with no connection
    const req = r.request(), u = new URL(req.url()), m = req.method(), q = u.searchParams, t = u.pathname.split('/').pop();
    log.push(`${m} ${u.pathname}${u.search}`);
    const json = (b, s = 200) => r.fulfill({ status: s, body: JSON.stringify(b), contentType: 'application/json', headers: { 'access-control-expose-headers': 'Content-Range' } });
    const single = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const out = rows => single ? json(rows[0] ?? null) : json(rows);
    if (u.pathname === '/auth/v1/token') return json({ access_token: JWT, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user });
    if (u.pathname === '/rest/v1/rpc/my_blocked_ids') return json(['u4']);
    if (u.pathname.startsWith('/storage/v1/object/media/')) return json({ Key: 'media/x' });
    if (t === 'messages') {
      const mine = x => x.sender_id === 'u1' || x.receiver_id === 'u1';
      if (m === 'HEAD') { const n = messages.filter(x => x.receiver_id === eqOf(q, 'receiver_id') && String(x.read) === eqOf(q, 'read')).length; return r.fulfill({ status: 200, headers: { 'content-range': `*/${n}`, 'access-control-expose-headers': 'Content-Range' } }); }
      if (m === 'PATCH') { messages.filter(x => x.sender_id === eqOf(q, 'sender_id') && x.receiver_id === eqOf(q, 'receiver_id')).forEach(x => { x.read = true; }); return r.fulfill({ status: 204 }); }
      if (m === 'POST') { const row = { ...req.postDataJSON(), id: 'm' + (messages.length + 1), created_at: new Date().toISOString(), read: false, media_url: null, media_type: null, deleted_at: null, hidden_by: [], ...req.postDataJSON() }; messages.push(row); return json(row, 201); }
      const or = q.get('or') || '';
      const other = (or.match(/receiver_id\.eq\.(u\d)\)/) || [])[1];
      let rows = messages.filter(mine);
      if (or.startsWith('(and(')) rows = rows.filter(x => x.sender_id === other || x.receiver_id === other);
      const gt = q.get('created_at');
      if (gt && gt.startsWith('gt.')) rows = rows.filter(x => x.created_at > gt.slice(3));
      if (gt && gt.startsWith('lt.')) rows = rows.filter(x => x.created_at < gt.slice(3));
      rows.sort((a, b) => (q.get('order') || '').includes('desc') ? b.created_at.localeCompare(a.created_at) : a.created_at.localeCompare(b.created_at));
      return out(rows.slice(0, Number(q.get('limit') || 100)));
    }
    if (t === 'profiles') {
      const ids = inOf(q, 'user_id') || (eqOf(q, 'user_id') ? [eqOf(q, 'user_id')] : null);
      const or = q.get('or'); const s = or && (or.match(/ilike\.\*?%?([^%*,]+)/) || [])[1];
      let rows = profiles;
      if (ids) rows = rows.filter(p => ids.includes(p.user_id));
      if (s) rows = rows.filter(p => (p.username + ' ' + p.display_name).toLowerCase().includes(s.toLowerCase()));
      if (q.get('user_id')?.startsWith('neq.')) rows = rows.filter(p => p.user_id !== q.get('user_id').slice(4));
      return out(rows);
    }
    if (t === 'posts') {
      const c = q.get('caption'); let rows = posts;
      if (c) { const s = c.replace(/^ilike\./, '').replace(/[%*]/g, '').toLowerCase(); rows = rows.filter(p => (p.caption || '').toLowerCase().includes(s)); }
      if (eqOf(q, 'user_id')) rows = rows.filter(p => p.user_id === eqOf(q, 'user_id'));
      if (eqOf(q, 'id')) rows = rows.filter(p => p.id === eqOf(q, 'id'));
      if (m === 'HEAD') return r.fulfill({ status: 200, headers: { 'content-range': `*/${rows.length}`, 'access-control-expose-headers': 'Content-Range' } });
      return out(rows);
    }
    if (t === 'follows') {
      const rows = follows.filter(f => (!eqOf(q, 'following_id') || f.following_id === eqOf(q, 'following_id')) && (!eqOf(q, 'follower_id') || f.follower_id === eqOf(q, 'follower_id')));
      if (m === 'HEAD') return r.fulfill({ status: 200, headers: { 'content-range': `*/${rows.length}`, 'access-control-expose-headers': 'Content-Range' } });
      return out(rows);
    }
    if (t === 'post_comments') { const ids = inOf(q, 'post_id') || []; return out(comments.filter(c => ids.includes(c.post_id))); }
    if (t === 'post_likes') { const ids = inOf(q, 'post_id') || []; return out(likes.filter(l => ids.includes(l.post_id) && (!eqOf(q, 'user_id') || l.user_id === eqOf(q, 'user_id')))); }
    return json([]);
  });

}

module.exports = { install, data, PNG, SB };
