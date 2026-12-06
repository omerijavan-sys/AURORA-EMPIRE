// Aurora Bar's storage: a private Vercel Blob store (the BLOB_READ_WRITE_TOKEN is set on the project).
import { del, get, list, put } from '@vercel/blob';

export const blobStore = {
  async get(path) {
    const result = await get(path, { access: 'private', useCache: false });
    if (!result || result.statusCode !== 200) return null;
    return JSON.parse(await new Response(result.stream).text());
  },
  async put(path, value) {
    await put(path, JSON.stringify(value), { access: 'private', contentType: 'application/json', allowOverwrite: true, addRandomSuffix: false });
  },
  async getBinary(path) {
    const result = await get(path, { access: 'private', useCache: false });
    if (!result || result.statusCode !== 200) return null;
    return { bytes: new Uint8Array(await new Response(result.stream).arrayBuffer()), type: result.blob.contentType };
  },
  async putBinary(path, bytes, type) {
    await put(path, Buffer.from(bytes), { access: 'private', contentType: type, allowOverwrite: true, addRandomSuffix: false });
  },
  async del(path) { await del(path); },
  async list(prefix) {
    const out = [];
    let cursor;
    do {
      const page = await list({ prefix, cursor, limit: 100 });
      out.push(...page.blobs.map(b => b.pathname));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor && out.length < 500);
    return out;
  },
};
