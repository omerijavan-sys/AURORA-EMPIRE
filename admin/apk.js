// Reads what an APK says about itself: its package name, version and permissions. Nothing is run.
// An APK is a zip file; AndroidManifest.xml inside it is Android's binary XML.
(() => {
  // Android's numbers for the attributes, which survive even when their names are stripped.
  const ATTR = { 0x01010003: 'name', 0x0101021b: 'versionCode', 0x0101021c: 'versionName', 0x0101020c: 'minSdkVersion', 0x01010270: 'targetSdkVersion', 0x0101000f: 'debuggable' };
  const bad = () => new Error('This is not a readable Android app.');

  const unzip = async (buffer, wanted) => {
    const view = new DataView(buffer);
    let end = buffer.byteLength - 22;
    while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
    if (end < 0) throw bad();
    let at = view.getUint32(end + 16, true);
    let found = null;
    for (let i = view.getUint16(end + 10, true); i > 0; i -= 1) {
      if (view.getUint32(at, true) !== 0x02014b50) throw bad();
      const length = view.getUint16(at + 28, true);
      if (new TextDecoder().decode(new Uint8Array(buffer, at + 46, length)) === wanted) {
        // Two entries with one name can show a checker one file and the phone another.
        if (found) throw bad();
        found = { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), local: view.getUint32(at + 42, true) };
      }
      at += 46 + length + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
    if (!found) throw bad();
    const start = found.local + 30 + view.getUint16(found.local + 26, true) + view.getUint16(found.local + 28, true);
    const data = new Uint8Array(buffer, start, found.size);
    if (found.method === 0) return data.slice().buffer;
    return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
  };

  const parse = xml => {
    const view = new DataView(xml);
    if (view.getUint16(0, true) !== 3) throw bad();
    const strings = [];
    let ids = [];
    const out = { package: '', versionCode: 0, versionName: '', minSdk: 1, targetSdk: 0, debuggable: false, permissions: [] };
    for (let at = view.getUint16(2, true); at + 8 <= xml.byteLength;) {
      const type = view.getUint16(at, true);
      const header = view.getUint16(at + 2, true);
      const size = view.getUint32(at + 4, true);
      if (!size) throw bad();
      if (type === 1) {
        const count = view.getUint32(at + 8, true);
        const utf8 = view.getUint32(at + 16, true) & 0x100;
        const base = at + view.getUint32(at + 20, true);
        for (let i = 0; i < count; i += 1) {
          let p = base + view.getUint32(at + header + i * 4, true);
          if (utf8) {
            p += view.getUint8(p) & 0x80 ? 2 : 1;
            let length = view.getUint8(p);
            p += 1;
            if (length & 0x80) { length = ((length & 0x7f) << 8) | view.getUint8(p); p += 1; }
            strings.push(new TextDecoder().decode(new Uint8Array(xml, p, length)));
          } else {
            let length = view.getUint16(p, true);
            p += 2;
            if (length & 0x8000) { length = ((length & 0x7fff) << 16) | view.getUint16(p, true); p += 2; }
            strings.push(new TextDecoder('utf-16le').decode(new Uint8Array(xml, p, length * 2)));
          }
        }
      } else if (type === 0x180) {
        ids = Array.from({ length: (size - header) / 4 }, (_, i) => view.getUint32(at + header + i * 4, true));
      } else if (type === 0x102) {
        const tag = strings[view.getUint32(at + header + 4, true)];
        const first = at + header + view.getUint16(at + header + 8, true);
        const step = view.getUint16(at + header + 10, true);
        const values = {};
        for (let i = 0; i < view.getUint16(at + header + 12, true); i += 1) {
          const p = first + i * step;
          const n = view.getUint32(p + 4, true);
          const raw = view.getInt32(p + 8, true);
          const kind = view.getUint8(p + 15);
          const data = view.getUint32(p + 16, true);
          values[ATTR[ids[n]] || strings[n]] = raw >= 0 ? strings[raw] : kind === 3 ? strings[data] : kind === 0x12 ? data !== 0 : data;
        }
        if (tag === 'manifest') {
          out.package = values.package || '';
          out.versionCode = Number(values.versionCode) || 0;
          out.versionName = String(values.versionName ?? '');
        } else if (tag === 'uses-sdk') {
          out.minSdk = Number(values.minSdkVersion) || 1;
          out.targetSdk = Number(values.targetSdkVersion) || 0;
        } else if (tag === 'uses-permission' && values.name) {
          out.permissions.push(values.name);
        } else if (tag === 'application') {
          out.debuggable = values.debuggable === true;
        }
      }
      at += size;
    }
    if (!out.package) throw bad();
    return out;
  };

  globalThis.readApk = async buffer => parse(await unzip(buffer, 'AndroidManifest.xml'));
})();
