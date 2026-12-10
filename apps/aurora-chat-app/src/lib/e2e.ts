// End-to-end encryption for 1:1 chats.
// Each person has one ECDH P-256 key pair per device. The private key never leaves this browser (IndexedDB,
// not extractable); the public key is published on ac_profiles.e2e_key. Two people's keys give a shared
// AES-GCM key, so only they can read the text. Each message carries both public keys, so either side can
// still read it after the other person changes device (as long as they still have their own key).

export interface PubKey {
  x: string;
  y: string;
}

export interface Sealed {
  v: 1;
  iv: string;
  ct: string;
  /** Sender's and receiver's public keys. */
  s: PubKey;
  r: PubKey;
}

const DB = "aurora-e2e";
const STORE = "keys";
const enc = new TextEncoder();
const dec = new TextDecoder();

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const same = (a: PubKey, b: PubKey) => a.x === b.x && a.y === b.y;

function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => open.result.close();
    };
  });
}

export const e2eSupported = () => typeof indexedDB !== "undefined" && !!globalThis.crypto?.subtle;

export class Keys {
  private shared = new Map<string, CryptoKey>();
  private priv: CryptoKey;
  readonly pub: PubKey;
  constructor(priv: CryptoKey, pub: PubKey) {
    this.priv = priv;
    this.pub = pub;
  }

  /** This device's key pair for this account, made on first use. */
  static async load(uid: string): Promise<Keys> {
    const saved = await idb<{ priv: CryptoKey; pub: PubKey } | undefined>("readonly", (s) => s.get(uid));
    if (saved) return new Keys(saved.priv, saved.pub);
    const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveKey"]);
    const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
    const pub = { x: jwk.x!, y: jwk.y! };
    await idb("readwrite", (s) => s.put({ priv: pair.privateKey, pub }, uid));
    return new Keys(pair.privateKey, pub);
  }

  private async key(other: PubKey): Promise<CryptoKey> {
    const id = other.x + other.y;
    const hit = this.shared.get(id);
    if (hit) return hit;
    const theirs = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: other.x, y: other.y, ext: true }, { name: "ECDH", namedCurve: "P-256" }, false, []);
    const k = await crypto.subtle.deriveKey({ name: "ECDH", public: theirs }, this.priv, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    this.shared.set(id, k);
    return k;
  }

  async seal(text: string, to: PubKey): Promise<Sealed> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await this.key(to), enc.encode(text));
    return { v: 1, iv: b64(iv), ct: b64(ct), s: this.pub, r: to };
  }

  /** The text, or null if this device's key isn't one of the two the message was sealed for. */
  async open(m: Sealed): Promise<string | null> {
    const other = same(m.s, this.pub) ? m.r : same(m.r, this.pub) ? m.s : null;
    if (!other) return null;
    try {
      const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(m.iv) }, await this.key(other), unb64(m.ct));
      return dec.decode(pt);
    } catch {
      return null;
    }
  }
}

/** A 60-digit security code both people can compare, the same on both phones. */
export async function securityCode(a: PubKey, b: PubKey): Promise<string> {
  const [first, second] = [a.x + a.y, b.x + b.y].sort();
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(first + second)));
  let digits = "";
  for (let i = 0; i < 30; i++) digits += String(((hash[i] << 8) | hash[(i + 1) % 32]) % 100).padStart(2, "0");
  return digits.match(/.{5}/g)!.join(" ");
}
