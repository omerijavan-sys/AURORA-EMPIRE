const pr = () => {
};
const hn = function(n) {
  const e = [];
  let t = 0;
  for (let r = 0; r < n.length; r++) {
    let i = n.charCodeAt(r);
    i < 128 ? e[t++] = i : i < 2048 ? (e[t++] = i >> 6 | 192, e[t++] = i & 63 | 128) : (i & 64512) === 55296 && r + 1 < n.length && (n.charCodeAt(r + 1) & 64512) === 56320 ? (i = 65536 + ((i & 1023) << 10) + (n.charCodeAt(++r) & 1023), e[t++] = i >> 18 | 240, e[t++] = i >> 12 & 63 | 128, e[t++] = i >> 6 & 63 | 128, e[t++] = i & 63 | 128) : (e[t++] = i >> 12 | 224, e[t++] = i >> 6 & 63 | 128, e[t++] = i & 63 | 128);
  }
  return e;
}, gr = function(n) {
  const e = [];
  let t = 0, r = 0;
  for (; t < n.length; ) {
    const i = n[t++];
    if (i < 128)
      e[r++] = String.fromCharCode(i);
    else if (i > 191 && i < 224) {
      const s = n[t++];
      e[r++] = String.fromCharCode((i & 31) << 6 | s & 63);
    } else if (i > 239 && i < 365) {
      const s = n[t++], o = n[t++], a = n[t++], c = ((i & 7) << 18 | (s & 63) << 12 | (o & 63) << 6 | a & 63) - 65536;
      e[r++] = String.fromCharCode(55296 + (c >> 10)), e[r++] = String.fromCharCode(56320 + (c & 1023));
    } else {
      const s = n[t++], o = n[t++];
      e[r++] = String.fromCharCode((i & 15) << 12 | (s & 63) << 6 | o & 63);
    }
  }
  return e.join("");
}, fn = {
  /**
   * Maps bytes to characters.
   */
  byteToCharMap_: null,
  /**
   * Maps characters to bytes.
   */
  charToByteMap_: null,
  /**
   * Maps bytes to websafe characters.
   * @private
   */
  byteToCharMapWebSafe_: null,
  /**
   * Maps websafe characters to bytes.
   * @private
   */
  charToByteMapWebSafe_: null,
  /**
   * Our default alphabet, shared between
   * ENCODED_VALS and ENCODED_VALS_WEBSAFE
   */
  ENCODED_VALS_BASE: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789",
  /**
   * Our default alphabet. Value 64 (=) is special; it means "nothing."
   */
  get ENCODED_VALS() {
    return this.ENCODED_VALS_BASE + "+/=";
  },
  /**
   * Our websafe alphabet.
   */
  get ENCODED_VALS_WEBSAFE() {
    return this.ENCODED_VALS_BASE + "-_.";
  },
  /**
   * Whether this browser supports the atob and btoa functions. This extension
   * started at Mozilla but is now implemented by many browsers. We use the
   * ASSUME_* variables to avoid pulling in the full useragent detection library
   * but still allowing the standard per-browser compilations.
   *
   */
  HAS_NATIVE_SUPPORT: typeof atob == "function",
  /**
   * Base64-encode an array of bytes.
   *
   * @param input An array of bytes (numbers with
   *     value in [0, 255]) to encode.
   * @param webSafe Boolean indicating we should use the
   *     alternative alphabet.
   * @return The base64 encoded string.
   */
  encodeByteArray(n, e) {
    if (!Array.isArray(n))
      throw Error("encodeByteArray takes an array as a parameter");
    this.init_();
    const t = e ? this.byteToCharMapWebSafe_ : this.byteToCharMap_, r = [];
    for (let i = 0; i < n.length; i += 3) {
      const s = n[i], o = i + 1 < n.length, a = o ? n[i + 1] : 0, c = i + 2 < n.length, l = c ? n[i + 2] : 0, f = s >> 2, g = (s & 3) << 4 | a >> 4;
      let h = (a & 15) << 2 | l >> 6, _ = l & 63;
      c || (_ = 64, o || (h = 64)), r.push(t[f], t[g], t[h], t[_]);
    }
    return r.join("");
  },
  /**
   * Base64-encode a string.
   *
   * @param input A string to encode.
   * @param webSafe If true, we should use the
   *     alternative alphabet.
   * @return The base64 encoded string.
   */
  encodeString(n, e) {
    return this.HAS_NATIVE_SUPPORT && !e ? btoa(n) : this.encodeByteArray(hn(n), e);
  },
  /**
   * Base64-decode a string.
   *
   * @param input to decode.
   * @param webSafe True if we should use the
   *     alternative alphabet.
   * @return string representing the decoded value.
   */
  decodeString(n, e) {
    return this.HAS_NATIVE_SUPPORT && !e ? atob(n) : gr(this.decodeStringToByteArray(n, e));
  },
  /**
   * Base64-decode a string.
   *
   * In base-64 decoding, groups of four characters are converted into three
   * bytes.  If the encoder did not apply padding, the input length may not
   * be a multiple of 4.
   *
   * In this case, the last group will have fewer than 4 characters, and
   * padding will be inferred.  If the group has one or two characters, it decodes
   * to one byte.  If the group has three characters, it decodes to two bytes.
   *
   * @param input Input to decode.
   * @param webSafe True if we should use the web-safe alphabet.
   * @return bytes representing the decoded value.
   */
  decodeStringToByteArray(n, e) {
    this.init_();
    const t = e ? this.charToByteMapWebSafe_ : this.charToByteMap_, r = [];
    for (let i = 0; i < n.length; ) {
      const s = t[n.charAt(i++)], a = i < n.length ? t[n.charAt(i)] : 0;
      ++i;
      const l = i < n.length ? t[n.charAt(i)] : 64;
      ++i;
      const g = i < n.length ? t[n.charAt(i)] : 64;
      if (++i, s == null || a == null || l == null || g == null)
        throw new mr();
      const h = s << 2 | a >> 4;
      if (r.push(h), l !== 64) {
        const _ = a << 4 & 240 | l >> 2;
        if (r.push(_), g !== 64) {
          const y = l << 6 & 192 | g;
          r.push(y);
        }
      }
    }
    return r;
  },
  /**
   * Lazy static initialization function. Called before
   * accessing any of the static map variables.
   * @private
   */
  init_() {
    if (!this.byteToCharMap_) {
      this.byteToCharMap_ = {}, this.charToByteMap_ = {}, this.byteToCharMapWebSafe_ = {}, this.charToByteMapWebSafe_ = {};
      for (let n = 0; n < this.ENCODED_VALS.length; n++)
        this.byteToCharMap_[n] = this.ENCODED_VALS.charAt(n), this.charToByteMap_[this.byteToCharMap_[n]] = n, this.byteToCharMapWebSafe_[n] = this.ENCODED_VALS_WEBSAFE.charAt(n), this.charToByteMapWebSafe_[this.byteToCharMapWebSafe_[n]] = n, n >= this.ENCODED_VALS_BASE.length && (this.charToByteMap_[this.ENCODED_VALS_WEBSAFE.charAt(n)] = n, this.charToByteMapWebSafe_[this.ENCODED_VALS.charAt(n)] = n);
    }
  }
};
class mr extends Error {
  constructor() {
    super(...arguments), this.name = "DecodeBase64StringError";
  }
}
const _r = function(n) {
  const e = hn(n);
  return fn.encodeByteArray(e, !0);
}, pn = function(n) {
  return _r(n).replace(/\./g, "");
}, gn = function(n) {
  try {
    return fn.decodeString(n, !0);
  } catch (e) {
    console.error("base64Decode failed: ", e);
  }
  return null;
};
function yr() {
  if (typeof self < "u")
    return self;
  if (typeof window < "u")
    return window;
  if (typeof global < "u")
    return global;
  throw new Error("Unable to locate global object.");
}
const wr = () => yr().__FIREBASE_DEFAULTS__, Ir = () => {
  if (typeof process > "u" || typeof process.env > "u")
    return;
  const n = process.env.__FIREBASE_DEFAULTS__;
  if (n)
    return JSON.parse(n);
}, br = () => {
  if (typeof document > "u")
    return;
  let n;
  try {
    n = document.cookie.match(/__FIREBASE_DEFAULTS__=([^;]+)/);
  } catch {
    return;
  }
  const e = n && gn(n[1]);
  return e && JSON.parse(e);
}, bt = () => {
  try {
    return pr() || wr() || Ir() || br();
  } catch (n) {
    console.info(`Unable to get __FIREBASE_DEFAULTS__ due to: ${n}`);
    return;
  }
}, Er = (n) => bt()?.emulatorHosts?.[n], mn = () => bt()?.config, _n = (n) => bt()?.[`_${n}`];
class yn {
  constructor() {
    this.reject = () => {
    }, this.resolve = () => {
    }, this.promise = new Promise((e, t) => {
      this.resolve = e, this.reject = t;
    });
  }
  /**
   * Our API internals are not promisified and cannot because our callback APIs have subtle expectations around
   * invoking promises inline, which Promises are forbidden to do. This method accepts an optional node-style callback
   * and returns a node-style callback which will resolve or reject the Deferred's promise.
   */
  wrapCallback(e) {
    return (t, r) => {
      t ? this.reject(t) : this.resolve(r), typeof e == "function" && (this.promise.catch(() => {
      }), e.length === 1 ? e(t) : e(t, r));
    };
  }
}
function w() {
  return typeof navigator < "u" && typeof navigator.userAgent == "string" ? navigator.userAgent : "";
}
function vr() {
  return typeof window < "u" && // @ts-ignore Setting up an broadly applicable index signature for Window
  // just to deal with this case would probably be a bad idea.
  !!(window.cordova || window.phonegap || window.PhoneGap) && /ios|iphone|ipod|ipad|android|blackberry|iemobile/i.test(w());
}
function Tr() {
  return typeof navigator < "u" && navigator.userAgent === "Cloudflare-Workers";
}
function Sr() {
  const n = typeof chrome == "object" ? chrome.runtime : typeof browser == "object" ? browser.runtime : void 0;
  return typeof n == "object" && n.id !== void 0;
}
function kr() {
  return typeof navigator == "object" && navigator.product === "ReactNative";
}
function Cr() {
  const n = w();
  return n.indexOf("MSIE ") >= 0 || n.indexOf("Trident/") >= 0;
}
function Pr() {
  try {
    return typeof indexedDB == "object";
  } catch {
    return !1;
  }
}
function Ar() {
  return new Promise((n, e) => {
    try {
      let t = !0;
      const r = "validate-browser-context-for-indexeddb-analytics-module", i = self.indexedDB.open(r);
      i.onsuccess = () => {
        i.result.close(), t || self.indexedDB.deleteDatabase(r), n(!0);
      }, i.onupgradeneeded = () => {
        t = !1;
      }, i.onerror = () => {
        e(i.error?.message || "");
      };
    } catch (t) {
      e(t);
    }
  });
}
const Rr = "FirebaseError";
class Y extends Error {
  constructor(e, t, r) {
    super(t), this.code = e, this.customData = r, this.name = Rr, Object.setPrototypeOf(this, Y.prototype), Error.captureStackTrace && Error.captureStackTrace(this, Se.prototype.create);
  }
}
class Se {
  constructor(e, t, r) {
    this.service = e, this.serviceName = t, this.errors = r;
  }
  create(e, ...t) {
    const r = t[0] || {}, i = `${this.service}/${e}`, s = this.errors[e], o = s ? Or(s, r) : "Error", a = `${this.serviceName}: ${o} (${i}).`;
    return new Y(i, a, r);
  }
}
function Or(n, e) {
  try {
    let t = 0, r = "";
    for (; t < n.length; ) {
      const i = n.indexOf("{$", t);
      if (i === -1) {
        r += n.substring(t);
        break;
      }
      const s = n.indexOf("}", i + 2);
      if (s === -1) {
        r += n.substring(t);
        break;
      }
      const o = n.substring(i + 2, s), a = e[o];
      r += n.substring(t, i) + (a != null ? String(a) : `<${o}?>`), t = s + 1;
    }
    return r;
  } catch {
    return n;
  }
}
function Nr(n) {
  for (const e in n)
    if (Object.prototype.hasOwnProperty.call(n, e))
      return !1;
  return !0;
}
function ue(n, e) {
  if (n === e)
    return !0;
  const t = Object.keys(n), r = Object.keys(e);
  for (const i of t) {
    if (!r.includes(i))
      return !1;
    const s = n[i], o = e[i];
    if (Lt(s) && Lt(o)) {
      if (!ue(s, o))
        return !1;
    } else if (s !== o)
      return !1;
  }
  for (const i of r)
    if (!t.includes(i))
      return !1;
  return !0;
}
function Lt(n) {
  return n !== null && typeof n == "object";
}
function ke(n) {
  const e = [];
  for (const [t, r] of Object.entries(n))
    Array.isArray(r) ? r.forEach((i) => {
      e.push(encodeURIComponent(t) + "=" + encodeURIComponent(i));
    }) : e.push(encodeURIComponent(t) + "=" + encodeURIComponent(r));
  return e.length ? "&" + e.join("&") : "";
}
function ge(n) {
  const e = {};
  return n.replace(/^\?/, "").split("&").forEach((r) => {
    if (r) {
      const [i, s] = r.split("=");
      e[decodeURIComponent(i)] = decodeURIComponent(s);
    }
  }), e;
}
function me(n) {
  const e = n.indexOf("?");
  if (!e)
    return "";
  const t = n.indexOf("#", e);
  return n.substring(e, t > 0 ? t : void 0);
}
function Dr(n, e) {
  const t = new Lr(n, e);
  return t.subscribe.bind(t);
}
class Lr {
  /**
   * @param executor Function which can make calls to a single Observer
   *     as a proxy.
   * @param onNoObservers Callback when count of Observers goes to zero.
   */
  constructor(e, t) {
    this.observers = [], this.unsubscribes = [], this.observerCount = 0, this.task = Promise.resolve(), this.finalized = !1, this.onNoObservers = t, this.task.then(() => {
      e(this);
    }).catch((r) => {
      this.error(r);
    });
  }
  next(e) {
    this.forEachObserver((t) => {
      t.next(e);
    });
  }
  error(e) {
    this.forEachObserver((t) => {
      t.error(e);
    }), this.close(e);
  }
  complete() {
    this.forEachObserver((e) => {
      e.complete();
    }), this.close();
  }
  /**
   * Subscribe function that can be used to add an Observer to the fan-out list.
   *
   * - We require that no event is sent to a subscriber synchronously to their
   *   call to subscribe().
   */
  subscribe(e, t, r) {
    let i;
    if (e === void 0 && t === void 0 && r === void 0)
      throw new Error("Missing Observer.");
    Mr(e, [
      "next",
      "error",
      "complete"
    ]) ? i = e : i = {
      next: e,
      error: t,
      complete: r
    }, i.next === void 0 && (i.next = nt), i.error === void 0 && (i.error = nt), i.complete === void 0 && (i.complete = nt);
    const s = this.unsubscribeOne.bind(this, this.observers.length);
    return this.finalized && this.task.then(() => {
      try {
        this.finalError ? i.error(this.finalError) : i.complete();
      } catch {
      }
    }), this.observers.push(i), s;
  }
  // Unsubscribe is synchronous - we guarantee that no events are sent to
  // any unsubscribed Observer.
  unsubscribeOne(e) {
    this.observers === void 0 || this.observers[e] === void 0 || (delete this.observers[e], this.observerCount -= 1, this.observerCount === 0 && this.onNoObservers !== void 0 && this.onNoObservers(this));
  }
  forEachObserver(e) {
    if (!this.finalized)
      for (let t = 0; t < this.observers.length; t++)
        this.sendOne(t, e);
  }
  // Call the Observer via one of it's callback function. We are careful to
  // confirm that the observe has not been unsubscribed since this asynchronous
  // function had been queued.
  sendOne(e, t) {
    this.task.then(() => {
      if (this.observers !== void 0 && this.observers[e] !== void 0)
        try {
          t(this.observers[e]);
        } catch (r) {
          typeof console < "u" && console.error && console.error(r);
        }
    });
  }
  close(e) {
    this.finalized || (this.finalized = !0, e !== void 0 && (this.finalError = e), this.task.then(() => {
      this.observers = void 0, this.onNoObservers = void 0;
    }));
  }
}
function Mr(n, e) {
  if (typeof n != "object" || n === null)
    return !1;
  for (const t of e)
    if (t in n && typeof n[t] == "function")
      return !0;
  return !1;
}
function nt() {
}
function X(n) {
  return n && n._delegate ? n._delegate : n;
}
function Et(n) {
  try {
    return (n.startsWith("http://") || n.startsWith("https://") ? new URL(n).hostname : n).endsWith(".cloudworkstations.dev");
  } catch {
    return !1;
  }
}
async function Ur(n) {
  return (await fetch(n, {
    credentials: "include"
  })).ok;
}
class de {
  /**
   *
   * @param name The public service name, e.g. app, auth, firestore, database
   * @param instanceFactory Service factory responsible for creating the public interface
   * @param type whether the service provided by the component is public or private
   */
  constructor(e, t, r) {
    this.name = e, this.instanceFactory = t, this.type = r, this.multipleInstances = !1, this.serviceProps = {}, this.instantiationMode = "LAZY", this.onInstanceCreated = null;
  }
  setInstantiationMode(e) {
    return this.instantiationMode = e, this;
  }
  setMultipleInstances(e) {
    return this.multipleInstances = e, this;
  }
  setServiceProps(e) {
    return this.serviceProps = e, this;
  }
  setInstanceCreatedCallback(e) {
    return this.onInstanceCreated = e, this;
  }
}
const Z = "[DEFAULT]";
class xr {
  constructor(e, t) {
    this.name = e, this.container = t, this.component = null, this.instances = /* @__PURE__ */ new Map(), this.instancesDeferred = /* @__PURE__ */ new Map(), this.instancesOptions = /* @__PURE__ */ new Map(), this.onInitCallbacks = /* @__PURE__ */ new Map();
  }
  /**
   * @param identifier A provider can provide multiple instances of a service
   * if this.component.multipleInstances is true.
   */
  get(e) {
    const t = this.normalizeInstanceIdentifier(e);
    if (!this.instancesDeferred.has(t)) {
      const r = new yn();
      if (this.instancesDeferred.set(t, r), this.isInitialized(t) || this.shouldAutoInitialize())
        try {
          const i = this.getOrInitializeService({
            instanceIdentifier: t
          });
          i && r.resolve(i);
        } catch {
        }
    }
    return this.instancesDeferred.get(t).promise;
  }
  getImmediate(e) {
    const t = this.normalizeInstanceIdentifier(e?.identifier), r = e?.optional ?? !1;
    if (this.isInitialized(t) || this.shouldAutoInitialize())
      try {
        return this.getOrInitializeService({
          instanceIdentifier: t
        });
      } catch (i) {
        if (r)
          return null;
        throw i;
      }
    else {
      if (r)
        return null;
      throw Error(`Service ${this.name} is not available`);
    }
  }
  getComponent() {
    return this.component;
  }
  setComponent(e) {
    if (e.name !== this.name)
      throw Error(`Mismatching Component ${e.name} for Provider ${this.name}.`);
    if (this.component)
      throw Error(`Component for ${this.name} has already been provided`);
    if (this.component = e, !!this.shouldAutoInitialize()) {
      if (Br(e))
        try {
          this.getOrInitializeService({ instanceIdentifier: Z });
        } catch {
        }
      for (const [t, r] of this.instancesDeferred.entries()) {
        const i = this.normalizeInstanceIdentifier(t);
        try {
          const s = this.getOrInitializeService({
            instanceIdentifier: i
          });
          r.resolve(s);
        } catch {
        }
      }
    }
  }
  clearInstance(e = Z) {
    this.instancesDeferred.delete(e), this.instancesOptions.delete(e), this.instances.delete(e);
  }
  // app.delete() will call this method on every provider to delete the services
  // TODO: should we mark the provider as deleted?
  async delete() {
    const e = Array.from(this.instances.values());
    await Promise.all([
      ...e.filter((t) => "INTERNAL" in t).map((t) => t.INTERNAL.delete()),
      ...e.filter((t) => "_delete" in t).map((t) => t._delete())
    ]);
  }
  isComponentSet() {
    return this.component != null;
  }
  isInitialized(e = Z) {
    return this.instances.has(e);
  }
  getOptions(e = Z) {
    return this.instancesOptions.get(e) || {};
  }
  initialize(e = {}) {
    const { options: t = {} } = e, r = this.normalizeInstanceIdentifier(e.instanceIdentifier);
    if (this.isInitialized(r))
      throw Error(`${this.name}(${r}) has already been initialized`);
    if (!this.isComponentSet())
      throw Error(`Component ${this.name} has not been registered yet`);
    const i = this.getOrInitializeService({
      instanceIdentifier: r,
      options: t
    });
    for (const [s, o] of this.instancesDeferred.entries()) {
      const a = this.normalizeInstanceIdentifier(s);
      r === a && o.resolve(i);
    }
    return i;
  }
  /**
   *
   * @param callback - a function that will be invoked  after the provider has been initialized by calling provider.initialize().
   * The function is invoked SYNCHRONOUSLY, so it should not execute any longrunning tasks in order to not block the program.
   *
   * @param identifier An optional instance identifier
   * @returns a function to unregister the callback
   */
  onInit(e, t) {
    const r = this.normalizeInstanceIdentifier(t), i = this.onInitCallbacks.get(r) ?? /* @__PURE__ */ new Set();
    i.add(e), this.onInitCallbacks.set(r, i);
    const s = this.instances.get(r);
    return s && e(s, r), () => {
      i.delete(e);
    };
  }
  /**
   * Invoke onInit callbacks synchronously
   * @param instance the service instance`
   */
  invokeOnInitCallbacks(e, t) {
    const r = this.onInitCallbacks.get(t);
    if (r)
      for (const i of r)
        try {
          i(e, t);
        } catch {
        }
  }
  getOrInitializeService({ instanceIdentifier: e, options: t = {} }) {
    let r = this.instances.get(e);
    if (!r && this.component && (r = this.component.instanceFactory(this.container, {
      instanceIdentifier: Fr(e),
      options: t
    }), this.instances.set(e, r), this.instancesOptions.set(e, t), this.invokeOnInitCallbacks(r, e), this.component.onInstanceCreated))
      try {
        this.component.onInstanceCreated(this.container, e, r);
      } catch {
      }
    return r || null;
  }
  normalizeInstanceIdentifier(e = Z) {
    return this.component ? this.component.multipleInstances ? e : Z : e;
  }
  shouldAutoInitialize() {
    return !!this.component && this.component.instantiationMode !== "EXPLICIT";
  }
}
function Fr(n) {
  return n === Z ? void 0 : n;
}
function Br(n) {
  return n.instantiationMode === "EAGER";
}
class $r {
  constructor(e) {
    this.name = e, this.providers = /* @__PURE__ */ new Map();
  }
  /**
   *
   * @param component Component being added
   * @param overwrite When a component with the same name has already been registered,
   * if overwrite is true: overwrite the existing component with the new component and create a new
   * provider with the new component. It can be useful in tests where you want to use different mocks
   * for different tests.
   * if overwrite is false: throw an exception
   */
  addComponent(e) {
    const t = this.getProvider(e.name);
    if (t.isComponentSet())
      throw new Error(`Component ${e.name} has already been registered with ${this.name}`);
    t.setComponent(e);
  }
  addOrOverwriteComponent(e) {
    this.getProvider(e.name).isComponentSet() && this.providers.delete(e.name), this.addComponent(e);
  }
  /**
   * getProvider provides a type safe interface where it can only be called with a field name
   * present in NameServiceMapping interface.
   *
   * Firebase SDKs providing services should extend NameServiceMapping interface to register
   * themselves.
   */
  getProvider(e) {
    if (this.providers.has(e))
      return this.providers.get(e);
    const t = new xr(e, this);
    return this.providers.set(e, t), t;
  }
  getProviders() {
    return Array.from(this.providers.values());
  }
}
var p;
(function(n) {
  n[n.DEBUG = 0] = "DEBUG", n[n.VERBOSE = 1] = "VERBOSE", n[n.INFO = 2] = "INFO", n[n.WARN = 3] = "WARN", n[n.ERROR = 4] = "ERROR", n[n.SILENT = 5] = "SILENT";
})(p || (p = {}));
const Vr = {
  debug: p.DEBUG,
  verbose: p.VERBOSE,
  info: p.INFO,
  warn: p.WARN,
  error: p.ERROR,
  silent: p.SILENT
}, Hr = p.INFO, Wr = {
  [p.DEBUG]: "log",
  [p.VERBOSE]: "log",
  [p.INFO]: "info",
  [p.WARN]: "warn",
  [p.ERROR]: "error"
}, jr = (n, e, ...t) => {
  if (e < n.logLevel)
    return;
  const r = (/* @__PURE__ */ new Date()).toISOString(), i = Wr[e];
  if (i)
    console[i](`[${r}]  ${n.name}:`, ...t);
  else
    throw new Error(`Attempted to log a message with an invalid logType (value: ${e})`);
};
class wn {
  /**
   * Gives you an instance of a Logger to capture messages according to
   * Firebase's logging scheme.
   *
   * @param name The name that the logs will be associated with
   */
  constructor(e) {
    this.name = e, this._logLevel = Hr, this._logHandler = jr, this._userLogHandler = null;
  }
  get logLevel() {
    return this._logLevel;
  }
  set logLevel(e) {
    if (!(e in p))
      throw new TypeError(`Invalid value "${e}" assigned to \`logLevel\``);
    this._logLevel = e;
  }
  // Workaround for setter/getter having to be the same type.
  setLogLevel(e) {
    this._logLevel = typeof e == "string" ? Vr[e] : e;
  }
  get logHandler() {
    return this._logHandler;
  }
  set logHandler(e) {
    if (typeof e != "function")
      throw new TypeError("Value assigned to `logHandler` must be a function");
    this._logHandler = e;
  }
  get userLogHandler() {
    return this._userLogHandler;
  }
  set userLogHandler(e) {
    this._userLogHandler = e;
  }
  /**
   * The functions below are all based on the `console` interface
   */
  debug(...e) {
    this._userLogHandler && this._userLogHandler(this, p.DEBUG, ...e), this._logHandler(this, p.DEBUG, ...e);
  }
  log(...e) {
    this._userLogHandler && this._userLogHandler(this, p.VERBOSE, ...e), this._logHandler(this, p.VERBOSE, ...e);
  }
  info(...e) {
    this._userLogHandler && this._userLogHandler(this, p.INFO, ...e), this._logHandler(this, p.INFO, ...e);
  }
  warn(...e) {
    this._userLogHandler && this._userLogHandler(this, p.WARN, ...e), this._logHandler(this, p.WARN, ...e);
  }
  error(...e) {
    this._userLogHandler && this._userLogHandler(this, p.ERROR, ...e), this._logHandler(this, p.ERROR, ...e);
  }
}
const zr = (n, e) => e.some((t) => n instanceof t);
let Mt, Ut;
function Gr() {
  return Mt || (Mt = [
    IDBDatabase,
    IDBObjectStore,
    IDBIndex,
    IDBCursor,
    IDBTransaction
  ]);
}
function qr() {
  return Ut || (Ut = [
    IDBCursor.prototype.advance,
    IDBCursor.prototype.continue,
    IDBCursor.prototype.continuePrimaryKey
  ]);
}
const In = /* @__PURE__ */ new WeakMap(), ut = /* @__PURE__ */ new WeakMap(), bn = /* @__PURE__ */ new WeakMap(), rt = /* @__PURE__ */ new WeakMap(), vt = /* @__PURE__ */ new WeakMap();
function Kr(n) {
  const e = new Promise((t, r) => {
    const i = () => {
      n.removeEventListener("success", s), n.removeEventListener("error", o);
    }, s = () => {
      t(J(n.result)), i();
    }, o = () => {
      r(n.error), i();
    };
    n.addEventListener("success", s), n.addEventListener("error", o);
  });
  return e.then((t) => {
    t instanceof IDBCursor && In.set(t, n);
  }).catch(() => {
  }), vt.set(e, n), e;
}
function Jr(n) {
  if (ut.has(n))
    return;
  const e = new Promise((t, r) => {
    const i = () => {
      n.removeEventListener("complete", s), n.removeEventListener("error", o), n.removeEventListener("abort", o);
    }, s = () => {
      t(), i();
    }, o = () => {
      r(n.error || new DOMException("AbortError", "AbortError")), i();
    };
    n.addEventListener("complete", s), n.addEventListener("error", o), n.addEventListener("abort", o);
  });
  ut.set(n, e);
}
let dt = {
  get(n, e, t) {
    if (n instanceof IDBTransaction) {
      if (e === "done")
        return ut.get(n);
      if (e === "objectStoreNames")
        return n.objectStoreNames || bn.get(n);
      if (e === "store")
        return t.objectStoreNames[1] ? void 0 : t.objectStore(t.objectStoreNames[0]);
    }
    return J(n[e]);
  },
  set(n, e, t) {
    return n[e] = t, !0;
  },
  has(n, e) {
    return n instanceof IDBTransaction && (e === "done" || e === "store") ? !0 : e in n;
  }
};
function Yr(n) {
  dt = n(dt);
}
function Xr(n) {
  return n === IDBDatabase.prototype.transaction && !("objectStoreNames" in IDBTransaction.prototype) ? function(e, ...t) {
    const r = n.call(it(this), e, ...t);
    return bn.set(r, e.sort ? e.sort() : [e]), J(r);
  } : qr().includes(n) ? function(...e) {
    return n.apply(it(this), e), J(In.get(this));
  } : function(...e) {
    return J(n.apply(it(this), e));
  };
}
function Qr(n) {
  return typeof n == "function" ? Xr(n) : (n instanceof IDBTransaction && Jr(n), zr(n, Gr()) ? new Proxy(n, dt) : n);
}
function J(n) {
  if (n instanceof IDBRequest)
    return Kr(n);
  if (rt.has(n))
    return rt.get(n);
  const e = Qr(n);
  return e !== n && (rt.set(n, e), vt.set(e, n)), e;
}
const it = (n) => vt.get(n);
function Zr(n, e, { blocked: t, upgrade: r, blocking: i, terminated: s } = {}) {
  const o = indexedDB.open(n, e), a = J(o);
  return r && o.addEventListener("upgradeneeded", (c) => {
    r(J(o.result), c.oldVersion, c.newVersion, J(o.transaction), c);
  }), t && o.addEventListener("blocked", (c) => t(
    // Casting due to https://github.com/microsoft/TypeScript-DOM-lib-generator/pull/1405
    c.oldVersion,
    c.newVersion,
    c
  )), a.then((c) => {
    s && c.addEventListener("close", () => s()), i && c.addEventListener("versionchange", (l) => i(l.oldVersion, l.newVersion, l));
  }).catch(() => {
  }), a;
}
const ei = ["get", "getKey", "getAll", "getAllKeys", "count"], ti = ["put", "add", "delete", "clear"], st = /* @__PURE__ */ new Map();
function xt(n, e) {
  if (!(n instanceof IDBDatabase && !(e in n) && typeof e == "string"))
    return;
  if (st.get(e))
    return st.get(e);
  const t = e.replace(/FromIndex$/, ""), r = e !== t, i = ti.includes(t);
  if (
    // Bail if the target doesn't exist on the target. Eg, getAll isn't in Edge.
    !(t in (r ? IDBIndex : IDBObjectStore).prototype) || !(i || ei.includes(t))
  )
    return;
  const s = async function(o, ...a) {
    const c = this.transaction(o, i ? "readwrite" : "readonly");
    let l = c.store;
    return r && (l = l.index(a.shift())), (await Promise.all([
      l[t](...a),
      i && c.done
    ]))[0];
  };
  return st.set(e, s), s;
}
Yr((n) => ({
  ...n,
  get: (e, t, r) => xt(e, t) || n.get(e, t, r),
  has: (e, t) => !!xt(e, t) || n.has(e, t)
}));
class ni {
  constructor(e) {
    this.container = e;
  }
  // In initial implementation, this will be called by installations on
  // auth token refresh, and installations will send this string.
  getPlatformInfoString() {
    return this.container.getProviders().map((t) => {
      if (ri(t)) {
        const r = t.getImmediate();
        return `${r.library}/${r.version}`;
      } else
        return null;
    }).filter((t) => t).join(" ");
  }
}
function ri(n) {
  return n.getComponent()?.type === "VERSION";
}
const ht = "@firebase/app", Ft = "0.16.7";
const O = new wn("@firebase/app"), ii = "@firebase/app-compat", si = "@firebase/analytics-compat", oi = "@firebase/analytics", ai = "@firebase/app-check-compat", ci = "@firebase/app-check", li = "@firebase/auth", ui = "@firebase/auth-compat", di = "@firebase/crashlytics", hi = "@firebase/database", fi = "@firebase/data-connect", pi = "@firebase/database-compat", gi = "@firebase/functions", mi = "@firebase/functions-compat", _i = "@firebase/installations", yi = "@firebase/installations-compat", wi = "@firebase/messaging", Ii = "@firebase/messaging-compat", bi = "@firebase/performance", Ei = "@firebase/performance-compat", vi = "@firebase/remote-config", Ti = "@firebase/remote-config-compat", Si = "@firebase/storage", ki = "@firebase/storage-compat", Ci = "@firebase/firestore", Pi = "@firebase/ai", Ai = "@firebase/firestore-compat", Ri = "firebase", Oi = "13.4.0";
const ft = "[DEFAULT]", Ni = {
  [ht]: "fire-core",
  [ii]: "fire-core-compat",
  [oi]: "fire-analytics",
  [si]: "fire-analytics-compat",
  [ci]: "fire-app-check",
  [ai]: "fire-app-check-compat",
  [li]: "fire-auth",
  [ui]: "fire-auth-compat",
  [di]: "fire-cls",
  [hi]: "fire-rtdb",
  [fi]: "fire-data-connect",
  [pi]: "fire-rtdb-compat",
  [gi]: "fire-fn",
  [mi]: "fire-fn-compat",
  [_i]: "fire-iid",
  [yi]: "fire-iid-compat",
  [wi]: "fire-fcm",
  [Ii]: "fire-fcm-compat",
  [bi]: "fire-perf",
  [Ei]: "fire-perf-compat",
  [vi]: "fire-rc",
  [Ti]: "fire-rc-compat",
  [Si]: "fire-gcs",
  [ki]: "fire-gcs-compat",
  [Ci]: "fire-fst",
  [Ai]: "fire-fst-compat",
  [Pi]: "fire-vertex",
  "fire-js": "fire-js",
  // Platform identifier for JS SDK.
  [Ri]: "fire-js-all"
};
const Ie = /* @__PURE__ */ new Map(), Di = /* @__PURE__ */ new Map(), pt = /* @__PURE__ */ new Map();
function Bt(n, e) {
  try {
    n.container.addComponent(e);
  } catch (t) {
    O.debug(`Component ${e.name} failed to register with FirebaseApp ${n.name}`, t);
  }
}
function be(n) {
  const e = n.name;
  if (pt.has(e))
    return O.debug(`There were multiple attempts to register component ${e}.`), !1;
  pt.set(e, n);
  for (const t of Ie.values())
    Bt(t, n);
  for (const t of Di.values())
    Bt(t, n);
  return !0;
}
function En(n, e) {
  const t = n.container.getProvider("heartbeat").getImmediate({ optional: !0 });
  return t && t.triggerHeartbeat(), n.container.getProvider(e);
}
function S(n) {
  return n == null ? !1 : n.settings !== void 0;
}
const Li = {
  "no-app": "No Firebase App '{$appName}' has been created - call initializeApp() first",
  "bad-app-name": "Illegal App name: '{$appName}'",
  "duplicate-app": "Firebase App named '{$appName}' already exists with different {$mismatchedParam}. Existing: '{$oldValue}'. New: '{$newValue}'.",
  "app-deleted": "Firebase App named '{$appName}' already deleted",
  "server-app-deleted": "Firebase Server App has been deleted",
  "no-options": "Need to provide options, when not being deployed to hosting via source.",
  "invalid-app-argument": "firebase.{$appName}() takes either no argument or a Firebase App instance.",
  "invalid-log-argument": "First argument to `onLog` must be null or a function.",
  "idb-open": "Error thrown when opening IndexedDB. Original error: {$originalErrorMessage}.",
  "idb-get": "Error thrown when reading from IndexedDB. Original error: {$originalErrorMessage}.",
  "idb-set": "Error thrown when writing to IndexedDB. Original error: {$originalErrorMessage}.",
  "idb-delete": "Error thrown when deleting from IndexedDB. Original error: {$originalErrorMessage}.",
  "finalization-registry-not-supported": "FirebaseServerApp deleteOnDeref field defined but the JS runtime does not support FinalizationRegistry.",
  "invalid-server-app-environment": "FirebaseServerApp is not for use in browser environments."
}, L = new Se("app", "Firebase", Li);
class Mi {
  constructor(e, t, r) {
    this._isDeleted = !1, this._options = { ...e }, this._config = { ...t }, this._name = t.name, this._automaticDataCollectionEnabled = t.automaticDataCollectionEnabled, this._container = r, this.container.addComponent(new de(
      "app",
      () => this,
      "PUBLIC"
      /* ComponentType.PUBLIC */
    ));
  }
  get automaticDataCollectionEnabled() {
    return this.checkDestroyed(), this._automaticDataCollectionEnabled;
  }
  set automaticDataCollectionEnabled(e) {
    this.checkDestroyed(), this._automaticDataCollectionEnabled = e;
  }
  get name() {
    return this.checkDestroyed(), this._name;
  }
  get options() {
    return this.checkDestroyed(), this._options;
  }
  get config() {
    return this.checkDestroyed(), this._config;
  }
  get container() {
    return this._container;
  }
  get isDeleted() {
    return this._isDeleted;
  }
  set isDeleted(e) {
    this._isDeleted = e;
  }
  /**
   * This function will throw an Error if the App has already been deleted -
   * use before performing API actions on the App.
   */
  checkDestroyed() {
    if (this.isDeleted)
      throw L.create("app-deleted", { appName: this._name });
  }
}
const Ce = Oi;
function vn(n, e = {}) {
  let t = n;
  typeof e != "object" && (e = { name: e });
  const r = {
    name: ft,
    automaticDataCollectionEnabled: !0,
    ...e
  }, i = r.name;
  if (typeof i != "string" || !i)
    throw L.create("bad-app-name", {
      appName: String(i)
    });
  if (t || (t = mn()), !t)
    throw L.create(
      "no-options"
      /* AppError.NO_OPTIONS */
    );
  const s = Ie.get(i);
  if (s)
    if (ue(t, s.options)) {
      if (ue(r, s.config))
        return s;
      throw L.create("duplicate-app", {
        appName: i,
        mismatchedParam: "config",
        oldValue: JSON.stringify(s.config),
        newValue: JSON.stringify(r)
      });
    } else throw L.create("duplicate-app", {
      appName: i,
      mismatchedParam: "options",
      oldValue: JSON.stringify(s.options),
      newValue: JSON.stringify(t)
    });
  const o = new $r(i);
  for (const c of pt.values())
    o.addComponent(c);
  const a = new Mi(t, r, o);
  return Ie.set(i, a), a;
}
function Tn(n = ft) {
  const e = Ie.get(n);
  if (!e && n === ft && mn())
    return vn();
  if (!e)
    throw L.create("no-app", { appName: n });
  return e;
}
function Ui() {
  return Array.from(Ie.values());
}
function ae(n, e, t) {
  let r = Ni[n] ?? n;
  t && (r += `-${t}`);
  const i = r.match(/\s|\//), s = e.match(/\s|\//);
  if (i || s) {
    const o = [
      `Unable to register library "${r}" with version "${e}":`
    ];
    i && o.push(`library name "${r}" contains illegal characters (whitespace or "/")`), i && s && o.push("and"), s && o.push(`version name "${e}" contains illegal characters (whitespace or "/")`), O.warn(o.join(" "));
    return;
  }
  be(new de(
    `${r}-version`,
    () => ({ library: r, version: e }),
    "VERSION"
    /* ComponentType.VERSION */
  ));
}
const xi = "firebase-heartbeat-database", Fi = 1, Ee = "firebase-heartbeat-store";
let ot = null;
function Sn() {
  return ot || (ot = Zr(xi, Fi, {
    upgrade: (n, e) => {
      switch (e) {
        case 0:
          try {
            n.createObjectStore(Ee);
          } catch (t) {
            console.warn(t);
          }
      }
    }
  }).catch((n) => {
    throw L.create("idb-open", {
      originalErrorMessage: n.message
    });
  })), ot;
}
async function Bi(n) {
  try {
    const t = (await Sn()).transaction(Ee), r = await t.objectStore(Ee).get(kn(n));
    return await t.done, r;
  } catch (e) {
    if (e instanceof Y)
      O.warn(e.message);
    else {
      const t = L.create("idb-get", {
        originalErrorMessage: e?.message
      });
      O.warn(t.message);
    }
  }
}
async function $t(n, e) {
  try {
    const r = (await Sn()).transaction(Ee, "readwrite");
    await r.objectStore(Ee).put(e, kn(n)), await r.done;
  } catch (t) {
    if (t instanceof Y)
      O.warn(t.message);
    else {
      const r = L.create("idb-set", {
        originalErrorMessage: t?.message
      });
      O.warn(r.message);
    }
  }
}
function kn(n) {
  return `${n.name}!${n.options.appId}`;
}
const $i = 1024, Vi = 30;
class Hi {
  constructor(e) {
    this.container = e, this._heartbeatsCache = null;
    const t = this.container.getProvider("app").getImmediate();
    this._storage = new ji(t), this._heartbeatsCachePromise = this._storage.read().then((r) => (this._heartbeatsCache = r, r));
  }
  /**
   * Called to report a heartbeat. The function will generate
   * a HeartbeatsByUserAgent object, update heartbeatsCache, and persist it
   * to IndexedDB.
   * Note that we only store one heartbeat per day. So if a heartbeat for today is
   * already logged, subsequent calls to this function in the same day will be ignored.
   */
  async triggerHeartbeat() {
    try {
      const t = this.container.getProvider("platform-logger").getImmediate().getPlatformInfoString(), r = Vt();
      if (this._heartbeatsCache?.heartbeats == null && (this._heartbeatsCache = await this._heartbeatsCachePromise, this._heartbeatsCache?.heartbeats == null) || this._heartbeatsCache.lastSentHeartbeatDate === r || this._heartbeatsCache.heartbeats.some((i) => i.date === r))
        return;
      if (this._heartbeatsCache.heartbeats.push({ date: r, agent: t }), this._heartbeatsCache.heartbeats.length > Vi) {
        const i = zi(this._heartbeatsCache.heartbeats);
        this._heartbeatsCache.heartbeats.splice(i, 1);
      }
      return this._storage.overwrite(this._heartbeatsCache);
    } catch (e) {
      O.warn(e);
    }
  }
  /**
   * Returns a base64 encoded string which can be attached to the heartbeat-specific header directly.
   * It also clears all heartbeats from memory as well as in IndexedDB.
   *
   * NOTE: Consuming product SDKs should not send the header if this method
   * returns an empty string.
   */
  async getHeartbeatsHeader() {
    try {
      if (this._heartbeatsCache === null && await this._heartbeatsCachePromise, this._heartbeatsCache?.heartbeats == null || this._heartbeatsCache.heartbeats.length === 0)
        return "";
      const e = Vt(), { heartbeatsToSend: t, unsentEntries: r } = Wi(this._heartbeatsCache.heartbeats), i = pn(JSON.stringify({ version: 2, heartbeats: t }));
      return this._heartbeatsCache.lastSentHeartbeatDate = e, r.length > 0 ? (this._heartbeatsCache.heartbeats = r, await this._storage.overwrite(this._heartbeatsCache)) : (this._heartbeatsCache.heartbeats = [], this._storage.overwrite(this._heartbeatsCache)), i;
    } catch (e) {
      return O.warn(e), "";
    }
  }
}
function Vt() {
  return (/* @__PURE__ */ new Date()).toISOString().substring(0, 10);
}
function Wi(n, e = $i) {
  const t = [];
  let r = n.slice();
  for (const i of n) {
    const s = t.find((o) => o.agent === i.agent);
    if (s) {
      if (s.dates.push(i.date), Ht(t) > e) {
        s.dates.pop();
        break;
      }
    } else if (t.push({
      agent: i.agent,
      dates: [i.date]
    }), Ht(t) > e) {
      t.pop();
      break;
    }
    r = r.slice(1);
  }
  return {
    heartbeatsToSend: t,
    unsentEntries: r
  };
}
class ji {
  constructor(e) {
    this.app = e, this._canUseIndexedDBPromise = this.runIndexedDBEnvironmentCheck();
  }
  async runIndexedDBEnvironmentCheck() {
    return Pr() ? Ar().then(() => !0).catch(() => !1) : !1;
  }
  /**
   * Read all heartbeats.
   */
  async read() {
    if (await this._canUseIndexedDBPromise) {
      const t = await Bi(this.app);
      return t?.heartbeats ? t : { heartbeats: [] };
    } else
      return { heartbeats: [] };
  }
  // overwrite the storage with the provided heartbeats
  async overwrite(e) {
    if (await this._canUseIndexedDBPromise) {
      const r = await this.read();
      return $t(this.app, {
        lastSentHeartbeatDate: e.lastSentHeartbeatDate ?? r.lastSentHeartbeatDate,
        heartbeats: e.heartbeats
      });
    } else
      return;
  }
  // add heartbeats
  async add(e) {
    if (await this._canUseIndexedDBPromise) {
      const r = await this.read();
      return $t(this.app, {
        lastSentHeartbeatDate: e.lastSentHeartbeatDate ?? r.lastSentHeartbeatDate,
        heartbeats: [
          ...r.heartbeats,
          ...e.heartbeats
        ]
      });
    } else
      return;
  }
}
function Ht(n) {
  return pn(
    // heartbeatsCache wrapper properties
    JSON.stringify({ version: 2, heartbeats: n })
  ).length;
}
function zi(n) {
  if (n.length === 0)
    return -1;
  let e = 0, t = n[0].date;
  for (let r = 1; r < n.length; r++)
    n[r].date < t && (t = n[r].date, e = r);
  return e;
}
function Gi(n) {
  be(new de(
    "platform-logger",
    (e) => new ni(e),
    "PRIVATE"
    /* ComponentType.PRIVATE */
  )), be(new de(
    "heartbeat",
    (e) => new Hi(e),
    "PRIVATE"
    /* ComponentType.PRIVATE */
  )), ae(ht, Ft, n), ae(ht, Ft, "esm2020"), ae("fire-js", "");
}
const gt = "firebase-js-sdk-policy", qi = [
  "https://www.googletagmanager.com/gtag/js",
  "https://apis.google.com/js/api.js",
  "https://www.google.com/recaptcha/api.js",
  "https://www.google.com/recaptcha/enterprise.js"
];
let Ue, Cn = !1;
function Pn(n) {
  if (!qi.some((t) => n.startsWith(t) && // Only allow a query string after the allowed URL, so that e.g.
  // "https://apis.google.com/js/api.js.evil.com" is rejected.
  (n.length === t.length || n.charAt(t.length) === "?")))
    throw new TypeError(`Firebase: Refusing to load untrusted script URL: ${n}`);
  return n;
}
function Ki() {
  if (Ue === void 0) {
    Ue = null;
    const n = typeof window < "u" ? window.trustedTypes : void 0;
    if (n?.createPolicy)
      try {
        Ue = n.createPolicy(gt, { createScriptURL: Pn });
      } catch {
        Cn = !0;
      }
  }
  return Ue;
}
function Ji(n, e) {
  Pn(e);
  const t = Ki();
  if (t) {
    n.src = t.createScriptURL(e);
    return;
  }
  try {
    n.src = e;
  } catch (r) {
    throw Cn && O.error(`Unable to load ${e} because this page requires Trusted Types for scripts but does not allow the "${gt}" Trusted Types policy. To fix this, add "${gt}" to the trusted-types directive of the page's Content-Security-Policy.`), r;
  }
}
Gi("");
var Yi = "firebase", Xi = "13.4.0";
ae(Yi, Xi, "app");
function An() {
  return {
    "dependent-sdk-initialized-before-auth": "Another Firebase SDK was initialized and is trying to use Auth before Auth is initialized. Please be sure to call `initializeAuth` or `getAuth` before starting any other Firebase SDK."
  };
}
const Qi = An, Rn = new Se("auth", "Firebase", An());
const je = new wn("@firebase/auth");
function Fe(n, ...e) {
  je.logLevel <= p.WARN && je.warn(`Auth (${Ce}): ${n}`, ...e);
}
function Be(n, ...e) {
  je.logLevel <= p.ERROR && je.error(`Auth (${Ce}): ${n}`, ...e);
}
function C(n, ...e) {
  throw St(n, ...e);
}
function A(n, ...e) {
  return St(n, ...e);
}
function Tt(n, e, t) {
  const r = {
    ...Qi(),
    [e]: t
  };
  return new Se("auth", "Firebase", r).create(e, {
    appName: n.name
  });
}
function x(n) {
  return Tt(n, "operation-not-supported-in-this-environment", "Operations that alter the current user are not supported in conjunction with FirebaseServerApp");
}
function St(n, ...e) {
  if (typeof n != "string") {
    const t = e[0], r = [...e.slice(1)];
    return r[0] && (r[0].appName = n.name), n._errorFactory.create(t, ...r);
  }
  return Rn.create(n, ...e);
}
function d(n, e, ...t) {
  if (!n)
    throw St(e, ...t);
}
function M(n) {
  const e = "INTERNAL ASSERTION FAILED: " + n;
  throw Be(e), new Error(e);
}
function F(n, e) {
  n || M(e);
}
function mt() {
  return typeof self < "u" && self.location?.href || "";
}
function Zi() {
  return Wt() === "http:" || Wt() === "https:";
}
function Wt() {
  return typeof self < "u" && self.location?.protocol || null;
}
function es() {
  return typeof navigator < "u" && navigator && "onLine" in navigator && typeof navigator.onLine == "boolean" && // Apply only for traditional web apps and Chrome extensions.
  // This is especially true for Cordova apps which have unreliable
  // navigator.onLine behavior unless cordova-plugin-network-information is
  // installed which overwrites the native navigator.onLine value and
  // defines navigator.connection.
  (Zi() || Sr() || "connection" in navigator) ? navigator.onLine : !0;
}
function ts() {
  if (typeof navigator > "u")
    return null;
  const n = navigator;
  return (
    // Most reliable, but only supported in Chrome/Firefox.
    n.languages && n.languages[0] || // Supported in most browsers, but returns the language of the browser
    // UI, not the language set in browser settings.
    n.language || // Couldn't determine language.
    null
  );
}
class Pe {
  constructor(e, t) {
    this.shortDelay = e, this.longDelay = t, F(t > e, "Short delay should be less than long delay!"), this.isMobile = vr() || kr();
  }
  get() {
    return es() ? this.isMobile ? this.longDelay : this.shortDelay : Math.min(5e3, this.shortDelay);
  }
}
function kt(n, e) {
  F(n.emulator, "Emulator should always be set here");
  const { url: t } = n.emulator;
  return e ? `${t}${e.startsWith("/") ? e.slice(1) : e}` : t;
}
class On {
  static initialize(e, t, r) {
    this.fetchImpl = e, t && (this.headersImpl = t), r && (this.responseImpl = r);
  }
  static fetch() {
    if (this.fetchImpl)
      return this.fetchImpl;
    if (typeof self < "u" && "fetch" in self)
      return self.fetch;
    if (typeof globalThis < "u" && globalThis.fetch)
      return globalThis.fetch;
    if (typeof fetch < "u")
      return fetch;
    M("Could not find fetch implementation, make sure you call FetchProvider.initialize() with an appropriate polyfill");
  }
  static headers() {
    if (this.headersImpl)
      return this.headersImpl;
    if (typeof self < "u" && "Headers" in self)
      return self.Headers;
    if (typeof globalThis < "u" && globalThis.Headers)
      return globalThis.Headers;
    if (typeof Headers < "u")
      return Headers;
    M("Could not find Headers implementation, make sure you call FetchProvider.initialize() with an appropriate polyfill");
  }
  static response() {
    if (this.responseImpl)
      return this.responseImpl;
    if (typeof self < "u" && "Response" in self)
      return self.Response;
    if (typeof globalThis < "u" && globalThis.Response)
      return globalThis.Response;
    if (typeof Response < "u")
      return Response;
    M("Could not find Response implementation, make sure you call FetchProvider.initialize() with an appropriate polyfill");
  }
}
const ns = {
  // Custom token errors.
  CREDENTIAL_MISMATCH: "custom-token-mismatch",
  // This can only happen if the SDK sends a bad request.
  MISSING_CUSTOM_TOKEN: "internal-error",
  // Create Auth URI errors.
  INVALID_IDENTIFIER: "invalid-email",
  // This can only happen if the SDK sends a bad request.
  MISSING_CONTINUE_URI: "internal-error",
  // Sign in with email and password errors (some apply to sign up too).
  INVALID_PASSWORD: "wrong-password",
  // This can only happen if the SDK sends a bad request.
  MISSING_PASSWORD: "missing-password",
  // Thrown if Email Enumeration Protection is enabled in the project and the email or password is
  // invalid.
  INVALID_LOGIN_CREDENTIALS: "invalid-credential",
  // Sign up with email and password errors.
  EMAIL_EXISTS: "email-already-in-use",
  PASSWORD_LOGIN_DISABLED: "operation-not-allowed",
  // Verify assertion for sign in with credential errors:
  INVALID_IDP_RESPONSE: "invalid-credential",
  INVALID_PENDING_TOKEN: "invalid-credential",
  FEDERATED_USER_ID_ALREADY_LINKED: "credential-already-in-use",
  // This can only happen if the SDK sends a bad request.
  MISSING_REQ_TYPE: "internal-error",
  // Send Password reset email errors:
  EMAIL_NOT_FOUND: "user-not-found",
  RESET_PASSWORD_EXCEED_LIMIT: "too-many-requests",
  EXPIRED_OOB_CODE: "expired-action-code",
  INVALID_OOB_CODE: "invalid-action-code",
  // This can only happen if the SDK sends a bad request.
  MISSING_OOB_CODE: "internal-error",
  // Operations that require ID token in request:
  CREDENTIAL_TOO_OLD_LOGIN_AGAIN: "requires-recent-login",
  INVALID_ID_TOKEN: "invalid-user-token",
  TOKEN_EXPIRED: "user-token-expired",
  USER_NOT_FOUND: "user-token-expired",
  // Other errors.
  TOO_MANY_ATTEMPTS_TRY_LATER: "too-many-requests",
  PASSWORD_DOES_NOT_MEET_REQUIREMENTS: "password-does-not-meet-requirements",
  // Phone Auth related errors.
  INVALID_CODE: "invalid-verification-code",
  INVALID_SESSION_INFO: "invalid-verification-id",
  INVALID_TEMPORARY_PROOF: "invalid-credential",
  MISSING_SESSION_INFO: "missing-verification-id",
  SESSION_EXPIRED: "code-expired",
  // Other action code errors when additional settings passed.
  // MISSING_CONTINUE_URI is getting mapped to INTERNAL_ERROR above.
  // This is OK as this error will be caught by client side validation.
  MISSING_ANDROID_PACKAGE_NAME: "missing-android-pkg-name",
  UNAUTHORIZED_DOMAIN: "unauthorized-continue-uri",
  // getProjectConfig errors when clientId is passed.
  INVALID_OAUTH_CLIENT_ID: "invalid-oauth-client-id",
  // User actions (sign-up or deletion) disabled errors.
  ADMIN_ONLY_OPERATION: "admin-restricted-operation",
  // Multi factor related errors.
  INVALID_MFA_PENDING_CREDENTIAL: "invalid-multi-factor-session",
  MFA_ENROLLMENT_NOT_FOUND: "multi-factor-info-not-found",
  MISSING_MFA_ENROLLMENT_ID: "missing-multi-factor-info",
  MISSING_MFA_PENDING_CREDENTIAL: "missing-multi-factor-session",
  SECOND_FACTOR_EXISTS: "second-factor-already-in-use",
  SECOND_FACTOR_LIMIT_EXCEEDED: "maximum-second-factor-count-exceeded",
  // Blocking functions related errors.
  BLOCKING_FUNCTION_ERROR_RESPONSE: "internal-error",
  // Recaptcha related errors.
  RECAPTCHA_NOT_ENABLED: "recaptcha-not-enabled",
  MISSING_RECAPTCHA_TOKEN: "missing-recaptcha-token",
  INVALID_RECAPTCHA_TOKEN: "invalid-recaptcha-token",
  INVALID_RECAPTCHA_ACTION: "invalid-recaptcha-action",
  MISSING_CLIENT_TYPE: "missing-client-type",
  MISSING_RECAPTCHA_VERSION: "missing-recaptcha-version",
  INVALID_RECAPTCHA_VERSION: "invalid-recaptcha-version",
  INVALID_REQ_TYPE: "invalid-req-type"
  /* AuthErrorCode.INVALID_REQ_TYPE */
};
const rs = [
  "/v1/accounts:signInWithCustomToken",
  "/v1/accounts:signInWithEmailLink",
  "/v1/accounts:signInWithIdp",
  "/v1/accounts:signInWithPassword",
  "/v1/accounts:signInWithPhoneNumber",
  "/v1/token"
  /* Endpoint.TOKEN */
], is = new Pe(3e4, 6e4);
function $(n, e) {
  return n.tenantId && !e.tenantId ? {
    ...e,
    tenantId: n.tenantId
  } : e;
}
async function V(n, e, t, r, i = {}) {
  return Nn(n, i, async () => {
    let s = {}, o = {};
    r && (e === "GET" ? o = r : s = {
      body: JSON.stringify(r)
    });
    const a = ke({
      ...o,
      key: n.config.apiKey
    }).slice(1), c = await n._getAdditionalHeaders();
    c[
      "Content-Type"
      /* HttpHeader.CONTENT_TYPE */
    ] = "application/json", n.languageCode && (c[
      "X-Firebase-Locale"
      /* HttpHeader.X_FIREBASE_LOCALE */
    ] = n.languageCode);
    const l = {
      method: e,
      headers: c,
      ...s
    };
    return Tr() || (l.referrerPolicy = "strict-origin-when-cross-origin"), n.emulatorConfig && Et(n.emulatorConfig.host) && (l.credentials = "include"), On.fetch()(await Dn(n, n.config.apiHost, t, a), l);
  });
}
async function Nn(n, e, t) {
  n._canInitEmulator = !1;
  const r = { ...ns, ...e };
  try {
    const i = new os(n), s = await Promise.race([
      t(),
      i.promise
    ]);
    i.clearNetworkTimeout();
    const o = await s.json();
    if ("needConfirmation" in o)
      throw xe(n, "account-exists-with-different-credential", o);
    if (s.ok && !("errorMessage" in o))
      return o;
    {
      const a = s.ok ? o.errorMessage : o.error.message, [c, l] = a.split(" : ");
      if (c === "FEDERATED_USER_ID_ALREADY_LINKED")
        throw xe(n, "credential-already-in-use", o);
      if (c === "EMAIL_EXISTS")
        throw xe(n, "email-already-in-use", o);
      if (c === "USER_DISABLED")
        throw xe(n, "user-disabled", o);
      const f = r[c] || c.toLowerCase().replace(/[_\s]+/g, "-");
      if (l)
        throw Tt(n, f, l);
      C(n, f);
    }
  } catch (i) {
    if (i instanceof Y)
      throw i;
    C(n, "network-request-failed", { message: String(i) });
  }
}
async function Ae(n, e, t, r, i = {}) {
  const s = await V(n, e, t, r, i);
  return "mfaPendingCredential" in s && C(n, "multi-factor-auth-required", {
    _serverResponse: s
  }), s;
}
async function Dn(n, e, t, r) {
  const i = `${e}${t}?${r}`, s = n, o = s.config.emulator ? kt(n.config, i) : `${n.config.apiScheme}://${i}`;
  return rs.includes(t) && (await s._persistenceManagerAvailable, s._getPersistenceType() === "COOKIE") ? s._getPersistence()._getFinalTarget(o).toString() : o;
}
function ss(n) {
  switch (n) {
    case "ENFORCE":
      return "ENFORCE";
    case "AUDIT":
      return "AUDIT";
    case "OFF":
      return "OFF";
    default:
      return "ENFORCEMENT_STATE_UNSPECIFIED";
  }
}
class os {
  clearNetworkTimeout() {
    clearTimeout(this.timer);
  }
  constructor(e) {
    this.auth = e, this.timer = null, this.promise = new Promise((t, r) => {
      this.timer = setTimeout(() => r(A(
        this.auth,
        "network-request-failed"
        /* AuthErrorCode.NETWORK_REQUEST_FAILED */
      )), is.get());
    });
  }
}
function xe(n, e, t) {
  const r = {
    appName: n.name
  };
  t.email && (r.email = t.email), t.phoneNumber && (r.phoneNumber = t.phoneNumber);
  const i = A(n, e, r);
  return i.customData._tokenResponse = t, i;
}
function jt(n) {
  return n !== void 0 && n.enterprise !== void 0;
}
class as {
  constructor(e) {
    if (this.siteKey = "", this.recaptchaEnforcementState = [], e.recaptchaKey === void 0)
      throw new Error("recaptchaKey undefined");
    this.siteKey = e.recaptchaKey.split("/")[3], this.recaptchaEnforcementState = e.recaptchaEnforcementState;
  }
  /**
   * Returns the reCAPTCHA Enterprise enforcement state for the given provider.
   *
   * @param providerStr - The provider whose enforcement state is to be returned.
   * @returns The reCAPTCHA Enterprise enforcement state for the given provider.
   */
  getProviderEnforcementState(e) {
    if (!this.recaptchaEnforcementState || this.recaptchaEnforcementState.length === 0)
      return null;
    for (const t of this.recaptchaEnforcementState)
      if (t.provider && t.provider === e)
        return ss(t.enforcementState);
    return null;
  }
  /**
   * Returns true if the reCAPTCHA Enterprise enforcement state for the provider is set to ENFORCE or AUDIT.
   *
   * @param providerStr - The provider whose enablement state is to be returned.
   * @returns Whether or not reCAPTCHA Enterprise protection is enabled for the given provider.
   */
  isProviderEnabled(e) {
    return this.getProviderEnforcementState(e) === "ENFORCE" || this.getProviderEnforcementState(e) === "AUDIT";
  }
  /**
   * Returns true if reCAPTCHA Enterprise protection is enabled in at least one provider, otherwise
   * returns false.
   *
   * @returns Whether or not reCAPTCHA Enterprise protection is enabled for at least one provider.
   */
  isAnyProviderEnabled() {
    return this.isProviderEnabled(
      "EMAIL_PASSWORD_PROVIDER"
      /* RecaptchaAuthProvider.EMAIL_PASSWORD_PROVIDER */
    ) || this.isProviderEnabled(
      "PHONE_PROVIDER"
      /* RecaptchaAuthProvider.PHONE_PROVIDER */
    );
  }
}
async function cs(n, e) {
  return V(n, "GET", "/v2/recaptchaConfig", $(n, e));
}
async function ls(n, e) {
  return V(n, "POST", "/v1/accounts:delete", e);
}
async function ze(n, e) {
  return V(n, "POST", "/v1/accounts:lookup", e);
}
function ye(n) {
  if (n)
    try {
      const e = new Date(Number(n));
      if (!isNaN(e.getTime()))
        return e.toUTCString();
    } catch {
    }
}
async function us(n, e = !1) {
  const t = X(n), r = await t.getIdToken(e), i = Ct(r);
  d(
    i && i.exp && i.auth_time && i.iat,
    t.auth,
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  );
  const s = typeof i.firebase == "object" ? i.firebase : void 0, o = s?.sign_in_provider;
  return {
    claims: i,
    token: r,
    authTime: ye(at(i.auth_time)),
    issuedAtTime: ye(at(i.iat)),
    expirationTime: ye(at(i.exp)),
    signInProvider: o || null,
    signInSecondFactor: s?.sign_in_second_factor || null
  };
}
function at(n) {
  return Number(n) * 1e3;
}
function Ct(n) {
  const [e, t, r] = n.split(".");
  if (e === void 0 || t === void 0 || r === void 0)
    return Be("JWT malformed, contained fewer than 3 sections"), null;
  try {
    const i = gn(t);
    return i ? JSON.parse(i) : (Be("Failed to decode base64 JWT payload"), null);
  } catch (i) {
    return Be("Caught error parsing JWT payload as JSON", i?.toString()), null;
  }
}
function zt(n) {
  const e = Ct(n);
  return d(
    e,
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  ), d(
    typeof e.exp < "u",
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  ), d(
    typeof e.iat < "u",
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  ), Number(e.exp) - Number(e.iat);
}
async function ve(n, e, t = !1) {
  if (t)
    return e;
  try {
    return await e;
  } catch (r) {
    throw Ln(r) && n.auth.currentUser === n && await n.auth.signOut(), r;
  }
}
function Ln(n) {
  return n instanceof Y ? n.code === "auth/user-disabled" || n.code === "auth/user-token-expired" : !1;
}
class ds {
  constructor(e) {
    this.user = e, this.isRunning = !1, this.timerId = null, this.errorBackoff = 3e4;
  }
  _start() {
    this.isRunning || (this.isRunning = !0, this.schedule());
  }
  _stop() {
    this.isRunning && (this.isRunning = !1, this.timerId !== null && clearTimeout(this.timerId));
  }
  getInterval(e) {
    if (e) {
      const t = this.errorBackoff;
      return this.errorBackoff = Math.min(
        this.errorBackoff * 2,
        96e4
        /* Duration.RETRY_BACKOFF_MAX */
      ), t;
    } else {
      this.errorBackoff = 3e4;
      const r = (this.user.stsTokenManager.expirationTime ?? 0) - Date.now() - 3e5;
      return Math.max(0, r);
    }
  }
  schedule(e = !1) {
    if (!this.isRunning)
      return;
    const t = this.getInterval(e);
    this.timerId = setTimeout(async () => {
      await this.iteration();
    }, t);
  }
  async iteration() {
    try {
      await this.user.getIdToken(!0);
    } catch (e) {
      e?.code === "auth/network-request-failed" && this.schedule(
        /* wasError */
        !0
      );
      return;
    }
    this.schedule();
  }
}
class _t {
  constructor(e, t) {
    this.createdAt = e, this.lastLoginAt = t, this._initializeTime();
  }
  _initializeTime() {
    this.lastSignInTime = ye(this.lastLoginAt), this.creationTime = ye(this.createdAt);
  }
  _copy(e) {
    this.createdAt = e.createdAt, this.lastLoginAt = e.lastLoginAt, this._initializeTime();
  }
  toJSON() {
    return {
      createdAt: this.createdAt,
      lastLoginAt: this.lastLoginAt
    };
  }
}
async function Ge(n) {
  const e = n.auth, t = await n.getIdToken(), r = await ve(n, ze(e, { idToken: t }));
  d(
    r?.users.length,
    e,
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  );
  const i = r.users[0];
  n._notifyReloadListener(i);
  const s = i.providerUserInfo?.length ? Mn(i.providerUserInfo) : [], o = fs(n.providerData, s), a = n.isAnonymous, c = !(n.email && i.passwordHash) && !o?.length, l = a ? c : !1, f = {
    uid: i.localId,
    displayName: i.displayName || null,
    photoURL: i.photoUrl || null,
    email: i.email || null,
    emailVerified: i.emailVerified || !1,
    phoneNumber: i.phoneNumber || null,
    tenantId: i.tenantId || null,
    providerData: o,
    metadata: new _t(i.createdAt, i.lastLoginAt),
    isAnonymous: l
  };
  Object.assign(n, f);
}
async function hs(n) {
  const e = X(n);
  await Ge(e), await e.auth._persistUserIfCurrent(e), e.auth._notifyListenersIfCurrent(e);
}
function fs(n, e) {
  return [...n.filter((r) => !e.some((i) => i.providerId === r.providerId)), ...e];
}
function Mn(n) {
  return n.map(({ providerId: e, ...t }) => ({
    providerId: e,
    uid: t.rawId || "",
    displayName: t.displayName || null,
    email: t.email || null,
    phoneNumber: t.phoneNumber || null,
    photoURL: t.photoUrl || null
  }));
}
async function ps(n, e) {
  const t = await Nn(n, {}, async () => {
    const r = ke({
      grant_type: "refresh_token",
      refresh_token: e
    }).slice(1), { tokenApiHost: i, apiKey: s } = n.config, o = await Dn(n, i, "/v1/token", `key=${s}`), a = await n._getAdditionalHeaders();
    a[
      "Content-Type"
      /* HttpHeader.CONTENT_TYPE */
    ] = "application/x-www-form-urlencoded";
    const c = {
      method: "POST",
      headers: a,
      body: r
    };
    return n.emulatorConfig && Et(n.emulatorConfig.host) && (c.credentials = "include"), On.fetch()(o, c);
  });
  return {
    accessToken: t.access_token,
    expiresIn: t.expires_in,
    refreshToken: t.refresh_token
  };
}
async function gs(n, e) {
  return V(n, "POST", "/v2/accounts:revokeToken", $(n, e));
}
class ce {
  constructor() {
    this.refreshToken = null, this.accessToken = null, this.expirationTime = null;
  }
  get isExpired() {
    return !this.expirationTime || Date.now() > this.expirationTime - 3e5;
  }
  updateFromServerResponse(e) {
    d(
      e.idToken,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), d(
      typeof e.idToken < "u",
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), d(
      typeof e.refreshToken < "u",
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    );
    const t = "expiresIn" in e && typeof e.expiresIn < "u" ? Number(e.expiresIn) : zt(e.idToken);
    this.updateTokensAndExpiration(e.idToken, e.refreshToken, t);
  }
  updateFromIdToken(e) {
    d(
      e.length !== 0,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    );
    const t = zt(e);
    this.updateTokensAndExpiration(e, null, t);
  }
  async getToken(e, t = !1) {
    return !t && this.accessToken && !this.isExpired ? this.accessToken : (d(
      this.refreshToken,
      e,
      "user-token-expired"
      /* AuthErrorCode.TOKEN_EXPIRED */
    ), this.refreshToken ? (await this.refresh(e, this.refreshToken), this.accessToken) : null);
  }
  clearRefreshToken() {
    this.refreshToken = null;
  }
  async refresh(e, t) {
    const { accessToken: r, refreshToken: i, expiresIn: s } = await ps(e, t);
    this.updateTokensAndExpiration(r, i, Number(s));
  }
  updateTokensAndExpiration(e, t, r) {
    this.refreshToken = t || null, this.accessToken = e || null, this.expirationTime = Date.now() + r * 1e3;
  }
  static fromJSON(e, t) {
    const { refreshToken: r, accessToken: i, expirationTime: s } = t, o = new ce();
    return r && (d(typeof r == "string", "internal-error", {
      appName: e
    }), o.refreshToken = r), i && (d(typeof i == "string", "internal-error", {
      appName: e
    }), o.accessToken = i), s && (d(typeof s == "number", "internal-error", {
      appName: e
    }), o.expirationTime = s), o;
  }
  toJSON() {
    return {
      refreshToken: this.refreshToken,
      accessToken: this.accessToken,
      expirationTime: this.expirationTime
    };
  }
  _assign(e) {
    this.accessToken = e.accessToken, this.refreshToken = e.refreshToken, this.expirationTime = e.expirationTime;
  }
  _clone() {
    return Object.assign(new ce(), this.toJSON());
  }
  _performRefresh() {
    return M("not implemented");
  }
}
function W(n, e) {
  d(typeof n == "string" || typeof n > "u", "internal-error", { appName: e });
}
class k {
  constructor({ uid: e, auth: t, stsTokenManager: r, ...i }) {
    this.providerId = "firebase", this.proactiveRefresh = new ds(this), this.reloadUserInfo = null, this.reloadListener = null, this.uid = e, this.auth = t, this.stsTokenManager = r, this.accessToken = r.accessToken, this.displayName = i.displayName || null, this.email = i.email || null, this.emailVerified = i.emailVerified || !1, this.phoneNumber = i.phoneNumber || null, this.photoURL = i.photoURL || null, this.isAnonymous = i.isAnonymous || !1, this.tenantId = i.tenantId || null, this.providerData = i.providerData ? [...i.providerData] : [], this.metadata = new _t(i.createdAt || void 0, i.lastLoginAt || void 0);
  }
  async getIdToken(e) {
    const t = await ve(this, this.stsTokenManager.getToken(this.auth, e));
    return d(
      t,
      this.auth,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), this.accessToken !== t && (this.accessToken = t, await this.auth._persistUserIfCurrent(this), this.auth._notifyListenersIfCurrent(this)), t;
  }
  getIdTokenResult(e) {
    return us(this, e);
  }
  reload() {
    return hs(this);
  }
  _assign(e) {
    this !== e && (d(
      this.uid === e.uid,
      this.auth,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), this.displayName = e.displayName, this.photoURL = e.photoURL, this.email = e.email, this.emailVerified = e.emailVerified, this.phoneNumber = e.phoneNumber, this.isAnonymous = e.isAnonymous, this.tenantId = e.tenantId, this.providerData = e.providerData.map((t) => ({ ...t })), this.metadata._copy(e.metadata), this.stsTokenManager._assign(e.stsTokenManager));
  }
  _clone(e) {
    const t = new k({
      ...this,
      auth: e,
      stsTokenManager: this.stsTokenManager._clone()
    });
    return t.metadata._copy(this.metadata), t;
  }
  _onReload(e) {
    d(
      !this.reloadListener,
      this.auth,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), this.reloadListener = e, this.reloadUserInfo && (this._notifyReloadListener(this.reloadUserInfo), this.reloadUserInfo = null);
  }
  _notifyReloadListener(e) {
    this.reloadListener ? this.reloadListener(e) : this.reloadUserInfo = e;
  }
  _startProactiveRefresh() {
    this.proactiveRefresh._start();
  }
  _stopProactiveRefresh() {
    this.proactiveRefresh._stop();
  }
  async _updateTokensIfNecessary(e, t = !1) {
    let r = !1;
    e.idToken && e.idToken !== this.stsTokenManager.accessToken && (this.stsTokenManager.updateFromServerResponse(e), r = !0), t && await Ge(this), await this.auth._persistUserIfCurrent(this), r && this.auth._notifyListenersIfCurrent(this);
  }
  async delete() {
    if (S(this.auth.app))
      return Promise.reject(x(this.auth));
    const e = await this.getIdToken();
    return await ve(this, ls(this.auth, { idToken: e })), this.stsTokenManager.clearRefreshToken(), this.auth.signOut();
  }
  toJSON() {
    return {
      uid: this.uid,
      email: this.email || void 0,
      emailVerified: this.emailVerified,
      displayName: this.displayName || void 0,
      isAnonymous: this.isAnonymous,
      photoURL: this.photoURL || void 0,
      phoneNumber: this.phoneNumber || void 0,
      tenantId: this.tenantId || void 0,
      providerData: this.providerData.map((e) => ({ ...e })),
      stsTokenManager: this.stsTokenManager.toJSON(),
      // Redirect event ID must be maintained in case there is a pending
      // redirect event.
      _redirectEventId: this._redirectEventId,
      ...this.metadata.toJSON(),
      // Required for compatibility with the legacy SDK (go/firebase-auth-sdk-persistence-parsing):
      apiKey: this.auth.config.apiKey,
      appName: this.auth.name
      // Missing authDomain will be tolerated by the legacy SDK.
      // stsTokenManager.apiKey isn't actually required (despite the legacy SDK persisting it).
    };
  }
  get refreshToken() {
    return this.stsTokenManager.refreshToken || "";
  }
  static _fromJSON(e, t) {
    const r = t.displayName ?? void 0, i = t.email ?? void 0, s = t.phoneNumber ?? void 0, o = t.photoURL ?? void 0, a = t.tenantId ?? void 0, c = t._redirectEventId ?? void 0, l = t.createdAt ?? void 0, f = t.lastLoginAt ?? void 0, { uid: g, emailVerified: h, isAnonymous: _, providerData: y, stsTokenManager: H } = t;
    d(
      g && H,
      e,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    );
    const pe = ce.fromJSON(this.name, H);
    d(
      typeof g == "string",
      e,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), W(r, e.name), W(i, e.name), d(
      typeof h == "boolean",
      e,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), d(
      typeof _ == "boolean",
      e,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), W(s, e.name), W(o, e.name), W(a, e.name), W(c, e.name), W(l, e.name), W(f, e.name);
    const N = new k({
      uid: g,
      auth: e,
      email: i,
      emailVerified: h,
      displayName: r,
      isAnonymous: _,
      photoURL: o,
      phoneNumber: s,
      tenantId: a,
      stsTokenManager: pe,
      createdAt: l,
      lastLoginAt: f
    });
    return y && Array.isArray(y) && (N.providerData = y.map((P) => ({ ...P }))), c && (N._redirectEventId = c), N;
  }
  /**
   * Initialize a User from an idToken server response
   * @param auth
   * @param idTokenResponse
   */
  static async _fromIdTokenResponse(e, t, r = !1) {
    const i = new ce();
    i.updateFromServerResponse(t);
    const s = new k({
      uid: t.localId,
      auth: e,
      stsTokenManager: i,
      isAnonymous: r
    });
    return await Ge(s), s;
  }
  /**
   * Initialize a User from an idToken server response
   * @param auth
   * @param idTokenResponse
   */
  static async _fromGetAccountInfoResponse(e, t, r) {
    const i = t.users[0];
    d(
      i.localId !== void 0,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    );
    const s = i.providerUserInfo !== void 0 ? Mn(i.providerUserInfo) : [], o = !(i.email && i.passwordHash) && !s?.length, a = new ce();
    a.updateFromIdToken(r);
    const c = new k({
      uid: i.localId,
      auth: e,
      stsTokenManager: a,
      isAnonymous: o
    }), l = {
      uid: i.localId,
      displayName: i.displayName || null,
      photoURL: i.photoUrl || null,
      email: i.email || null,
      emailVerified: i.emailVerified || !1,
      phoneNumber: i.phoneNumber || null,
      tenantId: i.tenantId || null,
      providerData: s,
      metadata: new _t(i.createdAt, i.lastLoginAt),
      isAnonymous: !(i.email && i.passwordHash) && !s?.length
    };
    return Object.assign(c, l), c;
  }
}
const Gt = /* @__PURE__ */ new Map();
function U(n) {
  F(n instanceof Function, "Expected a class definition");
  let e = Gt.get(n);
  return e ? (F(e instanceof n, "Instance stored in cache mismatched with class"), e) : (e = new n(), Gt.set(n, e), e);
}
class Un {
  constructor() {
    this.type = "NONE", this.storage = {};
  }
  async _isAvailable() {
    return !0;
  }
  async _set(e, t) {
    this.storage[e] = t;
  }
  async _get(e) {
    const t = this.storage[e];
    return t === void 0 ? null : t;
  }
  async _remove(e) {
    delete this.storage[e];
  }
  _addListener(e, t) {
  }
  _removeListener(e, t) {
  }
}
Un.type = "NONE";
const qt = Un;
function $e(n, e, t) {
  return `firebase:${n}:${e}:${t}`;
}
class te {
  constructor(e, t, r) {
    this.persistence = e, this.auth = t, this.userKey = r;
    const { config: i, name: s } = this.auth;
    this.fullUserKey = $e(this.userKey, i.apiKey, s), this.fullPersistenceKey = $e("persistence", i.apiKey, s), this.boundEventHandler = t._onStorageEvent.bind(t);
    try {
      this.persistence._addListener(this.fullUserKey, this.boundEventHandler);
    } catch {
    }
  }
  setCurrentUser(e) {
    return this.persistence._set(this.fullUserKey, e.toJSON());
  }
  async getCurrentUser() {
    const e = await this.persistence._get(this.fullUserKey);
    if (!e)
      return null;
    if (typeof e == "string") {
      const t = await ze(this.auth, { idToken: e }).catch(() => {
      });
      return t ? k._fromGetAccountInfoResponse(this.auth, t, e) : null;
    }
    return k._fromJSON(this.auth, e);
  }
  removeCurrentUser() {
    return this.persistence._remove(this.fullUserKey);
  }
  savePersistenceForRedirect() {
    return this.persistence._set(this.fullPersistenceKey, this.persistence.type);
  }
  async setPersistence(e) {
    if (this.persistence === e)
      return;
    const t = await this.getCurrentUser();
    if (await this.removeCurrentUser(), this.persistence = e, t)
      return this.setCurrentUser(t);
  }
  delete() {
    try {
      this.persistence._removeListener(this.fullUserKey, this.boundEventHandler);
    } catch {
    }
  }
  static async create(e, t, r = "authUser") {
    if (!t.length)
      return new te(U(qt), e, r);
    const i = $e(r, e.config.apiKey, e.name);
    let s = null, o = null;
    const a = /* @__PURE__ */ new Set();
    for (const h of t) {
      let _ = null;
      try {
        _ = await h._get(i);
      } catch {
        a.add(h);
        continue;
      }
      try {
        if (_) {
          let y;
          if (typeof _ == "string") {
            const H = await ze(e, {
              idToken: _
            }).catch(() => {
            });
            if (!H)
              break;
            y = await k._fromGetAccountInfoResponse(e, H, _);
          } else
            y = k._fromJSON(e, _);
          s = y, o = h;
          break;
        }
      } catch {
      }
    }
    const c = (await Promise.all(t.map(async (h) => {
      try {
        if (await h._isAvailable())
          return h;
        h._lastProbeTimedOut && a.add(h);
      } catch {
        return;
      }
    }))).filter((h) => h);
    let l = c[0] || U(qt), f = null;
    o && s && (o !== l && (f = s), l = o);
    const g = c.filter((h) => h._shouldAllowMigration);
    return !l._shouldAllowMigration || !g.length ? new te(l, e, r) : (l = g[0], f && await l._set(i, f.toJSON()), await Promise.all(t.map(async (h) => {
      if (h !== l && !a.has(h))
        try {
          await h._remove(i);
        } catch {
        }
    })), new te(l, e, r));
  }
}
function Kt(n) {
  const e = n.toLowerCase();
  if (e.includes("opera/") || e.includes("opr/") || e.includes("opios/"))
    return "Opera";
  if ($n(e))
    return "IEMobile";
  if (e.includes("msie") || e.includes("trident/"))
    return "IE";
  if (e.includes("edge/"))
    return "Edge";
  if (xn(e))
    return "Firefox";
  if (e.includes("silk/"))
    return "Silk";
  if (Hn(e))
    return "Blackberry";
  if (Wn(e))
    return "Webos";
  if (Fn(e))
    return "Safari";
  if ((e.includes("chrome/") || Bn(e)) && !e.includes("edge/"))
    return "Chrome";
  if (Vn(e))
    return "Android";
  {
    const t = /([a-zA-Z\d\.]+)\/[a-zA-Z\d\.]*$/, r = n.match(t);
    if (r?.length === 2)
      return r[1];
  }
  return "Other";
}
function xn(n = w()) {
  return /firefox\//i.test(n);
}
function Fn(n = w()) {
  const e = n.toLowerCase();
  return e.includes("safari/") && !e.includes("chrome/") && !e.includes("crios/") && !e.includes("android");
}
function Bn(n = w()) {
  return /crios\//i.test(n);
}
function $n(n = w()) {
  return /iemobile/i.test(n);
}
function Vn(n = w()) {
  return /android/i.test(n);
}
function Hn(n = w()) {
  return /blackberry/i.test(n);
}
function Wn(n = w()) {
  return /webos/i.test(n);
}
function Pt(n = w()) {
  return /iphone|ipad|ipod/i.test(n) || /macintosh/i.test(n) && /mobile/i.test(n);
}
function ms(n = w()) {
  return Pt(n) && !!window.navigator?.standalone;
}
function _s() {
  return Cr() && document.documentMode === 10;
}
function jn(n = w()) {
  return Pt(n) || Vn(n) || Wn(n) || Hn(n) || /windows phone/i.test(n) || $n(n);
}
function zn(n, e = []) {
  let t;
  switch (n) {
    case "Browser":
      t = Kt(w());
      break;
    case "Worker":
      t = `${Kt(w())}-${n}`;
      break;
    default:
      t = n;
  }
  const r = e.length ? e.join(",") : "FirebaseCore-web";
  return `${t}/JsCore/${Ce}/${r}`;
}
class ys {
  constructor(e) {
    this.auth = e, this.queue = [];
  }
  pushCallback(e, t) {
    const r = (s) => new Promise((o, a) => {
      try {
        const c = e(s);
        o(c);
      } catch (c) {
        a(c);
      }
    });
    r.onAbort = t, this.queue.push(r);
    const i = this.queue.length - 1;
    return () => {
      this.queue[i] = () => Promise.resolve();
    };
  }
  async runMiddleware(e) {
    if (this.auth.currentUser === e)
      return;
    const t = [];
    try {
      for (const r of this.queue)
        await r(e), r.onAbort && t.push(r.onAbort);
    } catch (r) {
      t.reverse();
      for (const i of t)
        try {
          i();
        } catch {
        }
      throw this.auth._errorFactory.create("login-blocked", {
        originalMessage: r?.message
      });
    }
  }
}
async function ws(n, e = {}) {
  return V(n, "GET", "/v2/passwordPolicy", $(n, e));
}
const Is = 6;
class bs {
  constructor(e) {
    const t = e.customStrengthOptions;
    this.customStrengthOptions = {}, this.customStrengthOptions.minPasswordLength = t.minPasswordLength ?? Is, t.maxPasswordLength && (this.customStrengthOptions.maxPasswordLength = t.maxPasswordLength), t.containsLowercaseCharacter !== void 0 && (this.customStrengthOptions.containsLowercaseLetter = t.containsLowercaseCharacter), t.containsUppercaseCharacter !== void 0 && (this.customStrengthOptions.containsUppercaseLetter = t.containsUppercaseCharacter), t.containsNumericCharacter !== void 0 && (this.customStrengthOptions.containsNumericCharacter = t.containsNumericCharacter), t.containsNonAlphanumericCharacter !== void 0 && (this.customStrengthOptions.containsNonAlphanumericCharacter = t.containsNonAlphanumericCharacter), this.enforcementState = e.enforcementState, this.enforcementState === "ENFORCEMENT_STATE_UNSPECIFIED" && (this.enforcementState = "OFF"), this.allowedNonAlphanumericCharacters = e.allowedNonAlphanumericCharacters?.join("") ?? "", this.forceUpgradeOnSignin = e.forceUpgradeOnSignin ?? !1, this.schemaVersion = e.schemaVersion;
  }
  validatePassword(e) {
    const t = {
      isValid: !0,
      passwordPolicy: this
    };
    return this.validatePasswordLengthOptions(e, t), this.validatePasswordCharacterOptions(e, t), t.isValid && (t.isValid = t.meetsMinPasswordLength ?? !0), t.isValid && (t.isValid = t.meetsMaxPasswordLength ?? !0), t.isValid && (t.isValid = t.containsLowercaseLetter ?? !0), t.isValid && (t.isValid = t.containsUppercaseLetter ?? !0), t.isValid && (t.isValid = t.containsNumericCharacter ?? !0), t.isValid && (t.isValid = t.containsNonAlphanumericCharacter ?? !0), t;
  }
  /**
   * Validates that the password meets the length options for the policy.
   *
   * @param password Password to validate.
   * @param status Validation status.
   */
  validatePasswordLengthOptions(e, t) {
    const r = this.customStrengthOptions.minPasswordLength, i = this.customStrengthOptions.maxPasswordLength;
    r && (t.meetsMinPasswordLength = e.length >= r), i && (t.meetsMaxPasswordLength = e.length <= i);
  }
  /**
   * Validates that the password meets the character options for the policy.
   *
   * @param password Password to validate.
   * @param status Validation status.
   */
  validatePasswordCharacterOptions(e, t) {
    this.updatePasswordCharacterOptionsStatuses(
      t,
      /* containsLowercaseCharacter= */
      !1,
      /* containsUppercaseCharacter= */
      !1,
      /* containsNumericCharacter= */
      !1,
      /* containsNonAlphanumericCharacter= */
      !1
    );
    let r;
    for (let i = 0; i < e.length; i++)
      r = e.charAt(i), this.updatePasswordCharacterOptionsStatuses(
        t,
        /* containsLowercaseCharacter= */
        r >= "a" && r <= "z",
        /* containsUppercaseCharacter= */
        r >= "A" && r <= "Z",
        /* containsNumericCharacter= */
        r >= "0" && r <= "9",
        /* containsNonAlphanumericCharacter= */
        this.allowedNonAlphanumericCharacters.includes(r)
      );
  }
  /**
   * Updates the running validation status with the statuses for the character options.
   * Expected to be called each time a character is processed to update each option status
   * based on the current character.
   *
   * @param status Validation status.
   * @param containsLowercaseCharacter Whether the character is a lowercase letter.
   * @param containsUppercaseCharacter Whether the character is an uppercase letter.
   * @param containsNumericCharacter Whether the character is a numeric character.
   * @param containsNonAlphanumericCharacter Whether the character is a non-alphanumeric character.
   */
  updatePasswordCharacterOptionsStatuses(e, t, r, i, s) {
    this.customStrengthOptions.containsLowercaseLetter && (e.containsLowercaseLetter || (e.containsLowercaseLetter = t)), this.customStrengthOptions.containsUppercaseLetter && (e.containsUppercaseLetter || (e.containsUppercaseLetter = r)), this.customStrengthOptions.containsNumericCharacter && (e.containsNumericCharacter || (e.containsNumericCharacter = i)), this.customStrengthOptions.containsNonAlphanumericCharacter && (e.containsNonAlphanumericCharacter || (e.containsNonAlphanumericCharacter = s));
  }
}
class Es {
  constructor(e, t, r, i) {
    this.app = e, this.heartbeatServiceProvider = t, this.appCheckServiceProvider = r, this.config = i, this.currentUser = null, this.emulatorConfig = null, this.operations = Promise.resolve(), this.authStateSubscription = new Jt(this), this.idTokenSubscription = new Jt(this), this.beforeStateQueue = new ys(this), this.redirectUser = null, this.isProactiveRefreshEnabled = !1, this.EXPECTED_PASSWORD_POLICY_SCHEMA_VERSION = 1, this._canInitEmulator = !0, this._isInitialized = !1, this._deleted = !1, this._initializationPromise = null, this._popupRedirectResolver = null, this._errorFactory = Rn, this._agentRecaptchaConfig = null, this._tenantRecaptchaConfigs = {}, this._projectPasswordPolicy = null, this._tenantPasswordPolicies = {}, this._resolvePersistenceManagerAvailable = void 0, this.lastNotifiedUid = void 0, this.languageCode = null, this.tenantId = null, this.settings = { appVerificationDisabledForTesting: !1 }, this.frameworks = [], this.name = e.name, this.clientVersion = i.sdkClientVersion, this._persistenceManagerAvailable = new Promise((s) => this._resolvePersistenceManagerAvailable = s);
  }
  _initializeWithPersistence(e, t) {
    return t && (this._popupRedirectResolver = U(t)), this._initializationPromise = this.queue(async () => {
      if (!this._deleted) {
        try {
          this.persistenceManager = await te.create(this, e);
        } catch (r) {
          Fe(`Failed to initialize persistence: ${r}`), this.persistenceManager = await te.create(this, []);
        } finally {
          this._resolvePersistenceManagerAvailable?.();
        }
        if (!this._deleted) {
          if (this._popupRedirectResolver?._shouldInitProactively)
            try {
              await this._popupRedirectResolver._initialize(this);
            } catch {
            }
          try {
            await this.initializeCurrentUser(t);
          } catch (r) {
            Fe(`Failed to initialize current user: ${r}`);
          }
          this.lastNotifiedUid = this.currentUser?.uid || null, !this._deleted && (this._isInitialized = !0);
        }
      }
    }), this._initializationPromise;
  }
  /**
   * If the persistence is changed in another window, the user manager will let us know
   */
  async _onStorageEvent() {
    if (this._deleted)
      return;
    const e = await this.assertedPersistence.getCurrentUser();
    if (!(!this.currentUser && !e)) {
      if (this.currentUser && e && this.currentUser.uid === e.uid) {
        this._currentUser._assign(e), await this.currentUser.getIdToken();
        return;
      }
      await this._updateCurrentUser(
        e,
        /* skipBeforeStateCallbacks */
        !0
      );
    }
  }
  async initializeCurrentUserFromIdToken(e) {
    try {
      const t = await ze(this, { idToken: e }), r = await k._fromGetAccountInfoResponse(this, t, e);
      await this.directlySetCurrentUser(r);
    } catch (t) {
      console.warn("FirebaseServerApp could not login user with provided authIdToken: ", t), await this.directlySetCurrentUser(null);
    }
  }
  async initializeCurrentUser(e) {
    if (S(this.app)) {
      const s = this.app.settings.authIdToken;
      return s ? new Promise((o) => {
        setTimeout(() => this.initializeCurrentUserFromIdToken(s).then(o, o));
      }) : this.directlySetCurrentUser(null);
    }
    const t = await this.assertedPersistence.getCurrentUser();
    let r = t, i = !1;
    if (e && this.config.authDomain) {
      await this.getOrInitRedirectPersistenceManager();
      const s = this.redirectUser?._redirectEventId, o = r?._redirectEventId, a = await this.tryRedirectSignIn(e);
      (!s || s === o) && a?.user && (r = a.user, i = !0);
    }
    if (!r)
      return this.directlySetCurrentUser(null);
    if (!r._redirectEventId) {
      if (i)
        try {
          await this.beforeStateQueue.runMiddleware(r);
        } catch (s) {
          r = t, this._popupRedirectResolver._overrideRedirectResult(this, () => Promise.reject(s));
        }
      return r ? this.reloadAndSetCurrentUserOrClear(r) : this.directlySetCurrentUser(null);
    }
    return d(
      this._popupRedirectResolver,
      this,
      "argument-error"
      /* AuthErrorCode.ARGUMENT_ERROR */
    ), await this.getOrInitRedirectPersistenceManager(), this.redirectUser && this.redirectUser._redirectEventId === r._redirectEventId ? this.directlySetCurrentUser(r) : this.reloadAndSetCurrentUserOrClear(r);
  }
  async tryRedirectSignIn(e) {
    let t = null;
    try {
      t = await this._popupRedirectResolver._completeRedirectFn(this, e, !0);
    } catch {
      await this._setRedirectUser(null);
    }
    return t;
  }
  async reloadAndSetCurrentUserOrClear(e) {
    try {
      await Ge(e);
    } catch (t) {
      if (Ln(t))
        return this.directlySetCurrentUser(null);
    }
    return this.directlySetCurrentUser(e);
  }
  useDeviceLanguage() {
    this.languageCode = ts();
  }
  async _delete() {
    this._deleted = !0;
  }
  async updateCurrentUser(e) {
    if (S(this.app))
      return Promise.reject(x(this));
    const t = e ? X(e) : null;
    return t && d(
      t.auth.config.apiKey === this.config.apiKey,
      this,
      "invalid-user-token"
      /* AuthErrorCode.INVALID_AUTH */
    ), this._updateCurrentUser(t && t._clone(this));
  }
  async _updateCurrentUser(e, t = !1) {
    if (!this._deleted)
      return e && d(
        this.tenantId === e.tenantId,
        this,
        "tenant-id-mismatch"
        /* AuthErrorCode.TENANT_ID_MISMATCH */
      ), t || await this.beforeStateQueue.runMiddleware(e), this.queue(async () => {
        await this.directlySetCurrentUser(e), this.notifyAuthListeners();
      });
  }
  async signOut() {
    return S(this.app) ? Promise.reject(x(this)) : (await this.beforeStateQueue.runMiddleware(null), (this.redirectPersistenceManager || this._popupRedirectResolver) && await this._setRedirectUser(null), this._updateCurrentUser(
      null,
      /* skipBeforeStateCallbacks */
      !0
    ));
  }
  setPersistence(e) {
    return S(this.app) ? Promise.reject(x(this)) : this.queue(async () => {
      await this.assertedPersistence.setPersistence(U(e));
    });
  }
  _getRecaptchaConfig() {
    return this.tenantId == null ? this._agentRecaptchaConfig : this._tenantRecaptchaConfigs[this.tenantId];
  }
  async validatePassword(e) {
    this._getPasswordPolicyInternal() || await this._updatePasswordPolicy();
    const t = this._getPasswordPolicyInternal();
    return t.schemaVersion !== this.EXPECTED_PASSWORD_POLICY_SCHEMA_VERSION ? Promise.reject(this._errorFactory.create("unsupported-password-policy-schema-version", {})) : t.validatePassword(e);
  }
  _getPasswordPolicyInternal() {
    return this.tenantId === null ? this._projectPasswordPolicy : this._tenantPasswordPolicies[this.tenantId];
  }
  async _updatePasswordPolicy() {
    const e = await ws(this), t = new bs(e);
    this.tenantId === null ? this._projectPasswordPolicy = t : this._tenantPasswordPolicies[this.tenantId] = t;
  }
  _getPersistenceType() {
    return this.assertedPersistence.persistence.type;
  }
  _getPersistence() {
    return this.assertedPersistence.persistence;
  }
  _updateErrorMap(e) {
    this._errorFactory = new Se("auth", "Firebase", e());
  }
  onAuthStateChanged(e, t, r) {
    return this.registerStateListener(this.authStateSubscription, e, t, r);
  }
  beforeAuthStateChanged(e, t) {
    return this.beforeStateQueue.pushCallback(e, t);
  }
  onIdTokenChanged(e, t, r) {
    return this.registerStateListener(this.idTokenSubscription, e, t, r);
  }
  authStateReady() {
    return new Promise((e, t) => {
      if (this.currentUser)
        e();
      else {
        const r = this.onAuthStateChanged(() => {
          r(), e();
        }, t);
      }
    });
  }
  /**
   * Revokes the given access token. Currently only supports Apple OAuth access tokens.
   */
  async revokeAccessToken(e) {
    if (this.currentUser) {
      const t = await this.currentUser.getIdToken(), r = {
        providerId: "apple.com",
        tokenType: "ACCESS_TOKEN",
        token: e,
        idToken: t
      };
      this.tenantId != null && (r.tenantId = this.tenantId), await gs(this, r);
    }
  }
  toJSON() {
    return {
      apiKey: this.config.apiKey,
      authDomain: this.config.authDomain,
      appName: this.name,
      currentUser: this._currentUser?.toJSON()
    };
  }
  async _setRedirectUser(e, t) {
    const r = await this.getOrInitRedirectPersistenceManager(t);
    return e === null ? r.removeCurrentUser() : r.setCurrentUser(e);
  }
  async getOrInitRedirectPersistenceManager(e) {
    if (!this.redirectPersistenceManager) {
      const t = e && U(e) || this._popupRedirectResolver;
      d(
        t,
        this,
        "argument-error"
        /* AuthErrorCode.ARGUMENT_ERROR */
      ), this.redirectPersistenceManager = await te.create(
        this,
        [U(t._redirectPersistence)],
        "redirectUser"
        /* KeyName.REDIRECT_USER */
      ), this.redirectUser = await this.redirectPersistenceManager.getCurrentUser();
    }
    return this.redirectPersistenceManager;
  }
  async _redirectUserForId(e) {
    return this._isInitialized && await this.queue(async () => {
    }), this._currentUser?._redirectEventId === e ? this._currentUser : this.redirectUser?._redirectEventId === e ? this.redirectUser : null;
  }
  async _persistUserIfCurrent(e) {
    if (e === this.currentUser)
      return this.queue(async () => this.directlySetCurrentUser(e));
  }
  /** Notifies listeners only if the user is current */
  _notifyListenersIfCurrent(e) {
    e === this.currentUser && this.notifyAuthListeners();
  }
  _key() {
    return `${this.config.authDomain}:${this.config.apiKey}:${this.name}`;
  }
  _startProactiveRefresh() {
    this.isProactiveRefreshEnabled = !0, this.currentUser && this._currentUser._startProactiveRefresh();
  }
  _stopProactiveRefresh() {
    this.isProactiveRefreshEnabled = !1, this.currentUser && this._currentUser._stopProactiveRefresh();
  }
  /** Returns the current user cast as the internal type */
  get _currentUser() {
    return this.currentUser;
  }
  notifyAuthListeners() {
    if (!this._isInitialized)
      return;
    this.idTokenSubscription.next(this.currentUser);
    const e = this.currentUser?.uid ?? null;
    this.lastNotifiedUid !== e && (this.lastNotifiedUid = e, this.authStateSubscription.next(this.currentUser));
  }
  registerStateListener(e, t, r, i) {
    if (this._deleted)
      return () => {
      };
    const s = typeof t == "function" ? t : t.next.bind(t);
    let o = !1;
    const a = this._isInitialized ? Promise.resolve() : this._initializationPromise;
    if (d(
      a,
      this,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), a.then(() => {
      o || s(this.currentUser);
    }).catch((c) => {
      if (!o)
        if (typeof t != "function" && t.error)
          t.error(c);
        else if (r)
          r(c);
        else
          throw c;
    }), typeof t == "function") {
      const c = e.addObserver(t, r, i);
      return () => {
        o = !0, c();
      };
    } else {
      const c = e.addObserver(t);
      return () => {
        o = !0, c();
      };
    }
  }
  /**
   * Unprotected (from race conditions) method to set the current user. This
   * should only be called from within a queued callback. This is necessary
   * because the queue shouldn't rely on another queued callback.
   */
  async directlySetCurrentUser(e) {
    if (this.currentUser && this.currentUser !== e && this._currentUser._stopProactiveRefresh(), e && this.isProactiveRefreshEnabled && e._startProactiveRefresh(), this.currentUser = e, this.persistenceManager)
      try {
        e ? await this.persistenceManager.setCurrentUser(e) : await this.persistenceManager.removeCurrentUser();
      } catch (t) {
        const r = t?.message || String(t), i = Tt(this, "internal-error", `An internal AuthError has occurred: ${r}`);
        throw i.customData = { originalError: t }, i;
      }
  }
  queue(e) {
    return this.operations = this.operations.then(e, e), this.operations;
  }
  get assertedPersistence() {
    return d(
      this.persistenceManager,
      this,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), this.persistenceManager;
  }
  _logFramework(e) {
    !e || this.frameworks.includes(e) || (this.frameworks.push(e), this.frameworks.sort(), this.clientVersion = zn(this.config.clientPlatform, this._getFrameworks()));
  }
  _getFrameworks() {
    return this.frameworks;
  }
  async _getAdditionalHeaders() {
    const e = {
      "X-Client-Version": this.clientVersion
    };
    this.app.options.appId && (e[
      "X-Firebase-gmpid"
      /* HttpHeader.X_FIREBASE_GMPID */
    ] = this.app.options.appId);
    const t = await this.heartbeatServiceProvider.getImmediate({
      optional: !0
    })?.getHeartbeatsHeader();
    t && (e[
      "X-Firebase-Client"
      /* HttpHeader.X_FIREBASE_CLIENT */
    ] = t);
    const r = await this._getAppCheckToken();
    return r && (e[
      "X-Firebase-AppCheck"
      /* HttpHeader.X_FIREBASE_APP_CHECK */
    ] = r), e;
  }
  async _getAppCheckToken() {
    if (S(this.app) && this.app.settings.appCheckToken)
      return this.app.settings.appCheckToken;
    const e = await this.appCheckServiceProvider.getImmediate({ optional: !0 })?.getToken();
    return e?.error && Fe(`Error while retrieving App Check token: ${e.error}`), e?.token;
  }
}
function ie(n) {
  return X(n);
}
class Jt {
  constructor(e) {
    this.auth = e, this.observer = null, this.addObserver = Dr((t) => this.observer = t);
  }
  get next() {
    return d(
      this.observer,
      this.auth,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), this.observer.next.bind(this.observer);
  }
}
let Xe = {
  async loadJS() {
    throw new Error("Unable to load external scripts");
  },
  recaptchaV2Script: "",
  recaptchaEnterpriseScript: "",
  gapiScript: ""
};
function vs(n) {
  Xe = n;
}
function Gn(n) {
  return Xe.loadJS(n);
}
function Ts() {
  return Xe.recaptchaEnterpriseScript;
}
function Ss() {
  return Xe.gapiScript;
}
function ks(n) {
  return `__${n}${Math.floor(Math.random() * 1e6)}`;
}
class Cs {
  constructor() {
    this.enterprise = new Ps();
  }
  ready(e) {
    e();
  }
  execute(e, t) {
    return Promise.resolve("token");
  }
  render(e, t) {
    return "";
  }
}
class Ps {
  ready(e) {
    e();
  }
  execute(e, t) {
    return Promise.resolve("token");
  }
  render(e, t) {
    return "";
  }
}
const As = "recaptcha-enterprise", qn = "NO_RECAPTCHA", Yt = "onFirebaseAuthREInstanceReady";
class j {
  /**
   *
   * @param authExtern - The corresponding Firebase {@link Auth} instance.
   *
   */
  constructor(e) {
    this.type = As, this.auth = ie(e);
  }
  /**
   * Executes the verification process.
   *
   * @returns A Promise for a token that can be used to assert the validity of a request.
   */
  async verify(e = "verify", t = !1) {
    async function r(s) {
      if (!t) {
        if (s.tenantId == null && s._agentRecaptchaConfig != null)
          return s._agentRecaptchaConfig.siteKey;
        if (s.tenantId != null && s._tenantRecaptchaConfigs[s.tenantId] !== void 0)
          return s._tenantRecaptchaConfigs[s.tenantId].siteKey;
      }
      return new Promise(async (o, a) => {
        cs(s, {
          clientType: "CLIENT_TYPE_WEB",
          version: "RECAPTCHA_ENTERPRISE"
          /* RecaptchaVersion.ENTERPRISE */
        }).then((c) => {
          if (c.recaptchaKey === void 0)
            a(new Error("recaptcha Enterprise site key undefined"));
          else {
            const l = new as(c);
            return s.tenantId == null ? s._agentRecaptchaConfig = l : s._tenantRecaptchaConfigs[s.tenantId] = l, o(l.siteKey);
          }
        }).catch((c) => {
          a(c);
        });
      });
    }
    function i(s, o, a) {
      const c = window.grecaptcha;
      jt(c) ? c.enterprise.ready(() => {
        c.enterprise.execute(s, { action: e }).then((l) => {
          o(l);
        }).catch(() => {
          o(qn);
        });
      }) : a(Error("No reCAPTCHA enterprise script loaded."));
    }
    return this.auth.settings.appVerificationDisabledForTesting ? new Cs().execute("siteKey", { action: "verify" }) : new Promise((s, o) => {
      r(this.auth).then(async (a) => {
        if (!t && jt(window.grecaptcha) && // If download has already been initiated, do not trigger another
        // download, await the promise here.
        j.scriptInjectionDeferred)
          await j.scriptInjectionDeferred.promise, i(a, s, o);
        else {
          if (typeof window > "u") {
            o(new Error("RecaptchaVerifier is only supported in browser"));
            return;
          }
          let c = Ts();
          c.length !== 0 && (c += a + `&onload=${Yt}`), j.scriptInjectionDeferred = new yn(), window[Yt] = () => {
            j.scriptInjectionDeferred?.resolve();
          }, Gn(c).then(() => j.scriptInjectionDeferred?.promise).then(() => {
            i(a, s, o);
          }).catch((l) => {
            o(l);
          });
        }
      }).catch((a) => {
        o(a);
      });
    });
  }
}
j.scriptInjectionDeferred = null;
async function Xt(n, e, t, r = !1, i = !1) {
  const s = new j(n);
  let o;
  if (i)
    o = qn;
  else
    try {
      o = await s.verify(t);
    } catch {
      o = await s.verify(t, !0);
    }
  const a = { ...e };
  if (t === "mfaSmsEnrollment" || t === "mfaSmsSignIn") {
    if ("phoneEnrollmentInfo" in a) {
      const c = a.phoneEnrollmentInfo.phoneNumber, l = a.phoneEnrollmentInfo.recaptchaToken;
      Object.assign(a, {
        phoneEnrollmentInfo: {
          phoneNumber: c,
          recaptchaToken: l,
          captchaResponse: o,
          clientType: "CLIENT_TYPE_WEB",
          recaptchaVersion: "RECAPTCHA_ENTERPRISE"
          /* RecaptchaVersion.ENTERPRISE */
        }
      });
    } else if ("phoneSignInInfo" in a) {
      const c = a.phoneSignInInfo.recaptchaToken;
      Object.assign(a, {
        phoneSignInInfo: {
          recaptchaToken: c,
          captchaResponse: o,
          clientType: "CLIENT_TYPE_WEB",
          recaptchaVersion: "RECAPTCHA_ENTERPRISE"
          /* RecaptchaVersion.ENTERPRISE */
        }
      });
    }
    return a;
  }
  return r ? Object.assign(a, { captchaResp: o }) : Object.assign(a, { captchaResponse: o }), Object.assign(a, {
    clientType: "CLIENT_TYPE_WEB"
    /* RecaptchaClientType.WEB */
  }), Object.assign(a, {
    recaptchaVersion: "RECAPTCHA_ENTERPRISE"
    /* RecaptchaVersion.ENTERPRISE */
  }), a;
}
async function yt(n, e, t, r, i) {
  if (n._getRecaptchaConfig()?.isProviderEnabled(
    "EMAIL_PASSWORD_PROVIDER"
    /* RecaptchaAuthProvider.EMAIL_PASSWORD_PROVIDER */
  )) {
    const s = await Xt(
      n,
      e,
      t,
      t === "getOobCode"
      /* RecaptchaActionName.GET_OOB_CODE */
    );
    return r(n, s);
  } else
    return r(n, e).catch(async (s) => {
      if (s.code === "auth/missing-recaptcha-token") {
        console.log(`${t} is protected by reCAPTCHA Enterprise for this project. Automatically triggering the reCAPTCHA flow and restarting the flow.`);
        const o = await Xt(
          n,
          e,
          t,
          t === "getOobCode"
          /* RecaptchaActionName.GET_OOB_CODE */
        );
        return r(n, o);
      } else
        return Promise.reject(s);
    });
}
function Rs(n, e) {
  const t = En(n, "auth");
  if (t.isInitialized()) {
    const i = t.getImmediate(), s = t.getOptions();
    if (ue(s, e ?? {}))
      return i;
    C(
      i,
      "already-initialized"
      /* AuthErrorCode.ALREADY_INITIALIZED */
    );
  }
  return t.initialize({ options: e });
}
function Os(n, e) {
  const t = e?.persistence || [], r = (Array.isArray(t) ? t : [t]).map(U);
  e?.errorMap && n._updateErrorMap(e.errorMap), n._initializeWithPersistence(r, e?.popupRedirectResolver);
}
function Ns(n, e, t) {
  const r = ie(n);
  d(
    /^https?:\/\//.test(e),
    r,
    "invalid-emulator-scheme"
    /* AuthErrorCode.INVALID_EMULATOR_SCHEME */
  );
  const i = !1, s = Kn(e), { host: o, port: a } = Ds(e), c = a === null ? "" : `:${a}`, l = { url: `${s}//${o}${c}/` }, f = Object.freeze({
    host: o,
    port: a,
    protocol: s.replace(":", ""),
    options: Object.freeze({ disableWarnings: i })
  });
  if (!r._canInitEmulator) {
    d(
      r.config.emulator && r.emulatorConfig,
      r,
      "emulator-config-failed"
      /* AuthErrorCode.EMULATOR_CONFIG_FAILED */
    ), d(
      ue(l, r.config.emulator) && ue(f, r.emulatorConfig),
      r,
      "emulator-config-failed"
      /* AuthErrorCode.EMULATOR_CONFIG_FAILED */
    );
    return;
  }
  r.config.emulator = l, r.emulatorConfig = f, r.settings.appVerificationDisabledForTesting = !0, Et(o) ? Ur(`${s}//${o}${c}`) : Ls();
}
function Kn(n) {
  const e = n.indexOf(":");
  return e < 0 ? "" : n.substr(0, e + 1);
}
function Ds(n) {
  const e = Kn(n), t = /(\/\/)?([^?#/]+)/.exec(n.substr(e.length));
  if (!t)
    return { host: "", port: null };
  const r = t[2].split("@").pop() || "", i = /^(\[[^\]]+\])(:|$)/.exec(r);
  if (i) {
    const s = i[1];
    return { host: s, port: Qt(r.substr(s.length + 1)) };
  } else {
    const [s, o] = r.split(":");
    return { host: s, port: Qt(o) };
  }
}
function Qt(n) {
  if (!n)
    return null;
  const e = Number(n);
  return isNaN(e) ? null : e;
}
function Ls() {
  function n() {
    const e = document.createElement("p"), t = e.style;
    e.innerText = "Running in emulator mode. Do not use with production credentials.", t.position = "fixed", t.width = "100%", t.backgroundColor = "#ffffff", t.border = ".1em solid #000000", t.color = "#b50000", t.bottom = "0px", t.left = "0px", t.margin = "0px", t.zIndex = "10000", t.textAlign = "center", e.classList.add("firebase-emulator-warning"), document.body.appendChild(e);
  }
  typeof console < "u" && typeof console.info == "function" && console.info("WARNING: You are using the Auth Emulator, which is intended for local testing only.  Do not use with production credentials."), typeof window < "u" && typeof document < "u" && (document.readyState === "loading" ? window.addEventListener("DOMContentLoaded", n) : n());
}
class At {
  /** @internal */
  constructor(e, t) {
    this.providerId = e, this.signInMethod = t;
  }
  /**
   * Returns a JSON-serializable representation of this object.
   *
   * @returns a JSON-serializable representation of this object.
   */
  toJSON() {
    return M("not implemented");
  }
  /** @internal */
  _getIdTokenResponse(e) {
    return M("not implemented");
  }
  /** @internal */
  _linkToIdToken(e, t) {
    return M("not implemented");
  }
  /** @internal */
  _getReauthenticationResolver(e) {
    return M("not implemented");
  }
}
async function Ms(n, e) {
  return V(n, "POST", "/v1/accounts:signUp", e);
}
async function Us(n, e) {
  return Ae(n, "POST", "/v1/accounts:signInWithPassword", $(n, e));
}
async function xs(n, e) {
  return V(n, "POST", "/v1/accounts:sendOobCode", $(n, e));
}
async function Fs(n, e) {
  return xs(n, e);
}
async function Bs(n, e) {
  return Ae(n, "POST", "/v1/accounts:signInWithEmailLink", $(n, e));
}
async function $s(n, e) {
  return Ae(n, "POST", "/v1/accounts:signInWithEmailLink", $(n, e));
}
class Te extends At {
  /** @internal */
  constructor(e, t, r, i = null) {
    super("password", r), this._email = e, this._password = t, this._tenantId = i;
  }
  /** @internal */
  static _fromEmailAndPassword(e, t) {
    return new Te(
      e,
      t,
      "password"
      /* SignInMethod.EMAIL_PASSWORD */
    );
  }
  /** @internal */
  static _fromEmailAndCode(e, t, r = null) {
    return new Te(e, t, "emailLink", r);
  }
  /** {@inheritdoc AuthCredential.toJSON} */
  toJSON() {
    return {
      email: this._email,
      password: this._password,
      signInMethod: this.signInMethod,
      tenantId: this._tenantId
    };
  }
  /**
   * Static method to deserialize a JSON representation of an object into an {@link  AuthCredential}.
   *
   * @param json - Either `object` or the stringified representation of the object. When string is
   * provided, `JSON.parse` would be called first.
   *
   * @returns If the JSON input does not represent an {@link AuthCredential}, null is returned.
   */
  static fromJSON(e) {
    const t = typeof e == "string" ? JSON.parse(e) : e;
    if (t?.email && t?.password) {
      if (t.signInMethod === "password")
        return this._fromEmailAndPassword(t.email, t.password);
      if (t.signInMethod === "emailLink")
        return this._fromEmailAndCode(t.email, t.password, t.tenantId);
    }
    return null;
  }
  /** @internal */
  async _getIdTokenResponse(e) {
    switch (this.signInMethod) {
      case "password":
        const t = {
          returnSecureToken: !0,
          email: this._email,
          password: this._password,
          clientType: "CLIENT_TYPE_WEB"
          /* RecaptchaClientType.WEB */
        };
        return yt(e, t, "signInWithPassword", Us);
      case "emailLink":
        return Bs(e, {
          email: this._email,
          oobCode: this._password
        });
      default:
        C(
          e,
          "internal-error"
          /* AuthErrorCode.INTERNAL_ERROR */
        );
    }
  }
  /** @internal */
  async _linkToIdToken(e, t) {
    switch (this.signInMethod) {
      case "password":
        const r = {
          idToken: t,
          returnSecureToken: !0,
          email: this._email,
          password: this._password,
          clientType: "CLIENT_TYPE_WEB"
          /* RecaptchaClientType.WEB */
        };
        return yt(e, r, "signUpPassword", Ms);
      case "emailLink":
        return $s(e, {
          idToken: t,
          email: this._email,
          oobCode: this._password
        });
      default:
        C(
          e,
          "internal-error"
          /* AuthErrorCode.INTERNAL_ERROR */
        );
    }
  }
  /** @internal */
  _getReauthenticationResolver(e) {
    return this._getIdTokenResponse(e);
  }
}
async function le(n, e) {
  return Ae(n, "POST", "/v1/accounts:signInWithIdp", $(n, e));
}
const Vs = "http://localhost";
class ne extends At {
  constructor() {
    super(...arguments), this.pendingToken = null;
  }
  /** @internal */
  static _fromParams(e) {
    const t = new ne(e.providerId, e.signInMethod);
    return e.idToken || e.accessToken ? (e.idToken && (t.idToken = e.idToken), e.accessToken && (t.accessToken = e.accessToken), e.nonce && !e.pendingToken && (t.nonce = e.nonce), e.pendingToken && (t.pendingToken = e.pendingToken)) : e.oauthToken && e.oauthTokenSecret ? (t.accessToken = e.oauthToken, t.secret = e.oauthTokenSecret) : C(
      "argument-error"
      /* AuthErrorCode.ARGUMENT_ERROR */
    ), t;
  }
  /** {@inheritdoc AuthCredential.toJSON}  */
  toJSON() {
    return {
      idToken: this.idToken,
      accessToken: this.accessToken,
      secret: this.secret,
      nonce: this.nonce,
      pendingToken: this.pendingToken,
      providerId: this.providerId,
      signInMethod: this.signInMethod
    };
  }
  /**
   * Static method to deserialize a JSON representation of an object into an
   * {@link  AuthCredential}.
   *
   * @param json - Input can be either Object or the stringified representation of the object.
   * When string is provided, JSON.parse would be called first.
   *
   * @returns If the JSON input does not represent an {@link  AuthCredential}, null is returned.
   */
  static fromJSON(e) {
    const t = typeof e == "string" ? JSON.parse(e) : e, { providerId: r, signInMethod: i, ...s } = t;
    if (!r || !i)
      return null;
    const o = new ne(r, i);
    return o.idToken = s.idToken || void 0, o.accessToken = s.accessToken || void 0, o.secret = s.secret, o.nonce = s.nonce, o.pendingToken = s.pendingToken || null, o;
  }
  /** @internal */
  _getIdTokenResponse(e) {
    const t = this.buildRequest();
    return le(e, t);
  }
  /** @internal */
  _linkToIdToken(e, t) {
    const r = this.buildRequest();
    return r.idToken = t, le(e, r);
  }
  /** @internal */
  _getReauthenticationResolver(e) {
    const t = this.buildRequest();
    return t.autoCreate = !1, le(e, t);
  }
  buildRequest() {
    const e = {
      requestUri: Vs,
      returnSecureToken: !0
    };
    if (this.pendingToken)
      e.pendingToken = this.pendingToken;
    else {
      const t = {};
      this.idToken && (t.id_token = this.idToken), this.accessToken && (t.access_token = this.accessToken), this.secret && (t.oauth_token_secret = this.secret), t.providerId = this.providerId, this.nonce && !this.pendingToken && (t.nonce = this.nonce), e.postBody = ke(t);
    }
    return e;
  }
}
function Hs(n) {
  switch (n) {
    case "recoverEmail":
      return "RECOVER_EMAIL";
    case "resetPassword":
      return "PASSWORD_RESET";
    case "signIn":
      return "EMAIL_SIGNIN";
    case "verifyEmail":
      return "VERIFY_EMAIL";
    case "verifyAndChangeEmail":
      return "VERIFY_AND_CHANGE_EMAIL";
    case "revertSecondFactorAddition":
      return "REVERT_SECOND_FACTOR_ADDITION";
    default:
      return null;
  }
}
function Ws(n) {
  const e = ge(me(n)).link, t = e ? ge(me(e)).deep_link_id : null, r = ge(me(n)).deep_link_id;
  return (r ? ge(me(r)).link : null) || r || t || e || n;
}
class Rt {
  /**
   * @param actionLink - The link from which to extract the URL.
   * @returns The {@link ActionCodeURL} object, or null if the link is invalid.
   *
   * @internal
   */
  constructor(e) {
    const t = ge(me(e)), r = t.apiKey ?? null, i = t.oobCode ?? null, s = Hs(t.mode ?? null);
    d(
      r && i && s,
      "argument-error"
      /* AuthErrorCode.ARGUMENT_ERROR */
    ), this.apiKey = r, this.operation = s, this.code = i, this.continueUrl = t.continueUrl ?? null, this.languageCode = t.lang ?? null, this.tenantId = t.tenantId ?? null;
  }
  /**
   * Parses the email action link string and returns an {@link ActionCodeURL} if the link is valid,
   * otherwise returns null.
   *
   * @param link  - The email action link string.
   * @returns The {@link ActionCodeURL} object, or null if the link is invalid.
   *
   * @public
   */
  static parseLink(e) {
    const t = Ws(e);
    try {
      return new Rt(t);
    } catch {
      return null;
    }
  }
}
class fe {
  constructor() {
    this.providerId = fe.PROVIDER_ID;
  }
  /**
   * Initialize an {@link AuthCredential} using an email and password.
   *
   * @example
   * ```javascript
   * const authCredential = EmailAuthProvider.credential(email, password);
   * const userCredential = await signInWithCredential(auth, authCredential);
   * ```
   *
   * @example
   * ```javascript
   * const userCredential = await signInWithEmailAndPassword(auth, email, password);
   * ```
   *
   * @param email - Email address.
   * @param password - User account password.
   * @returns The auth provider credential.
   */
  static credential(e, t) {
    return Te._fromEmailAndPassword(e, t);
  }
  /**
   * Initialize an {@link AuthCredential} using an email and an email link after a sign in with
   * email link operation.
   *
   * @example
   * ```javascript
   * const authCredential = EmailAuthProvider.credentialWithLink(auth, email, emailLink);
   * const userCredential = await signInWithCredential(auth, authCredential);
   * ```
   *
   * @example
   * ```javascript
   * await sendSignInLinkToEmail(auth, email);
   * // Obtain emailLink from user.
   * const userCredential = await signInWithEmailLink(auth, email, emailLink);
   * ```
   *
   * @param auth - The {@link Auth} instance used to verify the link.
   * @param email - Email address.
   * @param emailLink - Sign-in email link.
   * @returns - The auth provider credential.
   */
  static credentialWithLink(e, t) {
    const r = Rt.parseLink(t);
    return d(
      r,
      "argument-error"
      /* AuthErrorCode.ARGUMENT_ERROR */
    ), Te._fromEmailAndCode(e, r.code, r.tenantId);
  }
}
fe.PROVIDER_ID = "password";
fe.EMAIL_PASSWORD_SIGN_IN_METHOD = "password";
fe.EMAIL_LINK_SIGN_IN_METHOD = "emailLink";
class Jn {
  /**
   * Constructor for generic OAuth providers.
   *
   * @param providerId - Provider for which credentials should be generated.
   */
  constructor(e) {
    this.providerId = e, this.defaultLanguageCode = null, this.customParameters = {};
  }
  /**
   * Set the language gode.
   *
   * @param languageCode - language code
   */
  setDefaultLanguage(e) {
    this.defaultLanguageCode = e;
  }
  /**
   * Sets the OAuth custom parameters to pass in an OAuth request for popup and redirect sign-in
   * operations.
   *
   * @remarks
   * For a detailed list, check the reserved required OAuth 2.0 parameters such as `client_id`,
   * `redirect_uri`, `scope`, `response_type`, and `state` are not allowed and will be ignored.
   *
   * @param customOAuthParameters - The custom OAuth parameters to pass in the OAuth request.
   */
  setCustomParameters(e) {
    return this.customParameters = e, this;
  }
  /**
   * Retrieve the current list of {@link CustomParameters}.
   */
  getCustomParameters() {
    return this.customParameters;
  }
}
class Re extends Jn {
  constructor() {
    super(...arguments), this.scopes = [];
  }
  /**
   * Add an OAuth scope to the credential.
   *
   * @param scope - Provider OAuth scope to add.
   */
  addScope(e) {
    return this.scopes.includes(e) || this.scopes.push(e), this;
  }
  /**
   * Retrieve the current list of OAuth scopes.
   */
  getScopes() {
    return [...this.scopes];
  }
}
class z extends Re {
  constructor() {
    super(
      "facebook.com"
      /* ProviderId.FACEBOOK */
    );
  }
  /**
   * Creates a credential for Facebook.
   *
   * @example
   * ```javascript
   * // `event` from the Facebook auth.authResponseChange callback.
   * const credential = FacebookAuthProvider.credential(event.authResponse.accessToken);
   * const result = await signInWithCredential(credential);
   * ```
   *
   * @param accessToken - Facebook access token.
   */
  static credential(e) {
    return ne._fromParams({
      providerId: z.PROVIDER_ID,
      signInMethod: z.FACEBOOK_SIGN_IN_METHOD,
      accessToken: e
    });
  }
  /**
   * Used to extract the underlying {@link OAuthCredential} from a {@link UserCredential}.
   *
   * @param userCredential - The user credential.
   */
  static credentialFromResult(e) {
    return z.credentialFromTaggedObject(e);
  }
  /**
   * Used to extract the underlying {@link OAuthCredential} from a {@link AuthError} which was
   * thrown during a sign-in, link, or reauthenticate operation.
   *
   * @param userCredential - The user credential.
   */
  static credentialFromError(e) {
    return z.credentialFromTaggedObject(e.customData || {});
  }
  static credentialFromTaggedObject({ _tokenResponse: e }) {
    if (!e || !("oauthAccessToken" in e) || !e.oauthAccessToken)
      return null;
    try {
      return z.credential(e.oauthAccessToken);
    } catch {
      return null;
    }
  }
}
z.FACEBOOK_SIGN_IN_METHOD = "facebook.com";
z.PROVIDER_ID = "facebook.com";
class G extends Re {
  constructor() {
    super(
      "google.com"
      /* ProviderId.GOOGLE */
    ), this.addScope("profile");
  }
  /**
   * Creates a credential for Google. At least one of ID token and access token is required.
   *
   * @example
   * ```javascript
   * // \`googleUser\` from the onsuccess Google Sign In callback.
   * const credential = GoogleAuthProvider.credential(googleUser.getAuthResponse().id_token);
   * const result = await signInWithCredential(credential);
   * ```
   *
   * @param idToken - Google ID token.
   * @param accessToken - Google access token.
   */
  static credential(e, t) {
    return ne._fromParams({
      providerId: G.PROVIDER_ID,
      signInMethod: G.GOOGLE_SIGN_IN_METHOD,
      idToken: e,
      accessToken: t
    });
  }
  /**
   * Used to extract the underlying {@link OAuthCredential} from a {@link UserCredential}.
   *
   * @param userCredential - The user credential.
   */
  static credentialFromResult(e) {
    return G.credentialFromTaggedObject(e);
  }
  /**
   * Used to extract the underlying {@link OAuthCredential} from a {@link AuthError} which was
   * thrown during a sign-in, link, or reauthenticate operation.
   *
   * @param userCredential - The user credential.
   */
  static credentialFromError(e) {
    return G.credentialFromTaggedObject(e.customData || {});
  }
  static credentialFromTaggedObject({ _tokenResponse: e }) {
    if (!e)
      return null;
    const { oauthIdToken: t, oauthAccessToken: r } = e;
    if (!t && !r)
      return null;
    try {
      return G.credential(t, r);
    } catch {
      return null;
    }
  }
}
G.GOOGLE_SIGN_IN_METHOD = "google.com";
G.PROVIDER_ID = "google.com";
class q extends Re {
  constructor() {
    super(
      "github.com"
      /* ProviderId.GITHUB */
    );
  }
  /**
   * Creates a credential for GitHub.
   *
   * @param accessToken - GitHub access token.
   */
  static credential(e) {
    return ne._fromParams({
      providerId: q.PROVIDER_ID,
      signInMethod: q.GITHUB_SIGN_IN_METHOD,
      accessToken: e
    });
  }
  /**
   * Used to extract the underlying {@link OAuthCredential} from a {@link UserCredential}.
   *
   * @param userCredential - The user credential.
   */
  static credentialFromResult(e) {
    return q.credentialFromTaggedObject(e);
  }
  /**
   * Used to extract the underlying {@link OAuthCredential} from a {@link AuthError} which was
   * thrown during a sign-in, link, or reauthenticate operation.
   *
   * @param userCredential - The user credential.
   */
  static credentialFromError(e) {
    return q.credentialFromTaggedObject(e.customData || {});
  }
  static credentialFromTaggedObject({ _tokenResponse: e }) {
    if (!e || !("oauthAccessToken" in e) || !e.oauthAccessToken)
      return null;
    try {
      return q.credential(e.oauthAccessToken);
    } catch {
      return null;
    }
  }
}
q.GITHUB_SIGN_IN_METHOD = "github.com";
q.PROVIDER_ID = "github.com";
class K extends Re {
  constructor() {
    super(
      "twitter.com"
      /* ProviderId.TWITTER */
    );
  }
  /**
   * Creates a credential for Twitter.
   *
   * @param token - Twitter access token.
   * @param secret - Twitter secret.
   */
  static credential(e, t) {
    return ne._fromParams({
      providerId: K.PROVIDER_ID,
      signInMethod: K.TWITTER_SIGN_IN_METHOD,
      oauthToken: e,
      oauthTokenSecret: t
    });
  }
  /**
   * Used to extract the underlying {@link OAuthCredential} from a {@link UserCredential}.
   *
   * @param userCredential - The user credential.
   */
  static credentialFromResult(e) {
    return K.credentialFromTaggedObject(e);
  }
  /**
   * Used to extract the underlying {@link OAuthCredential} from a {@link AuthError} which was
   * thrown during a sign-in, link, or reauthenticate operation.
   *
   * @param userCredential - The user credential.
   */
  static credentialFromError(e) {
    return K.credentialFromTaggedObject(e.customData || {});
  }
  static credentialFromTaggedObject({ _tokenResponse: e }) {
    if (!e)
      return null;
    const { oauthAccessToken: t, oauthTokenSecret: r } = e;
    if (!t || !r)
      return null;
    try {
      return K.credential(t, r);
    } catch {
      return null;
    }
  }
}
K.TWITTER_SIGN_IN_METHOD = "twitter.com";
K.PROVIDER_ID = "twitter.com";
async function js(n, e) {
  return Ae(n, "POST", "/v1/accounts:signUp", $(n, e));
}
class re {
  constructor(e) {
    this.user = e.user, this.providerId = e.providerId, this._tokenResponse = e._tokenResponse, this.operationType = e.operationType;
  }
  static async _fromIdTokenResponse(e, t, r, i = !1) {
    const s = await k._fromIdTokenResponse(e, r, i), o = Zt(r);
    return new re({
      user: s,
      providerId: o,
      _tokenResponse: r,
      operationType: t
    });
  }
  static async _forOperation(e, t, r) {
    await e._updateTokensIfNecessary(
      r,
      /* reload */
      !0
    );
    const i = Zt(r);
    return new re({
      user: e,
      providerId: i,
      _tokenResponse: r,
      operationType: t
    });
  }
}
function Zt(n) {
  return n.providerId ? n.providerId : "phoneNumber" in n ? "phone" : null;
}
class qe extends Y {
  constructor(e, t, r, i) {
    super(t.code, t.message), this.operationType = r, this.user = i, Object.setPrototypeOf(this, qe.prototype), this.customData = {
      appName: e.name,
      tenantId: e.tenantId ?? void 0,
      _serverResponse: t.customData._serverResponse,
      operationType: r
    };
  }
  static _fromErrorAndOperation(e, t, r, i) {
    return new qe(e, t, r, i);
  }
}
function Yn(n, e, t, r) {
  return (e === "reauthenticate" ? t._getReauthenticationResolver(n) : t._getIdTokenResponse(n)).catch((s) => {
    throw s.code === "auth/multi-factor-auth-required" ? qe._fromErrorAndOperation(n, s, e, r) : s;
  });
}
async function zs(n, e, t = !1) {
  const r = await ve(n, e._linkToIdToken(n.auth, await n.getIdToken()), t);
  return re._forOperation(n, "link", r);
}
async function Gs(n, e, t = !1) {
  const { auth: r } = n;
  if (S(r.app))
    return Promise.reject(x(r));
  const i = "reauthenticate";
  try {
    const s = await ve(n, Yn(r, i, e, n), t);
    d(
      s.idToken,
      r,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    );
    const o = Ct(s.idToken);
    d(
      o,
      r,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    );
    const { sub: a } = o;
    return d(
      n.uid === a,
      r,
      "user-mismatch"
      /* AuthErrorCode.USER_MISMATCH */
    ), re._forOperation(n, i, s);
  } catch (s) {
    throw s?.code === "auth/user-not-found" && C(
      r,
      "user-mismatch"
      /* AuthErrorCode.USER_MISMATCH */
    ), s;
  }
}
async function Xn(n, e, t = !1) {
  if (S(n.app))
    return Promise.reject(x(n));
  const r = "signIn", i = await Yn(n, r, e), s = await re._fromIdTokenResponse(n, r, i);
  return t || await n._updateCurrentUser(s.user), s;
}
async function qs(n, e) {
  return Xn(ie(n), e);
}
async function Qn(n) {
  const e = ie(n);
  e._getPasswordPolicyInternal() && await e._updatePasswordPolicy();
}
async function Ks(n, e, t) {
  if (S(n.app))
    return Promise.reject(x(n));
  const r = ie(n), o = await yt(r, {
    returnSecureToken: !0,
    email: e,
    password: t,
    clientType: "CLIENT_TYPE_WEB"
    /* RecaptchaClientType.WEB */
  }, "signUpPassword", js).catch((c) => {
    throw c.code === "auth/password-does-not-meet-requirements" && Qn(n), c;
  }), a = await re._fromIdTokenResponse(r, "signIn", o);
  return await r._updateCurrentUser(a.user), a;
}
function Js(n, e, t) {
  return S(n.app) ? Promise.reject(x(n)) : qs(X(n), fe.credential(e, t)).catch(async (r) => {
    throw r.code === "auth/password-does-not-meet-requirements" && Qn(n), r;
  });
}
async function Ys(n, e) {
  const t = X(n), i = {
    requestType: "VERIFY_EMAIL",
    idToken: await n.getIdToken()
  }, { email: s } = await Fs(t.auth, i);
  s !== n.email && await n.reload();
}
function Xs(n, e, t, r) {
  return X(n).onIdTokenChanged(e, t, r);
}
function Qs(n, e, t) {
  return X(n).beforeAuthStateChanged(e, t);
}
const Ke = "__sak";
class Zn {
  constructor(e, t) {
    this.storageRetriever = e, this.type = t;
  }
  _isAvailable() {
    try {
      return this.storage ? (this.storage.setItem(Ke, "1"), this.storage.removeItem(Ke), Promise.resolve(!0)) : Promise.resolve(!1);
    } catch {
      return Promise.resolve(!1);
    }
  }
  _set(e, t) {
    return this.storage.setItem(e, JSON.stringify(t)), Promise.resolve();
  }
  _get(e) {
    const t = this.storage.getItem(e);
    return Promise.resolve(t ? JSON.parse(t) : null);
  }
  _remove(e) {
    return this.storage.removeItem(e), Promise.resolve();
  }
  get storage() {
    return this.storageRetriever();
  }
}
const Zs = 1e3, eo = 10;
class er extends Zn {
  constructor() {
    super(
      () => window.localStorage,
      "LOCAL"
      /* PersistenceType.LOCAL */
    ), this.boundEventHandler = (e, t) => this.onStorageEvent(e, t), this.listeners = {}, this.localCache = {}, this.pollTimer = null, this.fallbackToPolling = jn(), this._shouldAllowMigration = !0;
  }
  forAllChangedKeys(e) {
    for (const t of Object.keys(this.listeners)) {
      const r = this.storage.getItem(t), i = this.localCache[t];
      r !== i && e(t, i, r);
    }
  }
  onStorageEvent(e, t = !1) {
    if (!e.key) {
      this.forAllChangedKeys((o, a, c) => {
        this.notifyListeners(o, c);
      });
      return;
    }
    const r = e.key;
    t ? this.detachListener() : this.stopPolling();
    const i = () => {
      const o = this.storage.getItem(r);
      !t && this.localCache[r] === o || this.notifyListeners(r, o);
    }, s = this.storage.getItem(r);
    _s() && s !== e.newValue && e.newValue !== e.oldValue ? setTimeout(i, eo) : i();
  }
  notifyListeners(e, t) {
    this.localCache[e] = t;
    const r = this.listeners[e];
    if (r)
      for (const i of Array.from(r))
        i(t && JSON.parse(t));
  }
  startPolling() {
    this.stopPolling(), this.pollTimer = setInterval(() => {
      this.forAllChangedKeys((e, t, r) => {
        this.onStorageEvent(
          new StorageEvent("storage", {
            key: e,
            oldValue: t,
            newValue: r
          }),
          /* poll */
          !0
        );
      });
    }, Zs);
  }
  stopPolling() {
    this.pollTimer && (clearInterval(this.pollTimer), this.pollTimer = null);
  }
  attachListener() {
    window.addEventListener("storage", this.boundEventHandler);
  }
  detachListener() {
    window.removeEventListener("storage", this.boundEventHandler);
  }
  _addListener(e, t) {
    Object.keys(this.listeners).length === 0 && (this.fallbackToPolling ? this.startPolling() : this.attachListener()), this.listeners[e] || (this.listeners[e] = /* @__PURE__ */ new Set(), this.localCache[e] = this.storage.getItem(e)), this.listeners[e].add(t);
  }
  _removeListener(e, t) {
    this.listeners[e] && (this.listeners[e].delete(t), this.listeners[e].size === 0 && delete this.listeners[e]), Object.keys(this.listeners).length === 0 && (this.detachListener(), this.stopPolling());
  }
  // Update local cache on base operations:
  async _set(e, t) {
    await super._set(e, t), this.localCache[e] = JSON.stringify(t);
  }
  async _get(e) {
    const t = await super._get(e);
    return this.localCache[e] = JSON.stringify(t), t;
  }
  async _remove(e) {
    await super._remove(e), delete this.localCache[e];
  }
}
er.type = "LOCAL";
const to = er;
class tr extends Zn {
  constructor() {
    super(
      () => window.sessionStorage,
      "SESSION"
      /* PersistenceType.SESSION */
    );
  }
  _addListener(e, t) {
  }
  _removeListener(e, t) {
  }
}
tr.type = "SESSION";
const nr = tr;
function no(n) {
  return Promise.all(n.map(async (e) => {
    try {
      return {
        fulfilled: !0,
        value: await e
      };
    } catch (t) {
      return {
        fulfilled: !1,
        reason: t
      };
    }
  }));
}
class Qe {
  constructor(e) {
    this.eventTarget = e, this.handlersMap = {}, this.boundEventHandler = this.handleEvent.bind(this);
  }
  /**
   * Obtain an instance of a Receiver for a given event target, if none exists it will be created.
   *
   * @param eventTarget - An event target (such as window or self) through which the underlying
   * messages will be received.
   */
  static _getInstance(e) {
    const t = this.receivers.find((i) => i.isListeningto(e));
    if (t)
      return t;
    const r = new Qe(e);
    return this.receivers.push(r), r;
  }
  isListeningto(e) {
    return this.eventTarget === e;
  }
  /**
   * Fans out a MessageEvent to the appropriate listeners.
   *
   * @remarks
   * Sends an {@link Status.ACK} upon receipt and a {@link Status.DONE} once all handlers have
   * finished processing.
   *
   * @param event - The MessageEvent.
   *
   */
  async handleEvent(e) {
    const t = e, { eventId: r, eventType: i, data: s } = t.data, o = this.handlersMap[i];
    if (!o?.size)
      return;
    t.ports[0].postMessage({
      status: "ack",
      eventId: r,
      eventType: i
    });
    const a = Array.from(o).map(async (l) => l(t.origin, s)), c = await no(a);
    t.ports[0].postMessage({
      status: "done",
      eventId: r,
      eventType: i,
      response: c
    });
  }
  /**
   * Subscribe an event handler for a particular event.
   *
   * @param eventType - Event name to subscribe to.
   * @param eventHandler - The event handler which should receive the events.
   *
   */
  _subscribe(e, t) {
    Object.keys(this.handlersMap).length === 0 && this.eventTarget.addEventListener("message", this.boundEventHandler), this.handlersMap[e] || (this.handlersMap[e] = /* @__PURE__ */ new Set()), this.handlersMap[e].add(t);
  }
  /**
   * Unsubscribe an event handler from a particular event.
   *
   * @param eventType - Event name to unsubscribe from.
   * @param eventHandler - Optional event handler, if none provided, unsubscribe all handlers on this event.
   *
   */
  _unsubscribe(e, t) {
    this.handlersMap[e] && t && this.handlersMap[e].delete(t), (!t || this.handlersMap[e].size === 0) && delete this.handlersMap[e], Object.keys(this.handlersMap).length === 0 && this.eventTarget.removeEventListener("message", this.boundEventHandler);
  }
}
Qe.receivers = [];
function Ot(n = "", e = 10) {
  let t = "";
  for (let r = 0; r < e; r++)
    t += Math.floor(Math.random() * 10);
  return n + t;
}
class ro {
  constructor(e) {
    this.target = e, this.handlers = /* @__PURE__ */ new Set();
  }
  /**
   * Unsubscribe the handler and remove it from our tracking Set.
   *
   * @param handler - The handler to unsubscribe.
   */
  removeMessageHandler(e) {
    e.messageChannel && (e.messageChannel.port1.removeEventListener("message", e.onMessage), e.messageChannel.port1.close()), this.handlers.delete(e);
  }
  /**
   * Send a message to the Receiver located at {@link target}.
   *
   * @remarks
   * We'll first wait a bit for an ACK , if we get one we will wait significantly longer until the
   * receiver has had a chance to fully process the event.
   *
   * @param eventType - Type of event to send.
   * @param data - The payload of the event.
   * @param timeout - Timeout for waiting on an ACK from the receiver.
   *
   * @returns An array of settled promises from all the handlers that were listening on the receiver.
   */
  async _send(e, t, r = 50) {
    const i = typeof MessageChannel < "u" ? new MessageChannel() : null;
    if (!i)
      throw new Error(
        "connection_unavailable"
        /* _MessageError.CONNECTION_UNAVAILABLE */
      );
    let s, o;
    return new Promise((a, c) => {
      const l = Ot("", 20);
      i.port1.start();
      const f = setTimeout(() => {
        c(new Error(
          "unsupported_event"
          /* _MessageError.UNSUPPORTED_EVENT */
        ));
      }, r);
      o = {
        messageChannel: i,
        onMessage(g) {
          const h = g;
          if (h.data.eventId === l)
            switch (h.data.status) {
              case "ack":
                clearTimeout(f), s = setTimeout(
                  () => {
                    c(new Error(
                      "timeout"
                      /* _MessageError.TIMEOUT */
                    ));
                  },
                  3e3
                  /* _TimeoutDuration.COMPLETION */
                );
                break;
              case "done":
                clearTimeout(s), a(h.data.response);
                break;
              default:
                clearTimeout(f), clearTimeout(s), c(new Error(
                  "invalid_response"
                  /* _MessageError.INVALID_RESPONSE */
                ));
                break;
            }
        }
      }, this.handlers.add(o), i.port1.addEventListener("message", o.onMessage), this.target.postMessage({
        eventType: e,
        eventId: l,
        data: t
      }, [i.port2]);
    }).finally(() => {
      o && this.removeMessageHandler(o);
    });
  }
}
function R() {
  return window;
}
function io(n) {
  R().location.href = n;
}
function rr() {
  return typeof R().WorkerGlobalScope < "u" && typeof R().importScripts == "function";
}
async function so() {
  if (!navigator?.serviceWorker)
    return null;
  try {
    return (await navigator.serviceWorker.ready).active;
  } catch {
    return null;
  }
}
function oo() {
  return navigator?.serviceWorker?.controller || null;
}
function ao() {
  return rr() ? self : null;
}
const ir = "firebaseLocalStorageDb", co = 1, Je = "firebaseLocalStorage", sr = "fbase_key", lo = 800, uo = 3, en = 800, Ze = 2500, we = "DB_TIMEOUT";
class Oe {
  constructor(e) {
    this.request = e;
  }
  toPromise(e = Ze) {
    return new Promise((t, r) => {
      let i = !1;
      const s = setTimeout(() => {
        if (!i) {
          i = !0;
          try {
            this.request.transaction?.abort();
          } catch {
          }
          r(new Error(we));
        }
      }, e);
      this.request.addEventListener("success", () => {
        i || (i = !0, clearTimeout(s), t(this.request.result));
      }), this.request.addEventListener("error", () => {
        i || (i = !0, clearTimeout(s), r(this.request.error));
      });
    });
  }
}
function et(n, e) {
  return n.transaction([Je], e ? "readwrite" : "readonly").objectStore(Je);
}
function ho() {
  const n = indexedDB.deleteDatabase(ir);
  return new Oe(n).toPromise();
}
function or() {
  const n = indexedDB.open(ir, co);
  return new Promise((e, t) => {
    let r = !1;
    const i = setTimeout(() => {
      r || (r = !0, t(new Error(we)));
    }, Ze);
    n.addEventListener("error", () => {
      r || (r = !0, clearTimeout(i), t(n.error));
    }), n.addEventListener("upgradeneeded", () => {
      const s = n.result;
      try {
        s.createObjectStore(Je, { keyPath: sr });
      } catch (o) {
        r || (r = !0, clearTimeout(i), t(o));
      }
    }), n.addEventListener("success", async () => {
      const s = n.result;
      if (r) {
        s.close();
        return;
      }
      if (clearTimeout(i), s.objectStoreNames.contains(Je))
        r = !0, e(s);
      else {
        s.close();
        try {
          await ho();
          const o = await or();
          r = !0, e(o);
        } catch (o) {
          r || (r = !0, t(o));
        }
      }
    });
  });
}
async function tn(n, e, t, r = Ze) {
  const i = et(n, !0).put({
    [sr]: e,
    value: t
  });
  return new Oe(i).toPromise(r);
}
async function fo(n, e) {
  const t = et(n, !1).get(e), r = await new Oe(t).toPromise();
  return r === void 0 ? null : r.value;
}
function nn(n, e, t = Ze) {
  const r = et(n, !0).delete(e);
  return new Oe(r).toPromise(t);
}
class ar {
  registerLifecycleListeners() {
    typeof window < "u" && typeof window.addEventListener == "function" && (window.addEventListener("pagehide", this.onPageHide), window.addEventListener("pageshow", this.onPageShow));
  }
  unregisterLifecycleListeners() {
    typeof window < "u" && typeof window.removeEventListener == "function" && (window.removeEventListener("pagehide", this.onPageHide), window.removeEventListener("pageshow", this.onPageShow));
  }
  constructor() {
    this.type = "LOCAL", this.dbPromise = null, this._shouldAllowMigration = !0, this.listeners = {}, this.localCache = {}, this.pollTimer = null, this.isClosing = !1, this.pendingWrites = 0, this._lastProbeTimedOut = !1, this.receiver = null, this.sender = null, this.serviceWorkerReceiverAvailable = !1, this.activeServiceWorker = null, this.onPageHide = () => {
      this.isClosing = !0, this.stopPolling(), this.dbPromise && (this.dbPromise.then((e) => e.close()).catch(() => {
      }), this.dbPromise = null);
    }, this.onPageShow = () => {
      this.isClosing && (this.isClosing = !1, Object.keys(this.listeners).length > 0 && this.startPolling());
    }, this._workerInitializationPromise = this.initializeServiceWorkerMessaging().then(() => {
    }, () => {
    });
  }
  async _openDb() {
    if (this.dbPromise)
      return this.dbPromise;
    const e = or();
    return this.dbPromise = e, e.catch(() => {
      this.dbPromise === e && (this.dbPromise = null);
    }), e;
  }
  async _withRetries(e) {
    let t = 0;
    for (; ; ) {
      let r, i = null;
      try {
        const s = this._openDb();
        return i = this.dbPromise, r = await s, await e(r);
      } catch (s) {
        if (r)
          r.close(), i && this.dbPromise === i && (this.dbPromise = null);
        else if (this.dbPromise && this.dbPromise === i) {
          const a = this.dbPromise;
          this.dbPromise = null;
          try {
            (await a).close();
          } catch {
          }
        }
        if (s instanceof Error && s.message === we || t++ > uo)
          throw s;
      }
    }
  }
  /**
   * IndexedDB events do not propagate from the main window to the worker context.  We rely on a
   * postMessage interface to send these events to the worker ourselves.
   */
  async initializeServiceWorkerMessaging() {
    return rr() ? this.initializeReceiver() : this.initializeSender();
  }
  /**
   * As the worker we should listen to events from the main window.
   */
  async initializeReceiver() {
    this.receiver = Qe._getInstance(ao()), this.receiver._subscribe("keyChanged", async (e, t) => ({
      keyProcessed: (await this._poll()).includes(t.key)
    })), this.receiver._subscribe("ping", async (e, t) => [
      "keyChanged"
      /* _EventType.KEY_CHANGED */
    ]);
  }
  /**
   * As the main window, we should let the worker know when keys change (set and remove).
   *
   * @remarks
   * {@link https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer/ready | ServiceWorkerContainer.ready}
   * may not resolve.
   */
  async initializeSender() {
    if (this.activeServiceWorker = await so(), !this.activeServiceWorker)
      return;
    this.sender = new ro(this.activeServiceWorker);
    const e = await this.sender._send(
      "ping",
      {},
      800
      /* _TimeoutDuration.LONG_ACK */
    );
    e && e[0]?.fulfilled && e[0]?.value.includes(
      "keyChanged"
      /* _EventType.KEY_CHANGED */
    ) && (this.serviceWorkerReceiverAvailable = !0);
  }
  /**
   * Let the worker know about a changed key, the exact key doesn't technically matter since the
   * worker will just trigger a full sync anyway.
   *
   * @remarks
   * For now, we only support one service worker per page.
   *
   * @param key - Storage key which changed.
   */
  async notifyServiceWorker(e) {
    if (!(!this.sender || !this.activeServiceWorker || oo() !== this.activeServiceWorker))
      try {
        await this.sender._send(
          "keyChanged",
          { key: e },
          // Use long timeout if receiver has previously responded to a ping from us.
          this.serviceWorkerReceiverAvailable ? 800 : 50
          /* _TimeoutDuration.ACK */
        );
      } catch {
      }
  }
  async _isAvailable() {
    this._lastProbeTimedOut = !1;
    try {
      return indexedDB ? (await this._withRetries(async (e) => {
        await tn(e, Ke, "1", en), await nn(e, Ke, en);
      }), !0) : !1;
    } catch (e) {
      this._lastProbeTimedOut = e instanceof Error && e.message === we;
    }
    return !1;
  }
  async _withPendingWrite(e) {
    this.pendingWrites++;
    try {
      await e();
    } finally {
      this.pendingWrites--;
    }
  }
  async _set(e, t) {
    return this._withPendingWrite(async () => (await this._withRetries((r) => tn(r, e, t)), this.localCache[e] = t, this.notifyServiceWorker(e)));
  }
  async _get(e) {
    try {
      const t = await this._withRetries((r) => fo(r, e));
      return this.localCache[e] = t, t;
    } catch (t) {
      if (t instanceof Error && t.message === we && this.localCache[e] != null)
        return this.localCache[e];
      throw t;
    }
  }
  async _remove(e) {
    return this._withPendingWrite(async () => (await this._withRetries((t) => nn(t, e)), delete this.localCache[e], this.notifyServiceWorker(e)));
  }
  async _poll() {
    if (this.isClosing)
      return [];
    try {
      const e = await this._withRetries((i) => {
        const s = et(i, !1).getAll();
        return new Oe(s).toPromise();
      });
      if (this.isClosing)
        return [];
      if (!e)
        return [];
      if (this.pendingWrites !== 0)
        return [];
      const t = [], r = /* @__PURE__ */ new Set();
      if (e.length !== 0)
        for (const { fbase_key: i, value: s } of e)
          r.add(i), JSON.stringify(this.localCache[i]) !== JSON.stringify(s) && (this.notifyListeners(i, s), t.push(i));
      for (const i of Object.keys(this.localCache))
        this.localCache[i] && !r.has(i) && (this.notifyListeners(i, null), t.push(i));
      return t;
    } catch (e) {
      return this.isClosing || Fe(`Firebase Auth cross-tab polling failed with error: ${e}`), [];
    }
  }
  notifyListeners(e, t) {
    this.localCache[e] = t;
    const r = this.listeners[e];
    if (r)
      for (const i of Array.from(r))
        i(t);
  }
  startPolling() {
    this.stopPolling(), this.pollTimer = setInterval(async () => this._poll(), lo);
  }
  stopPolling() {
    this.pollTimer && (clearInterval(this.pollTimer), this.pollTimer = null);
  }
  _addListener(e, t) {
    Object.keys(this.listeners).length === 0 && (this.startPolling(), this.registerLifecycleListeners()), this.listeners[e] || (this.listeners[e] = /* @__PURE__ */ new Set(), e in this.localCache || this._get(e).catch(() => {
    })), this.listeners[e].add(t);
  }
  _removeListener(e, t) {
    this.listeners[e] && (this.listeners[e].delete(t), this.listeners[e].size === 0 && delete this.listeners[e]), Object.keys(this.listeners).length === 0 && (this.stopPolling(), this.unregisterLifecycleListeners());
  }
}
ar.type = "LOCAL";
const po = ar;
new Pe(3e4, 6e4);
function go(n, e) {
  return e ? U(e) : (d(
    n._popupRedirectResolver,
    n,
    "argument-error"
    /* AuthErrorCode.ARGUMENT_ERROR */
  ), n._popupRedirectResolver);
}
class Nt extends At {
  constructor(e) {
    super(
      "custom",
      "custom"
      /* ProviderId.CUSTOM */
    ), this.params = e;
  }
  _getIdTokenResponse(e) {
    return le(e, this._buildIdpRequest());
  }
  _linkToIdToken(e, t) {
    return le(e, this._buildIdpRequest(t));
  }
  _getReauthenticationResolver(e) {
    return le(e, this._buildIdpRequest());
  }
  _buildIdpRequest(e) {
    const t = {
      requestUri: this.params.requestUri,
      sessionId: this.params.sessionId,
      postBody: this.params.postBody,
      tenantId: this.params.tenantId,
      pendingToken: this.params.pendingToken,
      returnSecureToken: !0,
      returnIdpCredential: !0
    };
    return e && (t.idToken = e), t;
  }
}
function mo(n) {
  return Xn(n.auth, new Nt(n), n.bypassAuthState);
}
function _o(n) {
  const { auth: e, user: t } = n;
  return d(
    t,
    e,
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  ), Gs(t, new Nt(n), n.bypassAuthState);
}
async function yo(n) {
  const { auth: e, user: t } = n;
  return d(
    t,
    e,
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  ), zs(t, new Nt(n), n.bypassAuthState);
}
class cr {
  constructor(e, t, r, i, s = !1) {
    this.auth = e, this.resolver = r, this.user = i, this.bypassAuthState = s, this.pendingPromise = null, this.eventManager = null, this.filter = Array.isArray(t) ? t : [t];
  }
  execute() {
    return new Promise(async (e, t) => {
      this.pendingPromise = { resolve: e, reject: t };
      try {
        if (this.eventManager = await this.resolver._initialize(this.auth), !this.pendingPromise || (await this.onExecution(), !this.pendingPromise))
          return;
        this.eventManager.registerConsumer(this);
      } catch (r) {
        this.pendingPromise && this.reject(r);
      }
    });
  }
  async onAuthEvent(e) {
    if (!this.pendingPromise)
      return;
    const { urlResponse: t, sessionId: r, postBody: i, tenantId: s, error: o, type: a } = e;
    if (o) {
      this.reject(o);
      return;
    }
    const c = {
      auth: this.auth,
      requestUri: t,
      sessionId: r,
      tenantId: s || void 0,
      postBody: i || void 0,
      user: this.user,
      bypassAuthState: this.bypassAuthState
    };
    try {
      this.resolve(await this.getIdpTask(a)(c));
    } catch (l) {
      this.reject(l);
    }
  }
  onError(e) {
    this.reject(e);
  }
  getIdpTask(e) {
    switch (e) {
      case "signInViaPopup":
      case "signInViaRedirect":
        return mo;
      case "linkViaPopup":
      case "linkViaRedirect":
        return yo;
      case "reauthViaPopup":
      case "reauthViaRedirect":
        return _o;
      default:
        C(
          this.auth,
          "internal-error"
          /* AuthErrorCode.INTERNAL_ERROR */
        );
    }
  }
  resolve(e) {
    F(this.pendingPromise, "Pending promise was never set"), this.pendingPromise.resolve(e), this.unregisterAndCleanUp();
  }
  reject(e) {
    F(this.pendingPromise, "Pending promise was never set"), this.pendingPromise.reject(e), this.unregisterAndCleanUp();
  }
  unregisterAndCleanUp() {
    this.eventManager && this.eventManager.unregisterConsumer(this), this.pendingPromise = null, this.cleanUp();
  }
}
const wo = new Pe(2e3, 1e4);
class oe extends cr {
  constructor(e, t, r, i, s) {
    super(e, t, i, s), this.provider = r, this.authWindow = null, this.pollId = null, oe.currentPopupAction && oe.currentPopupAction.cancel(), oe.currentPopupAction = this;
  }
  async executeNotNull() {
    const e = await this.execute();
    return d(
      e,
      this.auth,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), e;
  }
  async onExecution() {
    F(this.filter.length === 1, "Popup operations only handle one event");
    const e = Ot();
    this.authWindow = await this.resolver._openPopup(
      this.auth,
      this.provider,
      this.filter[0],
      // There's always one, see constructor
      e
    ), this.authWindow.associatedEvent = e, this.resolver._originValidation(this.auth).catch((t) => {
      this.reject(t);
    }), this.resolver._isIframeWebStorageSupported(this.auth, (t) => {
      t || this.reject(A(
        this.auth,
        "web-storage-unsupported"
        /* AuthErrorCode.WEB_STORAGE_UNSUPPORTED */
      ));
    }), this.pollUserCancellation();
  }
  get eventId() {
    return this.authWindow?.associatedEvent || null;
  }
  cancel() {
    this.reject(A(
      this.auth,
      "cancelled-popup-request"
      /* AuthErrorCode.EXPIRED_POPUP_REQUEST */
    ));
  }
  cleanUp() {
    this.authWindow && this.authWindow.close(), this.pollId && window.clearTimeout(this.pollId), this.authWindow = null, this.pollId = null, oe.currentPopupAction = null;
  }
  pollUserCancellation() {
    const e = () => {
      if (this.authWindow?.window?.closed) {
        this.pollId = window.setTimeout(
          () => {
            this.pollId = null, this.reject(A(
              this.auth,
              "popup-closed-by-user"
              /* AuthErrorCode.POPUP_CLOSED_BY_USER */
            ));
          },
          8e3
          /* _Timeout.AUTH_EVENT */
        );
        return;
      }
      this.pollId = window.setTimeout(e, wo.get());
    };
    e();
  }
}
oe.currentPopupAction = null;
const Io = "pendingRedirect", Ve = /* @__PURE__ */ new Map();
class bo extends cr {
  constructor(e, t, r = !1) {
    super(e, [
      "signInViaRedirect",
      "linkViaRedirect",
      "reauthViaRedirect",
      "unknown"
      /* AuthEventType.UNKNOWN */
    ], t, void 0, r), this.eventId = null;
  }
  /**
   * Override the execute function; if we already have a redirect result, then
   * just return it.
   */
  async execute() {
    let e = Ve.get(this.auth._key());
    if (!e) {
      try {
        const r = await Eo(this.resolver, this.auth) ? await super.execute() : null;
        e = () => Promise.resolve(r);
      } catch (t) {
        e = () => Promise.reject(t);
      }
      Ve.set(this.auth._key(), e);
    }
    return this.bypassAuthState || Ve.set(this.auth._key(), () => Promise.resolve(null)), e();
  }
  async onAuthEvent(e) {
    if (e.type === "signInViaRedirect")
      return super.onAuthEvent(e);
    if (e.type === "unknown") {
      this.resolve(null);
      return;
    }
    if (e.eventId) {
      const t = await this.auth._redirectUserForId(e.eventId);
      if (t)
        return this.user = t, super.onAuthEvent(e);
      this.resolve(null);
    }
  }
  async onExecution() {
  }
  cleanUp() {
  }
}
async function Eo(n, e) {
  const t = So(e), r = To(n);
  if (!await r._isAvailable())
    return !1;
  const i = await r._get(t) === "true";
  return await r._remove(t), i;
}
function vo(n, e) {
  Ve.set(n._key(), e);
}
function To(n) {
  return U(n._redirectPersistence);
}
function So(n) {
  return $e(Io, n.config.apiKey, n.name);
}
async function ko(n, e, t = !1) {
  if (S(n.app))
    return Promise.reject(x(n));
  const r = ie(n), i = go(r, e), o = await new bo(r, i, t).execute();
  return o && !t && (delete o.user._redirectEventId, await r._persistUserIfCurrent(o.user), await r._setRedirectUser(null, e)), o;
}
const Co = 600 * 1e3;
class Po {
  constructor(e) {
    this.auth = e, this.cachedEventUids = /* @__PURE__ */ new Set(), this.consumers = /* @__PURE__ */ new Set(), this.queuedRedirectEvent = null, this.hasHandledPotentialRedirect = !1, this.lastProcessedEventTime = Date.now();
  }
  registerConsumer(e) {
    this.consumers.add(e), this.queuedRedirectEvent && this.isEventForConsumer(this.queuedRedirectEvent, e) && (this.sendToConsumer(this.queuedRedirectEvent, e), this.saveEventToCache(this.queuedRedirectEvent), this.queuedRedirectEvent = null);
  }
  unregisterConsumer(e) {
    this.consumers.delete(e);
  }
  onEvent(e) {
    if (this.hasEventBeenHandled(e))
      return !1;
    let t = !1;
    return this.consumers.forEach((r) => {
      this.isEventForConsumer(e, r) && (t = !0, this.sendToConsumer(e, r), this.saveEventToCache(e));
    }), this.hasHandledPotentialRedirect || !Ao(e) || (this.hasHandledPotentialRedirect = !0, t || (this.queuedRedirectEvent = e, t = !0)), t;
  }
  sendToConsumer(e, t) {
    if (e.error && !lr(e)) {
      const r = e.error.code?.split("auth/")[1] || "internal-error";
      t.onError(A(this.auth, r));
    } else
      t.onAuthEvent(e);
  }
  isEventForConsumer(e, t) {
    const r = t.eventId === null || !!e.eventId && e.eventId === t.eventId;
    return t.filter.includes(e.type) && r;
  }
  hasEventBeenHandled(e) {
    return Date.now() - this.lastProcessedEventTime >= Co && this.cachedEventUids.clear(), this.cachedEventUids.has(rn(e));
  }
  saveEventToCache(e) {
    this.cachedEventUids.add(rn(e)), this.lastProcessedEventTime = Date.now();
  }
}
function rn(n) {
  return [n.type, n.eventId, n.sessionId, n.tenantId].filter((e) => e).join("-");
}
function lr({ type: n, error: e }) {
  return n === "unknown" && e?.code === "auth/no-auth-event";
}
function Ao(n) {
  switch (n.type) {
    case "signInViaRedirect":
    case "linkViaRedirect":
    case "reauthViaRedirect":
      return !0;
    case "unknown":
      return lr(n);
    default:
      return !1;
  }
}
async function Ro(n, e = {}) {
  return V(n, "GET", "/v1/projects", e);
}
const Oo = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/, No = /^https?/;
async function Do(n) {
  if (n.config.emulator)
    return;
  const { authorizedDomains: e } = await Ro(n);
  for (const t of e)
    try {
      if (Lo(t))
        return;
    } catch {
    }
  C(
    n,
    "unauthorized-domain"
    /* AuthErrorCode.INVALID_ORIGIN */
  );
}
function Lo(n) {
  const e = mt(), { protocol: t, hostname: r } = new URL(e);
  if (n.startsWith("chrome-extension://")) {
    const o = new URL(n);
    return o.hostname === "" && r === "" ? t === "chrome-extension:" && n.replace("chrome-extension://", "") === e.replace("chrome-extension://", "") : t === "chrome-extension:" && o.hostname === r;
  }
  if (!No.test(t))
    return !1;
  if (Oo.test(n))
    return r === n;
  const i = n.replace(/\./g, "\\.");
  return new RegExp("^(.+\\." + i + "|" + i + ")$", "i").test(r);
}
const Mo = new Pe(3e4, 6e4);
function sn() {
  const n = R().___jsl;
  if (n?.H) {
    for (const e of Object.keys(n.H))
      if (n.H[e].r = n.H[e].r || [], n.H[e].L = n.H[e].L || [], n.H[e].r = [...n.H[e].L], n.CP)
        for (let t = 0; t < n.CP.length; t++)
          n.CP[t] = null;
  }
}
function Uo(n) {
  return new Promise((e, t) => {
    function r() {
      sn(), gapi.load("gapi.iframes", {
        callback: () => {
          e(gapi.iframes.getContext());
        },
        ontimeout: () => {
          sn(), t(A(
            n,
            "network-request-failed"
            /* AuthErrorCode.NETWORK_REQUEST_FAILED */
          ));
        },
        timeout: Mo.get()
      });
    }
    if (R().gapi?.iframes?.Iframe)
      e(gapi.iframes.getContext());
    else if (R().gapi?.load)
      r();
    else {
      const i = ks("iframefcb");
      return R()[i] = () => {
        gapi.load ? r() : t(A(
          n,
          "network-request-failed"
          /* AuthErrorCode.NETWORK_REQUEST_FAILED */
        ));
      }, Gn(`${Ss()}?onload=${i}`).catch((s) => t(s));
    }
  }).catch((e) => {
    throw He = null, e;
  });
}
let He = null;
function xo(n) {
  return He = He || Uo(n), He;
}
const Fo = new Pe(5e3, 15e3), Bo = "__/auth/iframe", $o = "emulator/auth/iframe", Vo = {
  style: {
    position: "absolute",
    top: "-100px",
    width: "1px",
    height: "1px"
  },
  "aria-hidden": "true",
  tabindex: "-1"
}, Ho = /* @__PURE__ */ new Map([
  ["identitytoolkit.googleapis.com", "p"],
  // production
  ["staging-identitytoolkit.sandbox.googleapis.com", "s"],
  // staging
  ["test-identitytoolkit.sandbox.googleapis.com", "t"]
  // test
]);
function Wo(n) {
  const e = n.config;
  d(
    e.authDomain,
    n,
    "auth-domain-config-required"
    /* AuthErrorCode.MISSING_AUTH_DOMAIN */
  );
  const t = e.emulator ? kt(e, $o) : `https://${n.config.authDomain}/${Bo}`, r = {
    apiKey: e.apiKey,
    appName: n.name,
    v: Ce
  }, i = Ho.get(n.config.apiHost);
  i && (r.eid = i);
  const s = n._getFrameworks();
  return s.length && (r.fw = s.join(",")), `${t}?${ke(r).slice(1)}`;
}
async function jo(n) {
  const e = await xo(n), t = R().gapi;
  return d(
    t,
    n,
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  ), e.open({
    where: document.body,
    url: Wo(n),
    messageHandlersFilter: t.iframes.CROSS_ORIGIN_IFRAMES_FILTER,
    attributes: Vo,
    dontclear: !0
  }, (r) => new Promise(async (i, s) => {
    await r.restyle({
      // Prevent iframe from closing on mouse out.
      setHideOnLeave: !1
    });
    const o = A(
      n,
      "network-request-failed"
      /* AuthErrorCode.NETWORK_REQUEST_FAILED */
    ), a = R().setTimeout(() => {
      s(o);
    }, Fo.get());
    function c() {
      R().clearTimeout(a), i(r);
    }
    r.ping(c).then(c, () => {
      s(o);
    });
  }));
}
const zo = {
  location: "yes",
  resizable: "yes",
  statusbar: "yes",
  toolbar: "no"
}, Go = 500, qo = 600, Ko = "_blank", Jo = "http://localhost";
class on {
  constructor(e) {
    this.window = e, this.associatedEvent = null;
  }
  close() {
    if (this.window)
      try {
        this.window.close();
      } catch {
      }
  }
}
function Yo(n, e, t, r = Go, i = qo) {
  const s = Math.max((window.screen.availHeight - i) / 2, 0).toString(), o = Math.max((window.screen.availWidth - r) / 2, 0).toString();
  let a = "";
  const c = {
    ...zo,
    width: r.toString(),
    height: i.toString(),
    top: s,
    left: o
  }, l = w().toLowerCase();
  t && (a = Bn(l) ? Ko : t), xn(l) && (e = e || Jo, c.scrollbars = "yes");
  const f = Object.entries(c).reduce((h, [_, y]) => `${h}${_}=${y},`, "");
  if (ms(l) && a !== "_self")
    return Xo(e || "", a), new on(null);
  const g = window.open(e || "", a, f);
  d(
    g,
    n,
    "popup-blocked"
    /* AuthErrorCode.POPUP_BLOCKED */
  );
  try {
    g.focus();
  } catch {
  }
  return new on(g);
}
function Xo(n, e) {
  const t = document.createElement("a");
  t.href = n, t.target = e;
  const r = document.createEvent("MouseEvent");
  r.initMouseEvent("click", !0, !0, window, 1, 0, 0, 0, 0, !1, !1, !1, !1, 1, null), t.dispatchEvent(r);
}
const Qo = "__/auth/handler", Zo = "emulator/auth/handler", ea = encodeURIComponent("fac");
async function an(n, e, t, r, i, s) {
  d(
    n.config.authDomain,
    n,
    "auth-domain-config-required"
    /* AuthErrorCode.MISSING_AUTH_DOMAIN */
  ), d(
    n.config.apiKey,
    n,
    "invalid-api-key"
    /* AuthErrorCode.INVALID_API_KEY */
  );
  const o = {
    apiKey: n.config.apiKey,
    appName: n.name,
    authType: t,
    redirectUrl: r,
    v: Ce,
    eventId: i
  };
  if (e instanceof Jn) {
    e.setDefaultLanguage(n.languageCode), o.providerId = e.providerId || "", Nr(e.getCustomParameters()) || (o.customParameters = JSON.stringify(e.getCustomParameters()));
    for (const [f, g] of Object.entries({}))
      o[f] = g;
  }
  if (e instanceof Re) {
    const f = e.getScopes().filter((g) => g !== "");
    f.length > 0 && (o.scopes = f.join(","));
  }
  n.tenantId && (o.tid = n.tenantId);
  const a = o;
  for (const f of Object.keys(a))
    a[f] === void 0 && delete a[f];
  const c = await n._getAppCheckToken(), l = c ? `#${ea}=${encodeURIComponent(c)}` : "";
  return `${ta(n)}?${ke(a).slice(1)}${l}`;
}
function ta({ config: n }) {
  return n.emulator ? kt(n, Zo) : `https://${n.authDomain}/${Qo}`;
}
const ct = "webStorageSupport";
class na {
  constructor() {
    this.eventManagers = {}, this.iframes = {}, this.originValidationPromises = {}, this._redirectPersistence = nr, this._completeRedirectFn = ko, this._overrideRedirectResult = vo;
  }
  // Wrapping in async even though we don't await anywhere in order
  // to make sure errors are raised as promise rejections
  async _openPopup(e, t, r, i) {
    F(this.eventManagers[e._key()]?.manager, "_initialize() not called before _openPopup()");
    const s = await an(e, t, r, mt(), i);
    return Yo(e, s, Ot());
  }
  async _openRedirect(e, t, r, i) {
    await this._originValidation(e);
    const s = await an(e, t, r, mt(), i);
    return io(s), new Promise(() => {
    });
  }
  _initialize(e) {
    const t = e._key();
    if (this.eventManagers[t]) {
      const { manager: i, promise: s } = this.eventManagers[t];
      return i ? Promise.resolve(i) : (F(s, "If manager is not set, promise should be"), s);
    }
    const r = this.initAndGetManager(e);
    return this.eventManagers[t] = { promise: r }, r.catch(() => {
      delete this.eventManagers[t];
    }), r;
  }
  async initAndGetManager(e) {
    const t = await jo(e), r = new Po(e);
    return t.register("authEvent", (i) => (d(
      i?.authEvent,
      e,
      "invalid-auth-event"
      /* AuthErrorCode.INVALID_AUTH_EVENT */
    ), {
      status: r.onEvent(i.authEvent) ? "ACK" : "ERROR"
      /* GapiOutcome.ERROR */
    }), gapi.iframes.CROSS_ORIGIN_IFRAMES_FILTER), this.eventManagers[e._key()] = { manager: r }, this.iframes[e._key()] = t, r;
  }
  _isIframeWebStorageSupported(e, t) {
    this.iframes[e._key()].send(ct, { type: ct }, (i) => {
      const s = i?.[0]?.[ct];
      s !== void 0 && t(!!s), C(
        e,
        "internal-error"
        /* AuthErrorCode.INTERNAL_ERROR */
      );
    }, gapi.iframes.CROSS_ORIGIN_IFRAMES_FILTER);
  }
  _originValidation(e) {
    const t = e._key();
    return this.originValidationPromises[t] || (this.originValidationPromises[t] = Do(e)), this.originValidationPromises[t];
  }
  get _shouldInitProactively() {
    return jn() || Fn() || Pt();
  }
}
const ra = na;
var cn = "@firebase/auth", ln = "1.13.11";
class ia {
  constructor(e) {
    this.auth = e, this.internalListeners = /* @__PURE__ */ new Map();
  }
  getUid() {
    return this.assertAuthConfigured(), this.auth.currentUser?.uid || null;
  }
  async getToken(e) {
    return this.assertAuthConfigured(), await this.auth._initializationPromise, this.auth.currentUser ? { accessToken: await this.auth.currentUser.getIdToken(e) } : null;
  }
  addAuthTokenListener(e) {
    if (this.assertAuthConfigured(), this.internalListeners.has(e))
      return;
    const t = this.auth.onIdTokenChanged((r) => {
      e(r?.stsTokenManager.accessToken || null);
    });
    this.internalListeners.set(e, t), this.updateProactiveRefresh();
  }
  removeAuthTokenListener(e) {
    this.assertAuthConfigured();
    const t = this.internalListeners.get(e);
    t && (this.internalListeners.delete(e), t(), this.updateProactiveRefresh());
  }
  assertAuthConfigured() {
    d(
      this.auth._initializationPromise,
      "dependent-sdk-initialized-before-auth"
      /* AuthErrorCode.DEPENDENT_SDK_INIT_BEFORE_AUTH */
    );
  }
  updateProactiveRefresh() {
    this.internalListeners.size > 0 ? this.auth._startProactiveRefresh() : this.auth._stopProactiveRefresh();
  }
}
function sa(n) {
  switch (n) {
    case "Node":
      return "node";
    case "ReactNative":
      return "rn";
    case "Worker":
      return "webworker";
    case "Cordova":
      return "cordova";
    case "WebExtension":
      return "web-extension";
    default:
      return;
  }
}
function oa(n) {
  be(new de(
    "auth",
    (e, { options: t }) => {
      const r = e.getProvider("app").getImmediate(), i = e.getProvider("heartbeat"), s = e.getProvider("app-check-internal"), { apiKey: o, authDomain: a } = r.options;
      d(o && !o.includes(":"), "invalid-api-key", { appName: r.name });
      const c = {
        apiKey: o,
        authDomain: a,
        clientPlatform: n,
        apiHost: "identitytoolkit.googleapis.com",
        tokenApiHost: "securetoken.googleapis.com",
        apiScheme: "https",
        sdkClientVersion: zn(n)
      }, l = new Es(r, i, s, c);
      return Os(l, t), l;
    },
    "PUBLIC"
    /* ComponentType.PUBLIC */
  ).setInstantiationMode(
    "EXPLICIT"
    /* InstantiationMode.EXPLICIT */
  ).setInstanceCreatedCallback((e, t, r) => {
    e.getProvider(
      "auth-internal"
      /* _ComponentName.AUTH_INTERNAL */
    ).initialize();
  })), be(new de(
    "auth-internal",
    (e) => {
      const t = ie(e.getProvider(
        "auth"
        /* _ComponentName.AUTH */
      ).getImmediate());
      return ((r) => new ia(r))(t);
    },
    "PRIVATE"
    /* ComponentType.PRIVATE */
  ).setInstantiationMode(
    "EXPLICIT"
    /* InstantiationMode.EXPLICIT */
  )), ae(cn, ln, sa(n)), ae(cn, ln, "esm2020");
}
function aa() {
  return document.getElementsByTagName("head")?.[0] ?? document;
}
function ca(n) {
  return new Promise((e, t) => {
    const r = document.createElement("script");
    try {
      Ji(r, n);
    } catch (i) {
      t(i);
      return;
    }
    r.onload = e, r.onerror = (i) => {
      const s = A(
        "internal-error"
        /* AuthErrorCode.INTERNAL_ERROR */
      );
      s.customData = i, t(s);
    }, r.type = "text/javascript", r.charset = "UTF-8", aa().appendChild(r);
  });
}
const la = 300, ua = _n("authIdTokenMaxAge") || la;
let un = null;
const da = (n) => async (e) => {
  const t = e && await e.getIdTokenResult(), r = t && ((/* @__PURE__ */ new Date()).getTime() - Date.parse(t.issuedAtTime)) / 1e3;
  if (r && r > ua)
    return;
  const i = t?.token;
  un !== i && (un = i, await fetch(n, {
    method: i ? "POST" : "DELETE",
    headers: i ? {
      Authorization: `Bearer ${i}`
    } : {}
  }));
};
function ha(n = Tn()) {
  const e = En(n, "auth");
  if (e.isInitialized())
    return e.getImmediate();
  const t = Rs(n, {
    popupRedirectResolver: ra,
    persistence: [
      po,
      to,
      nr
    ]
  }), r = _n("authTokenSyncURL");
  if (r && typeof isSecureContext == "boolean" && isSecureContext) {
    const s = new URL(r, location.origin);
    if (location.origin === s.origin) {
      const o = da(s.toString());
      Qs(t, o, () => o(t.currentUser)), Xs(t, (a) => o(a));
    }
  }
  const i = Er("auth");
  return i && Ns(t, `http://${i}`), t;
}
vs({
  loadJS: ca,
  gapiScript: "https://apis.google.com/js/api.js",
  recaptchaV2Script: "https://www.google.com/recaptcha/api.js",
  recaptchaEnterpriseScript: "https://www.google.com/recaptcha/enterprise.js?render="
});
oa(
  "Browser"
  /* ClientPlatform.BROWSER */
);
const wt = "https://nrtvvddlnreqskzqksss.supabase.co", fa = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ydHZ2ZGRsbnJlcXNrenFrc3NzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2NDU5MzUsImV4cCI6MjExMTIyMTkzNX0.Z6MFpPUTTnoL_hRrHXL6rnyZqogyrz7YNLPTiwof9tA", _e = {
  apiKey: "AIzaSyAAG67uPgEQLuqr0P2r5WQ9sgbQif7daLU",
  authDomain: "primegram-86331.firebaseapp.com",
  projectId: "primegram-86331",
  appId: "1:897353327893:web:51ba7c56cd8220c8e2f51c"
}, We = !!(_e.apiKey && _e.authDomain && _e.projectId && _e.appId);
class B extends Error {
  constructor() {
    super(...arguments), this.billing = !1;
  }
}
const ur = {
  "auth/invalid-email": "That email address doesn't look right.",
  "auth/weak-password": "Pick a password with at least 6 characters.",
  "auth/wrong-password": "That email already has a verification login; the password doesn't match.",
  "auth/invalid-credential": "That email already has a verification login; the password doesn't match.",
  "auth/too-many-requests": "Too many tries. Please wait a few minutes.",
  "auth/invalid-phone-number": "That phone number doesn't look right.",
  "auth/invalid-verification-code": "That code isn't right. Check it and try again.",
  "auth/code-expired": "That code has expired. Send a new one.",
  "auth/captcha-check-failed": "Security check failed. Refresh and try again.",
  "auth/credential-already-in-use": "That phone number is already linked to another verification login.",
  "auth/provider-already-linked": "A phone number is already linked. Refresh and check your status.",
  "auth/operation-not-allowed": "Firebase refused this. Phone sign-in must be Enabled, and the country (Kenya +254) must be allowed under Authentication → Settings → SMS region policy.",
  "auth/unauthorized-domain": "This site isn't authorised in Firebase yet.",
  "auth/network-request-failed": "No connection. Check your internet and try again.",
  "auth/billing-not-enabled": "Live SMS codes need Firebase's Blaze plan. A Firebase test number still works."
}, Ye = (n) => {
  if (n instanceof B) return n;
  const e = n?.code || "", t = e === "auth/billing-not-enabled" || /billing[-_ ]not[-_ ]enabled/i.test(String(n?.message)), r = ur[t ? "auth/billing-not-enabled" : e] || n?.message || "Something went wrong. Try again.", i = new B(e && !r.includes(e) ? `${r} (${e})` : r);
  return i.billing = t, i;
};
let lt = null;
const dr = () => {
  if (!We) throw new B("Verification isn't switched on yet.");
  return lt || (lt = ha(Ui().length ? Tn() : vn(_e))), lt;
}, Ne = () => {
  try {
    const n = JSON.parse(localStorage.getItem("aurora-chat-auth") || "null");
    return n?.access_token ? n : null;
  } catch {
    return null;
  }
}, pa = () => !!Ne();
async function he(n, e = {}) {
  const t = Ne();
  if (!t) throw new B("Please sign in first.");
  return fetch(`${wt}${n}`, { ...e, headers: { apikey: fa, Authorization: `Bearer ${t.access_token}`, "Content-Type": "application/json", ...e.headers || {} } });
}
async function ga() {
  const n = Ne();
  if (!n) return { email: !1, phone: !1 };
  try {
    const e = JSON.parse(atob(n.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub, t = await he(`/rest/v1/profiles?select=email_verified,phone_verified&user_id=eq.${e}`), [r] = await t.json();
    return { email: !!r?.email_verified, phone: !!r?.phone_verified };
  } catch {
    return { email: !1, phone: !1 };
  }
}
async function hr(n) {
  const e = await n.getIdToken(!0), t = await he("/functions/v1/firebase-verify-sync", { method: "POST", body: JSON.stringify({ idToken: e }) }), r = await t.json().catch(() => ({}));
  if (!t.ok) throw new B(r.error || "Could not save your verification.");
  return r;
}
async function ma(n, e) {
  const t = dr();
  try {
    let r;
    try {
      r = (await Ks(t, n, e)).user;
    } catch (i) {
      if (i.code !== "auth/email-already-in-use") throw i;
      r = (await Js(t, n, e)).user;
    }
    return r.emailVerified ? (await hr(r), !0) : (await Ys(r), !1);
  } catch (r) {
    throw Ye(r);
  }
}
async function _a() {
  const n = dr().currentUser;
  if (!n) throw new B("Send the verification link first.");
  try {
    return await n.reload(), n.emailVerified ? (await hr(n), !0) : !1;
  } catch (e) {
    throw Ye(e);
  }
}
const ya = (n, e) => {
  const t = e.replace(/[^\d+]/g, "");
  return t.startsWith("+") ? t : `${n}${t.replace(/^0+/, "")}`;
}, wa = () => Array.from(crypto.getRandomValues(new Uint8Array(16))).map((n) => n.toString(16).padStart(2, "0")).join("");
let ee = null;
async function It(n) {
  const e = await he("/functions/v1/wa-link", { method: "POST", body: JSON.stringify(n) }), t = await e.json().catch(() => ({}));
  if (!e.ok) throw new B(t.error || "Something went wrong. Try again.");
  return t;
}
async function Ia(n) {
  if (!/^\+[1-9]\d{7,14}$/.test(n)) throw new B(ur["auth/invalid-phone-number"]);
  const e = wa(), t = await It({ action: "start", phone: n, nonce: e });
  return ee = { id: String(t.id), nonce: e }, { code: String(t.code), link: String(t.link) };
}
async function ba() {
  if (!ee) throw new B("Start the check first.");
  const { status: n } = await It({ action: "check", id: ee.id, nonce: ee.nonce });
  if (n !== "verified") return { status: n };
  const e = await It({ action: "complete", id: ee.id, nonce: ee.nonce });
  return ee = null, { status: "verified", phone: String(e.phone || "") };
}
const Dt = () => {
  const n = Ne();
  if (!n) return null;
  try {
    return JSON.parse(atob(n.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub;
  } catch {
    return null;
  }
};
async function Ea() {
  const n = Dt();
  if (!n) return null;
  const e = await he(`/rest/v1/profiles?select=display_name,username,avatar_url&user_id=eq.${n}`), [t] = await e.json().catch(() => []);
  return t ? { display_name: t.display_name || "", username: t.username || "", avatar_url: t.avatar_url || null } : null;
}
const va = (n, e = 512) => new Promise((t, r) => {
  const i = new Image(), s = URL.createObjectURL(n);
  i.onload = () => {
    const o = Math.min(1, e / Math.max(i.width, i.height)), a = document.createElement("canvas");
    a.width = Math.round(i.width * o), a.height = Math.round(i.height * o), a.getContext("2d").drawImage(i, 0, 0, a.width, a.height), URL.revokeObjectURL(s), a.toBlob((c) => c ? t(c) : r(new Error("Couldn't read that photo.")), "image/jpeg", 0.85);
  }, i.onerror = () => {
    URL.revokeObjectURL(s), r(new Error("That file isn't a photo."));
  }, i.src = s;
});
async function Ta(n) {
  const e = Dt(), t = Ne();
  if (!e || !t) throw new Error("Please sign in first.");
  const r = await va(n), i = `${e}/${Date.now()}.jpg`;
  if (!(await fetch(`${wt}/storage/v1/object/ac-avatars/${i}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${t.access_token}`, "Content-Type": "image/jpeg", "x-upsert": "false" },
    body: r
  })).ok) throw new Error("Couldn't upload your photo. Try a smaller one.");
  return `${wt}/storage/v1/object/public/ac-avatars/${i}`;
}
async function dn(n) {
  const e = Dt();
  if (!e) throw new Error("Please sign in first.");
  const t = {};
  if (n.display_name !== void 0) {
    const i = n.display_name.trim();
    if (i.length < 1 || i.length > 50) throw new Error("Your name must be 1 to 50 characters.");
    t.display_name = i;
  }
  if (n.username !== void 0) {
    const i = n.username.trim().replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(i)) throw new Error("Username: 3 to 20 letters, numbers or underscores.");
    t.username = i;
  }
  n.avatar_url !== void 0 && (t.avatar_url = n.avatar_url);
  const r = await he(`/rest/v1/profiles?user_id=eq.${e}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(t) });
  if (!r.ok) {
    const i = await r.json().catch(() => ({}));
    throw new Error(i.code === "23505" ? "That username is taken. Try another." : "Couldn't save. Try again.");
  }
  await he("/rest/v1/rpc/ac_ensure_profile", { method: "POST", body: "{}" });
}
const Sa = [
  ["+254", "🇰🇪 +254"],
  ["+255", "🇹🇿 +255"],
  ["+256", "🇺🇬 +256"],
  ["+250", "🇷🇼 +250"],
  ["+251", "🇪🇹 +251"],
  ["+234", "🇳🇬 +234"],
  ["+27", "🇿🇦 +27"],
  ["+233", "🇬🇭 +233"],
  ["+1", "🇺🇸 +1"],
  ["+44", "🇬🇧 +44"],
  ["+91", "🇮🇳 +91"],
  ["+971", "🇦🇪 +971"]
], ka = `
.acpv{font:14px system-ui,sans-serif;color:#fff;border-radius:26px;padding:16px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);backdrop-filter:blur(18px)}
.acpv h3{margin:0 0 10px;font-size:15px;font-weight:600;display:flex;align-items:center;gap:8px}
.acpv .row{display:flex;align-items:center;gap:8px;margin:8px 0}
.acpv .step{border:1px solid rgba(255,255,255,.1);border-radius:18px;padding:12px;margin-top:10px;background:rgba(255,255,255,.03)}
.acpv .step b{display:flex;align-items:center;gap:6px;font-size:13px;margin-bottom:8px}
.acpv input,.acpv select{width:100%;box-sizing:border-box;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#fff;padding:10px 12px;font-size:14px;outline:none}
.acpv select{width:112px;flex:none}.acpv option{background:#06070a}
.acpv input:focus,.acpv select:focus{border-color:rgba(255,255,255,.4)}
.acpv button{border-radius:12px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.1);color:#fff;padding:10px 12px;font-size:12px;font-weight:600;cursor:pointer;width:100%}
.acpv button:disabled{opacity:.5}
.acpv .ok{color:#6ee7b7}.acpv .err{color:#fda4af;font-size:12px;margin-top:8px}.acpv .note{color:#fcd34d;font-size:12px;margin-top:8px}.acpv .mute{color:rgba(255,255,255,.55);font-size:12px}
.acpv .av{position:relative;display:grid;place-items:center;width:84px;height:84px;margin:0 auto;border-radius:50%;overflow:hidden;background:rgba(255,255,255,.1);font-size:30px;font-weight:700;cursor:pointer}.acpv .av img{width:100%;height:100%;object-fit:cover}.acpv .av em{position:absolute;bottom:0;left:0;right:0;background:rgba(0,0,0,.55);font:600 10px system-ui;text-align:center;padding:3px 0}.acpv .wa-open{display:block;box-sizing:border-box;width:100%;text-align:center;text-decoration:none;color:#fff;background:#25d366;border-radius:12px;padding:11px 14px;font-weight:700}.acpv .otp{display:flex;gap:6px;margin-top:8px}.acpv .otp input{text-align:center;font-size:18px;font-weight:700;padding:10px 0;min-width:0}
`, u = (n, e = {}, ...t) => {
  const r = document.createElement(n), { class: i, ...s } = e;
  return i && (r.className = i), Object.assign(r, s), t.forEach((o) => r.append(o)), r;
};
function Ca(n) {
  if (n.dataset.acpv) return;
  n.dataset.acpv = "1", document.getElementById("acpv-css") || document.head.append(u("style", { id: "acpv-css", textContent: ka }));
  const e = u("div", { class: "acpv" });
  n.append(e);
  let t = !1, r = !1, i = !1, s = "", o = "", a = "", c = "", l = "", f = "", g = "+254", h = "", _ = 0;
  const y = () => {
    _ && (clearInterval(_), _ = 0);
  }, H = async (m) => {
    try {
      const I = await ba();
      I.status === "verified" ? (y(), r = !0, s = "", o = "", c = "", E()) : I.status === "expired" || I.status === "used" ? (y(), s = "", o = "", c = "That code has expired. Start again.", E()) : m && (c = "We haven't received your WhatsApp message yet. Send it, then tap again.", E());
    } catch (I) {
      m && (c = Ye(I).message, E());
    }
  }, pe = async (m, I) => {
    a = m, c = "", E();
    try {
      await I();
    } catch (v) {
      c = Ye(v).message;
    }
    a = "", E();
  };
  let N = null, P = !1, se = "", De = "", Le = "";
  const fr = () => {
    const m = u("div", { class: "step" }, u("b", {}, "👤 Your profile"));
    if (!N) return m;
    const I = N.avatar_url ? u("img", { src: N.avatar_url, alt: "" }) : u("span", { textContent: (N.display_name || "?").slice(0, 1).toUpperCase() }), v = u("label", { class: "av" }, I, u("em", { textContent: "Change photo" })), T = u("input", { type: "file", accept: "image/*" });
    T.style.display = "none", T.onchange = async () => {
      const Me = T.files?.[0];
      if (Me) {
        P = !0, se = "Uploading photo…", E();
        try {
          const tt = await Ta(Me);
          await dn({ avatar_url: tt }), location.reload();
        } catch (tt) {
          se = tt.message, P = !1, E();
        }
      }
    }, v.append(T);
    const D = u("input", { placeholder: "Your name", value: De, maxLength: 50 });
    D.oninput = () => De = D.value;
    const b = u("input", { placeholder: "username", value: Le, maxLength: 20, autocapitalize: "none" });
    b.oninput = () => Le = b.value;
    const Q = u("button", { textContent: P ? "Saving…" : "Save profile", disabled: P });
    return Q.onclick = async () => {
      P = !0, se = "", E();
      try {
        await dn({ display_name: De, username: Le }), location.reload();
      } catch (Me) {
        se = Me.message, P = !1, E();
      }
    }, m.append(u("div", { class: "row" }, v), u("div", { class: "row" }, D), u("div", { class: "row" }, u("span", { class: "mute", textContent: "@" }), b), u("div", { class: "row" }, Q)), se && m.append(u("p", { class: P ? "mute" : "err", textContent: se })), m.append(u("p", { class: "mute", textContent: "Changes also update your Primegram profile." })), m;
  }, E = () => {
    if (e.replaceChildren(), e.append(u("h3", {}, "🛡️ Account security", t && r ? u("span", { class: "ok", textContent: "· Fully verified" }) : "")), !pa()) {
      e.append(u("p", { class: "mute", textContent: "Sign in to verify your email and phone." }));
      return;
    }
    e.append(fr()), We || e.append(u("p", { class: "note", textContent: "Verification isn't switched on yet." })), c && e.append(u("p", { class: "err", textContent: c }));
    const m = u("div", { class: "step" }, u("b", {}, "✉️ Step 1 · Email verified ", t ? u("span", { class: "ok", textContent: "✓" }) : ""));
    if (t) m.append(u("span", { class: "mute", textContent: "Your email is verified." }));
    else {
      const v = u("input", { type: "email", placeholder: "you@example.com", value: l, autocomplete: "email" });
      v.oninput = () => l = v.value;
      const T = u("input", { type: "password", placeholder: "Choose a password for this check (6+ characters)", value: f, autocomplete: "new-password" });
      T.oninput = () => f = T.value;
      const D = u("button", { textContent: a === "link" ? "Sending…" : "Send verification link", disabled: !We || !!a });
      if (D.onclick = () => pe("link", async () => {
        await ma(l.trim(), f) ? t = !0 : i = !0;
      }), m.append(u("div", { class: "row" }, v), u("div", { class: "row" }, T), u("div", { class: "row" }, D)), i) {
        const b = u("button", { textContent: a === "chk" ? "Checking…" : "I've clicked the link — check status", disabled: !!a });
        b.onclick = () => pe("chk", async () => {
          await _a() ? t = !0 : c = "Not verified yet. Open the link in your email, then tap again.";
        }), m.append(u("div", { class: "row" }, b));
      }
    }
    e.append(m);
    const I = u("div", { class: "step" }, u("b", {}, "📱 Step 2 · Phone verified ", r ? u("span", { class: "ok", textContent: "✓" }) : ""));
    if (r) I.append(u("span", { class: "mute", textContent: "Your phone number is verified and kept private." }));
    else {
      const v = u("select", { ariaLabel: "Country code" });
      Sa.forEach(([b, Q]) => v.append(u("option", { value: b, textContent: Q, selected: b === g }))), v.onchange = () => g = v.value;
      const T = u("input", { type: "tel", placeholder: "712 345 678", value: h, autocomplete: "tel-national" });
      T.oninput = () => h = T.value;
      const D = u("button", { textContent: a === "wa" ? "Starting…" : s ? "Start again" : "Verify with WhatsApp", disabled: !We || !!a });
      if (D.onclick = () => pe("wa", async () => {
        const b = await Ia(ya(g, h));
        s = b.link, o = b.code, y(), _ = window.setInterval(() => H(!1), 3e3);
      }), I.append(u("div", { class: "row" }, v, T), u("div", { class: "row" }, D)), s) {
        const b = u("a", { href: s, target: "_blank", rel: "noopener", textContent: "Open WhatsApp and send the message", class: "wa-open" }), Q = u("button", { textContent: "I've sent it, check now" });
        Q.onclick = () => H(!0), I.append(
          u("p", { class: "mute", textContent: `Send "Verify my Primegram number: ${o}" on WhatsApp from this same number. It's free, and no SMS is sent. We'll confirm it here automatically.` }),
          u("div", { class: "row" }, b),
          u("div", { class: "row" }, Q)
        );
      }
    }
    e.append(I);
  };
  E(), Ea().then((m) => {
    N = m, m && (De = m.display_name, Le = m.username), P || E();
  }), ga().then((m) => {
    t = m.email, r = m.phone, a || E();
  });
}
export {
  Ca as mount
};
