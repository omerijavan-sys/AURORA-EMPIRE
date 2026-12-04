const Mr = () => {
};
const Rn = function(n) {
  const e = [];
  let t = 0;
  for (let r = 0; r < n.length; r++) {
    let i = n.charCodeAt(r);
    i < 128 ? e[t++] = i : i < 2048 ? (e[t++] = i >> 6 | 192, e[t++] = i & 63 | 128) : (i & 64512) === 55296 && r + 1 < n.length && (n.charCodeAt(r + 1) & 64512) === 56320 ? (i = 65536 + ((i & 1023) << 10) + (n.charCodeAt(++r) & 1023), e[t++] = i >> 18 | 240, e[t++] = i >> 12 & 63 | 128, e[t++] = i >> 6 & 63 | 128, e[t++] = i & 63 | 128) : (e[t++] = i >> 12 | 224, e[t++] = i >> 6 & 63 | 128, e[t++] = i & 63 | 128);
  }
  return e;
}, Ur = function(n) {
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
}, An = {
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
      const s = n[i], o = i + 1 < n.length, a = o ? n[i + 1] : 0, c = i + 2 < n.length, l = c ? n[i + 2] : 0, h = s >> 2, p = (s & 3) << 4 | a >> 4;
      let f = (a & 15) << 2 | l >> 6, g = l & 63;
      c || (g = 64, o || (f = 64)), r.push(t[h], t[p], t[f], t[g]);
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
    return this.HAS_NATIVE_SUPPORT && !e ? btoa(n) : this.encodeByteArray(Rn(n), e);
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
    return this.HAS_NATIVE_SUPPORT && !e ? atob(n) : Ur(this.decodeStringToByteArray(n, e));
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
      const p = i < n.length ? t[n.charAt(i)] : 64;
      if (++i, s == null || a == null || l == null || p == null)
        throw new xr();
      const f = s << 2 | a >> 4;
      if (r.push(f), l !== 64) {
        const g = a << 4 & 240 | l >> 2;
        if (r.push(g), p !== 64) {
          const _ = l << 6 & 192 | p;
          r.push(_);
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
class xr extends Error {
  constructor() {
    super(...arguments), this.name = "DecodeBase64StringError";
  }
}
const Fr = function(n) {
  const e = Rn(n);
  return An.encodeByteArray(e, !0);
}, On = function(n) {
  return Fr(n).replace(/\./g, "");
}, Nn = function(n) {
  try {
    return An.decodeString(n, !0);
  } catch (e) {
    console.error("base64Decode failed: ", e);
  }
  return null;
};
function Vr() {
  if (typeof self < "u")
    return self;
  if (typeof window < "u")
    return window;
  if (typeof global < "u")
    return global;
  throw new Error("Unable to locate global object.");
}
const Br = () => Vr().__FIREBASE_DEFAULTS__, $r = () => {
  if (typeof process > "u" || typeof process.env > "u")
    return;
  const n = process.env.__FIREBASE_DEFAULTS__;
  if (n)
    return JSON.parse(n);
}, Hr = () => {
  if (typeof document > "u")
    return;
  let n;
  try {
    n = document.cookie.match(/__FIREBASE_DEFAULTS__=([^;]+)/);
  } catch {
    return;
  }
  const e = n && Nn(n[1]);
  return e && JSON.parse(e);
}, Ot = () => {
  try {
    return Mr() || Br() || $r() || Hr();
  } catch (n) {
    console.info(`Unable to get __FIREBASE_DEFAULTS__ due to: ${n}`);
    return;
  }
}, Wr = (n) => Ot()?.emulatorHosts?.[n], Dn = () => Ot()?.config, Ln = (n) => Ot()?.[`_${n}`];
class Mn {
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
function b() {
  return typeof navigator < "u" && typeof navigator.userAgent == "string" ? navigator.userAgent : "";
}
function jr() {
  return typeof window < "u" && // @ts-ignore Setting up an broadly applicable index signature for Window
  // just to deal with this case would probably be a bad idea.
  !!(window.cordova || window.phonegap || window.PhoneGap) && /ios|iphone|ipod|ipad|android|blackberry|iemobile/i.test(b());
}
function zr() {
  return typeof navigator < "u" && navigator.userAgent === "Cloudflare-Workers";
}
function qr() {
  const n = typeof chrome == "object" ? chrome.runtime : typeof browser == "object" ? browser.runtime : void 0;
  return typeof n == "object" && n.id !== void 0;
}
function Gr() {
  return typeof navigator == "object" && navigator.product === "ReactNative";
}
function Kr() {
  const n = b();
  return n.indexOf("MSIE ") >= 0 || n.indexOf("Trident/") >= 0;
}
function Jr() {
  try {
    return typeof indexedDB == "object";
  } catch {
    return !1;
  }
}
function Yr() {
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
const Xr = "FirebaseError";
class te extends Error {
  constructor(e, t, r) {
    super(t), this.code = e, this.customData = r, this.name = Xr, Object.setPrototypeOf(this, te.prototype), Error.captureStackTrace && Error.captureStackTrace(this, Ue.prototype.create);
  }
}
class Ue {
  constructor(e, t, r) {
    this.service = e, this.serviceName = t, this.errors = r;
  }
  create(e, ...t) {
    const r = t[0] || {}, i = `${this.service}/${e}`, s = this.errors[e], o = s ? Qr(s, r) : "Error", a = `${this.serviceName}: ${o} (${i}).`;
    return new te(i, a, r);
  }
}
function Qr(n, e) {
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
function Zr(n) {
  for (const e in n)
    if (Object.prototype.hasOwnProperty.call(n, e))
      return !1;
  return !0;
}
function pe(n, e) {
  if (n === e)
    return !0;
  const t = Object.keys(n), r = Object.keys(e);
  for (const i of t) {
    if (!r.includes(i))
      return !1;
    const s = n[i], o = e[i];
    if (Kt(s) && Kt(o)) {
      if (!pe(s, o))
        return !1;
    } else if (s !== o)
      return !1;
  }
  for (const i of r)
    if (!t.includes(i))
      return !1;
  return !0;
}
function Kt(n) {
  return n !== null && typeof n == "object";
}
function ge(n) {
  const e = [];
  for (const [t, r] of Object.entries(n))
    Array.isArray(r) ? r.forEach((i) => {
      e.push(encodeURIComponent(t) + "=" + encodeURIComponent(i));
    }) : e.push(encodeURIComponent(t) + "=" + encodeURIComponent(r));
  return e.length ? "&" + e.join("&") : "";
}
function we(n) {
  const e = {};
  return n.replace(/^\?/, "").split("&").forEach((r) => {
    if (r) {
      const [i, s] = r.split("=");
      e[decodeURIComponent(i)] = decodeURIComponent(s);
    }
  }), e;
}
function Ie(n) {
  const e = n.indexOf("?");
  if (!e)
    return "";
  const t = n.indexOf("#", e);
  return n.substring(e, t > 0 ? t : void 0);
}
function ei(n, e) {
  const t = new ti(n, e);
  return t.subscribe.bind(t);
}
class ti {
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
    ni(e, [
      "next",
      "error",
      "complete"
    ]) ? i = e : i = {
      next: e,
      error: t,
      complete: r
    }, i.next === void 0 && (i.next = dt), i.error === void 0 && (i.error = dt), i.complete === void 0 && (i.complete = dt);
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
function ni(n, e) {
  if (typeof n != "object" || n === null)
    return !1;
  for (const t of e)
    if (t in n && typeof n[t] == "function")
      return !0;
  return !1;
}
function dt() {
}
function A(n) {
  return n && n._delegate ? n._delegate : n;
}
function Nt(n) {
  try {
    return (n.startsWith("http://") || n.startsWith("https://") ? new URL(n).hostname : n).endsWith(".cloudworkstations.dev");
  } catch {
    return !1;
  }
}
async function ri(n) {
  return (await fetch(n, {
    credentials: "include"
  })).ok;
}
class me {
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
const se = "[DEFAULT]";
class ii {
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
      const r = new Mn();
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
      if (oi(e))
        try {
          this.getOrInitializeService({ instanceIdentifier: se });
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
  clearInstance(e = se) {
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
  isInitialized(e = se) {
    return this.instances.has(e);
  }
  getOptions(e = se) {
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
      instanceIdentifier: si(e),
      options: t
    }), this.instances.set(e, r), this.instancesOptions.set(e, t), this.invokeOnInitCallbacks(r, e), this.component.onInstanceCreated))
      try {
        this.component.onInstanceCreated(this.container, e, r);
      } catch {
      }
    return r || null;
  }
  normalizeInstanceIdentifier(e = se) {
    return this.component ? this.component.multipleInstances ? e : se : e;
  }
  shouldAutoInitialize() {
    return !!this.component && this.component.instantiationMode !== "EXPLICIT";
  }
}
function si(n) {
  return n === se ? void 0 : n;
}
function oi(n) {
  return n.instantiationMode === "EAGER";
}
class ai {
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
    const t = new ii(e, this);
    return this.providers.set(e, t), t;
  }
  getProviders() {
    return Array.from(this.providers.values());
  }
}
var m;
(function(n) {
  n[n.DEBUG = 0] = "DEBUG", n[n.VERBOSE = 1] = "VERBOSE", n[n.INFO = 2] = "INFO", n[n.WARN = 3] = "WARN", n[n.ERROR = 4] = "ERROR", n[n.SILENT = 5] = "SILENT";
})(m || (m = {}));
const ci = {
  debug: m.DEBUG,
  verbose: m.VERBOSE,
  info: m.INFO,
  warn: m.WARN,
  error: m.ERROR,
  silent: m.SILENT
}, li = m.INFO, ui = {
  [m.DEBUG]: "log",
  [m.VERBOSE]: "log",
  [m.INFO]: "info",
  [m.WARN]: "warn",
  [m.ERROR]: "error"
}, di = (n, e, ...t) => {
  if (e < n.logLevel)
    return;
  const r = (/* @__PURE__ */ new Date()).toISOString(), i = ui[e];
  if (i)
    console[i](`[${r}]  ${n.name}:`, ...t);
  else
    throw new Error(`Attempted to log a message with an invalid logType (value: ${e})`);
};
class Un {
  /**
   * Gives you an instance of a Logger to capture messages according to
   * Firebase's logging scheme.
   *
   * @param name The name that the logs will be associated with
   */
  constructor(e) {
    this.name = e, this._logLevel = li, this._logHandler = di, this._userLogHandler = null;
  }
  get logLevel() {
    return this._logLevel;
  }
  set logLevel(e) {
    if (!(e in m))
      throw new TypeError(`Invalid value "${e}" assigned to \`logLevel\``);
    this._logLevel = e;
  }
  // Workaround for setter/getter having to be the same type.
  setLogLevel(e) {
    this._logLevel = typeof e == "string" ? ci[e] : e;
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
    this._userLogHandler && this._userLogHandler(this, m.DEBUG, ...e), this._logHandler(this, m.DEBUG, ...e);
  }
  log(...e) {
    this._userLogHandler && this._userLogHandler(this, m.VERBOSE, ...e), this._logHandler(this, m.VERBOSE, ...e);
  }
  info(...e) {
    this._userLogHandler && this._userLogHandler(this, m.INFO, ...e), this._logHandler(this, m.INFO, ...e);
  }
  warn(...e) {
    this._userLogHandler && this._userLogHandler(this, m.WARN, ...e), this._logHandler(this, m.WARN, ...e);
  }
  error(...e) {
    this._userLogHandler && this._userLogHandler(this, m.ERROR, ...e), this._logHandler(this, m.ERROR, ...e);
  }
}
const hi = (n, e) => e.some((t) => n instanceof t);
let Jt, Yt;
function fi() {
  return Jt || (Jt = [
    IDBDatabase,
    IDBObjectStore,
    IDBIndex,
    IDBCursor,
    IDBTransaction
  ]);
}
function pi() {
  return Yt || (Yt = [
    IDBCursor.prototype.advance,
    IDBCursor.prototype.continue,
    IDBCursor.prototype.continuePrimaryKey
  ]);
}
const xn = /* @__PURE__ */ new WeakMap(), Et = /* @__PURE__ */ new WeakMap(), Fn = /* @__PURE__ */ new WeakMap(), ht = /* @__PURE__ */ new WeakMap(), Dt = /* @__PURE__ */ new WeakMap();
function mi(n) {
  const e = new Promise((t, r) => {
    const i = () => {
      n.removeEventListener("success", s), n.removeEventListener("error", o);
    }, s = () => {
      t(Z(n.result)), i();
    }, o = () => {
      r(n.error), i();
    };
    n.addEventListener("success", s), n.addEventListener("error", o);
  });
  return e.then((t) => {
    t instanceof IDBCursor && xn.set(t, n);
  }).catch(() => {
  }), Dt.set(e, n), e;
}
function gi(n) {
  if (Et.has(n))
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
  Et.set(n, e);
}
let bt = {
  get(n, e, t) {
    if (n instanceof IDBTransaction) {
      if (e === "done")
        return Et.get(n);
      if (e === "objectStoreNames")
        return n.objectStoreNames || Fn.get(n);
      if (e === "store")
        return t.objectStoreNames[1] ? void 0 : t.objectStore(t.objectStoreNames[0]);
    }
    return Z(n[e]);
  },
  set(n, e, t) {
    return n[e] = t, !0;
  },
  has(n, e) {
    return n instanceof IDBTransaction && (e === "done" || e === "store") ? !0 : e in n;
  }
};
function _i(n) {
  bt = n(bt);
}
function yi(n) {
  return n === IDBDatabase.prototype.transaction && !("objectStoreNames" in IDBTransaction.prototype) ? function(e, ...t) {
    const r = n.call(ft(this), e, ...t);
    return Fn.set(r, e.sort ? e.sort() : [e]), Z(r);
  } : pi().includes(n) ? function(...e) {
    return n.apply(ft(this), e), Z(xn.get(this));
  } : function(...e) {
    return Z(n.apply(ft(this), e));
  };
}
function wi(n) {
  return typeof n == "function" ? yi(n) : (n instanceof IDBTransaction && gi(n), hi(n, fi()) ? new Proxy(n, bt) : n);
}
function Z(n) {
  if (n instanceof IDBRequest)
    return mi(n);
  if (ht.has(n))
    return ht.get(n);
  const e = wi(n);
  return e !== n && (ht.set(n, e), Dt.set(e, n)), e;
}
const ft = (n) => Dt.get(n);
function Ii(n, e, { blocked: t, upgrade: r, blocking: i, terminated: s } = {}) {
  const o = indexedDB.open(n, e), a = Z(o);
  return r && o.addEventListener("upgradeneeded", (c) => {
    r(Z(o.result), c.oldVersion, c.newVersion, Z(o.transaction), c);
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
const Ei = ["get", "getKey", "getAll", "getAllKeys", "count"], bi = ["put", "add", "delete", "clear"], pt = /* @__PURE__ */ new Map();
function Xt(n, e) {
  if (!(n instanceof IDBDatabase && !(e in n) && typeof e == "string"))
    return;
  if (pt.get(e))
    return pt.get(e);
  const t = e.replace(/FromIndex$/, ""), r = e !== t, i = bi.includes(t);
  if (
    // Bail if the target doesn't exist on the target. Eg, getAll isn't in Edge.
    !(t in (r ? IDBIndex : IDBObjectStore).prototype) || !(i || Ei.includes(t))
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
  return pt.set(e, s), s;
}
_i((n) => ({
  ...n,
  get: (e, t, r) => Xt(e, t) || n.get(e, t, r),
  has: (e, t) => !!Xt(e, t) || n.has(e, t)
}));
class vi {
  constructor(e) {
    this.container = e;
  }
  // In initial implementation, this will be called by installations on
  // auth token refresh, and installations will send this string.
  getPlatformInfoString() {
    return this.container.getProviders().map((t) => {
      if (Ti(t)) {
        const r = t.getImmediate();
        return `${r.library}/${r.version}`;
      } else
        return null;
    }).filter((t) => t).join(" ");
  }
}
function Ti(n) {
  return n.getComponent()?.type === "VERSION";
}
const vt = "@firebase/app", Qt = "0.16.7";
const F = new Un("@firebase/app"), Si = "@firebase/app-compat", Pi = "@firebase/analytics-compat", Ci = "@firebase/analytics", ki = "@firebase/app-check-compat", Ri = "@firebase/app-check", Ai = "@firebase/auth", Oi = "@firebase/auth-compat", Ni = "@firebase/crashlytics", Di = "@firebase/database", Li = "@firebase/data-connect", Mi = "@firebase/database-compat", Ui = "@firebase/functions", xi = "@firebase/functions-compat", Fi = "@firebase/installations", Vi = "@firebase/installations-compat", Bi = "@firebase/messaging", $i = "@firebase/messaging-compat", Hi = "@firebase/performance", Wi = "@firebase/performance-compat", ji = "@firebase/remote-config", zi = "@firebase/remote-config-compat", qi = "@firebase/storage", Gi = "@firebase/storage-compat", Ki = "@firebase/firestore", Ji = "@firebase/ai", Yi = "@firebase/firestore-compat", Xi = "firebase", Qi = "13.4.0";
const Tt = "[DEFAULT]", Zi = {
  [vt]: "fire-core",
  [Si]: "fire-core-compat",
  [Ci]: "fire-analytics",
  [Pi]: "fire-analytics-compat",
  [Ri]: "fire-app-check",
  [ki]: "fire-app-check-compat",
  [Ai]: "fire-auth",
  [Oi]: "fire-auth-compat",
  [Ni]: "fire-cls",
  [Di]: "fire-rtdb",
  [Li]: "fire-data-connect",
  [Mi]: "fire-rtdb-compat",
  [Ui]: "fire-fn",
  [xi]: "fire-fn-compat",
  [Fi]: "fire-iid",
  [Vi]: "fire-iid-compat",
  [Bi]: "fire-fcm",
  [$i]: "fire-fcm-compat",
  [Hi]: "fire-perf",
  [Wi]: "fire-perf-compat",
  [ji]: "fire-rc",
  [zi]: "fire-rc-compat",
  [qi]: "fire-gcs",
  [Gi]: "fire-gcs-compat",
  [Ki]: "fire-fst",
  [Yi]: "fire-fst-compat",
  [Ji]: "fire-vertex",
  "fire-js": "fire-js",
  // Platform identifier for JS SDK.
  [Xi]: "fire-js-all"
};
const Re = /* @__PURE__ */ new Map(), es = /* @__PURE__ */ new Map(), St = /* @__PURE__ */ new Map();
function Zt(n, e) {
  try {
    n.container.addComponent(e);
  } catch (t) {
    F.debug(`Component ${e.name} failed to register with FirebaseApp ${n.name}`, t);
  }
}
function Ae(n) {
  const e = n.name;
  if (St.has(e))
    return F.debug(`There were multiple attempts to register component ${e}.`), !1;
  St.set(e, n);
  for (const t of Re.values())
    Zt(t, n);
  for (const t of es.values())
    Zt(t, n);
  return !0;
}
function Vn(n, e) {
  const t = n.container.getProvider("heartbeat").getImmediate({ optional: !0 });
  return t && t.triggerHeartbeat(), n.container.getProvider(e);
}
function R(n) {
  return n == null ? !1 : n.settings !== void 0;
}
const ts = {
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
}, W = new Ue("app", "Firebase", ts);
class ns {
  constructor(e, t, r) {
    this._isDeleted = !1, this._options = { ...e }, this._config = { ...t }, this._name = t.name, this._automaticDataCollectionEnabled = t.automaticDataCollectionEnabled, this._container = r, this.container.addComponent(new me(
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
      throw W.create("app-deleted", { appName: this._name });
  }
}
const xe = Qi;
function Bn(n, e = {}) {
  let t = n;
  typeof e != "object" && (e = { name: e });
  const r = {
    name: Tt,
    automaticDataCollectionEnabled: !0,
    ...e
  }, i = r.name;
  if (typeof i != "string" || !i)
    throw W.create("bad-app-name", {
      appName: String(i)
    });
  if (t || (t = Dn()), !t)
    throw W.create(
      "no-options"
      /* AppError.NO_OPTIONS */
    );
  const s = Re.get(i);
  if (s)
    if (pe(t, s.options)) {
      if (pe(r, s.config))
        return s;
      throw W.create("duplicate-app", {
        appName: i,
        mismatchedParam: "config",
        oldValue: JSON.stringify(s.config),
        newValue: JSON.stringify(r)
      });
    } else throw W.create("duplicate-app", {
      appName: i,
      mismatchedParam: "options",
      oldValue: JSON.stringify(s.options),
      newValue: JSON.stringify(t)
    });
  const o = new ai(i);
  for (const c of St.values())
    o.addComponent(c);
  const a = new ns(t, r, o);
  return Re.set(i, a), a;
}
function $n(n = Tt) {
  const e = Re.get(n);
  if (!e && n === Tt && Dn())
    return Bn();
  if (!e)
    throw W.create("no-app", { appName: n });
  return e;
}
function rs() {
  return Array.from(Re.values());
}
function ue(n, e, t) {
  let r = Zi[n] ?? n;
  t && (r += `-${t}`);
  const i = r.match(/\s|\//), s = e.match(/\s|\//);
  if (i || s) {
    const o = [
      `Unable to register library "${r}" with version "${e}":`
    ];
    i && o.push(`library name "${r}" contains illegal characters (whitespace or "/")`), i && s && o.push("and"), s && o.push(`version name "${e}" contains illegal characters (whitespace or "/")`), F.warn(o.join(" "));
    return;
  }
  Ae(new me(
    `${r}-version`,
    () => ({ library: r, version: e }),
    "VERSION"
    /* ComponentType.VERSION */
  ));
}
const is = "firebase-heartbeat-database", ss = 1, Oe = "firebase-heartbeat-store";
let mt = null;
function Hn() {
  return mt || (mt = Ii(is, ss, {
    upgrade: (n, e) => {
      switch (e) {
        case 0:
          try {
            n.createObjectStore(Oe);
          } catch (t) {
            console.warn(t);
          }
      }
    }
  }).catch((n) => {
    throw W.create("idb-open", {
      originalErrorMessage: n.message
    });
  })), mt;
}
async function os(n) {
  try {
    const t = (await Hn()).transaction(Oe), r = await t.objectStore(Oe).get(Wn(n));
    return await t.done, r;
  } catch (e) {
    if (e instanceof te)
      F.warn(e.message);
    else {
      const t = W.create("idb-get", {
        originalErrorMessage: e?.message
      });
      F.warn(t.message);
    }
  }
}
async function en(n, e) {
  try {
    const r = (await Hn()).transaction(Oe, "readwrite");
    await r.objectStore(Oe).put(e, Wn(n)), await r.done;
  } catch (t) {
    if (t instanceof te)
      F.warn(t.message);
    else {
      const r = W.create("idb-set", {
        originalErrorMessage: t?.message
      });
      F.warn(r.message);
    }
  }
}
function Wn(n) {
  return `${n.name}!${n.options.appId}`;
}
const as = 1024, cs = 30;
class ls {
  constructor(e) {
    this.container = e, this._heartbeatsCache = null;
    const t = this.container.getProvider("app").getImmediate();
    this._storage = new ds(t), this._heartbeatsCachePromise = this._storage.read().then((r) => (this._heartbeatsCache = r, r));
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
      const t = this.container.getProvider("platform-logger").getImmediate().getPlatformInfoString(), r = tn();
      if (this._heartbeatsCache?.heartbeats == null && (this._heartbeatsCache = await this._heartbeatsCachePromise, this._heartbeatsCache?.heartbeats == null) || this._heartbeatsCache.lastSentHeartbeatDate === r || this._heartbeatsCache.heartbeats.some((i) => i.date === r))
        return;
      if (this._heartbeatsCache.heartbeats.push({ date: r, agent: t }), this._heartbeatsCache.heartbeats.length > cs) {
        const i = hs(this._heartbeatsCache.heartbeats);
        this._heartbeatsCache.heartbeats.splice(i, 1);
      }
      return this._storage.overwrite(this._heartbeatsCache);
    } catch (e) {
      F.warn(e);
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
      const e = tn(), { heartbeatsToSend: t, unsentEntries: r } = us(this._heartbeatsCache.heartbeats), i = On(JSON.stringify({ version: 2, heartbeats: t }));
      return this._heartbeatsCache.lastSentHeartbeatDate = e, r.length > 0 ? (this._heartbeatsCache.heartbeats = r, await this._storage.overwrite(this._heartbeatsCache)) : (this._heartbeatsCache.heartbeats = [], this._storage.overwrite(this._heartbeatsCache)), i;
    } catch (e) {
      return F.warn(e), "";
    }
  }
}
function tn() {
  return (/* @__PURE__ */ new Date()).toISOString().substring(0, 10);
}
function us(n, e = as) {
  const t = [];
  let r = n.slice();
  for (const i of n) {
    const s = t.find((o) => o.agent === i.agent);
    if (s) {
      if (s.dates.push(i.date), nn(t) > e) {
        s.dates.pop();
        break;
      }
    } else if (t.push({
      agent: i.agent,
      dates: [i.date]
    }), nn(t) > e) {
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
class ds {
  constructor(e) {
    this.app = e, this._canUseIndexedDBPromise = this.runIndexedDBEnvironmentCheck();
  }
  async runIndexedDBEnvironmentCheck() {
    return Jr() ? Yr().then(() => !0).catch(() => !1) : !1;
  }
  /**
   * Read all heartbeats.
   */
  async read() {
    if (await this._canUseIndexedDBPromise) {
      const t = await os(this.app);
      return t?.heartbeats ? t : { heartbeats: [] };
    } else
      return { heartbeats: [] };
  }
  // overwrite the storage with the provided heartbeats
  async overwrite(e) {
    if (await this._canUseIndexedDBPromise) {
      const r = await this.read();
      return en(this.app, {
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
      return en(this.app, {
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
function nn(n) {
  return On(
    // heartbeatsCache wrapper properties
    JSON.stringify({ version: 2, heartbeats: n })
  ).length;
}
function hs(n) {
  if (n.length === 0)
    return -1;
  let e = 0, t = n[0].date;
  for (let r = 1; r < n.length; r++)
    n[r].date < t && (t = n[r].date, e = r);
  return e;
}
function fs(n) {
  Ae(new me(
    "platform-logger",
    (e) => new vi(e),
    "PRIVATE"
    /* ComponentType.PRIVATE */
  )), Ae(new me(
    "heartbeat",
    (e) => new ls(e),
    "PRIVATE"
    /* ComponentType.PRIVATE */
  )), ue(vt, Qt, n), ue(vt, Qt, "esm2020"), ue("fire-js", "");
}
const Pt = "firebase-js-sdk-policy", ps = [
  "https://www.googletagmanager.com/gtag/js",
  "https://apis.google.com/js/api.js",
  "https://www.google.com/recaptcha/api.js",
  "https://www.google.com/recaptcha/enterprise.js"
];
let qe, jn = !1;
function zn(n) {
  if (!ps.some((t) => n.startsWith(t) && // Only allow a query string after the allowed URL, so that e.g.
  // "https://apis.google.com/js/api.js.evil.com" is rejected.
  (n.length === t.length || n.charAt(t.length) === "?")))
    throw new TypeError(`Firebase: Refusing to load untrusted script URL: ${n}`);
  return n;
}
function ms() {
  if (qe === void 0) {
    qe = null;
    const n = typeof window < "u" ? window.trustedTypes : void 0;
    if (n?.createPolicy)
      try {
        qe = n.createPolicy(Pt, { createScriptURL: zn });
      } catch {
        jn = !0;
      }
  }
  return qe;
}
function gs(n, e) {
  zn(e);
  const t = ms();
  if (t) {
    n.src = t.createScriptURL(e);
    return;
  }
  try {
    n.src = e;
  } catch (r) {
    throw jn && F.error(`Unable to load ${e} because this page requires Trusted Types for scripts but does not allow the "${Pt}" Trusted Types policy. To fix this, add "${Pt}" to the trusted-types directive of the page's Content-Security-Policy.`), r;
  }
}
fs("");
var _s = "firebase", ys = "13.4.0";
ue(_s, ys, "app");
function qn() {
  return {
    "dependent-sdk-initialized-before-auth": "Another Firebase SDK was initialized and is trying to use Auth before Auth is initialized. Please be sure to call `initializeAuth` or `getAuth` before starting any other Firebase SDK."
  };
}
const ws = qn, Gn = new Ue("auth", "Firebase", qn());
const tt = new Un("@firebase/auth");
function Ke(n, ...e) {
  tt.logLevel <= m.WARN && tt.warn(`Auth (${xe}): ${n}`, ...e);
}
function Je(n, ...e) {
  tt.logLevel <= m.ERROR && tt.error(`Auth (${xe}): ${n}`, ...e);
}
function N(n, ...e) {
  throw Mt(n, ...e);
}
function S(n, ...e) {
  return Mt(n, ...e);
}
function Lt(n, e, t) {
  const r = {
    ...ws(),
    [e]: t
  };
  return new Ue("auth", "Firebase", r).create(e, {
    appName: n.name
  });
}
function x(n) {
  return Lt(n, "operation-not-supported-in-this-environment", "Operations that alter the current user are not supported in conjunction with FirebaseServerApp");
}
function Mt(n, ...e) {
  if (typeof n != "string") {
    const t = e[0], r = [...e.slice(1)];
    return r[0] && (r[0].appName = n.name), n._errorFactory.create(t, ...r);
  }
  return Gn.create(n, ...e);
}
function u(n, e, ...t) {
  if (!n)
    throw Mt(e, ...t);
}
function j(n) {
  const e = "INTERNAL ASSERTION FAILED: " + n;
  throw Je(e), new Error(e);
}
function q(n, e) {
  n || j(e);
}
function Ct() {
  return typeof self < "u" && self.location?.href || "";
}
function Kn() {
  return rn() === "http:" || rn() === "https:";
}
function rn() {
  return typeof self < "u" && self.location?.protocol || null;
}
function Is() {
  return typeof navigator < "u" && navigator && "onLine" in navigator && typeof navigator.onLine == "boolean" && // Apply only for traditional web apps and Chrome extensions.
  // This is especially true for Cordova apps which have unreliable
  // navigator.onLine behavior unless cordova-plugin-network-information is
  // installed which overwrites the native navigator.onLine value and
  // defines navigator.connection.
  (Kn() || qr() || "connection" in navigator) ? navigator.onLine : !0;
}
function Es() {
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
class Fe {
  constructor(e, t) {
    this.shortDelay = e, this.longDelay = t, q(t > e, "Short delay should be less than long delay!"), this.isMobile = jr() || Gr();
  }
  get() {
    return Is() ? this.isMobile ? this.longDelay : this.shortDelay : Math.min(5e3, this.shortDelay);
  }
}
function Ut(n, e) {
  q(n.emulator, "Emulator should always be set here");
  const { url: t } = n.emulator;
  return e ? `${t}${e.startsWith("/") ? e.slice(1) : e}` : t;
}
class Jn {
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
    j("Could not find fetch implementation, make sure you call FetchProvider.initialize() with an appropriate polyfill");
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
    j("Could not find Headers implementation, make sure you call FetchProvider.initialize() with an appropriate polyfill");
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
    j("Could not find Response implementation, make sure you call FetchProvider.initialize() with an appropriate polyfill");
  }
}
const bs = {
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
const vs = [
  "/v1/accounts:signInWithCustomToken",
  "/v1/accounts:signInWithEmailLink",
  "/v1/accounts:signInWithIdp",
  "/v1/accounts:signInWithPassword",
  "/v1/accounts:signInWithPhoneNumber",
  "/v1/token"
  /* Endpoint.TOKEN */
], Ts = new Fe(3e4, 6e4);
function v(n, e) {
  return n.tenantId && !e.tenantId ? {
    ...e,
    tenantId: n.tenantId
  } : e;
}
async function P(n, e, t, r, i = {}) {
  return Yn(n, i, async () => {
    let s = {}, o = {};
    r && (e === "GET" ? o = r : s = {
      body: JSON.stringify(r)
    });
    const a = ge({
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
    return zr() || (l.referrerPolicy = "strict-origin-when-cross-origin"), n.emulatorConfig && Nt(n.emulatorConfig.host) && (l.credentials = "include"), Jn.fetch()(await Xn(n, n.config.apiHost, t, a), l);
  });
}
async function Yn(n, e, t) {
  n._canInitEmulator = !1;
  const r = { ...bs, ...e };
  try {
    const i = new Ps(n), s = await Promise.race([
      t(),
      i.promise
    ]);
    i.clearNetworkTimeout();
    const o = await s.json();
    if ("needConfirmation" in o)
      throw Ee(n, "account-exists-with-different-credential", o);
    if (s.ok && !("errorMessage" in o))
      return o;
    {
      const a = s.ok ? o.errorMessage : o.error.message, [c, l] = a.split(" : ");
      if (c === "FEDERATED_USER_ID_ALREADY_LINKED")
        throw Ee(n, "credential-already-in-use", o);
      if (c === "EMAIL_EXISTS")
        throw Ee(n, "email-already-in-use", o);
      if (c === "USER_DISABLED")
        throw Ee(n, "user-disabled", o);
      const h = r[c] || c.toLowerCase().replace(/[_\s]+/g, "-");
      if (l)
        throw Lt(n, h, l);
      N(n, h);
    }
  } catch (i) {
    if (i instanceof te)
      throw i;
    N(n, "network-request-failed", { message: String(i) });
  }
}
async function ne(n, e, t, r, i = {}) {
  const s = await P(n, e, t, r, i);
  return "mfaPendingCredential" in s && N(n, "multi-factor-auth-required", {
    _serverResponse: s
  }), s;
}
async function Xn(n, e, t, r) {
  const i = `${e}${t}?${r}`, s = n, o = s.config.emulator ? Ut(n.config, i) : `${n.config.apiScheme}://${i}`;
  return vs.includes(t) && (await s._persistenceManagerAvailable, s._getPersistenceType() === "COOKIE") ? s._getPersistence()._getFinalTarget(o).toString() : o;
}
function Ss(n) {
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
class Ps {
  clearNetworkTimeout() {
    clearTimeout(this.timer);
  }
  constructor(e) {
    this.auth = e, this.timer = null, this.promise = new Promise((t, r) => {
      this.timer = setTimeout(() => r(S(
        this.auth,
        "network-request-failed"
        /* AuthErrorCode.NETWORK_REQUEST_FAILED */
      )), Ts.get());
    });
  }
}
function Ee(n, e, t) {
  const r = {
    appName: n.name
  };
  t.email && (r.email = t.email), t.phoneNumber && (r.phoneNumber = t.phoneNumber);
  const i = S(n, e, r);
  return i.customData._tokenResponse = t, i;
}
function sn(n) {
  return n !== void 0 && n.getResponse !== void 0;
}
function on(n) {
  return n !== void 0 && n.enterprise !== void 0;
}
class Qn {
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
        return Ss(t.enforcementState);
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
async function Cs(n) {
  return (await P(
    n,
    "GET",
    "/v1/recaptchaParams"
    /* Endpoint.GET_RECAPTCHA_PARAM */
  )).recaptchaSiteKey || "";
}
async function Zn(n, e) {
  return P(n, "GET", "/v2/recaptchaConfig", v(n, e));
}
async function ks(n, e) {
  return P(n, "POST", "/v1/accounts:delete", e);
}
async function nt(n, e) {
  return P(n, "POST", "/v1/accounts:lookup", e);
}
function ve(n) {
  if (n)
    try {
      const e = new Date(Number(n));
      if (!isNaN(e.getTime()))
        return e.toUTCString();
    } catch {
    }
}
async function Rs(n, e = !1) {
  const t = A(n), r = await t.getIdToken(e), i = xt(r);
  u(
    i && i.exp && i.auth_time && i.iat,
    t.auth,
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  );
  const s = typeof i.firebase == "object" ? i.firebase : void 0, o = s?.sign_in_provider;
  return {
    claims: i,
    token: r,
    authTime: ve(gt(i.auth_time)),
    issuedAtTime: ve(gt(i.iat)),
    expirationTime: ve(gt(i.exp)),
    signInProvider: o || null,
    signInSecondFactor: s?.sign_in_second_factor || null
  };
}
function gt(n) {
  return Number(n) * 1e3;
}
function xt(n) {
  const [e, t, r] = n.split(".");
  if (e === void 0 || t === void 0 || r === void 0)
    return Je("JWT malformed, contained fewer than 3 sections"), null;
  try {
    const i = Nn(t);
    return i ? JSON.parse(i) : (Je("Failed to decode base64 JWT payload"), null);
  } catch (i) {
    return Je("Caught error parsing JWT payload as JSON", i?.toString()), null;
  }
}
function an(n) {
  const e = xt(n);
  return u(
    e,
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  ), u(
    typeof e.exp < "u",
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  ), u(
    typeof e.iat < "u",
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  ), Number(e.exp) - Number(e.iat);
}
async function Ne(n, e, t = !1) {
  if (t)
    return e;
  try {
    return await e;
  } catch (r) {
    throw er(r) && n.auth.currentUser === n && await n.auth.signOut(), r;
  }
}
function er(n) {
  return n instanceof te ? n.code === "auth/user-disabled" || n.code === "auth/user-token-expired" : !1;
}
class As {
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
class kt {
  constructor(e, t) {
    this.createdAt = e, this.lastLoginAt = t, this._initializeTime();
  }
  _initializeTime() {
    this.lastSignInTime = ve(this.lastLoginAt), this.creationTime = ve(this.createdAt);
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
async function De(n) {
  const e = n.auth, t = await n.getIdToken(), r = await Ne(n, nt(e, { idToken: t }));
  u(
    r?.users.length,
    e,
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  );
  const i = r.users[0];
  n._notifyReloadListener(i);
  const s = i.providerUserInfo?.length ? tr(i.providerUserInfo) : [], o = Ns(n.providerData, s), a = n.isAnonymous, c = !(n.email && i.passwordHash) && !o?.length, l = a ? c : !1, h = {
    uid: i.localId,
    displayName: i.displayName || null,
    photoURL: i.photoUrl || null,
    email: i.email || null,
    emailVerified: i.emailVerified || !1,
    phoneNumber: i.phoneNumber || null,
    tenantId: i.tenantId || null,
    providerData: o,
    metadata: new kt(i.createdAt, i.lastLoginAt),
    isAnonymous: l
  };
  Object.assign(n, h);
}
async function Os(n) {
  const e = A(n);
  await De(e), await e.auth._persistUserIfCurrent(e), e.auth._notifyListenersIfCurrent(e);
}
function Ns(n, e) {
  return [...n.filter((r) => !e.some((i) => i.providerId === r.providerId)), ...e];
}
function tr(n) {
  return n.map(({ providerId: e, ...t }) => ({
    providerId: e,
    uid: t.rawId || "",
    displayName: t.displayName || null,
    email: t.email || null,
    phoneNumber: t.phoneNumber || null,
    photoURL: t.photoUrl || null
  }));
}
async function Ds(n, e) {
  const t = await Yn(n, {}, async () => {
    const r = ge({
      grant_type: "refresh_token",
      refresh_token: e
    }).slice(1), { tokenApiHost: i, apiKey: s } = n.config, o = await Xn(n, i, "/v1/token", `key=${s}`), a = await n._getAdditionalHeaders();
    a[
      "Content-Type"
      /* HttpHeader.CONTENT_TYPE */
    ] = "application/x-www-form-urlencoded";
    const c = {
      method: "POST",
      headers: a,
      body: r
    };
    return n.emulatorConfig && Nt(n.emulatorConfig.host) && (c.credentials = "include"), Jn.fetch()(o, c);
  });
  return {
    accessToken: t.access_token,
    expiresIn: t.expires_in,
    refreshToken: t.refresh_token
  };
}
async function Ls(n, e) {
  return P(n, "POST", "/v2/accounts:revokeToken", v(n, e));
}
class de {
  constructor() {
    this.refreshToken = null, this.accessToken = null, this.expirationTime = null;
  }
  get isExpired() {
    return !this.expirationTime || Date.now() > this.expirationTime - 3e5;
  }
  updateFromServerResponse(e) {
    u(
      e.idToken,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), u(
      typeof e.idToken < "u",
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), u(
      typeof e.refreshToken < "u",
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    );
    const t = "expiresIn" in e && typeof e.expiresIn < "u" ? Number(e.expiresIn) : an(e.idToken);
    this.updateTokensAndExpiration(e.idToken, e.refreshToken, t);
  }
  updateFromIdToken(e) {
    u(
      e.length !== 0,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    );
    const t = an(e);
    this.updateTokensAndExpiration(e, null, t);
  }
  async getToken(e, t = !1) {
    return !t && this.accessToken && !this.isExpired ? this.accessToken : (u(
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
    const { accessToken: r, refreshToken: i, expiresIn: s } = await Ds(e, t);
    this.updateTokensAndExpiration(r, i, Number(s));
  }
  updateTokensAndExpiration(e, t, r) {
    this.refreshToken = t || null, this.accessToken = e || null, this.expirationTime = Date.now() + r * 1e3;
  }
  static fromJSON(e, t) {
    const { refreshToken: r, accessToken: i, expirationTime: s } = t, o = new de();
    return r && (u(typeof r == "string", "internal-error", {
      appName: e
    }), o.refreshToken = r), i && (u(typeof i == "string", "internal-error", {
      appName: e
    }), o.accessToken = i), s && (u(typeof s == "number", "internal-error", {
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
    return Object.assign(new de(), this.toJSON());
  }
  _performRefresh() {
    return j("not implemented");
  }
}
function K(n, e) {
  u(typeof n == "string" || typeof n > "u", "internal-error", { appName: e });
}
class O {
  constructor({ uid: e, auth: t, stsTokenManager: r, ...i }) {
    this.providerId = "firebase", this.proactiveRefresh = new As(this), this.reloadUserInfo = null, this.reloadListener = null, this.uid = e, this.auth = t, this.stsTokenManager = r, this.accessToken = r.accessToken, this.displayName = i.displayName || null, this.email = i.email || null, this.emailVerified = i.emailVerified || !1, this.phoneNumber = i.phoneNumber || null, this.photoURL = i.photoURL || null, this.isAnonymous = i.isAnonymous || !1, this.tenantId = i.tenantId || null, this.providerData = i.providerData ? [...i.providerData] : [], this.metadata = new kt(i.createdAt || void 0, i.lastLoginAt || void 0);
  }
  async getIdToken(e) {
    const t = await Ne(this, this.stsTokenManager.getToken(this.auth, e));
    return u(
      t,
      this.auth,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), this.accessToken !== t && (this.accessToken = t, await this.auth._persistUserIfCurrent(this), this.auth._notifyListenersIfCurrent(this)), t;
  }
  getIdTokenResult(e) {
    return Rs(this, e);
  }
  reload() {
    return Os(this);
  }
  _assign(e) {
    this !== e && (u(
      this.uid === e.uid,
      this.auth,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), this.displayName = e.displayName, this.photoURL = e.photoURL, this.email = e.email, this.emailVerified = e.emailVerified, this.phoneNumber = e.phoneNumber, this.isAnonymous = e.isAnonymous, this.tenantId = e.tenantId, this.providerData = e.providerData.map((t) => ({ ...t })), this.metadata._copy(e.metadata), this.stsTokenManager._assign(e.stsTokenManager));
  }
  _clone(e) {
    const t = new O({
      ...this,
      auth: e,
      stsTokenManager: this.stsTokenManager._clone()
    });
    return t.metadata._copy(this.metadata), t;
  }
  _onReload(e) {
    u(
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
    e.idToken && e.idToken !== this.stsTokenManager.accessToken && (this.stsTokenManager.updateFromServerResponse(e), r = !0), t && await De(this), await this.auth._persistUserIfCurrent(this), r && this.auth._notifyListenersIfCurrent(this);
  }
  async delete() {
    if (R(this.auth.app))
      return Promise.reject(x(this.auth));
    const e = await this.getIdToken();
    return await Ne(this, ks(this.auth, { idToken: e })), this.stsTokenManager.clearRefreshToken(), this.auth.signOut();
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
    const r = t.displayName ?? void 0, i = t.email ?? void 0, s = t.phoneNumber ?? void 0, o = t.photoURL ?? void 0, a = t.tenantId ?? void 0, c = t._redirectEventId ?? void 0, l = t.createdAt ?? void 0, h = t.lastLoginAt ?? void 0, { uid: p, emailVerified: f, isAnonymous: g, providerData: _, stsTokenManager: D } = t;
    u(
      p && D,
      e,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    );
    const re = de.fromJSON(this.name, D);
    u(
      typeof p == "string",
      e,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), K(r, e.name), K(i, e.name), u(
      typeof f == "boolean",
      e,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), u(
      typeof g == "boolean",
      e,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), K(s, e.name), K(o, e.name), K(a, e.name), K(c, e.name), K(l, e.name), K(h, e.name);
    const C = new O({
      uid: p,
      auth: e,
      email: i,
      emailVerified: f,
      displayName: r,
      isAnonymous: g,
      photoURL: o,
      phoneNumber: s,
      tenantId: a,
      stsTokenManager: re,
      createdAt: l,
      lastLoginAt: h
    });
    return _ && Array.isArray(_) && (C.providerData = _.map((G) => ({ ...G }))), c && (C._redirectEventId = c), C;
  }
  /**
   * Initialize a User from an idToken server response
   * @param auth
   * @param idTokenResponse
   */
  static async _fromIdTokenResponse(e, t, r = !1) {
    const i = new de();
    i.updateFromServerResponse(t);
    const s = new O({
      uid: t.localId,
      auth: e,
      stsTokenManager: i,
      isAnonymous: r
    });
    return await De(s), s;
  }
  /**
   * Initialize a User from an idToken server response
   * @param auth
   * @param idTokenResponse
   */
  static async _fromGetAccountInfoResponse(e, t, r) {
    const i = t.users[0];
    u(
      i.localId !== void 0,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    );
    const s = i.providerUserInfo !== void 0 ? tr(i.providerUserInfo) : [], o = !(i.email && i.passwordHash) && !s?.length, a = new de();
    a.updateFromIdToken(r);
    const c = new O({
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
      metadata: new kt(i.createdAt, i.lastLoginAt),
      isAnonymous: !(i.email && i.passwordHash) && !s?.length
    };
    return Object.assign(c, l), c;
  }
}
const cn = /* @__PURE__ */ new Map();
function z(n) {
  q(n instanceof Function, "Expected a class definition");
  let e = cn.get(n);
  return e ? (q(e instanceof n, "Instance stored in cache mismatched with class"), e) : (e = new n(), cn.set(n, e), e);
}
class nr {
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
nr.type = "NONE";
const ln = nr;
function Ye(n, e, t) {
  return `firebase:${n}:${e}:${t}`;
}
class oe {
  constructor(e, t, r) {
    this.persistence = e, this.auth = t, this.userKey = r;
    const { config: i, name: s } = this.auth;
    this.fullUserKey = Ye(this.userKey, i.apiKey, s), this.fullPersistenceKey = Ye("persistence", i.apiKey, s), this.boundEventHandler = t._onStorageEvent.bind(t);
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
      const t = await nt(this.auth, { idToken: e }).catch(() => {
      });
      return t ? O._fromGetAccountInfoResponse(this.auth, t, e) : null;
    }
    return O._fromJSON(this.auth, e);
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
      return new oe(z(ln), e, r);
    const i = Ye(r, e.config.apiKey, e.name);
    let s = null, o = null;
    const a = /* @__PURE__ */ new Set();
    for (const f of t) {
      let g = null;
      try {
        g = await f._get(i);
      } catch {
        a.add(f);
        continue;
      }
      try {
        if (g) {
          let _;
          if (typeof g == "string") {
            const D = await nt(e, {
              idToken: g
            }).catch(() => {
            });
            if (!D)
              break;
            _ = await O._fromGetAccountInfoResponse(e, D, g);
          } else
            _ = O._fromJSON(e, g);
          s = _, o = f;
          break;
        }
      } catch {
      }
    }
    const c = (await Promise.all(t.map(async (f) => {
      try {
        if (await f._isAvailable())
          return f;
        f._lastProbeTimedOut && a.add(f);
      } catch {
        return;
      }
    }))).filter((f) => f);
    let l = c[0] || z(ln), h = null;
    o && s && (o !== l && (h = s), l = o);
    const p = c.filter((f) => f._shouldAllowMigration);
    return !l._shouldAllowMigration || !p.length ? new oe(l, e, r) : (l = p[0], h && await l._set(i, h.toJSON()), await Promise.all(t.map(async (f) => {
      if (f !== l && !a.has(f))
        try {
          await f._remove(i);
        } catch {
        }
    })), new oe(l, e, r));
  }
}
function un(n) {
  const e = n.toLowerCase();
  if (e.includes("opera/") || e.includes("opr/") || e.includes("opios/"))
    return "Opera";
  if (or(e))
    return "IEMobile";
  if (e.includes("msie") || e.includes("trident/"))
    return "IE";
  if (e.includes("edge/"))
    return "Edge";
  if (rr(e))
    return "Firefox";
  if (e.includes("silk/"))
    return "Silk";
  if (cr(e))
    return "Blackberry";
  if (lr(e))
    return "Webos";
  if (ir(e))
    return "Safari";
  if ((e.includes("chrome/") || sr(e)) && !e.includes("edge/"))
    return "Chrome";
  if (ar(e))
    return "Android";
  {
    const t = /([a-zA-Z\d\.]+)\/[a-zA-Z\d\.]*$/, r = n.match(t);
    if (r?.length === 2)
      return r[1];
  }
  return "Other";
}
function rr(n = b()) {
  return /firefox\//i.test(n);
}
function ir(n = b()) {
  const e = n.toLowerCase();
  return e.includes("safari/") && !e.includes("chrome/") && !e.includes("crios/") && !e.includes("android");
}
function sr(n = b()) {
  return /crios\//i.test(n);
}
function or(n = b()) {
  return /iemobile/i.test(n);
}
function ar(n = b()) {
  return /android/i.test(n);
}
function cr(n = b()) {
  return /blackberry/i.test(n);
}
function lr(n = b()) {
  return /webos/i.test(n);
}
function Ft(n = b()) {
  return /iphone|ipad|ipod/i.test(n) || /macintosh/i.test(n) && /mobile/i.test(n);
}
function Ms(n = b()) {
  return Ft(n) && !!window.navigator?.standalone;
}
function Us() {
  return Kr() && document.documentMode === 10;
}
function ur(n = b()) {
  return Ft(n) || ar(n) || lr(n) || cr(n) || /windows phone/i.test(n) || or(n);
}
function dr(n, e = []) {
  let t;
  switch (n) {
    case "Browser":
      t = un(b());
      break;
    case "Worker":
      t = `${un(b())}-${n}`;
      break;
    default:
      t = n;
  }
  const r = e.length ? e.join(",") : "FirebaseCore-web";
  return `${t}/JsCore/${xe}/${r}`;
}
class xs {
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
async function Fs(n, e = {}) {
  return P(n, "GET", "/v2/passwordPolicy", v(n, e));
}
const Vs = 6;
class Bs {
  constructor(e) {
    const t = e.customStrengthOptions;
    this.customStrengthOptions = {}, this.customStrengthOptions.minPasswordLength = t.minPasswordLength ?? Vs, t.maxPasswordLength && (this.customStrengthOptions.maxPasswordLength = t.maxPasswordLength), t.containsLowercaseCharacter !== void 0 && (this.customStrengthOptions.containsLowercaseLetter = t.containsLowercaseCharacter), t.containsUppercaseCharacter !== void 0 && (this.customStrengthOptions.containsUppercaseLetter = t.containsUppercaseCharacter), t.containsNumericCharacter !== void 0 && (this.customStrengthOptions.containsNumericCharacter = t.containsNumericCharacter), t.containsNonAlphanumericCharacter !== void 0 && (this.customStrengthOptions.containsNonAlphanumericCharacter = t.containsNonAlphanumericCharacter), this.enforcementState = e.enforcementState, this.enforcementState === "ENFORCEMENT_STATE_UNSPECIFIED" && (this.enforcementState = "OFF"), this.allowedNonAlphanumericCharacters = e.allowedNonAlphanumericCharacters?.join("") ?? "", this.forceUpgradeOnSignin = e.forceUpgradeOnSignin ?? !1, this.schemaVersion = e.schemaVersion;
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
class $s {
  constructor(e, t, r, i) {
    this.app = e, this.heartbeatServiceProvider = t, this.appCheckServiceProvider = r, this.config = i, this.currentUser = null, this.emulatorConfig = null, this.operations = Promise.resolve(), this.authStateSubscription = new dn(this), this.idTokenSubscription = new dn(this), this.beforeStateQueue = new xs(this), this.redirectUser = null, this.isProactiveRefreshEnabled = !1, this.EXPECTED_PASSWORD_POLICY_SCHEMA_VERSION = 1, this._canInitEmulator = !0, this._isInitialized = !1, this._deleted = !1, this._initializationPromise = null, this._popupRedirectResolver = null, this._errorFactory = Gn, this._agentRecaptchaConfig = null, this._tenantRecaptchaConfigs = {}, this._projectPasswordPolicy = null, this._tenantPasswordPolicies = {}, this._resolvePersistenceManagerAvailable = void 0, this.lastNotifiedUid = void 0, this.languageCode = null, this.tenantId = null, this.settings = { appVerificationDisabledForTesting: !1 }, this.frameworks = [], this.name = e.name, this.clientVersion = i.sdkClientVersion, this._persistenceManagerAvailable = new Promise((s) => this._resolvePersistenceManagerAvailable = s);
  }
  _initializeWithPersistence(e, t) {
    return t && (this._popupRedirectResolver = z(t)), this._initializationPromise = this.queue(async () => {
      if (!this._deleted) {
        try {
          this.persistenceManager = await oe.create(this, e);
        } catch (r) {
          Ke(`Failed to initialize persistence: ${r}`), this.persistenceManager = await oe.create(this, []);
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
            Ke(`Failed to initialize current user: ${r}`);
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
      const t = await nt(this, { idToken: e }), r = await O._fromGetAccountInfoResponse(this, t, e);
      await this.directlySetCurrentUser(r);
    } catch (t) {
      console.warn("FirebaseServerApp could not login user with provided authIdToken: ", t), await this.directlySetCurrentUser(null);
    }
  }
  async initializeCurrentUser(e) {
    if (R(this.app)) {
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
    return u(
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
      await De(e);
    } catch (t) {
      if (er(t))
        return this.directlySetCurrentUser(null);
    }
    return this.directlySetCurrentUser(e);
  }
  useDeviceLanguage() {
    this.languageCode = Es();
  }
  async _delete() {
    this._deleted = !0;
  }
  async updateCurrentUser(e) {
    if (R(this.app))
      return Promise.reject(x(this));
    const t = e ? A(e) : null;
    return t && u(
      t.auth.config.apiKey === this.config.apiKey,
      this,
      "invalid-user-token"
      /* AuthErrorCode.INVALID_AUTH */
    ), this._updateCurrentUser(t && t._clone(this));
  }
  async _updateCurrentUser(e, t = !1) {
    if (!this._deleted)
      return e && u(
        this.tenantId === e.tenantId,
        this,
        "tenant-id-mismatch"
        /* AuthErrorCode.TENANT_ID_MISMATCH */
      ), t || await this.beforeStateQueue.runMiddleware(e), this.queue(async () => {
        await this.directlySetCurrentUser(e), this.notifyAuthListeners();
      });
  }
  async signOut() {
    return R(this.app) ? Promise.reject(x(this)) : (await this.beforeStateQueue.runMiddleware(null), (this.redirectPersistenceManager || this._popupRedirectResolver) && await this._setRedirectUser(null), this._updateCurrentUser(
      null,
      /* skipBeforeStateCallbacks */
      !0
    ));
  }
  setPersistence(e) {
    return R(this.app) ? Promise.reject(x(this)) : this.queue(async () => {
      await this.assertedPersistence.setPersistence(z(e));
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
    const e = await Fs(this), t = new Bs(e);
    this.tenantId === null ? this._projectPasswordPolicy = t : this._tenantPasswordPolicies[this.tenantId] = t;
  }
  _getPersistenceType() {
    return this.assertedPersistence.persistence.type;
  }
  _getPersistence() {
    return this.assertedPersistence.persistence;
  }
  _updateErrorMap(e) {
    this._errorFactory = new Ue("auth", "Firebase", e());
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
      this.tenantId != null && (r.tenantId = this.tenantId), await Ls(this, r);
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
      const t = e && z(e) || this._popupRedirectResolver;
      u(
        t,
        this,
        "argument-error"
        /* AuthErrorCode.ARGUMENT_ERROR */
      ), this.redirectPersistenceManager = await oe.create(
        this,
        [z(t._redirectPersistence)],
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
    if (u(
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
        const r = t?.message || String(t), i = Lt(this, "internal-error", `An internal AuthError has occurred: ${r}`);
        throw i.customData = { originalError: t }, i;
      }
  }
  queue(e) {
    return this.operations = this.operations.then(e, e), this.operations;
  }
  get assertedPersistence() {
    return u(
      this.persistenceManager,
      this,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), this.persistenceManager;
  }
  _logFramework(e) {
    !e || this.frameworks.includes(e) || (this.frameworks.push(e), this.frameworks.sort(), this.clientVersion = dr(this.config.clientPlatform, this._getFrameworks()));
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
    if (R(this.app) && this.app.settings.appCheckToken)
      return this.app.settings.appCheckToken;
    const e = await this.appCheckServiceProvider.getImmediate({ optional: !0 })?.getToken();
    return e?.error && Ke(`Error while retrieving App Check token: ${e.error}`), e?.token;
  }
}
function V(n) {
  return A(n);
}
class dn {
  constructor(e) {
    this.auth = e, this.observer = null, this.addObserver = ei((t) => this.observer = t);
  }
  get next() {
    return u(
      this.observer,
      this.auth,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), this.observer.next.bind(this.observer);
  }
}
let Ve = {
  async loadJS() {
    throw new Error("Unable to load external scripts");
  },
  recaptchaV2Script: "",
  recaptchaEnterpriseScript: "",
  gapiScript: ""
};
function Hs(n) {
  Ve = n;
}
function Vt(n) {
  return Ve.loadJS(n);
}
function Ws() {
  return Ve.recaptchaV2Script;
}
function js() {
  return Ve.recaptchaEnterpriseScript;
}
function zs() {
  return Ve.gapiScript;
}
function hr(n) {
  return `__${n}${Math.floor(Math.random() * 1e6)}`;
}
const qs = 500, Gs = 6e4, Ge = 1e12;
class Ks {
  constructor(e) {
    this.auth = e, this.counter = Ge, this._widgets = /* @__PURE__ */ new Map();
  }
  render(e, t) {
    const r = this.counter;
    return this._widgets.set(r, new Xs(e, this.auth.name, t || {})), this.counter++, r;
  }
  reset(e) {
    const t = e || Ge;
    this._widgets.get(t)?.delete(), this._widgets.delete(t);
  }
  getResponse(e) {
    const t = e || Ge;
    return this._widgets.get(t)?.getResponse() || "";
  }
  async execute(e) {
    const t = e || Ge;
    return this._widgets.get(t)?.execute(), "";
  }
}
class Js {
  constructor() {
    this.enterprise = new Ys();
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
class Ys {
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
class Xs {
  constructor(e, t, r) {
    this.params = r, this.timerId = null, this.deleted = !1, this.responseToken = null, this.clickHandler = () => {
      this.execute();
    };
    const i = typeof e == "string" ? document.getElementById(e) : e;
    u(i, "argument-error", { appName: t }), this.container = i, this.isVisible = this.params.size !== "invisible", this.isVisible ? this.execute() : this.container.addEventListener("click", this.clickHandler);
  }
  getResponse() {
    return this.checkIfDeleted(), this.responseToken;
  }
  delete() {
    this.checkIfDeleted(), this.deleted = !0, this.timerId && (clearTimeout(this.timerId), this.timerId = null), this.container.removeEventListener("click", this.clickHandler);
  }
  execute() {
    this.checkIfDeleted(), !this.timerId && (this.timerId = window.setTimeout(() => {
      this.responseToken = Qs(50);
      const { callback: e, "expired-callback": t } = this.params;
      if (e)
        try {
          e(this.responseToken);
        } catch {
        }
      this.timerId = window.setTimeout(() => {
        if (this.timerId = null, this.responseToken = null, t)
          try {
            t();
          } catch {
          }
        this.isVisible && this.execute();
      }, Gs);
    }, qs));
  }
  checkIfDeleted() {
    if (this.deleted)
      throw new Error("reCAPTCHA mock was already deleted!");
  }
}
function Qs(n) {
  const e = [], t = "1234567890abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  for (let r = 0; r < n; r++)
    e.push(t.charAt(Math.floor(Math.random() * t.length)));
  return e.join("");
}
const Zs = "recaptcha-enterprise", Te = "NO_RECAPTCHA", hn = "onFirebaseAuthREInstanceReady";
class H {
  /**
   *
   * @param authExtern - The corresponding Firebase {@link Auth} instance.
   *
   */
  constructor(e) {
    this.type = Zs, this.auth = V(e);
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
        Zn(s, {
          clientType: "CLIENT_TYPE_WEB",
          version: "RECAPTCHA_ENTERPRISE"
          /* RecaptchaVersion.ENTERPRISE */
        }).then((c) => {
          if (c.recaptchaKey === void 0)
            a(new Error("recaptcha Enterprise site key undefined"));
          else {
            const l = new Qn(c);
            return s.tenantId == null ? s._agentRecaptchaConfig = l : s._tenantRecaptchaConfigs[s.tenantId] = l, o(l.siteKey);
          }
        }).catch((c) => {
          a(c);
        });
      });
    }
    function i(s, o, a) {
      const c = window.grecaptcha;
      on(c) ? c.enterprise.ready(() => {
        c.enterprise.execute(s, { action: e }).then((l) => {
          o(l);
        }).catch(() => {
          o(Te);
        });
      }) : a(Error("No reCAPTCHA enterprise script loaded."));
    }
    return this.auth.settings.appVerificationDisabledForTesting ? new Js().execute("siteKey", { action: "verify" }) : new Promise((s, o) => {
      r(this.auth).then(async (a) => {
        if (!t && on(window.grecaptcha) && // If download has already been initiated, do not trigger another
        // download, await the promise here.
        H.scriptInjectionDeferred)
          await H.scriptInjectionDeferred.promise, i(a, s, o);
        else {
          if (typeof window > "u") {
            o(new Error("RecaptchaVerifier is only supported in browser"));
            return;
          }
          let c = js();
          c.length !== 0 && (c += a + `&onload=${hn}`), H.scriptInjectionDeferred = new Mn(), window[hn] = () => {
            H.scriptInjectionDeferred?.resolve();
          }, Vt(c).then(() => H.scriptInjectionDeferred?.promise).then(() => {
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
H.scriptInjectionDeferred = null;
async function ye(n, e, t, r = !1, i = !1) {
  const s = new H(n);
  let o;
  if (i)
    o = Te;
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
async function he(n, e, t, r, i) {
  if (i === "EMAIL_PASSWORD_PROVIDER")
    if (n._getRecaptchaConfig()?.isProviderEnabled(
      "EMAIL_PASSWORD_PROVIDER"
      /* RecaptchaAuthProvider.EMAIL_PASSWORD_PROVIDER */
    )) {
      const s = await ye(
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
          const o = await ye(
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
  else if (i === "PHONE_PROVIDER")
    if (n._getRecaptchaConfig()?.isProviderEnabled(
      "PHONE_PROVIDER"
      /* RecaptchaAuthProvider.PHONE_PROVIDER */
    )) {
      const s = await ye(n, e, t);
      return r(n, s).catch(async (o) => {
        if (n._getRecaptchaConfig()?.getProviderEnforcementState(
          "PHONE_PROVIDER"
          /* RecaptchaAuthProvider.PHONE_PROVIDER */
        ) === "AUDIT" && (o.code === "auth/missing-recaptcha-token" || o.code === "auth/invalid-app-credential")) {
          console.log(`Failed to verify with reCAPTCHA Enterprise. Automatically triggering the reCAPTCHA v2 flow to complete the ${t} flow.`);
          const a = await ye(
            n,
            e,
            t,
            !1,
            // isCaptchaResp
            !0
            // isFakeToken
          );
          return r(n, a);
        }
        return Promise.reject(o);
      });
    } else {
      const s = await ye(
        n,
        e,
        t,
        !1,
        // isCaptchaResp
        !0
        // isFakeToken
      );
      return r(n, s);
    }
  else
    return Promise.reject(i + " provider is not supported.");
}
async function eo(n) {
  const e = V(n), t = await Zn(e, {
    clientType: "CLIENT_TYPE_WEB",
    version: "RECAPTCHA_ENTERPRISE"
    /* RecaptchaVersion.ENTERPRISE */
  }), r = new Qn(t);
  e.tenantId == null ? e._agentRecaptchaConfig = r : e._tenantRecaptchaConfigs[e.tenantId] = r, r.isAnyProviderEnabled() && new H(e).verify().catch(() => {
  });
}
function to(n, e) {
  const t = Vn(n, "auth");
  if (t.isInitialized()) {
    const i = t.getImmediate(), s = t.getOptions();
    if (pe(s, e ?? {}))
      return i;
    N(
      i,
      "already-initialized"
      /* AuthErrorCode.ALREADY_INITIALIZED */
    );
  }
  return t.initialize({ options: e });
}
function no(n, e) {
  const t = e?.persistence || [], r = (Array.isArray(t) ? t : [t]).map(z);
  e?.errorMap && n._updateErrorMap(e.errorMap), n._initializeWithPersistence(r, e?.popupRedirectResolver);
}
function ro(n, e, t) {
  const r = V(n);
  u(
    /^https?:\/\//.test(e),
    r,
    "invalid-emulator-scheme"
    /* AuthErrorCode.INVALID_EMULATOR_SCHEME */
  );
  const i = !1, s = fr(e), { host: o, port: a } = io(e), c = a === null ? "" : `:${a}`, l = { url: `${s}//${o}${c}/` }, h = Object.freeze({
    host: o,
    port: a,
    protocol: s.replace(":", ""),
    options: Object.freeze({ disableWarnings: i })
  });
  if (!r._canInitEmulator) {
    u(
      r.config.emulator && r.emulatorConfig,
      r,
      "emulator-config-failed"
      /* AuthErrorCode.EMULATOR_CONFIG_FAILED */
    ), u(
      pe(l, r.config.emulator) && pe(h, r.emulatorConfig),
      r,
      "emulator-config-failed"
      /* AuthErrorCode.EMULATOR_CONFIG_FAILED */
    );
    return;
  }
  r.config.emulator = l, r.emulatorConfig = h, r.settings.appVerificationDisabledForTesting = !0, Nt(o) ? ri(`${s}//${o}${c}`) : so();
}
function fr(n) {
  const e = n.indexOf(":");
  return e < 0 ? "" : n.substr(0, e + 1);
}
function io(n) {
  const e = fr(n), t = /(\/\/)?([^?#/]+)/.exec(n.substr(e.length));
  if (!t)
    return { host: "", port: null };
  const r = t[2].split("@").pop() || "", i = /^(\[[^\]]+\])(:|$)/.exec(r);
  if (i) {
    const s = i[1];
    return { host: s, port: fn(r.substr(s.length + 1)) };
  } else {
    const [s, o] = r.split(":");
    return { host: s, port: fn(o) };
  }
}
function fn(n) {
  if (!n)
    return null;
  const e = Number(n);
  return isNaN(e) ? null : e;
}
function so() {
  function n() {
    const e = document.createElement("p"), t = e.style;
    e.innerText = "Running in emulator mode. Do not use with production credentials.", t.position = "fixed", t.width = "100%", t.backgroundColor = "#ffffff", t.border = ".1em solid #000000", t.color = "#b50000", t.bottom = "0px", t.left = "0px", t.margin = "0px", t.zIndex = "10000", t.textAlign = "center", e.classList.add("firebase-emulator-warning"), document.body.appendChild(e);
  }
  typeof console < "u" && typeof console.info == "function" && console.info("WARNING: You are using the Auth Emulator, which is intended for local testing only.  Do not use with production credentials."), typeof window < "u" && typeof document < "u" && (document.readyState === "loading" ? window.addEventListener("DOMContentLoaded", n) : n());
}
class ot {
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
    return j("not implemented");
  }
  /** @internal */
  _getIdTokenResponse(e) {
    return j("not implemented");
  }
  /** @internal */
  _linkToIdToken(e, t) {
    return j("not implemented");
  }
  /** @internal */
  _getReauthenticationResolver(e) {
    return j("not implemented");
  }
}
async function oo(n, e) {
  return P(n, "POST", "/v1/accounts:signUp", e);
}
async function ao(n, e) {
  return ne(n, "POST", "/v1/accounts:signInWithPassword", v(n, e));
}
async function co(n, e) {
  return P(n, "POST", "/v1/accounts:sendOobCode", v(n, e));
}
async function lo(n, e) {
  return co(n, e);
}
async function uo(n, e) {
  return ne(n, "POST", "/v1/accounts:signInWithEmailLink", v(n, e));
}
async function ho(n, e) {
  return ne(n, "POST", "/v1/accounts:signInWithEmailLink", v(n, e));
}
class Le extends ot {
  /** @internal */
  constructor(e, t, r, i = null) {
    super("password", r), this._email = e, this._password = t, this._tenantId = i;
  }
  /** @internal */
  static _fromEmailAndPassword(e, t) {
    return new Le(
      e,
      t,
      "password"
      /* SignInMethod.EMAIL_PASSWORD */
    );
  }
  /** @internal */
  static _fromEmailAndCode(e, t, r = null) {
    return new Le(e, t, "emailLink", r);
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
        return he(
          e,
          t,
          "signInWithPassword",
          ao,
          "EMAIL_PASSWORD_PROVIDER"
          /* RecaptchaAuthProvider.EMAIL_PASSWORD_PROVIDER */
        );
      case "emailLink":
        return uo(e, {
          email: this._email,
          oobCode: this._password
        });
      default:
        N(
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
        return he(
          e,
          r,
          "signUpPassword",
          oo,
          "EMAIL_PASSWORD_PROVIDER"
          /* RecaptchaAuthProvider.EMAIL_PASSWORD_PROVIDER */
        );
      case "emailLink":
        return ho(e, {
          idToken: t,
          email: this._email,
          oobCode: this._password
        });
      default:
        N(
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
async function fe(n, e) {
  return ne(n, "POST", "/v1/accounts:signInWithIdp", v(n, e));
}
const fo = "http://localhost";
class ae extends ot {
  constructor() {
    super(...arguments), this.pendingToken = null;
  }
  /** @internal */
  static _fromParams(e) {
    const t = new ae(e.providerId, e.signInMethod);
    return e.idToken || e.accessToken ? (e.idToken && (t.idToken = e.idToken), e.accessToken && (t.accessToken = e.accessToken), e.nonce && !e.pendingToken && (t.nonce = e.nonce), e.pendingToken && (t.pendingToken = e.pendingToken)) : e.oauthToken && e.oauthTokenSecret ? (t.accessToken = e.oauthToken, t.secret = e.oauthTokenSecret) : N(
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
    const o = new ae(r, i);
    return o.idToken = s.idToken || void 0, o.accessToken = s.accessToken || void 0, o.secret = s.secret, o.nonce = s.nonce, o.pendingToken = s.pendingToken || null, o;
  }
  /** @internal */
  _getIdTokenResponse(e) {
    const t = this.buildRequest();
    return fe(e, t);
  }
  /** @internal */
  _linkToIdToken(e, t) {
    const r = this.buildRequest();
    return r.idToken = t, fe(e, r);
  }
  /** @internal */
  _getReauthenticationResolver(e) {
    const t = this.buildRequest();
    return t.autoCreate = !1, fe(e, t);
  }
  buildRequest() {
    const e = {
      requestUri: fo,
      returnSecureToken: !0
    };
    if (this.pendingToken)
      e.pendingToken = this.pendingToken;
    else {
      const t = {};
      this.idToken && (t.id_token = this.idToken), this.accessToken && (t.access_token = this.accessToken), this.secret && (t.oauth_token_secret = this.secret), t.providerId = this.providerId, this.nonce && !this.pendingToken && (t.nonce = this.nonce), e.postBody = ge(t);
    }
    return e;
  }
}
async function pn(n, e) {
  return P(n, "POST", "/v1/accounts:sendVerificationCode", v(n, e));
}
async function po(n, e) {
  return ne(n, "POST", "/v1/accounts:signInWithPhoneNumber", v(n, e));
}
async function mo(n, e) {
  const t = await ne(n, "POST", "/v1/accounts:signInWithPhoneNumber", v(n, e));
  if (t.temporaryProof)
    throw Ee(n, "account-exists-with-different-credential", t);
  return t;
}
const go = {
  USER_NOT_FOUND: "user-not-found"
  /* AuthErrorCode.USER_DELETED */
};
async function _o(n, e) {
  const t = {
    ...e,
    operation: "REAUTH"
  };
  return ne(n, "POST", "/v1/accounts:signInWithPhoneNumber", v(n, t), go);
}
class Se extends ot {
  constructor(e) {
    super(
      "phone",
      "phone"
      /* SignInMethod.PHONE */
    ), this.params = e;
  }
  /** @internal */
  static _fromVerification(e, t) {
    return new Se({ verificationId: e, verificationCode: t });
  }
  /** @internal */
  static _fromTokenResponse(e, t) {
    return new Se({ phoneNumber: e, temporaryProof: t });
  }
  /** @internal */
  _getIdTokenResponse(e) {
    return po(e, this._makeVerificationRequest());
  }
  /** @internal */
  _linkToIdToken(e, t) {
    return mo(e, {
      idToken: t,
      ...this._makeVerificationRequest()
    });
  }
  /** @internal */
  _getReauthenticationResolver(e) {
    return _o(e, this._makeVerificationRequest());
  }
  /** @internal */
  _makeVerificationRequest() {
    const { temporaryProof: e, phoneNumber: t, verificationId: r, verificationCode: i } = this.params;
    return e && t ? { temporaryProof: e, phoneNumber: t } : {
      sessionInfo: r,
      code: i
    };
  }
  /** {@inheritdoc AuthCredential.toJSON} */
  toJSON() {
    const e = {
      providerId: this.providerId
    };
    return this.params.phoneNumber && (e.phoneNumber = this.params.phoneNumber), this.params.temporaryProof && (e.temporaryProof = this.params.temporaryProof), this.params.verificationCode && (e.verificationCode = this.params.verificationCode), this.params.verificationId && (e.verificationId = this.params.verificationId), e;
  }
  /** Generates a phone credential based on a plain object or a JSON string. */
  static fromJSON(e) {
    typeof e == "string" && (e = JSON.parse(e));
    const { verificationId: t, verificationCode: r, phoneNumber: i, temporaryProof: s } = e;
    return !r && !t && !i && !s ? null : new Se({
      verificationId: t,
      verificationCode: r,
      phoneNumber: i,
      temporaryProof: s
    });
  }
}
function yo(n) {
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
function wo(n) {
  const e = we(Ie(n)).link, t = e ? we(Ie(e)).deep_link_id : null, r = we(Ie(n)).deep_link_id;
  return (r ? we(Ie(r)).link : null) || r || t || e || n;
}
class Bt {
  /**
   * @param actionLink - The link from which to extract the URL.
   * @returns The {@link ActionCodeURL} object, or null if the link is invalid.
   *
   * @internal
   */
  constructor(e) {
    const t = we(Ie(e)), r = t.apiKey ?? null, i = t.oobCode ?? null, s = yo(t.mode ?? null);
    u(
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
    const t = wo(e);
    try {
      return new Bt(t);
    } catch {
      return null;
    }
  }
}
class _e {
  constructor() {
    this.providerId = _e.PROVIDER_ID;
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
    return Le._fromEmailAndPassword(e, t);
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
    const r = Bt.parseLink(t);
    return u(
      r,
      "argument-error"
      /* AuthErrorCode.ARGUMENT_ERROR */
    ), Le._fromEmailAndCode(e, r.code, r.tenantId);
  }
}
_e.PROVIDER_ID = "password";
_e.EMAIL_PASSWORD_SIGN_IN_METHOD = "password";
_e.EMAIL_LINK_SIGN_IN_METHOD = "emailLink";
class pr {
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
class Be extends pr {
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
class J extends Be {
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
    return ae._fromParams({
      providerId: J.PROVIDER_ID,
      signInMethod: J.FACEBOOK_SIGN_IN_METHOD,
      accessToken: e
    });
  }
  /**
   * Used to extract the underlying {@link OAuthCredential} from a {@link UserCredential}.
   *
   * @param userCredential - The user credential.
   */
  static credentialFromResult(e) {
    return J.credentialFromTaggedObject(e);
  }
  /**
   * Used to extract the underlying {@link OAuthCredential} from a {@link AuthError} which was
   * thrown during a sign-in, link, or reauthenticate operation.
   *
   * @param userCredential - The user credential.
   */
  static credentialFromError(e) {
    return J.credentialFromTaggedObject(e.customData || {});
  }
  static credentialFromTaggedObject({ _tokenResponse: e }) {
    if (!e || !("oauthAccessToken" in e) || !e.oauthAccessToken)
      return null;
    try {
      return J.credential(e.oauthAccessToken);
    } catch {
      return null;
    }
  }
}
J.FACEBOOK_SIGN_IN_METHOD = "facebook.com";
J.PROVIDER_ID = "facebook.com";
class Y extends Be {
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
    return ae._fromParams({
      providerId: Y.PROVIDER_ID,
      signInMethod: Y.GOOGLE_SIGN_IN_METHOD,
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
    return Y.credentialFromTaggedObject(e);
  }
  /**
   * Used to extract the underlying {@link OAuthCredential} from a {@link AuthError} which was
   * thrown during a sign-in, link, or reauthenticate operation.
   *
   * @param userCredential - The user credential.
   */
  static credentialFromError(e) {
    return Y.credentialFromTaggedObject(e.customData || {});
  }
  static credentialFromTaggedObject({ _tokenResponse: e }) {
    if (!e)
      return null;
    const { oauthIdToken: t, oauthAccessToken: r } = e;
    if (!t && !r)
      return null;
    try {
      return Y.credential(t, r);
    } catch {
      return null;
    }
  }
}
Y.GOOGLE_SIGN_IN_METHOD = "google.com";
Y.PROVIDER_ID = "google.com";
class X extends Be {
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
    return ae._fromParams({
      providerId: X.PROVIDER_ID,
      signInMethod: X.GITHUB_SIGN_IN_METHOD,
      accessToken: e
    });
  }
  /**
   * Used to extract the underlying {@link OAuthCredential} from a {@link UserCredential}.
   *
   * @param userCredential - The user credential.
   */
  static credentialFromResult(e) {
    return X.credentialFromTaggedObject(e);
  }
  /**
   * Used to extract the underlying {@link OAuthCredential} from a {@link AuthError} which was
   * thrown during a sign-in, link, or reauthenticate operation.
   *
   * @param userCredential - The user credential.
   */
  static credentialFromError(e) {
    return X.credentialFromTaggedObject(e.customData || {});
  }
  static credentialFromTaggedObject({ _tokenResponse: e }) {
    if (!e || !("oauthAccessToken" in e) || !e.oauthAccessToken)
      return null;
    try {
      return X.credential(e.oauthAccessToken);
    } catch {
      return null;
    }
  }
}
X.GITHUB_SIGN_IN_METHOD = "github.com";
X.PROVIDER_ID = "github.com";
class Q extends Be {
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
    return ae._fromParams({
      providerId: Q.PROVIDER_ID,
      signInMethod: Q.TWITTER_SIGN_IN_METHOD,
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
    return Q.credentialFromTaggedObject(e);
  }
  /**
   * Used to extract the underlying {@link OAuthCredential} from a {@link AuthError} which was
   * thrown during a sign-in, link, or reauthenticate operation.
   *
   * @param userCredential - The user credential.
   */
  static credentialFromError(e) {
    return Q.credentialFromTaggedObject(e.customData || {});
  }
  static credentialFromTaggedObject({ _tokenResponse: e }) {
    if (!e)
      return null;
    const { oauthAccessToken: t, oauthTokenSecret: r } = e;
    if (!t || !r)
      return null;
    try {
      return Q.credential(t, r);
    } catch {
      return null;
    }
  }
}
Q.TWITTER_SIGN_IN_METHOD = "twitter.com";
Q.PROVIDER_ID = "twitter.com";
async function Io(n, e) {
  return ne(n, "POST", "/v1/accounts:signUp", v(n, e));
}
class ce {
  constructor(e) {
    this.user = e.user, this.providerId = e.providerId, this._tokenResponse = e._tokenResponse, this.operationType = e.operationType;
  }
  static async _fromIdTokenResponse(e, t, r, i = !1) {
    const s = await O._fromIdTokenResponse(e, r, i), o = mn(r);
    return new ce({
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
    const i = mn(r);
    return new ce({
      user: e,
      providerId: i,
      _tokenResponse: r,
      operationType: t
    });
  }
}
function mn(n) {
  return n.providerId ? n.providerId : "phoneNumber" in n ? "phone" : null;
}
class rt extends te {
  constructor(e, t, r, i) {
    super(t.code, t.message), this.operationType = r, this.user = i, Object.setPrototypeOf(this, rt.prototype), this.customData = {
      appName: e.name,
      tenantId: e.tenantId ?? void 0,
      _serverResponse: t.customData._serverResponse,
      operationType: r
    };
  }
  static _fromErrorAndOperation(e, t, r, i) {
    return new rt(e, t, r, i);
  }
}
function mr(n, e, t, r) {
  return (e === "reauthenticate" ? t._getReauthenticationResolver(n) : t._getIdTokenResponse(n)).catch((s) => {
    throw s.code === "auth/multi-factor-auth-required" ? rt._fromErrorAndOperation(n, s, e, r) : s;
  });
}
function Eo(n) {
  return new Set(n.map(({ providerId: e }) => e).filter((e) => !!e));
}
async function gr(n, e, t = !1) {
  const r = await Ne(n, e._linkToIdToken(n.auth, await n.getIdToken()), t);
  return ce._forOperation(n, "link", r);
}
async function _r(n, e, t) {
  await De(e);
  const r = Eo(e.providerData);
  u(r.has(t) === n, e.auth, "provider-already-linked");
}
async function bo(n, e, t = !1) {
  const { auth: r } = n;
  if (R(r.app))
    return Promise.reject(x(r));
  const i = "reauthenticate";
  try {
    const s = await Ne(n, mr(r, i, e, n), t);
    u(
      s.idToken,
      r,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    );
    const o = xt(s.idToken);
    u(
      o,
      r,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    );
    const { sub: a } = o;
    return u(
      n.uid === a,
      r,
      "user-mismatch"
      /* AuthErrorCode.USER_MISMATCH */
    ), ce._forOperation(n, i, s);
  } catch (s) {
    throw s?.code === "auth/user-not-found" && N(
      r,
      "user-mismatch"
      /* AuthErrorCode.USER_MISMATCH */
    ), s;
  }
}
async function yr(n, e, t = !1) {
  if (R(n.app))
    return Promise.reject(x(n));
  const r = "signIn", i = await mr(n, r, e), s = await ce._fromIdTokenResponse(n, r, i);
  return t || await n._updateCurrentUser(s.user), s;
}
async function wr(n, e) {
  return yr(V(n), e);
}
async function vo(n, e) {
  const t = A(n);
  return await _r(!1, t, e.providerId), gr(t, e);
}
async function Ir(n) {
  const e = V(n);
  e._getPasswordPolicyInternal() && await e._updatePasswordPolicy();
}
async function To(n, e, t) {
  if (R(n.app))
    return Promise.reject(x(n));
  const r = V(n), o = await he(
    r,
    {
      returnSecureToken: !0,
      email: e,
      password: t,
      clientType: "CLIENT_TYPE_WEB"
      /* RecaptchaClientType.WEB */
    },
    "signUpPassword",
    Io,
    "EMAIL_PASSWORD_PROVIDER"
    /* RecaptchaAuthProvider.EMAIL_PASSWORD_PROVIDER */
  ).catch((c) => {
    throw c.code === "auth/password-does-not-meet-requirements" && Ir(n), c;
  }), a = await ce._fromIdTokenResponse(r, "signIn", o);
  return await r._updateCurrentUser(a.user), a;
}
function So(n, e, t) {
  return R(n.app) ? Promise.reject(x(n)) : wr(A(n), _e.credential(e, t)).catch(async (r) => {
    throw r.code === "auth/password-does-not-meet-requirements" && Ir(n), r;
  });
}
async function Po(n, e) {
  const t = A(n), i = {
    requestType: "VERIFY_EMAIL",
    idToken: await n.getIdToken()
  }, { email: s } = await lo(t.auth, i);
  s !== n.email && await n.reload();
}
function Co(n, e, t, r) {
  return A(n).onIdTokenChanged(e, t, r);
}
function ko(n, e, t) {
  return A(n).beforeAuthStateChanged(e, t);
}
function gn(n, e) {
  return P(n, "POST", "/v2/accounts/mfaEnrollment:start", v(n, e));
}
const it = "__sak";
class Er {
  constructor(e, t) {
    this.storageRetriever = e, this.type = t;
  }
  _isAvailable() {
    try {
      return this.storage ? (this.storage.setItem(it, "1"), this.storage.removeItem(it), Promise.resolve(!0)) : Promise.resolve(!1);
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
const Ro = 1e3, Ao = 10;
class br extends Er {
  constructor() {
    super(
      () => window.localStorage,
      "LOCAL"
      /* PersistenceType.LOCAL */
    ), this.boundEventHandler = (e, t) => this.onStorageEvent(e, t), this.listeners = {}, this.localCache = {}, this.pollTimer = null, this.fallbackToPolling = ur(), this._shouldAllowMigration = !0;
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
    Us() && s !== e.newValue && e.newValue !== e.oldValue ? setTimeout(i, Ao) : i();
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
    }, Ro);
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
br.type = "LOCAL";
const Oo = br;
class vr extends Er {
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
vr.type = "SESSION";
const Tr = vr;
function No(n) {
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
class at {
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
    const r = new at(e);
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
    const a = Array.from(o).map(async (l) => l(t.origin, s)), c = await No(a);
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
at.receivers = [];
function $t(n = "", e = 10) {
  let t = "";
  for (let r = 0; r < e; r++)
    t += Math.floor(Math.random() * 10);
  return n + t;
}
class Do {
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
      const l = $t("", 20);
      i.port1.start();
      const h = setTimeout(() => {
        c(new Error(
          "unsupported_event"
          /* _MessageError.UNSUPPORTED_EVENT */
        ));
      }, r);
      o = {
        messageChannel: i,
        onMessage(p) {
          const f = p;
          if (f.data.eventId === l)
            switch (f.data.status) {
              case "ack":
                clearTimeout(h), s = setTimeout(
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
                clearTimeout(s), a(f.data.response);
                break;
              default:
                clearTimeout(h), clearTimeout(s), c(new Error(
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
function w() {
  return window;
}
function Lo(n) {
  w().location.href = n;
}
function Ht() {
  return typeof w().WorkerGlobalScope < "u" && typeof w().importScripts == "function";
}
async function Mo() {
  if (!navigator?.serviceWorker)
    return null;
  try {
    return (await navigator.serviceWorker.ready).active;
  } catch {
    return null;
  }
}
function Uo() {
  return navigator?.serviceWorker?.controller || null;
}
function xo() {
  return Ht() ? self : null;
}
const Sr = "firebaseLocalStorageDb", Fo = 1, st = "firebaseLocalStorage", Pr = "fbase_key", Vo = 800, Bo = 3, _n = 800, ct = 2500, Pe = "DB_TIMEOUT";
class $e {
  constructor(e) {
    this.request = e;
  }
  toPromise(e = ct) {
    return new Promise((t, r) => {
      let i = !1;
      const s = setTimeout(() => {
        if (!i) {
          i = !0;
          try {
            this.request.transaction?.abort();
          } catch {
          }
          r(new Error(Pe));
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
function lt(n, e) {
  return n.transaction([st], e ? "readwrite" : "readonly").objectStore(st);
}
function $o() {
  const n = indexedDB.deleteDatabase(Sr);
  return new $e(n).toPromise();
}
function Cr() {
  const n = indexedDB.open(Sr, Fo);
  return new Promise((e, t) => {
    let r = !1;
    const i = setTimeout(() => {
      r || (r = !0, t(new Error(Pe)));
    }, ct);
    n.addEventListener("error", () => {
      r || (r = !0, clearTimeout(i), t(n.error));
    }), n.addEventListener("upgradeneeded", () => {
      const s = n.result;
      try {
        s.createObjectStore(st, { keyPath: Pr });
      } catch (o) {
        r || (r = !0, clearTimeout(i), t(o));
      }
    }), n.addEventListener("success", async () => {
      const s = n.result;
      if (r) {
        s.close();
        return;
      }
      if (clearTimeout(i), s.objectStoreNames.contains(st))
        r = !0, e(s);
      else {
        s.close();
        try {
          await $o();
          const o = await Cr();
          r = !0, e(o);
        } catch (o) {
          r || (r = !0, t(o));
        }
      }
    });
  });
}
async function yn(n, e, t, r = ct) {
  const i = lt(n, !0).put({
    [Pr]: e,
    value: t
  });
  return new $e(i).toPromise(r);
}
async function Ho(n, e) {
  const t = lt(n, !1).get(e), r = await new $e(t).toPromise();
  return r === void 0 ? null : r.value;
}
function wn(n, e, t = ct) {
  const r = lt(n, !0).delete(e);
  return new $e(r).toPromise(t);
}
class kr {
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
    const e = Cr();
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
        if (s instanceof Error && s.message === Pe || t++ > Bo)
          throw s;
      }
    }
  }
  /**
   * IndexedDB events do not propagate from the main window to the worker context.  We rely on a
   * postMessage interface to send these events to the worker ourselves.
   */
  async initializeServiceWorkerMessaging() {
    return Ht() ? this.initializeReceiver() : this.initializeSender();
  }
  /**
   * As the worker we should listen to events from the main window.
   */
  async initializeReceiver() {
    this.receiver = at._getInstance(xo()), this.receiver._subscribe("keyChanged", async (e, t) => ({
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
    if (this.activeServiceWorker = await Mo(), !this.activeServiceWorker)
      return;
    this.sender = new Do(this.activeServiceWorker);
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
    if (!(!this.sender || !this.activeServiceWorker || Uo() !== this.activeServiceWorker))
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
        await yn(e, it, "1", _n), await wn(e, it, _n);
      }), !0) : !1;
    } catch (e) {
      this._lastProbeTimedOut = e instanceof Error && e.message === Pe;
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
    return this._withPendingWrite(async () => (await this._withRetries((r) => yn(r, e, t)), this.localCache[e] = t, this.notifyServiceWorker(e)));
  }
  async _get(e) {
    try {
      const t = await this._withRetries((r) => Ho(r, e));
      return this.localCache[e] = t, t;
    } catch (t) {
      if (t instanceof Error && t.message === Pe && this.localCache[e] != null)
        return this.localCache[e];
      throw t;
    }
  }
  async _remove(e) {
    return this._withPendingWrite(async () => (await this._withRetries((t) => wn(t, e)), delete this.localCache[e], this.notifyServiceWorker(e)));
  }
  async _poll() {
    if (this.isClosing)
      return [];
    try {
      const e = await this._withRetries((i) => {
        const s = lt(i, !1).getAll();
        return new $e(s).toPromise();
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
      return this.isClosing || Ke(`Firebase Auth cross-tab polling failed with error: ${e}`), [];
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
    this.stopPolling(), this.pollTimer = setInterval(async () => this._poll(), Vo);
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
kr.type = "LOCAL";
const Wo = kr;
function In(n, e) {
  return P(n, "POST", "/v2/accounts/mfaSignIn:start", v(n, e));
}
const _t = hr("rcb"), jo = new Fe(3e4, 6e4);
class zo {
  constructor() {
    this.hostLanguage = "", this.counter = 0, this.librarySeparatelyLoaded = !!w().grecaptcha?.render;
  }
  load(e, t = "") {
    return u(
      qo(t),
      e,
      "argument-error"
      /* AuthErrorCode.ARGUMENT_ERROR */
    ), this.shouldResolveImmediately(t) && sn(w().grecaptcha) ? Promise.resolve(w().grecaptcha) : new Promise((r, i) => {
      const s = w().setTimeout(() => {
        i(S(
          e,
          "network-request-failed"
          /* AuthErrorCode.NETWORK_REQUEST_FAILED */
        ));
      }, jo.get());
      w()[_t] = () => {
        w().clearTimeout(s), delete w()[_t];
        const a = w().grecaptcha;
        if (!a || !sn(a)) {
          i(S(
            e,
            "internal-error"
            /* AuthErrorCode.INTERNAL_ERROR */
          ));
          return;
        }
        const c = a.render;
        a.render = (l, h) => {
          const p = c(l, h);
          return this.counter++, p;
        }, this.hostLanguage = t, r(a);
      };
      const o = `${Ws()}?${ge({
        onload: _t,
        render: "explicit",
        hl: t
      })}`;
      Vt(o).catch(() => {
        clearTimeout(s), i(S(
          e,
          "internal-error"
          /* AuthErrorCode.INTERNAL_ERROR */
        ));
      });
    });
  }
  clearedOneInstance() {
    this.counter--;
  }
  shouldResolveImmediately(e) {
    return !!w().grecaptcha?.render && (e === this.hostLanguage || this.counter > 0 || this.librarySeparatelyLoaded);
  }
}
function qo(n) {
  return n.length <= 6 && /^\s*[a-zA-Z0-9\-]*\s*$/.test(n);
}
class Go {
  async load(e) {
    return new Ks(e);
  }
  clearedOneInstance() {
  }
}
const Ce = "recaptcha", Ko = {
  theme: "light",
  type: "image"
};
class Jo {
  /**
   * @param authExtern - The corresponding Firebase {@link Auth} instance.
   *
   * @param containerOrId - The reCAPTCHA container parameter.
   *
   * @remarks
   * This has different meaning depending on whether the reCAPTCHA is hidden or visible. For a
   * visible reCAPTCHA the container must be empty. If a string is used, it has to correspond to
   * an element ID. The corresponding element must also must be in the DOM at the time of
   * initialization.
   *
   * @param parameters - The optional reCAPTCHA parameters.
   *
   * @remarks
   * Check the reCAPTCHA docs for a comprehensive list. All parameters are accepted except for
   * the sitekey. Firebase Auth backend provisions a reCAPTCHA for each project and will
   * configure this upon rendering. For an invisible reCAPTCHA, a size key must have the value
   * 'invisible'.
   */
  constructor(e, t, r = {
    ...Ko
  }) {
    this.parameters = r, this.type = Ce, this.destroyed = !1, this.widgetId = null, this.tokenChangeListeners = /* @__PURE__ */ new Set(), this.renderPromise = null, this.recaptcha = null, this.auth = V(e), this.isInvisible = this.parameters.size === "invisible", u(
      typeof document < "u",
      this.auth,
      "operation-not-supported-in-this-environment"
      /* AuthErrorCode.OPERATION_NOT_SUPPORTED */
    );
    const i = typeof t == "string" ? document.getElementById(t) : t;
    u(
      i,
      this.auth,
      "argument-error"
      /* AuthErrorCode.ARGUMENT_ERROR */
    ), this.container = i, this.parameters.callback = this.makeTokenCallback(this.parameters.callback), this._recaptchaLoader = this.auth.settings.appVerificationDisabledForTesting ? new Go() : new zo(), this.validateStartingState();
  }
  /**
   * Waits for the user to solve the reCAPTCHA and resolves with the reCAPTCHA token.
   *
   * @returns A Promise for the reCAPTCHA token.
   */
  async verify() {
    this.assertNotDestroyed();
    const e = await this.render(), t = this.getAssertedRecaptcha(), r = t.getResponse(e);
    return r || new Promise((i) => {
      const s = (o) => {
        o && (this.tokenChangeListeners.delete(s), i(o));
      };
      this.tokenChangeListeners.add(s), this.isInvisible && t.execute(e);
    });
  }
  /**
   * Renders the reCAPTCHA widget on the page.
   *
   * @returns A Promise that resolves with the reCAPTCHA widget ID.
   */
  render() {
    try {
      this.assertNotDestroyed();
    } catch (e) {
      return Promise.reject(e);
    }
    return this.renderPromise ? this.renderPromise : (this.renderPromise = this.makeRenderPromise().catch((e) => {
      throw this.renderPromise = null, e;
    }), this.renderPromise);
  }
  /** @internal */
  _reset() {
    this.assertNotDestroyed(), this.widgetId !== null && this.getAssertedRecaptcha().reset(this.widgetId);
  }
  /**
   * Clears the reCAPTCHA widget from the page and destroys the instance.
   */
  clear() {
    this.assertNotDestroyed(), this.destroyed = !0, this._recaptchaLoader.clearedOneInstance(), this.isInvisible || this.container.childNodes.forEach((e) => {
      this.container.removeChild(e);
    });
  }
  validateStartingState() {
    u(
      !this.parameters.sitekey,
      this.auth,
      "argument-error"
      /* AuthErrorCode.ARGUMENT_ERROR */
    ), u(
      this.isInvisible || !this.container.hasChildNodes(),
      this.auth,
      "argument-error"
      /* AuthErrorCode.ARGUMENT_ERROR */
    ), u(
      typeof document < "u",
      this.auth,
      "operation-not-supported-in-this-environment"
      /* AuthErrorCode.OPERATION_NOT_SUPPORTED */
    );
  }
  makeTokenCallback(e) {
    return (t) => {
      if (this.tokenChangeListeners.forEach((r) => r(t)), typeof e == "function")
        e(t);
      else if (typeof e == "string") {
        const r = w()[e];
        typeof r == "function" && r(t);
      }
    };
  }
  assertNotDestroyed() {
    u(
      !this.destroyed,
      this.auth,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    );
  }
  async makeRenderPromise() {
    if (await this.init(), !this.widgetId) {
      let e = this.container;
      if (!this.isInvisible) {
        const t = document.createElement("div");
        e.appendChild(t), e = t;
      }
      this.widgetId = this.getAssertedRecaptcha().render(e, this.parameters);
    }
    return this.widgetId;
  }
  async init() {
    u(
      Kn() && !Ht(),
      this.auth,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), await Yo(), this.recaptcha = await this._recaptchaLoader.load(this.auth, this.auth.languageCode || void 0);
    const e = await Cs(this.auth);
    u(
      e,
      this.auth,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), this.parameters.sitekey = e;
  }
  getAssertedRecaptcha() {
    return u(
      this.recaptcha,
      this.auth,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), this.recaptcha;
  }
}
function Yo() {
  let n = null;
  return new Promise((e) => {
    if (document.readyState === "complete") {
      e();
      return;
    }
    n = () => e(), window.addEventListener("load", n);
  }).catch((e) => {
    throw n && window.removeEventListener("load", n), e;
  });
}
class Rr {
  constructor(e, t) {
    this.verificationId = e, this.onConfirmation = t;
  }
  confirm(e) {
    const t = Se._fromVerification(this.verificationId, e);
    return this.onConfirmation(t);
  }
}
async function Xo(n, e, t) {
  if (R(n.app))
    return Promise.reject(x(n));
  const r = V(n), i = await Ar(r, e, A(t));
  return new Rr(i, (s) => wr(r, s));
}
async function Qo(n, e, t) {
  const r = A(n);
  await _r(
    !1,
    r,
    "phone"
    /* ProviderId.PHONE */
  );
  const i = await Ar(r.auth, e, A(t));
  return new Rr(i, (s) => vo(r, s));
}
async function Ar(n, e, t) {
  if (!n._getRecaptchaConfig())
    try {
      await eo(n);
    } catch {
      console.log("Failed to initialize reCAPTCHA Enterprise config. Triggering the reCAPTCHA v2 verification.");
    }
  try {
    let r;
    if (typeof e == "string" ? r = {
      phoneNumber: e
    } : r = e, "session" in r) {
      const i = r.session;
      if ("phoneNumber" in r) {
        u(
          i.type === "enroll",
          n,
          "internal-error"
          /* AuthErrorCode.INTERNAL_ERROR */
        );
        const s = {
          idToken: i.credential,
          phoneEnrollmentInfo: {
            phoneNumber: r.phoneNumber,
            clientType: "CLIENT_TYPE_WEB"
            /* RecaptchaClientType.WEB */
          }
        };
        return (await he(
          n,
          s,
          "mfaSmsEnrollment",
          async (l, h) => {
            if (h.phoneEnrollmentInfo.captchaResponse === Te) {
              u(
                t?.type === Ce,
                l,
                "argument-error"
                /* AuthErrorCode.ARGUMENT_ERROR */
              );
              const p = await yt(l, h, t);
              return gn(l, p);
            }
            return gn(l, h);
          },
          "PHONE_PROVIDER"
          /* RecaptchaAuthProvider.PHONE_PROVIDER */
        ).catch((l) => Promise.reject(l))).phoneSessionInfo.sessionInfo;
      } else {
        u(
          i.type === "signin",
          n,
          "internal-error"
          /* AuthErrorCode.INTERNAL_ERROR */
        );
        const s = r.multiFactorHint?.uid || r.multiFactorUid;
        u(
          s,
          n,
          "missing-multi-factor-info"
          /* AuthErrorCode.MISSING_MFA_INFO */
        );
        const o = {
          mfaPendingCredential: i.credential,
          mfaEnrollmentId: s,
          phoneSignInInfo: {
            clientType: "CLIENT_TYPE_WEB"
            /* RecaptchaClientType.WEB */
          }
        };
        return (await he(
          n,
          o,
          "mfaSmsSignIn",
          async (h, p) => {
            if (p.phoneSignInInfo.captchaResponse === Te) {
              u(
                t?.type === Ce,
                h,
                "argument-error"
                /* AuthErrorCode.ARGUMENT_ERROR */
              );
              const f = await yt(h, p, t);
              return In(h, f);
            }
            return In(h, p);
          },
          "PHONE_PROVIDER"
          /* RecaptchaAuthProvider.PHONE_PROVIDER */
        ).catch((h) => Promise.reject(h))).phoneResponseInfo.sessionInfo;
      }
    } else {
      const i = {
        phoneNumber: r.phoneNumber,
        clientType: "CLIENT_TYPE_WEB"
        /* RecaptchaClientType.WEB */
      };
      return (await he(
        n,
        i,
        "sendVerificationCode",
        async (c, l) => {
          if (l.captchaResponse === Te) {
            u(
              t?.type === Ce,
              c,
              "argument-error"
              /* AuthErrorCode.ARGUMENT_ERROR */
            );
            const h = await yt(c, l, t);
            return pn(c, h);
          }
          return pn(c, l);
        },
        "PHONE_PROVIDER"
        /* RecaptchaAuthProvider.PHONE_PROVIDER */
      ).catch((c) => Promise.reject(c))).sessionInfo;
    }
  } finally {
    t?._reset();
  }
}
async function yt(n, e, t) {
  u(
    t.type === Ce,
    n,
    "argument-error"
    /* AuthErrorCode.ARGUMENT_ERROR */
  );
  const r = await t.verify();
  u(
    typeof r == "string",
    n,
    "argument-error"
    /* AuthErrorCode.ARGUMENT_ERROR */
  );
  const i = { ...e };
  if ("phoneEnrollmentInfo" in i) {
    const s = i.phoneEnrollmentInfo.phoneNumber, o = i.phoneEnrollmentInfo.captchaResponse, a = i.phoneEnrollmentInfo.clientType, c = i.phoneEnrollmentInfo.recaptchaVersion;
    return Object.assign(i, {
      phoneEnrollmentInfo: {
        phoneNumber: s,
        recaptchaToken: r,
        captchaResponse: o,
        clientType: a,
        recaptchaVersion: c
      }
    }), i;
  } else if ("phoneSignInInfo" in i) {
    const s = i.phoneSignInInfo.captchaResponse, o = i.phoneSignInInfo.clientType, a = i.phoneSignInInfo.recaptchaVersion;
    return Object.assign(i, {
      phoneSignInInfo: {
        recaptchaToken: r,
        captchaResponse: s,
        clientType: o,
        recaptchaVersion: a
      }
    }), i;
  } else
    return Object.assign(i, { recaptchaToken: r }), i;
}
function Zo(n, e) {
  return e ? z(e) : (u(
    n._popupRedirectResolver,
    n,
    "argument-error"
    /* AuthErrorCode.ARGUMENT_ERROR */
  ), n._popupRedirectResolver);
}
class Wt extends ot {
  constructor(e) {
    super(
      "custom",
      "custom"
      /* ProviderId.CUSTOM */
    ), this.params = e;
  }
  _getIdTokenResponse(e) {
    return fe(e, this._buildIdpRequest());
  }
  _linkToIdToken(e, t) {
    return fe(e, this._buildIdpRequest(t));
  }
  _getReauthenticationResolver(e) {
    return fe(e, this._buildIdpRequest());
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
function ea(n) {
  return yr(n.auth, new Wt(n), n.bypassAuthState);
}
function ta(n) {
  const { auth: e, user: t } = n;
  return u(
    t,
    e,
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  ), bo(t, new Wt(n), n.bypassAuthState);
}
async function na(n) {
  const { auth: e, user: t } = n;
  return u(
    t,
    e,
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  ), gr(t, new Wt(n), n.bypassAuthState);
}
class Or {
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
        return ea;
      case "linkViaPopup":
      case "linkViaRedirect":
        return na;
      case "reauthViaPopup":
      case "reauthViaRedirect":
        return ta;
      default:
        N(
          this.auth,
          "internal-error"
          /* AuthErrorCode.INTERNAL_ERROR */
        );
    }
  }
  resolve(e) {
    q(this.pendingPromise, "Pending promise was never set"), this.pendingPromise.resolve(e), this.unregisterAndCleanUp();
  }
  reject(e) {
    q(this.pendingPromise, "Pending promise was never set"), this.pendingPromise.reject(e), this.unregisterAndCleanUp();
  }
  unregisterAndCleanUp() {
    this.eventManager && this.eventManager.unregisterConsumer(this), this.pendingPromise = null, this.cleanUp();
  }
}
const ra = new Fe(2e3, 1e4);
class le extends Or {
  constructor(e, t, r, i, s) {
    super(e, t, i, s), this.provider = r, this.authWindow = null, this.pollId = null, le.currentPopupAction && le.currentPopupAction.cancel(), le.currentPopupAction = this;
  }
  async executeNotNull() {
    const e = await this.execute();
    return u(
      e,
      this.auth,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), e;
  }
  async onExecution() {
    q(this.filter.length === 1, "Popup operations only handle one event");
    const e = $t();
    this.authWindow = await this.resolver._openPopup(
      this.auth,
      this.provider,
      this.filter[0],
      // There's always one, see constructor
      e
    ), this.authWindow.associatedEvent = e, this.resolver._originValidation(this.auth).catch((t) => {
      this.reject(t);
    }), this.resolver._isIframeWebStorageSupported(this.auth, (t) => {
      t || this.reject(S(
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
    this.reject(S(
      this.auth,
      "cancelled-popup-request"
      /* AuthErrorCode.EXPIRED_POPUP_REQUEST */
    ));
  }
  cleanUp() {
    this.authWindow && this.authWindow.close(), this.pollId && window.clearTimeout(this.pollId), this.authWindow = null, this.pollId = null, le.currentPopupAction = null;
  }
  pollUserCancellation() {
    const e = () => {
      if (this.authWindow?.window?.closed) {
        this.pollId = window.setTimeout(
          () => {
            this.pollId = null, this.reject(S(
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
      this.pollId = window.setTimeout(e, ra.get());
    };
    e();
  }
}
le.currentPopupAction = null;
const ia = "pendingRedirect", Xe = /* @__PURE__ */ new Map();
class sa extends Or {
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
    let e = Xe.get(this.auth._key());
    if (!e) {
      try {
        const r = await oa(this.resolver, this.auth) ? await super.execute() : null;
        e = () => Promise.resolve(r);
      } catch (t) {
        e = () => Promise.reject(t);
      }
      Xe.set(this.auth._key(), e);
    }
    return this.bypassAuthState || Xe.set(this.auth._key(), () => Promise.resolve(null)), e();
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
async function oa(n, e) {
  const t = la(e), r = ca(n);
  if (!await r._isAvailable())
    return !1;
  const i = await r._get(t) === "true";
  return await r._remove(t), i;
}
function aa(n, e) {
  Xe.set(n._key(), e);
}
function ca(n) {
  return z(n._redirectPersistence);
}
function la(n) {
  return Ye(ia, n.config.apiKey, n.name);
}
async function ua(n, e, t = !1) {
  if (R(n.app))
    return Promise.reject(x(n));
  const r = V(n), i = Zo(r, e), o = await new sa(r, i, t).execute();
  return o && !t && (delete o.user._redirectEventId, await r._persistUserIfCurrent(o.user), await r._setRedirectUser(null, e)), o;
}
const da = 600 * 1e3;
class ha {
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
    }), this.hasHandledPotentialRedirect || !fa(e) || (this.hasHandledPotentialRedirect = !0, t || (this.queuedRedirectEvent = e, t = !0)), t;
  }
  sendToConsumer(e, t) {
    if (e.error && !Nr(e)) {
      const r = e.error.code?.split("auth/")[1] || "internal-error";
      t.onError(S(this.auth, r));
    } else
      t.onAuthEvent(e);
  }
  isEventForConsumer(e, t) {
    const r = t.eventId === null || !!e.eventId && e.eventId === t.eventId;
    return t.filter.includes(e.type) && r;
  }
  hasEventBeenHandled(e) {
    return Date.now() - this.lastProcessedEventTime >= da && this.cachedEventUids.clear(), this.cachedEventUids.has(En(e));
  }
  saveEventToCache(e) {
    this.cachedEventUids.add(En(e)), this.lastProcessedEventTime = Date.now();
  }
}
function En(n) {
  return [n.type, n.eventId, n.sessionId, n.tenantId].filter((e) => e).join("-");
}
function Nr({ type: n, error: e }) {
  return n === "unknown" && e?.code === "auth/no-auth-event";
}
function fa(n) {
  switch (n.type) {
    case "signInViaRedirect":
    case "linkViaRedirect":
    case "reauthViaRedirect":
      return !0;
    case "unknown":
      return Nr(n);
    default:
      return !1;
  }
}
async function pa(n, e = {}) {
  return P(n, "GET", "/v1/projects", e);
}
const ma = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/, ga = /^https?/;
async function _a(n) {
  if (n.config.emulator)
    return;
  const { authorizedDomains: e } = await pa(n);
  for (const t of e)
    try {
      if (ya(t))
        return;
    } catch {
    }
  N(
    n,
    "unauthorized-domain"
    /* AuthErrorCode.INVALID_ORIGIN */
  );
}
function ya(n) {
  const e = Ct(), { protocol: t, hostname: r } = new URL(e);
  if (n.startsWith("chrome-extension://")) {
    const o = new URL(n);
    return o.hostname === "" && r === "" ? t === "chrome-extension:" && n.replace("chrome-extension://", "") === e.replace("chrome-extension://", "") : t === "chrome-extension:" && o.hostname === r;
  }
  if (!ga.test(t))
    return !1;
  if (ma.test(n))
    return r === n;
  const i = n.replace(/\./g, "\\.");
  return new RegExp("^(.+\\." + i + "|" + i + ")$", "i").test(r);
}
const wa = new Fe(3e4, 6e4);
function bn() {
  const n = w().___jsl;
  if (n?.H) {
    for (const e of Object.keys(n.H))
      if (n.H[e].r = n.H[e].r || [], n.H[e].L = n.H[e].L || [], n.H[e].r = [...n.H[e].L], n.CP)
        for (let t = 0; t < n.CP.length; t++)
          n.CP[t] = null;
  }
}
function Ia(n) {
  return new Promise((e, t) => {
    function r() {
      bn(), gapi.load("gapi.iframes", {
        callback: () => {
          e(gapi.iframes.getContext());
        },
        ontimeout: () => {
          bn(), t(S(
            n,
            "network-request-failed"
            /* AuthErrorCode.NETWORK_REQUEST_FAILED */
          ));
        },
        timeout: wa.get()
      });
    }
    if (w().gapi?.iframes?.Iframe)
      e(gapi.iframes.getContext());
    else if (w().gapi?.load)
      r();
    else {
      const i = hr("iframefcb");
      return w()[i] = () => {
        gapi.load ? r() : t(S(
          n,
          "network-request-failed"
          /* AuthErrorCode.NETWORK_REQUEST_FAILED */
        ));
      }, Vt(`${zs()}?onload=${i}`).catch((s) => t(s));
    }
  }).catch((e) => {
    throw Qe = null, e;
  });
}
let Qe = null;
function Ea(n) {
  return Qe = Qe || Ia(n), Qe;
}
const ba = new Fe(5e3, 15e3), va = "__/auth/iframe", Ta = "emulator/auth/iframe", Sa = {
  style: {
    position: "absolute",
    top: "-100px",
    width: "1px",
    height: "1px"
  },
  "aria-hidden": "true",
  tabindex: "-1"
}, Pa = /* @__PURE__ */ new Map([
  ["identitytoolkit.googleapis.com", "p"],
  // production
  ["staging-identitytoolkit.sandbox.googleapis.com", "s"],
  // staging
  ["test-identitytoolkit.sandbox.googleapis.com", "t"]
  // test
]);
function Ca(n) {
  const e = n.config;
  u(
    e.authDomain,
    n,
    "auth-domain-config-required"
    /* AuthErrorCode.MISSING_AUTH_DOMAIN */
  );
  const t = e.emulator ? Ut(e, Ta) : `https://${n.config.authDomain}/${va}`, r = {
    apiKey: e.apiKey,
    appName: n.name,
    v: xe
  }, i = Pa.get(n.config.apiHost);
  i && (r.eid = i);
  const s = n._getFrameworks();
  return s.length && (r.fw = s.join(",")), `${t}?${ge(r).slice(1)}`;
}
async function ka(n) {
  const e = await Ea(n), t = w().gapi;
  return u(
    t,
    n,
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  ), e.open({
    where: document.body,
    url: Ca(n),
    messageHandlersFilter: t.iframes.CROSS_ORIGIN_IFRAMES_FILTER,
    attributes: Sa,
    dontclear: !0
  }, (r) => new Promise(async (i, s) => {
    await r.restyle({
      // Prevent iframe from closing on mouse out.
      setHideOnLeave: !1
    });
    const o = S(
      n,
      "network-request-failed"
      /* AuthErrorCode.NETWORK_REQUEST_FAILED */
    ), a = w().setTimeout(() => {
      s(o);
    }, ba.get());
    function c() {
      w().clearTimeout(a), i(r);
    }
    r.ping(c).then(c, () => {
      s(o);
    });
  }));
}
const Ra = {
  location: "yes",
  resizable: "yes",
  statusbar: "yes",
  toolbar: "no"
}, Aa = 500, Oa = 600, Na = "_blank", Da = "http://localhost";
class vn {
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
function La(n, e, t, r = Aa, i = Oa) {
  const s = Math.max((window.screen.availHeight - i) / 2, 0).toString(), o = Math.max((window.screen.availWidth - r) / 2, 0).toString();
  let a = "";
  const c = {
    ...Ra,
    width: r.toString(),
    height: i.toString(),
    top: s,
    left: o
  }, l = b().toLowerCase();
  t && (a = sr(l) ? Na : t), rr(l) && (e = e || Da, c.scrollbars = "yes");
  const h = Object.entries(c).reduce((f, [g, _]) => `${f}${g}=${_},`, "");
  if (Ms(l) && a !== "_self")
    return Ma(e || "", a), new vn(null);
  const p = window.open(e || "", a, h);
  u(
    p,
    n,
    "popup-blocked"
    /* AuthErrorCode.POPUP_BLOCKED */
  );
  try {
    p.focus();
  } catch {
  }
  return new vn(p);
}
function Ma(n, e) {
  const t = document.createElement("a");
  t.href = n, t.target = e;
  const r = document.createEvent("MouseEvent");
  r.initMouseEvent("click", !0, !0, window, 1, 0, 0, 0, 0, !1, !1, !1, !1, 1, null), t.dispatchEvent(r);
}
const Ua = "__/auth/handler", xa = "emulator/auth/handler", Fa = encodeURIComponent("fac");
async function Tn(n, e, t, r, i, s) {
  u(
    n.config.authDomain,
    n,
    "auth-domain-config-required"
    /* AuthErrorCode.MISSING_AUTH_DOMAIN */
  ), u(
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
    v: xe,
    eventId: i
  };
  if (e instanceof pr) {
    e.setDefaultLanguage(n.languageCode), o.providerId = e.providerId || "", Zr(e.getCustomParameters()) || (o.customParameters = JSON.stringify(e.getCustomParameters()));
    for (const [h, p] of Object.entries({}))
      o[h] = p;
  }
  if (e instanceof Be) {
    const h = e.getScopes().filter((p) => p !== "");
    h.length > 0 && (o.scopes = h.join(","));
  }
  n.tenantId && (o.tid = n.tenantId);
  const a = o;
  for (const h of Object.keys(a))
    a[h] === void 0 && delete a[h];
  const c = await n._getAppCheckToken(), l = c ? `#${Fa}=${encodeURIComponent(c)}` : "";
  return `${Va(n)}?${ge(a).slice(1)}${l}`;
}
function Va({ config: n }) {
  return n.emulator ? Ut(n, xa) : `https://${n.authDomain}/${Ua}`;
}
const wt = "webStorageSupport";
class Ba {
  constructor() {
    this.eventManagers = {}, this.iframes = {}, this.originValidationPromises = {}, this._redirectPersistence = Tr, this._completeRedirectFn = ua, this._overrideRedirectResult = aa;
  }
  // Wrapping in async even though we don't await anywhere in order
  // to make sure errors are raised as promise rejections
  async _openPopup(e, t, r, i) {
    q(this.eventManagers[e._key()]?.manager, "_initialize() not called before _openPopup()");
    const s = await Tn(e, t, r, Ct(), i);
    return La(e, s, $t());
  }
  async _openRedirect(e, t, r, i) {
    await this._originValidation(e);
    const s = await Tn(e, t, r, Ct(), i);
    return Lo(s), new Promise(() => {
    });
  }
  _initialize(e) {
    const t = e._key();
    if (this.eventManagers[t]) {
      const { manager: i, promise: s } = this.eventManagers[t];
      return i ? Promise.resolve(i) : (q(s, "If manager is not set, promise should be"), s);
    }
    const r = this.initAndGetManager(e);
    return this.eventManagers[t] = { promise: r }, r.catch(() => {
      delete this.eventManagers[t];
    }), r;
  }
  async initAndGetManager(e) {
    const t = await ka(e), r = new ha(e);
    return t.register("authEvent", (i) => (u(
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
    this.iframes[e._key()].send(wt, { type: wt }, (i) => {
      const s = i?.[0]?.[wt];
      s !== void 0 && t(!!s), N(
        e,
        "internal-error"
        /* AuthErrorCode.INTERNAL_ERROR */
      );
    }, gapi.iframes.CROSS_ORIGIN_IFRAMES_FILTER);
  }
  _originValidation(e) {
    const t = e._key();
    return this.originValidationPromises[t] || (this.originValidationPromises[t] = _a(e)), this.originValidationPromises[t];
  }
  get _shouldInitProactively() {
    return ur() || ir() || Ft();
  }
}
const $a = Ba;
var Sn = "@firebase/auth", Pn = "1.13.11";
class Ha {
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
    u(
      this.auth._initializationPromise,
      "dependent-sdk-initialized-before-auth"
      /* AuthErrorCode.DEPENDENT_SDK_INIT_BEFORE_AUTH */
    );
  }
  updateProactiveRefresh() {
    this.internalListeners.size > 0 ? this.auth._startProactiveRefresh() : this.auth._stopProactiveRefresh();
  }
}
function Wa(n) {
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
function ja(n) {
  Ae(new me(
    "auth",
    (e, { options: t }) => {
      const r = e.getProvider("app").getImmediate(), i = e.getProvider("heartbeat"), s = e.getProvider("app-check-internal"), { apiKey: o, authDomain: a } = r.options;
      u(o && !o.includes(":"), "invalid-api-key", { appName: r.name });
      const c = {
        apiKey: o,
        authDomain: a,
        clientPlatform: n,
        apiHost: "identitytoolkit.googleapis.com",
        tokenApiHost: "securetoken.googleapis.com",
        apiScheme: "https",
        sdkClientVersion: dr(n)
      }, l = new $s(r, i, s, c);
      return no(l, t), l;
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
  })), Ae(new me(
    "auth-internal",
    (e) => {
      const t = V(e.getProvider(
        "auth"
        /* _ComponentName.AUTH */
      ).getImmediate());
      return ((r) => new Ha(r))(t);
    },
    "PRIVATE"
    /* ComponentType.PRIVATE */
  ).setInstantiationMode(
    "EXPLICIT"
    /* InstantiationMode.EXPLICIT */
  )), ue(Sn, Pn, Wa(n)), ue(Sn, Pn, "esm2020");
}
function za() {
  return document.getElementsByTagName("head")?.[0] ?? document;
}
function qa(n) {
  return new Promise((e, t) => {
    const r = document.createElement("script");
    try {
      gs(r, n);
    } catch (i) {
      t(i);
      return;
    }
    r.onload = e, r.onerror = (i) => {
      const s = S(
        "internal-error"
        /* AuthErrorCode.INTERNAL_ERROR */
      );
      s.customData = i, t(s);
    }, r.type = "text/javascript", r.charset = "UTF-8", za().appendChild(r);
  });
}
const Ga = 300, Ka = Ln("authIdTokenMaxAge") || Ga;
let Cn = null;
const Ja = (n) => async (e) => {
  const t = e && await e.getIdTokenResult(), r = t && ((/* @__PURE__ */ new Date()).getTime() - Date.parse(t.issuedAtTime)) / 1e3;
  if (r && r > Ka)
    return;
  const i = t?.token;
  Cn !== i && (Cn = i, await fetch(n, {
    method: i ? "POST" : "DELETE",
    headers: i ? {
      Authorization: `Bearer ${i}`
    } : {}
  }));
};
function Ya(n = $n()) {
  const e = Vn(n, "auth");
  if (e.isInitialized())
    return e.getImmediate();
  const t = to(n, {
    popupRedirectResolver: $a,
    persistence: [
      Wo,
      Oo,
      Tr
    ]
  }), r = Ln("authTokenSyncURL");
  if (r && typeof isSecureContext == "boolean" && isSecureContext) {
    const s = new URL(r, location.origin);
    if (location.origin === s.origin) {
      const o = Ja(s.toString());
      ko(t, o, () => o(t.currentUser)), Co(t, (a) => o(a));
    }
  }
  const i = Wr("auth");
  return i && ro(t, `http://${i}`), t;
}
Hs({
  loadJS: qa,
  gapiScript: "https://apis.google.com/js/api.js",
  recaptchaV2Script: "https://www.google.com/recaptcha/api.js",
  recaptchaEnterpriseScript: "https://www.google.com/recaptcha/enterprise.js?render="
});
ja(
  "Browser"
  /* ClientPlatform.BROWSER */
);
const Rt = "https://nrtvvddlnreqskzqksss.supabase.co", Xa = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ydHZ2ZGRsbnJlcXNrenFrc3NzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2NDU5MzUsImV4cCI6MjExMTIyMTkzNX0.Z6MFpPUTTnoL_hRrHXL6rnyZqogyrz7YNLPTiwof9tA", be = {
  apiKey: "AIzaSyAAG67uPgEQLuqr0P2r5WQ9sgbQif7daLU",
  authDomain: "primegram-86331.firebaseapp.com",
  projectId: "primegram-86331",
  appId: "1:897353327893:web:51ba7c56cd8220c8e2f51c"
}, Ze = !!(be.apiKey && be.authDomain && be.projectId && be.appId);
class ee extends Error {
  constructor() {
    super(...arguments), this.billing = !1;
  }
}
const Dr = {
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
}, He = (n) => {
  if (n instanceof ee) return n;
  const e = n?.code || "", t = e === "auth/billing-not-enabled" || /billing[-_ ]not[-_ ]enabled/i.test(String(n?.message)), r = Dr[t ? "auth/billing-not-enabled" : e] || n?.message || "Something went wrong. Try again.", i = new ee(e && !r.includes(e) ? `${r} (${e})` : r);
  return i.billing = t, i;
};
let It = null;
const jt = () => {
  if (!Ze) throw new ee("Verification isn't switched on yet.");
  return It || (It = Ya(rs().length ? $n() : Bn(be))), It;
}, We = () => {
  try {
    const n = JSON.parse(localStorage.getItem("aurora-chat-auth") || "null");
    return n?.access_token ? n : null;
  } catch {
    return null;
  }
}, Qa = () => !!We();
async function Me(n, e = {}) {
  const t = We();
  if (!t) throw new ee("Please sign in first.");
  return fetch(`${Rt}${n}`, { ...e, headers: { apikey: Xa, Authorization: `Bearer ${t.access_token}`, "Content-Type": "application/json", ...e.headers || {} } });
}
async function Za() {
  const n = We();
  if (!n) return { email: !1, phone: !1 };
  try {
    const e = JSON.parse(atob(n.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub, t = await Me(`/rest/v1/profiles?select=email_verified,phone_verified&user_id=eq.${e}`), [r] = await t.json();
    return { email: !!r?.email_verified, phone: !!r?.phone_verified };
  } catch {
    return { email: !1, phone: !1 };
  }
}
async function zt(n) {
  const e = await n.getIdToken(!0), t = await Me("/functions/v1/firebase-verify-sync", { method: "POST", body: JSON.stringify({ idToken: e }) }), r = await t.json().catch(() => ({}));
  if (!t.ok) throw new ee(r.error || "Could not save your verification.");
  return r;
}
async function ec(n, e) {
  const t = jt();
  try {
    let r;
    try {
      r = (await To(t, n, e)).user;
    } catch (i) {
      if (i.code !== "auth/email-already-in-use") throw i;
      r = (await So(t, n, e)).user;
    }
    return r.emailVerified ? (await zt(r), !0) : (await Po(r), !1);
  } catch (r) {
    throw He(r);
  }
}
async function tc() {
  const n = jt().currentUser;
  if (!n) throw new ee("Send the verification link first.");
  try {
    return await n.reload(), n.emailVerified ? (await zt(n), !0) : !1;
  } catch (e) {
    throw He(e);
  }
}
const nc = (n, e) => {
  const t = e.replace(/[^\d+]/g, "");
  return t.startsWith("+") ? t : `${n}${t.replace(/^0+/, "")}`;
};
let ke = null, et = null;
const At = () => {
  try {
    ke?.clear();
  } catch {
  }
  ke = null;
};
async function rc(n, e) {
  if (!/^\+[1-9]\d{7,14}$/.test(n)) throw new ee(Dr["auth/invalid-phone-number"]);
  const t = jt();
  try {
    At(), ke = new Jo(t, e, { size: "invisible" });
    const r = t.currentUser;
    et = r && !r.phoneNumber ? await Qo(r, n, ke) : await Xo(t, n, ke);
  } catch (r) {
    throw At(), He(r);
  }
}
async function ic(n) {
  if (!et) throw new ee("Send a code first.");
  try {
    const e = await et.confirm(n), t = await zt(e.user);
    return et = null, At(), t.phone || e.user.phoneNumber || "";
  } catch (e) {
    throw He(e);
  }
}
const qt = () => {
  const n = We();
  if (!n) return null;
  try {
    return JSON.parse(atob(n.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub;
  } catch {
    return null;
  }
};
async function sc() {
  const n = qt();
  if (!n) return null;
  const e = await Me(`/rest/v1/profiles?select=display_name,username,avatar_url&user_id=eq.${n}`), [t] = await e.json().catch(() => []);
  return t ? { display_name: t.display_name || "", username: t.username || "", avatar_url: t.avatar_url || null } : null;
}
const oc = (n, e = 512) => new Promise((t, r) => {
  const i = new Image(), s = URL.createObjectURL(n);
  i.onload = () => {
    const o = Math.min(1, e / Math.max(i.width, i.height)), a = document.createElement("canvas");
    a.width = Math.round(i.width * o), a.height = Math.round(i.height * o), a.getContext("2d").drawImage(i, 0, 0, a.width, a.height), URL.revokeObjectURL(s), a.toBlob((c) => c ? t(c) : r(new Error("Couldn't read that photo.")), "image/jpeg", 0.85);
  }, i.onerror = () => {
    URL.revokeObjectURL(s), r(new Error("That file isn't a photo."));
  }, i.src = s;
});
async function ac(n) {
  const e = qt(), t = We();
  if (!e || !t) throw new Error("Please sign in first.");
  const r = await oc(n), i = `${e}/${Date.now()}.jpg`;
  if (!(await fetch(`${Rt}/storage/v1/object/ac-avatars/${i}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${t.access_token}`, "Content-Type": "image/jpeg", "x-upsert": "false" },
    body: r
  })).ok) throw new Error("Couldn't upload your photo. Try a smaller one.");
  return `${Rt}/storage/v1/object/public/ac-avatars/${i}`;
}
async function kn(n) {
  const e = qt();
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
  const r = await Me(`/rest/v1/profiles?user_id=eq.${e}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(t) });
  if (!r.ok) {
    const i = await r.json().catch(() => ({}));
    throw new Error(i.code === "23505" ? "That username is taken. Try another." : "Couldn't save. Try again.");
  }
  await Me("/rest/v1/rpc/ac_ensure_profile", { method: "POST", body: "{}" });
}
const cc = [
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
], lc = `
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
.acpv .av{position:relative;display:grid;place-items:center;width:84px;height:84px;margin:0 auto;border-radius:50%;overflow:hidden;background:rgba(255,255,255,.1);font-size:30px;font-weight:700;cursor:pointer}.acpv .av img{width:100%;height:100%;object-fit:cover}.acpv .av em{position:absolute;bottom:0;left:0;right:0;background:rgba(0,0,0,.55);font:600 10px system-ui;text-align:center;padding:3px 0}.acpv .otp{display:flex;gap:6px;margin-top:8px}.acpv .otp input{text-align:center;font-size:18px;font-weight:700;padding:10px 0;min-width:0}
`, d = (n, e = {}, ...t) => {
  const r = document.createElement(n), { class: i, ...s } = e;
  return i && (r.className = i), Object.assign(r, s), t.forEach((o) => r.append(o)), r;
};
function uc(n) {
  if (n.dataset.acpv) return;
  n.dataset.acpv = "1", document.getElementById("acpv-css") || document.head.append(d("style", { id: "acpv-css", textContent: lc }));
  const e = d("div", { class: "acpv" });
  n.append(e);
  let t = !1, r = !1, i = !1, s = !1, o = "", a = "", c = !1, l = "", h = "", p = "+254", f = "";
  const g = Array(6).fill(""), _ = [], D = async (y, L) => {
    o = y, a = "", B();
    try {
      await L();
    } catch (T) {
      const E = He(T);
      E.billing ? c = !0 : a = E.message;
    }
    o = "", B();
  };
  let re = null, C = !1, G = "", je = "", ze = "";
  const Lr = () => {
    const y = d("div", { class: "step" }, d("b", {}, "👤 Your profile"));
    if (!re) return y;
    const L = re.avatar_url ? d("img", { src: re.avatar_url, alt: "" }) : d("span", { textContent: (re.display_name || "?").slice(0, 1).toUpperCase() }), T = d("label", { class: "av" }, L, d("em", { textContent: "Change photo" })), E = d("input", { type: "file", accept: "image/*" });
    E.style.display = "none", E.onchange = async () => {
      const I = E.files?.[0];
      if (I) {
        C = !0, G = "Uploading photo…", B();
        try {
          const M = await ac(I);
          await kn({ avatar_url: M }), location.reload();
        } catch (M) {
          G = M.message, C = !1, B();
        }
      }
    }, T.append(E);
    const $ = d("input", { placeholder: "Your name", value: je, maxLength: 50 });
    $.oninput = () => je = $.value;
    const k = d("input", { placeholder: "username", value: ze, maxLength: 20, autocapitalize: "none" });
    k.oninput = () => ze = k.value;
    const ie = d("button", { textContent: C ? "Saving…" : "Save profile", disabled: C });
    return ie.onclick = async () => {
      C = !0, G = "", B();
      try {
        await kn({ display_name: je, username: ze }), location.reload();
      } catch (I) {
        G = I.message, C = !1, B();
      }
    }, y.append(d("div", { class: "row" }, T), d("div", { class: "row" }, $), d("div", { class: "row" }, d("span", { class: "mute", textContent: "@" }), k), d("div", { class: "row" }, ie)), G && y.append(d("p", { class: C ? "mute" : "err", textContent: G })), y.append(d("p", { class: "mute", textContent: "Changes also update your Primegram profile." })), y;
  }, B = () => {
    if (e.replaceChildren(), e.append(d("h3", {}, "🛡️ Account security", t && r ? d("span", { class: "ok", textContent: "· Fully verified" }) : "")), !Qa()) {
      e.append(d("p", { class: "mute", textContent: "Sign in to verify your email and phone." }));
      return;
    }
    e.append(Lr()), Ze || e.append(d("p", { class: "note", textContent: "Verification isn't switched on yet." })), c && e.append(d("p", { class: "note", textContent: "Live SMS codes need Firebase's Blaze plan, which isn't on for this project. Email still works, and a Firebase test number can complete phone verification." })), a && e.append(d("p", { class: "err", textContent: a }));
    const y = d("div", { class: "step" }, d("b", {}, "✉️ Step 1 · Email verified ", t ? d("span", { class: "ok", textContent: "✓" }) : ""));
    if (t) y.append(d("span", { class: "mute", textContent: "Your email is verified." }));
    else {
      const T = d("input", { type: "email", placeholder: "you@example.com", value: l, autocomplete: "email" });
      T.oninput = () => l = T.value;
      const E = d("input", { type: "password", placeholder: "Choose a password for this check (6+ characters)", value: h, autocomplete: "new-password" });
      E.oninput = () => h = E.value;
      const $ = d("button", { textContent: o === "link" ? "Sending…" : "Send verification link", disabled: !Ze || !!o });
      if ($.onclick = () => D("link", async () => {
        await ec(l.trim(), h) ? t = !0 : i = !0;
      }), y.append(d("div", { class: "row" }, T), d("div", { class: "row" }, E), d("div", { class: "row" }, $)), i) {
        const k = d("button", { textContent: o === "chk" ? "Checking…" : "I've clicked the link — check status", disabled: !!o });
        k.onclick = () => D("chk", async () => {
          await tc() ? t = !0 : a = "Not verified yet. Open the link in your email, then tap again.";
        }), y.append(d("div", { class: "row" }, k));
      }
    }
    e.append(y);
    const L = d("div", { class: "step" }, d("b", {}, "📱 Step 2 · Phone verified ", r ? d("span", { class: "ok", textContent: "✓" }) : ""));
    if (r) L.append(d("span", { class: "mute", textContent: "Your phone number is verified and kept private." }));
    else {
      const T = d("select", { ariaLabel: "Country code" });
      cc.forEach(([k, ie]) => T.append(d("option", { value: k, textContent: ie, selected: k === p }))), T.onchange = () => p = T.value;
      const E = d("input", { type: "tel", placeholder: "712 345 678", value: f, autocomplete: "tel-national" });
      E.oninput = () => f = E.value;
      const $ = d("button", { textContent: o === "otp" ? "Sending…" : s ? "Resend 6-digit code" : "Send 6-digit code", disabled: !Ze || !!o });
      if ($.onclick = () => D("otp", async () => {
        await rc(nc(p, f), "acpv-recaptcha"), s = !0, g.fill(""), setTimeout(() => _[0]?.focus(), 50);
      }), L.append(d("div", { class: "row" }, T, E), d("div", { class: "row" }, $)), s) {
        const k = d("div", { class: "otp" });
        _.length = 0;
        const ie = (I) => D("confirm", async () => {
          await ic(I), r = !0;
        });
        for (let I = 0; I < 6; I++) {
          const M = d("input", { inputMode: "numeric", maxLength: 6, value: g[I], autocomplete: I === 0 ? "one-time-code" : "off" });
          M.oninput = () => {
            const U = M.value.replace(/\D/g, "");
            if (U.length > 1) {
              U.slice(0, 6).split("").forEach((Gt, ut) => {
                g[ut] = Gt, _[ut] && (_[ut].value = Gt);
              }), _[Math.min(U.length, 5)]?.focus(), U.length >= 6 && ie(U.slice(0, 6));
              return;
            }
            g[I] = U, M.value = U, U && I < 5 && _[I + 1].focus(), g.every(Boolean) && ie(g.join(""));
          }, M.onkeydown = (U) => {
            U.key === "Backspace" && !g[I] && I > 0 && _[I - 1].focus();
          }, _.push(M), k.append(M);
        }
        L.append(k), o === "confirm" && L.append(d("p", { class: "mute", textContent: "Checking code…" }));
      }
    }
    L.append(d("div", { id: "acpv-recaptcha" })), e.append(L);
  };
  B(), sc().then((y) => {
    re = y, y && (je = y.display_name, ze = y.username), C || B();
  }), Za().then((y) => {
    t = y.email, r = y.phone, o || B();
  });
}
export {
  uc as mount
};
