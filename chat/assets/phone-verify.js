const Pr = () => {
};
const wn = function(n) {
  const e = [];
  let t = 0;
  for (let r = 0; r < n.length; r++) {
    let i = n.charCodeAt(r);
    i < 128 ? e[t++] = i : i < 2048 ? (e[t++] = i >> 6 | 192, e[t++] = i & 63 | 128) : (i & 64512) === 55296 && r + 1 < n.length && (n.charCodeAt(r + 1) & 64512) === 56320 ? (i = 65536 + ((i & 1023) << 10) + (n.charCodeAt(++r) & 1023), e[t++] = i >> 18 | 240, e[t++] = i >> 12 & 63 | 128, e[t++] = i >> 6 & 63 | 128, e[t++] = i & 63 | 128) : (e[t++] = i >> 12 | 224, e[t++] = i >> 6 & 63 | 128, e[t++] = i & 63 | 128);
  }
  return e;
}, Cr = function(n) {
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
}, En = {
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
      const s = n[i], o = i + 1 < n.length, a = o ? n[i + 1] : 0, c = i + 2 < n.length, l = c ? n[i + 2] : 0, h = s >> 2, f = (s & 3) << 4 | a >> 4;
      let d = (a & 15) << 2 | l >> 6, g = l & 63;
      c || (g = 64, o || (d = 64)), r.push(t[h], t[f], t[d], t[g]);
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
    return this.HAS_NATIVE_SUPPORT && !e ? btoa(n) : this.encodeByteArray(wn(n), e);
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
    return this.HAS_NATIVE_SUPPORT && !e ? atob(n) : Cr(this.decodeStringToByteArray(n, e));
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
      const f = i < n.length ? t[n.charAt(i)] : 64;
      if (++i, s == null || a == null || l == null || f == null)
        throw new kr();
      const d = s << 2 | a >> 4;
      if (r.push(d), l !== 64) {
        const g = a << 4 & 240 | l >> 2;
        if (r.push(g), f !== 64) {
          const _ = l << 6 & 192 | f;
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
class kr extends Error {
  constructor() {
    super(...arguments), this.name = "DecodeBase64StringError";
  }
}
const Rr = function(n) {
  const e = wn(n);
  return En.encodeByteArray(e, !0);
}, bn = function(n) {
  return Rr(n).replace(/\./g, "");
}, Tn = function(n) {
  try {
    return En.decodeString(n, !0);
  } catch (e) {
    console.error("base64Decode failed: ", e);
  }
  return null;
};
function Ar() {
  if (typeof self < "u")
    return self;
  if (typeof window < "u")
    return window;
  if (typeof global < "u")
    return global;
  throw new Error("Unable to locate global object.");
}
const Or = () => Ar().__FIREBASE_DEFAULTS__, Nr = () => {
  if (typeof process > "u" || typeof process.env > "u")
    return;
  const n = process.env.__FIREBASE_DEFAULTS__;
  if (n)
    return JSON.parse(n);
}, Dr = () => {
  if (typeof document > "u")
    return;
  let n;
  try {
    n = document.cookie.match(/__FIREBASE_DEFAULTS__=([^;]+)/);
  } catch {
    return;
  }
  const e = n && Tn(n[1]);
  return e && JSON.parse(e);
}, Tt = () => {
  try {
    return Pr() || Or() || Nr() || Dr();
  } catch (n) {
    console.info(`Unable to get __FIREBASE_DEFAULTS__ due to: ${n}`);
    return;
  }
}, Lr = (n) => Tt()?.emulatorHosts?.[n], vn = () => Tt()?.config, Sn = (n) => Tt()?.[`_${n}`];
class Pn {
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
function I() {
  return typeof navigator < "u" && typeof navigator.userAgent == "string" ? navigator.userAgent : "";
}
function Mr() {
  return typeof window < "u" && // @ts-ignore Setting up an broadly applicable index signature for Window
  // just to deal with this case would probably be a bad idea.
  !!(window.cordova || window.phonegap || window.PhoneGap) && /ios|iphone|ipod|ipad|android|blackberry|iemobile/i.test(I());
}
function Ur() {
  return typeof navigator < "u" && navigator.userAgent === "Cloudflare-Workers";
}
function xr() {
  const n = typeof chrome == "object" ? chrome.runtime : typeof browser == "object" ? browser.runtime : void 0;
  return typeof n == "object" && n.id !== void 0;
}
function Fr() {
  return typeof navigator == "object" && navigator.product === "ReactNative";
}
function Vr() {
  const n = I();
  return n.indexOf("MSIE ") >= 0 || n.indexOf("Trident/") >= 0;
}
function Br() {
  try {
    return typeof indexedDB == "object";
  } catch {
    return !1;
  }
}
function Hr() {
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
const $r = "FirebaseError";
class Y extends Error {
  constructor(e, t, r) {
    super(t), this.code = e, this.customData = r, this.name = $r, Object.setPrototypeOf(this, Y.prototype), Error.captureStackTrace && Error.captureStackTrace(this, Oe.prototype.create);
  }
}
class Oe {
  constructor(e, t, r) {
    this.service = e, this.serviceName = t, this.errors = r;
  }
  create(e, ...t) {
    const r = t[0] || {}, i = `${this.service}/${e}`, s = this.errors[e], o = s ? Wr(s, r) : "Error", a = `${this.serviceName}: ${o} (${i}).`;
    return new Y(i, a, r);
  }
}
function Wr(n, e) {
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
function jr(n) {
  for (const e in n)
    if (Object.prototype.hasOwnProperty.call(n, e))
      return !1;
  return !0;
}
function le(n, e) {
  if (n === e)
    return !0;
  const t = Object.keys(n), r = Object.keys(e);
  for (const i of t) {
    if (!r.includes(i))
      return !1;
    const s = n[i], o = e[i];
    if (Bt(s) && Bt(o)) {
      if (!le(s, o))
        return !1;
    } else if (s !== o)
      return !1;
  }
  for (const i of r)
    if (!t.includes(i))
      return !1;
  return !0;
}
function Bt(n) {
  return n !== null && typeof n == "object";
}
function he(n) {
  const e = [];
  for (const [t, r] of Object.entries(n))
    Array.isArray(r) ? r.forEach((i) => {
      e.push(encodeURIComponent(t) + "=" + encodeURIComponent(i));
    }) : e.push(encodeURIComponent(t) + "=" + encodeURIComponent(r));
  return e.length ? "&" + e.join("&") : "";
}
function me(n) {
  const e = {};
  return n.replace(/^\?/, "").split("&").forEach((r) => {
    if (r) {
      const [i, s] = r.split("=");
      e[decodeURIComponent(i)] = decodeURIComponent(s);
    }
  }), e;
}
function ge(n) {
  const e = n.indexOf("?");
  if (!e)
    return "";
  const t = n.indexOf("#", e);
  return n.substring(e, t > 0 ? t : void 0);
}
function zr(n, e) {
  const t = new qr(n, e);
  return t.subscribe.bind(t);
}
class qr {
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
    Gr(e, [
      "next",
      "error",
      "complete"
    ]) ? i = e : i = {
      next: e,
      error: t,
      complete: r
    }, i.next === void 0 && (i.next = it), i.error === void 0 && (i.error = it), i.complete === void 0 && (i.complete = it);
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
function Gr(n, e) {
  if (typeof n != "object" || n === null)
    return !1;
  for (const t of e)
    if (t in n && typeof n[t] == "function")
      return !0;
  return !1;
}
function it() {
}
function P(n) {
  return n && n._delegate ? n._delegate : n;
}
function vt(n) {
  try {
    return (n.startsWith("http://") || n.startsWith("https://") ? new URL(n).hostname : n).endsWith(".cloudworkstations.dev");
  } catch {
    return !1;
  }
}
async function Kr(n) {
  return (await fetch(n, {
    credentials: "include"
  })).ok;
}
class ue {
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
const Q = "[DEFAULT]";
class Jr {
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
      const r = new Pn();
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
      if (Xr(e))
        try {
          this.getOrInitializeService({ instanceIdentifier: Q });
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
  clearInstance(e = Q) {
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
  isInitialized(e = Q) {
    return this.instances.has(e);
  }
  getOptions(e = Q) {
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
      instanceIdentifier: Yr(e),
      options: t
    }), this.instances.set(e, r), this.instancesOptions.set(e, t), this.invokeOnInitCallbacks(r, e), this.component.onInstanceCreated))
      try {
        this.component.onInstanceCreated(this.container, e, r);
      } catch {
      }
    return r || null;
  }
  normalizeInstanceIdentifier(e = Q) {
    return this.component ? this.component.multipleInstances ? e : Q : e;
  }
  shouldAutoInitialize() {
    return !!this.component && this.component.instantiationMode !== "EXPLICIT";
  }
}
function Yr(n) {
  return n === Q ? void 0 : n;
}
function Xr(n) {
  return n.instantiationMode === "EAGER";
}
class Qr {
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
    const t = new Jr(e, this);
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
const Zr = {
  debug: m.DEBUG,
  verbose: m.VERBOSE,
  info: m.INFO,
  warn: m.WARN,
  error: m.ERROR,
  silent: m.SILENT
}, ei = m.INFO, ti = {
  [m.DEBUG]: "log",
  [m.VERBOSE]: "log",
  [m.INFO]: "info",
  [m.WARN]: "warn",
  [m.ERROR]: "error"
}, ni = (n, e, ...t) => {
  if (e < n.logLevel)
    return;
  const r = (/* @__PURE__ */ new Date()).toISOString(), i = ti[e];
  if (i)
    console[i](`[${r}]  ${n.name}:`, ...t);
  else
    throw new Error(`Attempted to log a message with an invalid logType (value: ${e})`);
};
class Cn {
  /**
   * Gives you an instance of a Logger to capture messages according to
   * Firebase's logging scheme.
   *
   * @param name The name that the logs will be associated with
   */
  constructor(e) {
    this.name = e, this._logLevel = ei, this._logHandler = ni, this._userLogHandler = null;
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
    this._logLevel = typeof e == "string" ? Zr[e] : e;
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
const ri = (n, e) => e.some((t) => n instanceof t);
let Ht, $t;
function ii() {
  return Ht || (Ht = [
    IDBDatabase,
    IDBObjectStore,
    IDBIndex,
    IDBCursor,
    IDBTransaction
  ]);
}
function si() {
  return $t || ($t = [
    IDBCursor.prototype.advance,
    IDBCursor.prototype.continue,
    IDBCursor.prototype.continuePrimaryKey
  ]);
}
const kn = /* @__PURE__ */ new WeakMap(), pt = /* @__PURE__ */ new WeakMap(), Rn = /* @__PURE__ */ new WeakMap(), st = /* @__PURE__ */ new WeakMap(), St = /* @__PURE__ */ new WeakMap();
function oi(n) {
  const e = new Promise((t, r) => {
    const i = () => {
      n.removeEventListener("success", s), n.removeEventListener("error", o);
    }, s = () => {
      t(K(n.result)), i();
    }, o = () => {
      r(n.error), i();
    };
    n.addEventListener("success", s), n.addEventListener("error", o);
  });
  return e.then((t) => {
    t instanceof IDBCursor && kn.set(t, n);
  }).catch(() => {
  }), St.set(e, n), e;
}
function ai(n) {
  if (pt.has(n))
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
  pt.set(n, e);
}
let mt = {
  get(n, e, t) {
    if (n instanceof IDBTransaction) {
      if (e === "done")
        return pt.get(n);
      if (e === "objectStoreNames")
        return n.objectStoreNames || Rn.get(n);
      if (e === "store")
        return t.objectStoreNames[1] ? void 0 : t.objectStore(t.objectStoreNames[0]);
    }
    return K(n[e]);
  },
  set(n, e, t) {
    return n[e] = t, !0;
  },
  has(n, e) {
    return n instanceof IDBTransaction && (e === "done" || e === "store") ? !0 : e in n;
  }
};
function ci(n) {
  mt = n(mt);
}
function li(n) {
  return n === IDBDatabase.prototype.transaction && !("objectStoreNames" in IDBTransaction.prototype) ? function(e, ...t) {
    const r = n.call(ot(this), e, ...t);
    return Rn.set(r, e.sort ? e.sort() : [e]), K(r);
  } : si().includes(n) ? function(...e) {
    return n.apply(ot(this), e), K(kn.get(this));
  } : function(...e) {
    return K(n.apply(ot(this), e));
  };
}
function ui(n) {
  return typeof n == "function" ? li(n) : (n instanceof IDBTransaction && ai(n), ri(n, ii()) ? new Proxy(n, mt) : n);
}
function K(n) {
  if (n instanceof IDBRequest)
    return oi(n);
  if (st.has(n))
    return st.get(n);
  const e = ui(n);
  return e !== n && (st.set(n, e), St.set(e, n)), e;
}
const ot = (n) => St.get(n);
function hi(n, e, { blocked: t, upgrade: r, blocking: i, terminated: s } = {}) {
  const o = indexedDB.open(n, e), a = K(o);
  return r && o.addEventListener("upgradeneeded", (c) => {
    r(K(o.result), c.oldVersion, c.newVersion, K(o.transaction), c);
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
const di = ["get", "getKey", "getAll", "getAllKeys", "count"], fi = ["put", "add", "delete", "clear"], at = /* @__PURE__ */ new Map();
function Wt(n, e) {
  if (!(n instanceof IDBDatabase && !(e in n) && typeof e == "string"))
    return;
  if (at.get(e))
    return at.get(e);
  const t = e.replace(/FromIndex$/, ""), r = e !== t, i = fi.includes(t);
  if (
    // Bail if the target doesn't exist on the target. Eg, getAll isn't in Edge.
    !(t in (r ? IDBIndex : IDBObjectStore).prototype) || !(i || di.includes(t))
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
  return at.set(e, s), s;
}
ci((n) => ({
  ...n,
  get: (e, t, r) => Wt(e, t) || n.get(e, t, r),
  has: (e, t) => !!Wt(e, t) || n.has(e, t)
}));
class pi {
  constructor(e) {
    this.container = e;
  }
  // In initial implementation, this will be called by installations on
  // auth token refresh, and installations will send this string.
  getPlatformInfoString() {
    return this.container.getProviders().map((t) => {
      if (mi(t)) {
        const r = t.getImmediate();
        return `${r.library}/${r.version}`;
      } else
        return null;
    }).filter((t) => t).join(" ");
  }
}
function mi(n) {
  return n.getComponent()?.type === "VERSION";
}
const gt = "@firebase/app", jt = "0.16.7";
const M = new Cn("@firebase/app"), gi = "@firebase/app-compat", _i = "@firebase/analytics-compat", yi = "@firebase/analytics", Ii = "@firebase/app-check-compat", wi = "@firebase/app-check", Ei = "@firebase/auth", bi = "@firebase/auth-compat", Ti = "@firebase/crashlytics", vi = "@firebase/database", Si = "@firebase/data-connect", Pi = "@firebase/database-compat", Ci = "@firebase/functions", ki = "@firebase/functions-compat", Ri = "@firebase/installations", Ai = "@firebase/installations-compat", Oi = "@firebase/messaging", Ni = "@firebase/messaging-compat", Di = "@firebase/performance", Li = "@firebase/performance-compat", Mi = "@firebase/remote-config", Ui = "@firebase/remote-config-compat", xi = "@firebase/storage", Fi = "@firebase/storage-compat", Vi = "@firebase/firestore", Bi = "@firebase/ai", Hi = "@firebase/firestore-compat", $i = "firebase", Wi = "13.4.0";
const _t = "[DEFAULT]", ji = {
  [gt]: "fire-core",
  [gi]: "fire-core-compat",
  [yi]: "fire-analytics",
  [_i]: "fire-analytics-compat",
  [wi]: "fire-app-check",
  [Ii]: "fire-app-check-compat",
  [Ei]: "fire-auth",
  [bi]: "fire-auth-compat",
  [Ti]: "fire-cls",
  [vi]: "fire-rtdb",
  [Si]: "fire-data-connect",
  [Pi]: "fire-rtdb-compat",
  [Ci]: "fire-fn",
  [ki]: "fire-fn-compat",
  [Ri]: "fire-iid",
  [Ai]: "fire-iid-compat",
  [Oi]: "fire-fcm",
  [Ni]: "fire-fcm-compat",
  [Di]: "fire-perf",
  [Li]: "fire-perf-compat",
  [Mi]: "fire-rc",
  [Ui]: "fire-rc-compat",
  [xi]: "fire-gcs",
  [Fi]: "fire-gcs-compat",
  [Vi]: "fire-fst",
  [Hi]: "fire-fst-compat",
  [Bi]: "fire-vertex",
  "fire-js": "fire-js",
  // Platform identifier for JS SDK.
  [$i]: "fire-js-all"
};
const Se = /* @__PURE__ */ new Map(), zi = /* @__PURE__ */ new Map(), yt = /* @__PURE__ */ new Map();
function zt(n, e) {
  try {
    n.container.addComponent(e);
  } catch (t) {
    M.debug(`Component ${e.name} failed to register with FirebaseApp ${n.name}`, t);
  }
}
function Pe(n) {
  const e = n.name;
  if (yt.has(e))
    return M.debug(`There were multiple attempts to register component ${e}.`), !1;
  yt.set(e, n);
  for (const t of Se.values())
    zt(t, n);
  for (const t of zi.values())
    zt(t, n);
  return !0;
}
function An(n, e) {
  const t = n.container.getProvider("heartbeat").getImmediate({ optional: !0 });
  return t && t.triggerHeartbeat(), n.container.getProvider(e);
}
function S(n) {
  return n == null ? !1 : n.settings !== void 0;
}
const qi = {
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
}, F = new Oe("app", "Firebase", qi);
class Gi {
  constructor(e, t, r) {
    this._isDeleted = !1, this._options = { ...e }, this._config = { ...t }, this._name = t.name, this._automaticDataCollectionEnabled = t.automaticDataCollectionEnabled, this._container = r, this.container.addComponent(new ue(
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
      throw F.create("app-deleted", { appName: this._name });
  }
}
const Ne = Wi;
function On(n, e = {}) {
  let t = n;
  typeof e != "object" && (e = { name: e });
  const r = {
    name: _t,
    automaticDataCollectionEnabled: !0,
    ...e
  }, i = r.name;
  if (typeof i != "string" || !i)
    throw F.create("bad-app-name", {
      appName: String(i)
    });
  if (t || (t = vn()), !t)
    throw F.create(
      "no-options"
      /* AppError.NO_OPTIONS */
    );
  const s = Se.get(i);
  if (s)
    if (le(t, s.options)) {
      if (le(r, s.config))
        return s;
      throw F.create("duplicate-app", {
        appName: i,
        mismatchedParam: "config",
        oldValue: JSON.stringify(s.config),
        newValue: JSON.stringify(r)
      });
    } else throw F.create("duplicate-app", {
      appName: i,
      mismatchedParam: "options",
      oldValue: JSON.stringify(s.options),
      newValue: JSON.stringify(t)
    });
  const o = new Qr(i);
  for (const c of yt.values())
    o.addComponent(c);
  const a = new Gi(t, r, o);
  return Se.set(i, a), a;
}
function Nn(n = _t) {
  const e = Se.get(n);
  if (!e && n === _t && vn())
    return On();
  if (!e)
    throw F.create("no-app", { appName: n });
  return e;
}
function Ki() {
  return Array.from(Se.values());
}
function se(n, e, t) {
  let r = ji[n] ?? n;
  t && (r += `-${t}`);
  const i = r.match(/\s|\//), s = e.match(/\s|\//);
  if (i || s) {
    const o = [
      `Unable to register library "${r}" with version "${e}":`
    ];
    i && o.push(`library name "${r}" contains illegal characters (whitespace or "/")`), i && s && o.push("and"), s && o.push(`version name "${e}" contains illegal characters (whitespace or "/")`), M.warn(o.join(" "));
    return;
  }
  Pe(new ue(
    `${r}-version`,
    () => ({ library: r, version: e }),
    "VERSION"
    /* ComponentType.VERSION */
  ));
}
const Ji = "firebase-heartbeat-database", Yi = 1, Ce = "firebase-heartbeat-store";
let ct = null;
function Dn() {
  return ct || (ct = hi(Ji, Yi, {
    upgrade: (n, e) => {
      switch (e) {
        case 0:
          try {
            n.createObjectStore(Ce);
          } catch (t) {
            console.warn(t);
          }
      }
    }
  }).catch((n) => {
    throw F.create("idb-open", {
      originalErrorMessage: n.message
    });
  })), ct;
}
async function Xi(n) {
  try {
    const t = (await Dn()).transaction(Ce), r = await t.objectStore(Ce).get(Ln(n));
    return await t.done, r;
  } catch (e) {
    if (e instanceof Y)
      M.warn(e.message);
    else {
      const t = F.create("idb-get", {
        originalErrorMessage: e?.message
      });
      M.warn(t.message);
    }
  }
}
async function qt(n, e) {
  try {
    const r = (await Dn()).transaction(Ce, "readwrite");
    await r.objectStore(Ce).put(e, Ln(n)), await r.done;
  } catch (t) {
    if (t instanceof Y)
      M.warn(t.message);
    else {
      const r = F.create("idb-set", {
        originalErrorMessage: t?.message
      });
      M.warn(r.message);
    }
  }
}
function Ln(n) {
  return `${n.name}!${n.options.appId}`;
}
const Qi = 1024, Zi = 30;
class es {
  constructor(e) {
    this.container = e, this._heartbeatsCache = null;
    const t = this.container.getProvider("app").getImmediate();
    this._storage = new ns(t), this._heartbeatsCachePromise = this._storage.read().then((r) => (this._heartbeatsCache = r, r));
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
      const t = this.container.getProvider("platform-logger").getImmediate().getPlatformInfoString(), r = Gt();
      if (this._heartbeatsCache?.heartbeats == null && (this._heartbeatsCache = await this._heartbeatsCachePromise, this._heartbeatsCache?.heartbeats == null) || this._heartbeatsCache.lastSentHeartbeatDate === r || this._heartbeatsCache.heartbeats.some((i) => i.date === r))
        return;
      if (this._heartbeatsCache.heartbeats.push({ date: r, agent: t }), this._heartbeatsCache.heartbeats.length > Zi) {
        const i = rs(this._heartbeatsCache.heartbeats);
        this._heartbeatsCache.heartbeats.splice(i, 1);
      }
      return this._storage.overwrite(this._heartbeatsCache);
    } catch (e) {
      M.warn(e);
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
      const e = Gt(), { heartbeatsToSend: t, unsentEntries: r } = ts(this._heartbeatsCache.heartbeats), i = bn(JSON.stringify({ version: 2, heartbeats: t }));
      return this._heartbeatsCache.lastSentHeartbeatDate = e, r.length > 0 ? (this._heartbeatsCache.heartbeats = r, await this._storage.overwrite(this._heartbeatsCache)) : (this._heartbeatsCache.heartbeats = [], this._storage.overwrite(this._heartbeatsCache)), i;
    } catch (e) {
      return M.warn(e), "";
    }
  }
}
function Gt() {
  return (/* @__PURE__ */ new Date()).toISOString().substring(0, 10);
}
function ts(n, e = Qi) {
  const t = [];
  let r = n.slice();
  for (const i of n) {
    const s = t.find((o) => o.agent === i.agent);
    if (s) {
      if (s.dates.push(i.date), Kt(t) > e) {
        s.dates.pop();
        break;
      }
    } else if (t.push({
      agent: i.agent,
      dates: [i.date]
    }), Kt(t) > e) {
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
class ns {
  constructor(e) {
    this.app = e, this._canUseIndexedDBPromise = this.runIndexedDBEnvironmentCheck();
  }
  async runIndexedDBEnvironmentCheck() {
    return Br() ? Hr().then(() => !0).catch(() => !1) : !1;
  }
  /**
   * Read all heartbeats.
   */
  async read() {
    if (await this._canUseIndexedDBPromise) {
      const t = await Xi(this.app);
      return t?.heartbeats ? t : { heartbeats: [] };
    } else
      return { heartbeats: [] };
  }
  // overwrite the storage with the provided heartbeats
  async overwrite(e) {
    if (await this._canUseIndexedDBPromise) {
      const r = await this.read();
      return qt(this.app, {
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
      return qt(this.app, {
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
function Kt(n) {
  return bn(
    // heartbeatsCache wrapper properties
    JSON.stringify({ version: 2, heartbeats: n })
  ).length;
}
function rs(n) {
  if (n.length === 0)
    return -1;
  let e = 0, t = n[0].date;
  for (let r = 1; r < n.length; r++)
    n[r].date < t && (t = n[r].date, e = r);
  return e;
}
function is(n) {
  Pe(new ue(
    "platform-logger",
    (e) => new pi(e),
    "PRIVATE"
    /* ComponentType.PRIVATE */
  )), Pe(new ue(
    "heartbeat",
    (e) => new es(e),
    "PRIVATE"
    /* ComponentType.PRIVATE */
  )), se(gt, jt, n), se(gt, jt, "esm2020"), se("fire-js", "");
}
const It = "firebase-js-sdk-policy", ss = [
  "https://www.googletagmanager.com/gtag/js",
  "https://apis.google.com/js/api.js",
  "https://www.google.com/recaptcha/api.js",
  "https://www.google.com/recaptcha/enterprise.js"
];
let Ve, Mn = !1;
function Un(n) {
  if (!ss.some((t) => n.startsWith(t) && // Only allow a query string after the allowed URL, so that e.g.
  // "https://apis.google.com/js/api.js.evil.com" is rejected.
  (n.length === t.length || n.charAt(t.length) === "?")))
    throw new TypeError(`Firebase: Refusing to load untrusted script URL: ${n}`);
  return n;
}
function os() {
  if (Ve === void 0) {
    Ve = null;
    const n = typeof window < "u" ? window.trustedTypes : void 0;
    if (n?.createPolicy)
      try {
        Ve = n.createPolicy(It, { createScriptURL: Un });
      } catch {
        Mn = !0;
      }
  }
  return Ve;
}
function as(n, e) {
  Un(e);
  const t = os();
  if (t) {
    n.src = t.createScriptURL(e);
    return;
  }
  try {
    n.src = e;
  } catch (r) {
    throw Mn && M.error(`Unable to load ${e} because this page requires Trusted Types for scripts but does not allow the "${It}" Trusted Types policy. To fix this, add "${It}" to the trusted-types directive of the page's Content-Security-Policy.`), r;
  }
}
is("");
var cs = "firebase", ls = "13.4.0";
se(cs, ls, "app");
function xn() {
  return {
    "dependent-sdk-initialized-before-auth": "Another Firebase SDK was initialized and is trying to use Auth before Auth is initialized. Please be sure to call `initializeAuth` or `getAuth` before starting any other Firebase SDK."
  };
}
const us = xn, Fn = new Oe("auth", "Firebase", xn());
const Ke = new Cn("@firebase/auth");
function He(n, ...e) {
  Ke.logLevel <= m.WARN && Ke.warn(`Auth (${Ne}): ${n}`, ...e);
}
function $e(n, ...e) {
  Ke.logLevel <= m.ERROR && Ke.error(`Auth (${Ne}): ${n}`, ...e);
}
function k(n, ...e) {
  throw Ct(n, ...e);
}
function b(n, ...e) {
  return Ct(n, ...e);
}
function Pt(n, e, t) {
  const r = {
    ...us(),
    [e]: t
  };
  return new Oe("auth", "Firebase", r).create(e, {
    appName: n.name
  });
}
function L(n) {
  return Pt(n, "operation-not-supported-in-this-environment", "Operations that alter the current user are not supported in conjunction with FirebaseServerApp");
}
function Ct(n, ...e) {
  if (typeof n != "string") {
    const t = e[0], r = [...e.slice(1)];
    return r[0] && (r[0].appName = n.name), n._errorFactory.create(t, ...r);
  }
  return Fn.create(n, ...e);
}
function u(n, e, ...t) {
  if (!n)
    throw Ct(e, ...t);
}
function V(n) {
  const e = "INTERNAL ASSERTION FAILED: " + n;
  throw $e(e), new Error(e);
}
function H(n, e) {
  n || V(e);
}
function wt() {
  return typeof self < "u" && self.location?.href || "";
}
function Vn() {
  return Jt() === "http:" || Jt() === "https:";
}
function Jt() {
  return typeof self < "u" && self.location?.protocol || null;
}
function hs() {
  return typeof navigator < "u" && navigator && "onLine" in navigator && typeof navigator.onLine == "boolean" && // Apply only for traditional web apps and Chrome extensions.
  // This is especially true for Cordova apps which have unreliable
  // navigator.onLine behavior unless cordova-plugin-network-information is
  // installed which overwrites the native navigator.onLine value and
  // defines navigator.connection.
  (Vn() || xr() || "connection" in navigator) ? navigator.onLine : !0;
}
function ds() {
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
class De {
  constructor(e, t) {
    this.shortDelay = e, this.longDelay = t, H(t > e, "Short delay should be less than long delay!"), this.isMobile = Mr() || Fr();
  }
  get() {
    return hs() ? this.isMobile ? this.longDelay : this.shortDelay : Math.min(5e3, this.shortDelay);
  }
}
function kt(n, e) {
  H(n.emulator, "Emulator should always be set here");
  const { url: t } = n.emulator;
  return e ? `${t}${e.startsWith("/") ? e.slice(1) : e}` : t;
}
class Bn {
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
    V("Could not find fetch implementation, make sure you call FetchProvider.initialize() with an appropriate polyfill");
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
    V("Could not find Headers implementation, make sure you call FetchProvider.initialize() with an appropriate polyfill");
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
    V("Could not find Response implementation, make sure you call FetchProvider.initialize() with an appropriate polyfill");
  }
}
const fs = {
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
const ps = [
  "/v1/accounts:signInWithCustomToken",
  "/v1/accounts:signInWithEmailLink",
  "/v1/accounts:signInWithIdp",
  "/v1/accounts:signInWithPassword",
  "/v1/accounts:signInWithPhoneNumber",
  "/v1/token"
  /* Endpoint.TOKEN */
], ms = new De(3e4, 6e4);
function w(n, e) {
  return n.tenantId && !e.tenantId ? {
    ...e,
    tenantId: n.tenantId
  } : e;
}
async function T(n, e, t, r, i = {}) {
  return Hn(n, i, async () => {
    let s = {}, o = {};
    r && (e === "GET" ? o = r : s = {
      body: JSON.stringify(r)
    });
    const a = he({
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
    return Ur() || (l.referrerPolicy = "strict-origin-when-cross-origin"), n.emulatorConfig && vt(n.emulatorConfig.host) && (l.credentials = "include"), Bn.fetch()(await $n(n, n.config.apiHost, t, a), l);
  });
}
async function Hn(n, e, t) {
  n._canInitEmulator = !1;
  const r = { ...fs, ...e };
  try {
    const i = new _s(n), s = await Promise.race([
      t(),
      i.promise
    ]);
    i.clearNetworkTimeout();
    const o = await s.json();
    if ("needConfirmation" in o)
      throw _e(n, "account-exists-with-different-credential", o);
    if (s.ok && !("errorMessage" in o))
      return o;
    {
      const a = s.ok ? o.errorMessage : o.error.message, [c, l] = a.split(" : ");
      if (c === "FEDERATED_USER_ID_ALREADY_LINKED")
        throw _e(n, "credential-already-in-use", o);
      if (c === "EMAIL_EXISTS")
        throw _e(n, "email-already-in-use", o);
      if (c === "USER_DISABLED")
        throw _e(n, "user-disabled", o);
      const h = r[c] || c.toLowerCase().replace(/[_\s]+/g, "-");
      if (l)
        throw Pt(n, h, l);
      k(n, h);
    }
  } catch (i) {
    if (i instanceof Y)
      throw i;
    k(n, "network-request-failed", { message: String(i) });
  }
}
async function X(n, e, t, r, i = {}) {
  const s = await T(n, e, t, r, i);
  return "mfaPendingCredential" in s && k(n, "multi-factor-auth-required", {
    _serverResponse: s
  }), s;
}
async function $n(n, e, t, r) {
  const i = `${e}${t}?${r}`, s = n, o = s.config.emulator ? kt(n.config, i) : `${n.config.apiScheme}://${i}`;
  return ps.includes(t) && (await s._persistenceManagerAvailable, s._getPersistenceType() === "COOKIE") ? s._getPersistence()._getFinalTarget(o).toString() : o;
}
function gs(n) {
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
class _s {
  clearNetworkTimeout() {
    clearTimeout(this.timer);
  }
  constructor(e) {
    this.auth = e, this.timer = null, this.promise = new Promise((t, r) => {
      this.timer = setTimeout(() => r(b(
        this.auth,
        "network-request-failed"
        /* AuthErrorCode.NETWORK_REQUEST_FAILED */
      )), ms.get());
    });
  }
}
function _e(n, e, t) {
  const r = {
    appName: n.name
  };
  t.email && (r.email = t.email), t.phoneNumber && (r.phoneNumber = t.phoneNumber);
  const i = b(n, e, r);
  return i.customData._tokenResponse = t, i;
}
function Yt(n) {
  return n !== void 0 && n.getResponse !== void 0;
}
function Xt(n) {
  return n !== void 0 && n.enterprise !== void 0;
}
class Wn {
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
        return gs(t.enforcementState);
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
async function ys(n) {
  return (await T(
    n,
    "GET",
    "/v1/recaptchaParams"
    /* Endpoint.GET_RECAPTCHA_PARAM */
  )).recaptchaSiteKey || "";
}
async function jn(n, e) {
  return T(n, "GET", "/v2/recaptchaConfig", w(n, e));
}
async function Is(n, e) {
  return T(n, "POST", "/v1/accounts:delete", e);
}
async function Je(n, e) {
  return T(n, "POST", "/v1/accounts:lookup", e);
}
function Ie(n) {
  if (n)
    try {
      const e = new Date(Number(n));
      if (!isNaN(e.getTime()))
        return e.toUTCString();
    } catch {
    }
}
async function ws(n, e = !1) {
  const t = P(n), r = await t.getIdToken(e), i = Rt(r);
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
    authTime: Ie(lt(i.auth_time)),
    issuedAtTime: Ie(lt(i.iat)),
    expirationTime: Ie(lt(i.exp)),
    signInProvider: o || null,
    signInSecondFactor: s?.sign_in_second_factor || null
  };
}
function lt(n) {
  return Number(n) * 1e3;
}
function Rt(n) {
  const [e, t, r] = n.split(".");
  if (e === void 0 || t === void 0 || r === void 0)
    return $e("JWT malformed, contained fewer than 3 sections"), null;
  try {
    const i = Tn(t);
    return i ? JSON.parse(i) : ($e("Failed to decode base64 JWT payload"), null);
  } catch (i) {
    return $e("Caught error parsing JWT payload as JSON", i?.toString()), null;
  }
}
function Qt(n) {
  const e = Rt(n);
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
async function ke(n, e, t = !1) {
  if (t)
    return e;
  try {
    return await e;
  } catch (r) {
    throw zn(r) && n.auth.currentUser === n && await n.auth.signOut(), r;
  }
}
function zn(n) {
  return n instanceof Y ? n.code === "auth/user-disabled" || n.code === "auth/user-token-expired" : !1;
}
class Es {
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
class Et {
  constructor(e, t) {
    this.createdAt = e, this.lastLoginAt = t, this._initializeTime();
  }
  _initializeTime() {
    this.lastSignInTime = Ie(this.lastLoginAt), this.creationTime = Ie(this.createdAt);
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
async function Re(n) {
  const e = n.auth, t = await n.getIdToken(), r = await ke(n, Je(e, { idToken: t }));
  u(
    r?.users.length,
    e,
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  );
  const i = r.users[0];
  n._notifyReloadListener(i);
  const s = i.providerUserInfo?.length ? qn(i.providerUserInfo) : [], o = Ts(n.providerData, s), a = n.isAnonymous, c = !(n.email && i.passwordHash) && !o?.length, l = a ? c : !1, h = {
    uid: i.localId,
    displayName: i.displayName || null,
    photoURL: i.photoUrl || null,
    email: i.email || null,
    emailVerified: i.emailVerified || !1,
    phoneNumber: i.phoneNumber || null,
    tenantId: i.tenantId || null,
    providerData: o,
    metadata: new Et(i.createdAt, i.lastLoginAt),
    isAnonymous: l
  };
  Object.assign(n, h);
}
async function bs(n) {
  const e = P(n);
  await Re(e), await e.auth._persistUserIfCurrent(e), e.auth._notifyListenersIfCurrent(e);
}
function Ts(n, e) {
  return [...n.filter((r) => !e.some((i) => i.providerId === r.providerId)), ...e];
}
function qn(n) {
  return n.map(({ providerId: e, ...t }) => ({
    providerId: e,
    uid: t.rawId || "",
    displayName: t.displayName || null,
    email: t.email || null,
    phoneNumber: t.phoneNumber || null,
    photoURL: t.photoUrl || null
  }));
}
async function vs(n, e) {
  const t = await Hn(n, {}, async () => {
    const r = he({
      grant_type: "refresh_token",
      refresh_token: e
    }).slice(1), { tokenApiHost: i, apiKey: s } = n.config, o = await $n(n, i, "/v1/token", `key=${s}`), a = await n._getAdditionalHeaders();
    a[
      "Content-Type"
      /* HttpHeader.CONTENT_TYPE */
    ] = "application/x-www-form-urlencoded";
    const c = {
      method: "POST",
      headers: a,
      body: r
    };
    return n.emulatorConfig && vt(n.emulatorConfig.host) && (c.credentials = "include"), Bn.fetch()(o, c);
  });
  return {
    accessToken: t.access_token,
    expiresIn: t.expires_in,
    refreshToken: t.refresh_token
  };
}
async function Ss(n, e) {
  return T(n, "POST", "/v2/accounts:revokeToken", w(n, e));
}
class oe {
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
    const t = "expiresIn" in e && typeof e.expiresIn < "u" ? Number(e.expiresIn) : Qt(e.idToken);
    this.updateTokensAndExpiration(e.idToken, e.refreshToken, t);
  }
  updateFromIdToken(e) {
    u(
      e.length !== 0,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    );
    const t = Qt(e);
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
    const { accessToken: r, refreshToken: i, expiresIn: s } = await vs(e, t);
    this.updateTokensAndExpiration(r, i, Number(s));
  }
  updateTokensAndExpiration(e, t, r) {
    this.refreshToken = t || null, this.accessToken = e || null, this.expirationTime = Date.now() + r * 1e3;
  }
  static fromJSON(e, t) {
    const { refreshToken: r, accessToken: i, expirationTime: s } = t, o = new oe();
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
    return Object.assign(new oe(), this.toJSON());
  }
  _performRefresh() {
    return V("not implemented");
  }
}
function W(n, e) {
  u(typeof n == "string" || typeof n > "u", "internal-error", { appName: e });
}
class C {
  constructor({ uid: e, auth: t, stsTokenManager: r, ...i }) {
    this.providerId = "firebase", this.proactiveRefresh = new Es(this), this.reloadUserInfo = null, this.reloadListener = null, this.uid = e, this.auth = t, this.stsTokenManager = r, this.accessToken = r.accessToken, this.displayName = i.displayName || null, this.email = i.email || null, this.emailVerified = i.emailVerified || !1, this.phoneNumber = i.phoneNumber || null, this.photoURL = i.photoURL || null, this.isAnonymous = i.isAnonymous || !1, this.tenantId = i.tenantId || null, this.providerData = i.providerData ? [...i.providerData] : [], this.metadata = new Et(i.createdAt || void 0, i.lastLoginAt || void 0);
  }
  async getIdToken(e) {
    const t = await ke(this, this.stsTokenManager.getToken(this.auth, e));
    return u(
      t,
      this.auth,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), this.accessToken !== t && (this.accessToken = t, await this.auth._persistUserIfCurrent(this), this.auth._notifyListenersIfCurrent(this)), t;
  }
  getIdTokenResult(e) {
    return ws(this, e);
  }
  reload() {
    return bs(this);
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
    const t = new C({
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
    e.idToken && e.idToken !== this.stsTokenManager.accessToken && (this.stsTokenManager.updateFromServerResponse(e), r = !0), t && await Re(this), await this.auth._persistUserIfCurrent(this), r && this.auth._notifyListenersIfCurrent(this);
  }
  async delete() {
    if (S(this.auth.app))
      return Promise.reject(L(this.auth));
    const e = await this.getIdToken();
    return await ke(this, Is(this.auth, { idToken: e })), this.stsTokenManager.clearRefreshToken(), this.auth.signOut();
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
    const r = t.displayName ?? void 0, i = t.email ?? void 0, s = t.phoneNumber ?? void 0, o = t.photoURL ?? void 0, a = t.tenantId ?? void 0, c = t._redirectEventId ?? void 0, l = t.createdAt ?? void 0, h = t.lastLoginAt ?? void 0, { uid: f, emailVerified: d, isAnonymous: g, providerData: _, stsTokenManager: R } = t;
    u(
      f && R,
      e,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    );
    const ne = oe.fromJSON(this.name, R);
    u(
      typeof f == "string",
      e,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), W(r, e.name), W(i, e.name), u(
      typeof d == "boolean",
      e,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), u(
      typeof g == "boolean",
      e,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), W(s, e.name), W(o, e.name), W(a, e.name), W(c, e.name), W(l, e.name), W(h, e.name);
    const E = new C({
      uid: f,
      auth: e,
      email: i,
      emailVerified: d,
      displayName: r,
      isAnonymous: g,
      photoURL: o,
      phoneNumber: s,
      tenantId: a,
      stsTokenManager: ne,
      createdAt: l,
      lastLoginAt: h
    });
    return _ && Array.isArray(_) && (E.providerData = _.map((A) => ({ ...A }))), c && (E._redirectEventId = c), E;
  }
  /**
   * Initialize a User from an idToken server response
   * @param auth
   * @param idTokenResponse
   */
  static async _fromIdTokenResponse(e, t, r = !1) {
    const i = new oe();
    i.updateFromServerResponse(t);
    const s = new C({
      uid: t.localId,
      auth: e,
      stsTokenManager: i,
      isAnonymous: r
    });
    return await Re(s), s;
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
    const s = i.providerUserInfo !== void 0 ? qn(i.providerUserInfo) : [], o = !(i.email && i.passwordHash) && !s?.length, a = new oe();
    a.updateFromIdToken(r);
    const c = new C({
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
      metadata: new Et(i.createdAt, i.lastLoginAt),
      isAnonymous: !(i.email && i.passwordHash) && !s?.length
    };
    return Object.assign(c, l), c;
  }
}
const Zt = /* @__PURE__ */ new Map();
function B(n) {
  H(n instanceof Function, "Expected a class definition");
  let e = Zt.get(n);
  return e ? (H(e instanceof n, "Instance stored in cache mismatched with class"), e) : (e = new n(), Zt.set(n, e), e);
}
class Gn {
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
Gn.type = "NONE";
const en = Gn;
function We(n, e, t) {
  return `firebase:${n}:${e}:${t}`;
}
class Z {
  constructor(e, t, r) {
    this.persistence = e, this.auth = t, this.userKey = r;
    const { config: i, name: s } = this.auth;
    this.fullUserKey = We(this.userKey, i.apiKey, s), this.fullPersistenceKey = We("persistence", i.apiKey, s), this.boundEventHandler = t._onStorageEvent.bind(t);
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
      const t = await Je(this.auth, { idToken: e }).catch(() => {
      });
      return t ? C._fromGetAccountInfoResponse(this.auth, t, e) : null;
    }
    return C._fromJSON(this.auth, e);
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
      return new Z(B(en), e, r);
    const i = We(r, e.config.apiKey, e.name);
    let s = null, o = null;
    const a = /* @__PURE__ */ new Set();
    for (const d of t) {
      let g = null;
      try {
        g = await d._get(i);
      } catch {
        a.add(d);
        continue;
      }
      try {
        if (g) {
          let _;
          if (typeof g == "string") {
            const R = await Je(e, {
              idToken: g
            }).catch(() => {
            });
            if (!R)
              break;
            _ = await C._fromGetAccountInfoResponse(e, R, g);
          } else
            _ = C._fromJSON(e, g);
          s = _, o = d;
          break;
        }
      } catch {
      }
    }
    const c = (await Promise.all(t.map(async (d) => {
      try {
        if (await d._isAvailable())
          return d;
        d._lastProbeTimedOut && a.add(d);
      } catch {
        return;
      }
    }))).filter((d) => d);
    let l = c[0] || B(en), h = null;
    o && s && (o !== l && (h = s), l = o);
    const f = c.filter((d) => d._shouldAllowMigration);
    return !l._shouldAllowMigration || !f.length ? new Z(l, e, r) : (l = f[0], h && await l._set(i, h.toJSON()), await Promise.all(t.map(async (d) => {
      if (d !== l && !a.has(d))
        try {
          await d._remove(i);
        } catch {
        }
    })), new Z(l, e, r));
  }
}
function tn(n) {
  const e = n.toLowerCase();
  if (e.includes("opera/") || e.includes("opr/") || e.includes("opios/"))
    return "Opera";
  if (Xn(e))
    return "IEMobile";
  if (e.includes("msie") || e.includes("trident/"))
    return "IE";
  if (e.includes("edge/"))
    return "Edge";
  if (Kn(e))
    return "Firefox";
  if (e.includes("silk/"))
    return "Silk";
  if (Zn(e))
    return "Blackberry";
  if (er(e))
    return "Webos";
  if (Jn(e))
    return "Safari";
  if ((e.includes("chrome/") || Yn(e)) && !e.includes("edge/"))
    return "Chrome";
  if (Qn(e))
    return "Android";
  {
    const t = /([a-zA-Z\d\.]+)\/[a-zA-Z\d\.]*$/, r = n.match(t);
    if (r?.length === 2)
      return r[1];
  }
  return "Other";
}
function Kn(n = I()) {
  return /firefox\//i.test(n);
}
function Jn(n = I()) {
  const e = n.toLowerCase();
  return e.includes("safari/") && !e.includes("chrome/") && !e.includes("crios/") && !e.includes("android");
}
function Yn(n = I()) {
  return /crios\//i.test(n);
}
function Xn(n = I()) {
  return /iemobile/i.test(n);
}
function Qn(n = I()) {
  return /android/i.test(n);
}
function Zn(n = I()) {
  return /blackberry/i.test(n);
}
function er(n = I()) {
  return /webos/i.test(n);
}
function At(n = I()) {
  return /iphone|ipad|ipod/i.test(n) || /macintosh/i.test(n) && /mobile/i.test(n);
}
function Ps(n = I()) {
  return At(n) && !!window.navigator?.standalone;
}
function Cs() {
  return Vr() && document.documentMode === 10;
}
function tr(n = I()) {
  return At(n) || Qn(n) || er(n) || Zn(n) || /windows phone/i.test(n) || Xn(n);
}
function nr(n, e = []) {
  let t;
  switch (n) {
    case "Browser":
      t = tn(I());
      break;
    case "Worker":
      t = `${tn(I())}-${n}`;
      break;
    default:
      t = n;
  }
  const r = e.length ? e.join(",") : "FirebaseCore-web";
  return `${t}/JsCore/${Ne}/${r}`;
}
class ks {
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
async function Rs(n, e = {}) {
  return T(n, "GET", "/v2/passwordPolicy", w(n, e));
}
const As = 6;
class Os {
  constructor(e) {
    const t = e.customStrengthOptions;
    this.customStrengthOptions = {}, this.customStrengthOptions.minPasswordLength = t.minPasswordLength ?? As, t.maxPasswordLength && (this.customStrengthOptions.maxPasswordLength = t.maxPasswordLength), t.containsLowercaseCharacter !== void 0 && (this.customStrengthOptions.containsLowercaseLetter = t.containsLowercaseCharacter), t.containsUppercaseCharacter !== void 0 && (this.customStrengthOptions.containsUppercaseLetter = t.containsUppercaseCharacter), t.containsNumericCharacter !== void 0 && (this.customStrengthOptions.containsNumericCharacter = t.containsNumericCharacter), t.containsNonAlphanumericCharacter !== void 0 && (this.customStrengthOptions.containsNonAlphanumericCharacter = t.containsNonAlphanumericCharacter), this.enforcementState = e.enforcementState, this.enforcementState === "ENFORCEMENT_STATE_UNSPECIFIED" && (this.enforcementState = "OFF"), this.allowedNonAlphanumericCharacters = e.allowedNonAlphanumericCharacters?.join("") ?? "", this.forceUpgradeOnSignin = e.forceUpgradeOnSignin ?? !1, this.schemaVersion = e.schemaVersion;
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
class Ns {
  constructor(e, t, r, i) {
    this.app = e, this.heartbeatServiceProvider = t, this.appCheckServiceProvider = r, this.config = i, this.currentUser = null, this.emulatorConfig = null, this.operations = Promise.resolve(), this.authStateSubscription = new nn(this), this.idTokenSubscription = new nn(this), this.beforeStateQueue = new ks(this), this.redirectUser = null, this.isProactiveRefreshEnabled = !1, this.EXPECTED_PASSWORD_POLICY_SCHEMA_VERSION = 1, this._canInitEmulator = !0, this._isInitialized = !1, this._deleted = !1, this._initializationPromise = null, this._popupRedirectResolver = null, this._errorFactory = Fn, this._agentRecaptchaConfig = null, this._tenantRecaptchaConfigs = {}, this._projectPasswordPolicy = null, this._tenantPasswordPolicies = {}, this._resolvePersistenceManagerAvailable = void 0, this.lastNotifiedUid = void 0, this.languageCode = null, this.tenantId = null, this.settings = { appVerificationDisabledForTesting: !1 }, this.frameworks = [], this.name = e.name, this.clientVersion = i.sdkClientVersion, this._persistenceManagerAvailable = new Promise((s) => this._resolvePersistenceManagerAvailable = s);
  }
  _initializeWithPersistence(e, t) {
    return t && (this._popupRedirectResolver = B(t)), this._initializationPromise = this.queue(async () => {
      if (!this._deleted) {
        try {
          this.persistenceManager = await Z.create(this, e);
        } catch (r) {
          He(`Failed to initialize persistence: ${r}`), this.persistenceManager = await Z.create(this, []);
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
            He(`Failed to initialize current user: ${r}`);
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
      const t = await Je(this, { idToken: e }), r = await C._fromGetAccountInfoResponse(this, t, e);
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
      await Re(e);
    } catch (t) {
      if (zn(t))
        return this.directlySetCurrentUser(null);
    }
    return this.directlySetCurrentUser(e);
  }
  useDeviceLanguage() {
    this.languageCode = ds();
  }
  async _delete() {
    this._deleted = !0;
  }
  async updateCurrentUser(e) {
    if (S(this.app))
      return Promise.reject(L(this));
    const t = e ? P(e) : null;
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
    return S(this.app) ? Promise.reject(L(this)) : (await this.beforeStateQueue.runMiddleware(null), (this.redirectPersistenceManager || this._popupRedirectResolver) && await this._setRedirectUser(null), this._updateCurrentUser(
      null,
      /* skipBeforeStateCallbacks */
      !0
    ));
  }
  setPersistence(e) {
    return S(this.app) ? Promise.reject(L(this)) : this.queue(async () => {
      await this.assertedPersistence.setPersistence(B(e));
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
    const e = await Rs(this), t = new Os(e);
    this.tenantId === null ? this._projectPasswordPolicy = t : this._tenantPasswordPolicies[this.tenantId] = t;
  }
  _getPersistenceType() {
    return this.assertedPersistence.persistence.type;
  }
  _getPersistence() {
    return this.assertedPersistence.persistence;
  }
  _updateErrorMap(e) {
    this._errorFactory = new Oe("auth", "Firebase", e());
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
      this.tenantId != null && (r.tenantId = this.tenantId), await Ss(this, r);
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
      const t = e && B(e) || this._popupRedirectResolver;
      u(
        t,
        this,
        "argument-error"
        /* AuthErrorCode.ARGUMENT_ERROR */
      ), this.redirectPersistenceManager = await Z.create(
        this,
        [B(t._redirectPersistence)],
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
        const r = t?.message || String(t), i = Pt(this, "internal-error", `An internal AuthError has occurred: ${r}`);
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
    !e || this.frameworks.includes(e) || (this.frameworks.push(e), this.frameworks.sort(), this.clientVersion = nr(this.config.clientPlatform, this._getFrameworks()));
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
    return e?.error && He(`Error while retrieving App Check token: ${e.error}`), e?.token;
  }
}
function U(n) {
  return P(n);
}
class nn {
  constructor(e) {
    this.auth = e, this.observer = null, this.addObserver = zr((t) => this.observer = t);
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
let Le = {
  async loadJS() {
    throw new Error("Unable to load external scripts");
  },
  recaptchaV2Script: "",
  recaptchaEnterpriseScript: "",
  gapiScript: ""
};
function Ds(n) {
  Le = n;
}
function Ot(n) {
  return Le.loadJS(n);
}
function Ls() {
  return Le.recaptchaV2Script;
}
function Ms() {
  return Le.recaptchaEnterpriseScript;
}
function Us() {
  return Le.gapiScript;
}
function rr(n) {
  return `__${n}${Math.floor(Math.random() * 1e6)}`;
}
const xs = 500, Fs = 6e4, Be = 1e12;
class Vs {
  constructor(e) {
    this.auth = e, this.counter = Be, this._widgets = /* @__PURE__ */ new Map();
  }
  render(e, t) {
    const r = this.counter;
    return this._widgets.set(r, new $s(e, this.auth.name, t || {})), this.counter++, r;
  }
  reset(e) {
    const t = e || Be;
    this._widgets.get(t)?.delete(), this._widgets.delete(t);
  }
  getResponse(e) {
    const t = e || Be;
    return this._widgets.get(t)?.getResponse() || "";
  }
  async execute(e) {
    const t = e || Be;
    return this._widgets.get(t)?.execute(), "";
  }
}
class Bs {
  constructor() {
    this.enterprise = new Hs();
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
class Hs {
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
class $s {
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
      this.responseToken = Ws(50);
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
      }, Fs);
    }, xs));
  }
  checkIfDeleted() {
    if (this.deleted)
      throw new Error("reCAPTCHA mock was already deleted!");
  }
}
function Ws(n) {
  const e = [], t = "1234567890abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  for (let r = 0; r < n; r++)
    e.push(t.charAt(Math.floor(Math.random() * t.length)));
  return e.join("");
}
const js = "recaptcha-enterprise", we = "NO_RECAPTCHA", rn = "onFirebaseAuthREInstanceReady";
class x {
  /**
   *
   * @param authExtern - The corresponding Firebase {@link Auth} instance.
   *
   */
  constructor(e) {
    this.type = js, this.auth = U(e);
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
        jn(s, {
          clientType: "CLIENT_TYPE_WEB",
          version: "RECAPTCHA_ENTERPRISE"
          /* RecaptchaVersion.ENTERPRISE */
        }).then((c) => {
          if (c.recaptchaKey === void 0)
            a(new Error("recaptcha Enterprise site key undefined"));
          else {
            const l = new Wn(c);
            return s.tenantId == null ? s._agentRecaptchaConfig = l : s._tenantRecaptchaConfigs[s.tenantId] = l, o(l.siteKey);
          }
        }).catch((c) => {
          a(c);
        });
      });
    }
    function i(s, o, a) {
      const c = window.grecaptcha;
      Xt(c) ? c.enterprise.ready(() => {
        c.enterprise.execute(s, { action: e }).then((l) => {
          o(l);
        }).catch(() => {
          o(we);
        });
      }) : a(Error("No reCAPTCHA enterprise script loaded."));
    }
    return this.auth.settings.appVerificationDisabledForTesting ? new Bs().execute("siteKey", { action: "verify" }) : new Promise((s, o) => {
      r(this.auth).then(async (a) => {
        if (!t && Xt(window.grecaptcha) && // If download has already been initiated, do not trigger another
        // download, await the promise here.
        x.scriptInjectionDeferred)
          await x.scriptInjectionDeferred.promise, i(a, s, o);
        else {
          if (typeof window > "u") {
            o(new Error("RecaptchaVerifier is only supported in browser"));
            return;
          }
          let c = Ms();
          c.length !== 0 && (c += a + `&onload=${rn}`), x.scriptInjectionDeferred = new Pn(), window[rn] = () => {
            x.scriptInjectionDeferred?.resolve();
          }, Ot(c).then(() => x.scriptInjectionDeferred?.promise).then(() => {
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
x.scriptInjectionDeferred = null;
async function pe(n, e, t, r = !1, i = !1) {
  const s = new x(n);
  let o;
  if (i)
    o = we;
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
async function ae(n, e, t, r, i) {
  if (i === "EMAIL_PASSWORD_PROVIDER")
    if (n._getRecaptchaConfig()?.isProviderEnabled(
      "EMAIL_PASSWORD_PROVIDER"
      /* RecaptchaAuthProvider.EMAIL_PASSWORD_PROVIDER */
    )) {
      const s = await pe(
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
          const o = await pe(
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
      const s = await pe(n, e, t);
      return r(n, s).catch(async (o) => {
        if (n._getRecaptchaConfig()?.getProviderEnforcementState(
          "PHONE_PROVIDER"
          /* RecaptchaAuthProvider.PHONE_PROVIDER */
        ) === "AUDIT" && (o.code === "auth/missing-recaptcha-token" || o.code === "auth/invalid-app-credential")) {
          console.log(`Failed to verify with reCAPTCHA Enterprise. Automatically triggering the reCAPTCHA v2 flow to complete the ${t} flow.`);
          const a = await pe(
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
      const s = await pe(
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
async function zs(n) {
  const e = U(n), t = await jn(e, {
    clientType: "CLIENT_TYPE_WEB",
    version: "RECAPTCHA_ENTERPRISE"
    /* RecaptchaVersion.ENTERPRISE */
  }), r = new Wn(t);
  e.tenantId == null ? e._agentRecaptchaConfig = r : e._tenantRecaptchaConfigs[e.tenantId] = r, r.isAnyProviderEnabled() && new x(e).verify().catch(() => {
  });
}
function qs(n, e) {
  const t = An(n, "auth");
  if (t.isInitialized()) {
    const i = t.getImmediate(), s = t.getOptions();
    if (le(s, e ?? {}))
      return i;
    k(
      i,
      "already-initialized"
      /* AuthErrorCode.ALREADY_INITIALIZED */
    );
  }
  return t.initialize({ options: e });
}
function Gs(n, e) {
  const t = e?.persistence || [], r = (Array.isArray(t) ? t : [t]).map(B);
  e?.errorMap && n._updateErrorMap(e.errorMap), n._initializeWithPersistence(r, e?.popupRedirectResolver);
}
function Ks(n, e, t) {
  const r = U(n);
  u(
    /^https?:\/\//.test(e),
    r,
    "invalid-emulator-scheme"
    /* AuthErrorCode.INVALID_EMULATOR_SCHEME */
  );
  const i = !1, s = ir(e), { host: o, port: a } = Js(e), c = a === null ? "" : `:${a}`, l = { url: `${s}//${o}${c}/` }, h = Object.freeze({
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
      le(l, r.config.emulator) && le(h, r.emulatorConfig),
      r,
      "emulator-config-failed"
      /* AuthErrorCode.EMULATOR_CONFIG_FAILED */
    );
    return;
  }
  r.config.emulator = l, r.emulatorConfig = h, r.settings.appVerificationDisabledForTesting = !0, vt(o) ? Kr(`${s}//${o}${c}`) : Ys();
}
function ir(n) {
  const e = n.indexOf(":");
  return e < 0 ? "" : n.substr(0, e + 1);
}
function Js(n) {
  const e = ir(n), t = /(\/\/)?([^?#/]+)/.exec(n.substr(e.length));
  if (!t)
    return { host: "", port: null };
  const r = t[2].split("@").pop() || "", i = /^(\[[^\]]+\])(:|$)/.exec(r);
  if (i) {
    const s = i[1];
    return { host: s, port: sn(r.substr(s.length + 1)) };
  } else {
    const [s, o] = r.split(":");
    return { host: s, port: sn(o) };
  }
}
function sn(n) {
  if (!n)
    return null;
  const e = Number(n);
  return isNaN(e) ? null : e;
}
function Ys() {
  function n() {
    const e = document.createElement("p"), t = e.style;
    e.innerText = "Running in emulator mode. Do not use with production credentials.", t.position = "fixed", t.width = "100%", t.backgroundColor = "#ffffff", t.border = ".1em solid #000000", t.color = "#b50000", t.bottom = "0px", t.left = "0px", t.margin = "0px", t.zIndex = "10000", t.textAlign = "center", e.classList.add("firebase-emulator-warning"), document.body.appendChild(e);
  }
  typeof console < "u" && typeof console.info == "function" && console.info("WARNING: You are using the Auth Emulator, which is intended for local testing only.  Do not use with production credentials."), typeof window < "u" && typeof document < "u" && (document.readyState === "loading" ? window.addEventListener("DOMContentLoaded", n) : n());
}
class Ze {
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
    return V("not implemented");
  }
  /** @internal */
  _getIdTokenResponse(e) {
    return V("not implemented");
  }
  /** @internal */
  _linkToIdToken(e, t) {
    return V("not implemented");
  }
  /** @internal */
  _getReauthenticationResolver(e) {
    return V("not implemented");
  }
}
async function Xs(n, e) {
  return T(n, "POST", "/v1/accounts:signUp", e);
}
async function Qs(n, e) {
  return X(n, "POST", "/v1/accounts:signInWithPassword", w(n, e));
}
async function Zs(n, e) {
  return T(n, "POST", "/v1/accounts:sendOobCode", w(n, e));
}
async function eo(n, e) {
  return Zs(n, e);
}
async function to(n, e) {
  return X(n, "POST", "/v1/accounts:signInWithEmailLink", w(n, e));
}
async function no(n, e) {
  return X(n, "POST", "/v1/accounts:signInWithEmailLink", w(n, e));
}
class Ae extends Ze {
  /** @internal */
  constructor(e, t, r, i = null) {
    super("password", r), this._email = e, this._password = t, this._tenantId = i;
  }
  /** @internal */
  static _fromEmailAndPassword(e, t) {
    return new Ae(
      e,
      t,
      "password"
      /* SignInMethod.EMAIL_PASSWORD */
    );
  }
  /** @internal */
  static _fromEmailAndCode(e, t, r = null) {
    return new Ae(e, t, "emailLink", r);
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
        return ae(
          e,
          t,
          "signInWithPassword",
          Qs,
          "EMAIL_PASSWORD_PROVIDER"
          /* RecaptchaAuthProvider.EMAIL_PASSWORD_PROVIDER */
        );
      case "emailLink":
        return to(e, {
          email: this._email,
          oobCode: this._password
        });
      default:
        k(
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
        return ae(
          e,
          r,
          "signUpPassword",
          Xs,
          "EMAIL_PASSWORD_PROVIDER"
          /* RecaptchaAuthProvider.EMAIL_PASSWORD_PROVIDER */
        );
      case "emailLink":
        return no(e, {
          idToken: t,
          email: this._email,
          oobCode: this._password
        });
      default:
        k(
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
async function ce(n, e) {
  return X(n, "POST", "/v1/accounts:signInWithIdp", w(n, e));
}
const ro = "http://localhost";
class ee extends Ze {
  constructor() {
    super(...arguments), this.pendingToken = null;
  }
  /** @internal */
  static _fromParams(e) {
    const t = new ee(e.providerId, e.signInMethod);
    return e.idToken || e.accessToken ? (e.idToken && (t.idToken = e.idToken), e.accessToken && (t.accessToken = e.accessToken), e.nonce && !e.pendingToken && (t.nonce = e.nonce), e.pendingToken && (t.pendingToken = e.pendingToken)) : e.oauthToken && e.oauthTokenSecret ? (t.accessToken = e.oauthToken, t.secret = e.oauthTokenSecret) : k(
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
    const o = new ee(r, i);
    return o.idToken = s.idToken || void 0, o.accessToken = s.accessToken || void 0, o.secret = s.secret, o.nonce = s.nonce, o.pendingToken = s.pendingToken || null, o;
  }
  /** @internal */
  _getIdTokenResponse(e) {
    const t = this.buildRequest();
    return ce(e, t);
  }
  /** @internal */
  _linkToIdToken(e, t) {
    const r = this.buildRequest();
    return r.idToken = t, ce(e, r);
  }
  /** @internal */
  _getReauthenticationResolver(e) {
    const t = this.buildRequest();
    return t.autoCreate = !1, ce(e, t);
  }
  buildRequest() {
    const e = {
      requestUri: ro,
      returnSecureToken: !0
    };
    if (this.pendingToken)
      e.pendingToken = this.pendingToken;
    else {
      const t = {};
      this.idToken && (t.id_token = this.idToken), this.accessToken && (t.access_token = this.accessToken), this.secret && (t.oauth_token_secret = this.secret), t.providerId = this.providerId, this.nonce && !this.pendingToken && (t.nonce = this.nonce), e.postBody = he(t);
    }
    return e;
  }
}
async function on(n, e) {
  return T(n, "POST", "/v1/accounts:sendVerificationCode", w(n, e));
}
async function io(n, e) {
  return X(n, "POST", "/v1/accounts:signInWithPhoneNumber", w(n, e));
}
async function so(n, e) {
  const t = await X(n, "POST", "/v1/accounts:signInWithPhoneNumber", w(n, e));
  if (t.temporaryProof)
    throw _e(n, "account-exists-with-different-credential", t);
  return t;
}
const oo = {
  USER_NOT_FOUND: "user-not-found"
  /* AuthErrorCode.USER_DELETED */
};
async function ao(n, e) {
  const t = {
    ...e,
    operation: "REAUTH"
  };
  return X(n, "POST", "/v1/accounts:signInWithPhoneNumber", w(n, t), oo);
}
class Ee extends Ze {
  constructor(e) {
    super(
      "phone",
      "phone"
      /* SignInMethod.PHONE */
    ), this.params = e;
  }
  /** @internal */
  static _fromVerification(e, t) {
    return new Ee({ verificationId: e, verificationCode: t });
  }
  /** @internal */
  static _fromTokenResponse(e, t) {
    return new Ee({ phoneNumber: e, temporaryProof: t });
  }
  /** @internal */
  _getIdTokenResponse(e) {
    return io(e, this._makeVerificationRequest());
  }
  /** @internal */
  _linkToIdToken(e, t) {
    return so(e, {
      idToken: t,
      ...this._makeVerificationRequest()
    });
  }
  /** @internal */
  _getReauthenticationResolver(e) {
    return ao(e, this._makeVerificationRequest());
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
    return !r && !t && !i && !s ? null : new Ee({
      verificationId: t,
      verificationCode: r,
      phoneNumber: i,
      temporaryProof: s
    });
  }
}
function co(n) {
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
function lo(n) {
  const e = me(ge(n)).link, t = e ? me(ge(e)).deep_link_id : null, r = me(ge(n)).deep_link_id;
  return (r ? me(ge(r)).link : null) || r || t || e || n;
}
class Nt {
  /**
   * @param actionLink - The link from which to extract the URL.
   * @returns The {@link ActionCodeURL} object, or null if the link is invalid.
   *
   * @internal
   */
  constructor(e) {
    const t = me(ge(e)), r = t.apiKey ?? null, i = t.oobCode ?? null, s = co(t.mode ?? null);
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
    const t = lo(e);
    try {
      return new Nt(t);
    } catch {
      return null;
    }
  }
}
class de {
  constructor() {
    this.providerId = de.PROVIDER_ID;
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
    return Ae._fromEmailAndPassword(e, t);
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
    const r = Nt.parseLink(t);
    return u(
      r,
      "argument-error"
      /* AuthErrorCode.ARGUMENT_ERROR */
    ), Ae._fromEmailAndCode(e, r.code, r.tenantId);
  }
}
de.PROVIDER_ID = "password";
de.EMAIL_PASSWORD_SIGN_IN_METHOD = "password";
de.EMAIL_LINK_SIGN_IN_METHOD = "emailLink";
class sr {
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
class Me extends sr {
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
class j extends Me {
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
    return ee._fromParams({
      providerId: j.PROVIDER_ID,
      signInMethod: j.FACEBOOK_SIGN_IN_METHOD,
      accessToken: e
    });
  }
  /**
   * Used to extract the underlying {@link OAuthCredential} from a {@link UserCredential}.
   *
   * @param userCredential - The user credential.
   */
  static credentialFromResult(e) {
    return j.credentialFromTaggedObject(e);
  }
  /**
   * Used to extract the underlying {@link OAuthCredential} from a {@link AuthError} which was
   * thrown during a sign-in, link, or reauthenticate operation.
   *
   * @param userCredential - The user credential.
   */
  static credentialFromError(e) {
    return j.credentialFromTaggedObject(e.customData || {});
  }
  static credentialFromTaggedObject({ _tokenResponse: e }) {
    if (!e || !("oauthAccessToken" in e) || !e.oauthAccessToken)
      return null;
    try {
      return j.credential(e.oauthAccessToken);
    } catch {
      return null;
    }
  }
}
j.FACEBOOK_SIGN_IN_METHOD = "facebook.com";
j.PROVIDER_ID = "facebook.com";
class z extends Me {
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
    return ee._fromParams({
      providerId: z.PROVIDER_ID,
      signInMethod: z.GOOGLE_SIGN_IN_METHOD,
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
    if (!e)
      return null;
    const { oauthIdToken: t, oauthAccessToken: r } = e;
    if (!t && !r)
      return null;
    try {
      return z.credential(t, r);
    } catch {
      return null;
    }
  }
}
z.GOOGLE_SIGN_IN_METHOD = "google.com";
z.PROVIDER_ID = "google.com";
class q extends Me {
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
    return ee._fromParams({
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
class G extends Me {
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
    return ee._fromParams({
      providerId: G.PROVIDER_ID,
      signInMethod: G.TWITTER_SIGN_IN_METHOD,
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
    const { oauthAccessToken: t, oauthTokenSecret: r } = e;
    if (!t || !r)
      return null;
    try {
      return G.credential(t, r);
    } catch {
      return null;
    }
  }
}
G.TWITTER_SIGN_IN_METHOD = "twitter.com";
G.PROVIDER_ID = "twitter.com";
async function uo(n, e) {
  return X(n, "POST", "/v1/accounts:signUp", w(n, e));
}
class te {
  constructor(e) {
    this.user = e.user, this.providerId = e.providerId, this._tokenResponse = e._tokenResponse, this.operationType = e.operationType;
  }
  static async _fromIdTokenResponse(e, t, r, i = !1) {
    const s = await C._fromIdTokenResponse(e, r, i), o = an(r);
    return new te({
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
    const i = an(r);
    return new te({
      user: e,
      providerId: i,
      _tokenResponse: r,
      operationType: t
    });
  }
}
function an(n) {
  return n.providerId ? n.providerId : "phoneNumber" in n ? "phone" : null;
}
class Ye extends Y {
  constructor(e, t, r, i) {
    super(t.code, t.message), this.operationType = r, this.user = i, Object.setPrototypeOf(this, Ye.prototype), this.customData = {
      appName: e.name,
      tenantId: e.tenantId ?? void 0,
      _serverResponse: t.customData._serverResponse,
      operationType: r
    };
  }
  static _fromErrorAndOperation(e, t, r, i) {
    return new Ye(e, t, r, i);
  }
}
function or(n, e, t, r) {
  return (e === "reauthenticate" ? t._getReauthenticationResolver(n) : t._getIdTokenResponse(n)).catch((s) => {
    throw s.code === "auth/multi-factor-auth-required" ? Ye._fromErrorAndOperation(n, s, e, r) : s;
  });
}
function ho(n) {
  return new Set(n.map(({ providerId: e }) => e).filter((e) => !!e));
}
async function ar(n, e, t = !1) {
  const r = await ke(n, e._linkToIdToken(n.auth, await n.getIdToken()), t);
  return te._forOperation(n, "link", r);
}
async function cr(n, e, t) {
  await Re(e);
  const r = ho(e.providerData);
  u(r.has(t) === n, e.auth, "provider-already-linked");
}
async function fo(n, e, t = !1) {
  const { auth: r } = n;
  if (S(r.app))
    return Promise.reject(L(r));
  const i = "reauthenticate";
  try {
    const s = await ke(n, or(r, i, e, n), t);
    u(
      s.idToken,
      r,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    );
    const o = Rt(s.idToken);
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
    ), te._forOperation(n, i, s);
  } catch (s) {
    throw s?.code === "auth/user-not-found" && k(
      r,
      "user-mismatch"
      /* AuthErrorCode.USER_MISMATCH */
    ), s;
  }
}
async function lr(n, e, t = !1) {
  if (S(n.app))
    return Promise.reject(L(n));
  const r = "signIn", i = await or(n, r, e), s = await te._fromIdTokenResponse(n, r, i);
  return t || await n._updateCurrentUser(s.user), s;
}
async function ur(n, e) {
  return lr(U(n), e);
}
async function po(n, e) {
  const t = P(n);
  return await cr(!1, t, e.providerId), ar(t, e);
}
async function hr(n) {
  const e = U(n);
  e._getPasswordPolicyInternal() && await e._updatePasswordPolicy();
}
async function mo(n, e, t) {
  if (S(n.app))
    return Promise.reject(L(n));
  const r = U(n), o = await ae(
    r,
    {
      returnSecureToken: !0,
      email: e,
      password: t,
      clientType: "CLIENT_TYPE_WEB"
      /* RecaptchaClientType.WEB */
    },
    "signUpPassword",
    uo,
    "EMAIL_PASSWORD_PROVIDER"
    /* RecaptchaAuthProvider.EMAIL_PASSWORD_PROVIDER */
  ).catch((c) => {
    throw c.code === "auth/password-does-not-meet-requirements" && hr(n), c;
  }), a = await te._fromIdTokenResponse(r, "signIn", o);
  return await r._updateCurrentUser(a.user), a;
}
function go(n, e, t) {
  return S(n.app) ? Promise.reject(L(n)) : ur(P(n), de.credential(e, t)).catch(async (r) => {
    throw r.code === "auth/password-does-not-meet-requirements" && hr(n), r;
  });
}
async function _o(n, e) {
  const t = P(n), i = {
    requestType: "VERIFY_EMAIL",
    idToken: await n.getIdToken()
  }, { email: s } = await eo(t.auth, i);
  s !== n.email && await n.reload();
}
function yo(n, e, t, r) {
  return P(n).onIdTokenChanged(e, t, r);
}
function Io(n, e, t) {
  return P(n).beforeAuthStateChanged(e, t);
}
function cn(n, e) {
  return T(n, "POST", "/v2/accounts/mfaEnrollment:start", w(n, e));
}
const Xe = "__sak";
class dr {
  constructor(e, t) {
    this.storageRetriever = e, this.type = t;
  }
  _isAvailable() {
    try {
      return this.storage ? (this.storage.setItem(Xe, "1"), this.storage.removeItem(Xe), Promise.resolve(!0)) : Promise.resolve(!1);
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
const wo = 1e3, Eo = 10;
class fr extends dr {
  constructor() {
    super(
      () => window.localStorage,
      "LOCAL"
      /* PersistenceType.LOCAL */
    ), this.boundEventHandler = (e, t) => this.onStorageEvent(e, t), this.listeners = {}, this.localCache = {}, this.pollTimer = null, this.fallbackToPolling = tr(), this._shouldAllowMigration = !0;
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
    Cs() && s !== e.newValue && e.newValue !== e.oldValue ? setTimeout(i, Eo) : i();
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
    }, wo);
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
fr.type = "LOCAL";
const bo = fr;
class pr extends dr {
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
pr.type = "SESSION";
const mr = pr;
function To(n) {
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
class et {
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
    const r = new et(e);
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
    const a = Array.from(o).map(async (l) => l(t.origin, s)), c = await To(a);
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
et.receivers = [];
function Dt(n = "", e = 10) {
  let t = "";
  for (let r = 0; r < e; r++)
    t += Math.floor(Math.random() * 10);
  return n + t;
}
class vo {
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
      const l = Dt("", 20);
      i.port1.start();
      const h = setTimeout(() => {
        c(new Error(
          "unsupported_event"
          /* _MessageError.UNSUPPORTED_EVENT */
        ));
      }, r);
      o = {
        messageChannel: i,
        onMessage(f) {
          const d = f;
          if (d.data.eventId === l)
            switch (d.data.status) {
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
                clearTimeout(s), a(d.data.response);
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
function y() {
  return window;
}
function So(n) {
  y().location.href = n;
}
function Lt() {
  return typeof y().WorkerGlobalScope < "u" && typeof y().importScripts == "function";
}
async function Po() {
  if (!navigator?.serviceWorker)
    return null;
  try {
    return (await navigator.serviceWorker.ready).active;
  } catch {
    return null;
  }
}
function Co() {
  return navigator?.serviceWorker?.controller || null;
}
function ko() {
  return Lt() ? self : null;
}
const gr = "firebaseLocalStorageDb", Ro = 1, Qe = "firebaseLocalStorage", _r = "fbase_key", Ao = 800, Oo = 3, ln = 800, tt = 2500, be = "DB_TIMEOUT";
class Ue {
  constructor(e) {
    this.request = e;
  }
  toPromise(e = tt) {
    return new Promise((t, r) => {
      let i = !1;
      const s = setTimeout(() => {
        if (!i) {
          i = !0;
          try {
            this.request.transaction?.abort();
          } catch {
          }
          r(new Error(be));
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
function nt(n, e) {
  return n.transaction([Qe], e ? "readwrite" : "readonly").objectStore(Qe);
}
function No() {
  const n = indexedDB.deleteDatabase(gr);
  return new Ue(n).toPromise();
}
function yr() {
  const n = indexedDB.open(gr, Ro);
  return new Promise((e, t) => {
    let r = !1;
    const i = setTimeout(() => {
      r || (r = !0, t(new Error(be)));
    }, tt);
    n.addEventListener("error", () => {
      r || (r = !0, clearTimeout(i), t(n.error));
    }), n.addEventListener("upgradeneeded", () => {
      const s = n.result;
      try {
        s.createObjectStore(Qe, { keyPath: _r });
      } catch (o) {
        r || (r = !0, clearTimeout(i), t(o));
      }
    }), n.addEventListener("success", async () => {
      const s = n.result;
      if (r) {
        s.close();
        return;
      }
      if (clearTimeout(i), s.objectStoreNames.contains(Qe))
        r = !0, e(s);
      else {
        s.close();
        try {
          await No();
          const o = await yr();
          r = !0, e(o);
        } catch (o) {
          r || (r = !0, t(o));
        }
      }
    });
  });
}
async function un(n, e, t, r = tt) {
  const i = nt(n, !0).put({
    [_r]: e,
    value: t
  });
  return new Ue(i).toPromise(r);
}
async function Do(n, e) {
  const t = nt(n, !1).get(e), r = await new Ue(t).toPromise();
  return r === void 0 ? null : r.value;
}
function hn(n, e, t = tt) {
  const r = nt(n, !0).delete(e);
  return new Ue(r).toPromise(t);
}
class Ir {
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
    const e = yr();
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
        if (s instanceof Error && s.message === be || t++ > Oo)
          throw s;
      }
    }
  }
  /**
   * IndexedDB events do not propagate from the main window to the worker context.  We rely on a
   * postMessage interface to send these events to the worker ourselves.
   */
  async initializeServiceWorkerMessaging() {
    return Lt() ? this.initializeReceiver() : this.initializeSender();
  }
  /**
   * As the worker we should listen to events from the main window.
   */
  async initializeReceiver() {
    this.receiver = et._getInstance(ko()), this.receiver._subscribe("keyChanged", async (e, t) => ({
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
    if (this.activeServiceWorker = await Po(), !this.activeServiceWorker)
      return;
    this.sender = new vo(this.activeServiceWorker);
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
    if (!(!this.sender || !this.activeServiceWorker || Co() !== this.activeServiceWorker))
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
        await un(e, Xe, "1", ln), await hn(e, Xe, ln);
      }), !0) : !1;
    } catch (e) {
      this._lastProbeTimedOut = e instanceof Error && e.message === be;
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
    return this._withPendingWrite(async () => (await this._withRetries((r) => un(r, e, t)), this.localCache[e] = t, this.notifyServiceWorker(e)));
  }
  async _get(e) {
    try {
      const t = await this._withRetries((r) => Do(r, e));
      return this.localCache[e] = t, t;
    } catch (t) {
      if (t instanceof Error && t.message === be && this.localCache[e] != null)
        return this.localCache[e];
      throw t;
    }
  }
  async _remove(e) {
    return this._withPendingWrite(async () => (await this._withRetries((t) => hn(t, e)), delete this.localCache[e], this.notifyServiceWorker(e)));
  }
  async _poll() {
    if (this.isClosing)
      return [];
    try {
      const e = await this._withRetries((i) => {
        const s = nt(i, !1).getAll();
        return new Ue(s).toPromise();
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
      return this.isClosing || He(`Firebase Auth cross-tab polling failed with error: ${e}`), [];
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
    this.stopPolling(), this.pollTimer = setInterval(async () => this._poll(), Ao);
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
Ir.type = "LOCAL";
const Lo = Ir;
function dn(n, e) {
  return T(n, "POST", "/v2/accounts/mfaSignIn:start", w(n, e));
}
const ut = rr("rcb"), Mo = new De(3e4, 6e4);
class Uo {
  constructor() {
    this.hostLanguage = "", this.counter = 0, this.librarySeparatelyLoaded = !!y().grecaptcha?.render;
  }
  load(e, t = "") {
    return u(
      xo(t),
      e,
      "argument-error"
      /* AuthErrorCode.ARGUMENT_ERROR */
    ), this.shouldResolveImmediately(t) && Yt(y().grecaptcha) ? Promise.resolve(y().grecaptcha) : new Promise((r, i) => {
      const s = y().setTimeout(() => {
        i(b(
          e,
          "network-request-failed"
          /* AuthErrorCode.NETWORK_REQUEST_FAILED */
        ));
      }, Mo.get());
      y()[ut] = () => {
        y().clearTimeout(s), delete y()[ut];
        const a = y().grecaptcha;
        if (!a || !Yt(a)) {
          i(b(
            e,
            "internal-error"
            /* AuthErrorCode.INTERNAL_ERROR */
          ));
          return;
        }
        const c = a.render;
        a.render = (l, h) => {
          const f = c(l, h);
          return this.counter++, f;
        }, this.hostLanguage = t, r(a);
      };
      const o = `${Ls()}?${he({
        onload: ut,
        render: "explicit",
        hl: t
      })}`;
      Ot(o).catch(() => {
        clearTimeout(s), i(b(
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
    return !!y().grecaptcha?.render && (e === this.hostLanguage || this.counter > 0 || this.librarySeparatelyLoaded);
  }
}
function xo(n) {
  return n.length <= 6 && /^\s*[a-zA-Z0-9\-]*\s*$/.test(n);
}
class Fo {
  async load(e) {
    return new Vs(e);
  }
  clearedOneInstance() {
  }
}
const Te = "recaptcha", Vo = {
  theme: "light",
  type: "image"
};
class Bo {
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
    ...Vo
  }) {
    this.parameters = r, this.type = Te, this.destroyed = !1, this.widgetId = null, this.tokenChangeListeners = /* @__PURE__ */ new Set(), this.renderPromise = null, this.recaptcha = null, this.auth = U(e), this.isInvisible = this.parameters.size === "invisible", u(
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
    ), this.container = i, this.parameters.callback = this.makeTokenCallback(this.parameters.callback), this._recaptchaLoader = this.auth.settings.appVerificationDisabledForTesting ? new Fo() : new Uo(), this.validateStartingState();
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
        const r = y()[e];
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
      Vn() && !Lt(),
      this.auth,
      "internal-error"
      /* AuthErrorCode.INTERNAL_ERROR */
    ), await Ho(), this.recaptcha = await this._recaptchaLoader.load(this.auth, this.auth.languageCode || void 0);
    const e = await ys(this.auth);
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
function Ho() {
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
class wr {
  constructor(e, t) {
    this.verificationId = e, this.onConfirmation = t;
  }
  confirm(e) {
    const t = Ee._fromVerification(this.verificationId, e);
    return this.onConfirmation(t);
  }
}
async function $o(n, e, t) {
  if (S(n.app))
    return Promise.reject(L(n));
  const r = U(n), i = await Er(r, e, P(t));
  return new wr(i, (s) => ur(r, s));
}
async function Wo(n, e, t) {
  const r = P(n);
  await cr(
    !1,
    r,
    "phone"
    /* ProviderId.PHONE */
  );
  const i = await Er(r.auth, e, P(t));
  return new wr(i, (s) => po(r, s));
}
async function Er(n, e, t) {
  if (!n._getRecaptchaConfig())
    try {
      await zs(n);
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
        return (await ae(
          n,
          s,
          "mfaSmsEnrollment",
          async (l, h) => {
            if (h.phoneEnrollmentInfo.captchaResponse === we) {
              u(
                t?.type === Te,
                l,
                "argument-error"
                /* AuthErrorCode.ARGUMENT_ERROR */
              );
              const f = await ht(l, h, t);
              return cn(l, f);
            }
            return cn(l, h);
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
        return (await ae(
          n,
          o,
          "mfaSmsSignIn",
          async (h, f) => {
            if (f.phoneSignInInfo.captchaResponse === we) {
              u(
                t?.type === Te,
                h,
                "argument-error"
                /* AuthErrorCode.ARGUMENT_ERROR */
              );
              const d = await ht(h, f, t);
              return dn(h, d);
            }
            return dn(h, f);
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
      return (await ae(
        n,
        i,
        "sendVerificationCode",
        async (c, l) => {
          if (l.captchaResponse === we) {
            u(
              t?.type === Te,
              c,
              "argument-error"
              /* AuthErrorCode.ARGUMENT_ERROR */
            );
            const h = await ht(c, l, t);
            return on(c, h);
          }
          return on(c, l);
        },
        "PHONE_PROVIDER"
        /* RecaptchaAuthProvider.PHONE_PROVIDER */
      ).catch((c) => Promise.reject(c))).sessionInfo;
    }
  } finally {
    t?._reset();
  }
}
async function ht(n, e, t) {
  u(
    t.type === Te,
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
function jo(n, e) {
  return e ? B(e) : (u(
    n._popupRedirectResolver,
    n,
    "argument-error"
    /* AuthErrorCode.ARGUMENT_ERROR */
  ), n._popupRedirectResolver);
}
class Mt extends Ze {
  constructor(e) {
    super(
      "custom",
      "custom"
      /* ProviderId.CUSTOM */
    ), this.params = e;
  }
  _getIdTokenResponse(e) {
    return ce(e, this._buildIdpRequest());
  }
  _linkToIdToken(e, t) {
    return ce(e, this._buildIdpRequest(t));
  }
  _getReauthenticationResolver(e) {
    return ce(e, this._buildIdpRequest());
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
function zo(n) {
  return lr(n.auth, new Mt(n), n.bypassAuthState);
}
function qo(n) {
  const { auth: e, user: t } = n;
  return u(
    t,
    e,
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  ), fo(t, new Mt(n), n.bypassAuthState);
}
async function Go(n) {
  const { auth: e, user: t } = n;
  return u(
    t,
    e,
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  ), ar(t, new Mt(n), n.bypassAuthState);
}
class br {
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
        return zo;
      case "linkViaPopup":
      case "linkViaRedirect":
        return Go;
      case "reauthViaPopup":
      case "reauthViaRedirect":
        return qo;
      default:
        k(
          this.auth,
          "internal-error"
          /* AuthErrorCode.INTERNAL_ERROR */
        );
    }
  }
  resolve(e) {
    H(this.pendingPromise, "Pending promise was never set"), this.pendingPromise.resolve(e), this.unregisterAndCleanUp();
  }
  reject(e) {
    H(this.pendingPromise, "Pending promise was never set"), this.pendingPromise.reject(e), this.unregisterAndCleanUp();
  }
  unregisterAndCleanUp() {
    this.eventManager && this.eventManager.unregisterConsumer(this), this.pendingPromise = null, this.cleanUp();
  }
}
const Ko = new De(2e3, 1e4);
class ie extends br {
  constructor(e, t, r, i, s) {
    super(e, t, i, s), this.provider = r, this.authWindow = null, this.pollId = null, ie.currentPopupAction && ie.currentPopupAction.cancel(), ie.currentPopupAction = this;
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
    H(this.filter.length === 1, "Popup operations only handle one event");
    const e = Dt();
    this.authWindow = await this.resolver._openPopup(
      this.auth,
      this.provider,
      this.filter[0],
      // There's always one, see constructor
      e
    ), this.authWindow.associatedEvent = e, this.resolver._originValidation(this.auth).catch((t) => {
      this.reject(t);
    }), this.resolver._isIframeWebStorageSupported(this.auth, (t) => {
      t || this.reject(b(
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
    this.reject(b(
      this.auth,
      "cancelled-popup-request"
      /* AuthErrorCode.EXPIRED_POPUP_REQUEST */
    ));
  }
  cleanUp() {
    this.authWindow && this.authWindow.close(), this.pollId && window.clearTimeout(this.pollId), this.authWindow = null, this.pollId = null, ie.currentPopupAction = null;
  }
  pollUserCancellation() {
    const e = () => {
      if (this.authWindow?.window?.closed) {
        this.pollId = window.setTimeout(
          () => {
            this.pollId = null, this.reject(b(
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
      this.pollId = window.setTimeout(e, Ko.get());
    };
    e();
  }
}
ie.currentPopupAction = null;
const Jo = "pendingRedirect", je = /* @__PURE__ */ new Map();
class Yo extends br {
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
    let e = je.get(this.auth._key());
    if (!e) {
      try {
        const r = await Xo(this.resolver, this.auth) ? await super.execute() : null;
        e = () => Promise.resolve(r);
      } catch (t) {
        e = () => Promise.reject(t);
      }
      je.set(this.auth._key(), e);
    }
    return this.bypassAuthState || je.set(this.auth._key(), () => Promise.resolve(null)), e();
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
async function Xo(n, e) {
  const t = ea(e), r = Zo(n);
  if (!await r._isAvailable())
    return !1;
  const i = await r._get(t) === "true";
  return await r._remove(t), i;
}
function Qo(n, e) {
  je.set(n._key(), e);
}
function Zo(n) {
  return B(n._redirectPersistence);
}
function ea(n) {
  return We(Jo, n.config.apiKey, n.name);
}
async function ta(n, e, t = !1) {
  if (S(n.app))
    return Promise.reject(L(n));
  const r = U(n), i = jo(r, e), o = await new Yo(r, i, t).execute();
  return o && !t && (delete o.user._redirectEventId, await r._persistUserIfCurrent(o.user), await r._setRedirectUser(null, e)), o;
}
const na = 600 * 1e3;
class ra {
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
    }), this.hasHandledPotentialRedirect || !ia(e) || (this.hasHandledPotentialRedirect = !0, t || (this.queuedRedirectEvent = e, t = !0)), t;
  }
  sendToConsumer(e, t) {
    if (e.error && !Tr(e)) {
      const r = e.error.code?.split("auth/")[1] || "internal-error";
      t.onError(b(this.auth, r));
    } else
      t.onAuthEvent(e);
  }
  isEventForConsumer(e, t) {
    const r = t.eventId === null || !!e.eventId && e.eventId === t.eventId;
    return t.filter.includes(e.type) && r;
  }
  hasEventBeenHandled(e) {
    return Date.now() - this.lastProcessedEventTime >= na && this.cachedEventUids.clear(), this.cachedEventUids.has(fn(e));
  }
  saveEventToCache(e) {
    this.cachedEventUids.add(fn(e)), this.lastProcessedEventTime = Date.now();
  }
}
function fn(n) {
  return [n.type, n.eventId, n.sessionId, n.tenantId].filter((e) => e).join("-");
}
function Tr({ type: n, error: e }) {
  return n === "unknown" && e?.code === "auth/no-auth-event";
}
function ia(n) {
  switch (n.type) {
    case "signInViaRedirect":
    case "linkViaRedirect":
    case "reauthViaRedirect":
      return !0;
    case "unknown":
      return Tr(n);
    default:
      return !1;
  }
}
async function sa(n, e = {}) {
  return T(n, "GET", "/v1/projects", e);
}
const oa = /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/, aa = /^https?/;
async function ca(n) {
  if (n.config.emulator)
    return;
  const { authorizedDomains: e } = await sa(n);
  for (const t of e)
    try {
      if (la(t))
        return;
    } catch {
    }
  k(
    n,
    "unauthorized-domain"
    /* AuthErrorCode.INVALID_ORIGIN */
  );
}
function la(n) {
  const e = wt(), { protocol: t, hostname: r } = new URL(e);
  if (n.startsWith("chrome-extension://")) {
    const o = new URL(n);
    return o.hostname === "" && r === "" ? t === "chrome-extension:" && n.replace("chrome-extension://", "") === e.replace("chrome-extension://", "") : t === "chrome-extension:" && o.hostname === r;
  }
  if (!aa.test(t))
    return !1;
  if (oa.test(n))
    return r === n;
  const i = n.replace(/\./g, "\\.");
  return new RegExp("^(.+\\." + i + "|" + i + ")$", "i").test(r);
}
const ua = new De(3e4, 6e4);
function pn() {
  const n = y().___jsl;
  if (n?.H) {
    for (const e of Object.keys(n.H))
      if (n.H[e].r = n.H[e].r || [], n.H[e].L = n.H[e].L || [], n.H[e].r = [...n.H[e].L], n.CP)
        for (let t = 0; t < n.CP.length; t++)
          n.CP[t] = null;
  }
}
function ha(n) {
  return new Promise((e, t) => {
    function r() {
      pn(), gapi.load("gapi.iframes", {
        callback: () => {
          e(gapi.iframes.getContext());
        },
        ontimeout: () => {
          pn(), t(b(
            n,
            "network-request-failed"
            /* AuthErrorCode.NETWORK_REQUEST_FAILED */
          ));
        },
        timeout: ua.get()
      });
    }
    if (y().gapi?.iframes?.Iframe)
      e(gapi.iframes.getContext());
    else if (y().gapi?.load)
      r();
    else {
      const i = rr("iframefcb");
      return y()[i] = () => {
        gapi.load ? r() : t(b(
          n,
          "network-request-failed"
          /* AuthErrorCode.NETWORK_REQUEST_FAILED */
        ));
      }, Ot(`${Us()}?onload=${i}`).catch((s) => t(s));
    }
  }).catch((e) => {
    throw ze = null, e;
  });
}
let ze = null;
function da(n) {
  return ze = ze || ha(n), ze;
}
const fa = new De(5e3, 15e3), pa = "__/auth/iframe", ma = "emulator/auth/iframe", ga = {
  style: {
    position: "absolute",
    top: "-100px",
    width: "1px",
    height: "1px"
  },
  "aria-hidden": "true",
  tabindex: "-1"
}, _a = /* @__PURE__ */ new Map([
  ["identitytoolkit.googleapis.com", "p"],
  // production
  ["staging-identitytoolkit.sandbox.googleapis.com", "s"],
  // staging
  ["test-identitytoolkit.sandbox.googleapis.com", "t"]
  // test
]);
function ya(n) {
  const e = n.config;
  u(
    e.authDomain,
    n,
    "auth-domain-config-required"
    /* AuthErrorCode.MISSING_AUTH_DOMAIN */
  );
  const t = e.emulator ? kt(e, ma) : `https://${n.config.authDomain}/${pa}`, r = {
    apiKey: e.apiKey,
    appName: n.name,
    v: Ne
  }, i = _a.get(n.config.apiHost);
  i && (r.eid = i);
  const s = n._getFrameworks();
  return s.length && (r.fw = s.join(",")), `${t}?${he(r).slice(1)}`;
}
async function Ia(n) {
  const e = await da(n), t = y().gapi;
  return u(
    t,
    n,
    "internal-error"
    /* AuthErrorCode.INTERNAL_ERROR */
  ), e.open({
    where: document.body,
    url: ya(n),
    messageHandlersFilter: t.iframes.CROSS_ORIGIN_IFRAMES_FILTER,
    attributes: ga,
    dontclear: !0
  }, (r) => new Promise(async (i, s) => {
    await r.restyle({
      // Prevent iframe from closing on mouse out.
      setHideOnLeave: !1
    });
    const o = b(
      n,
      "network-request-failed"
      /* AuthErrorCode.NETWORK_REQUEST_FAILED */
    ), a = y().setTimeout(() => {
      s(o);
    }, fa.get());
    function c() {
      y().clearTimeout(a), i(r);
    }
    r.ping(c).then(c, () => {
      s(o);
    });
  }));
}
const wa = {
  location: "yes",
  resizable: "yes",
  statusbar: "yes",
  toolbar: "no"
}, Ea = 500, ba = 600, Ta = "_blank", va = "http://localhost";
class mn {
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
function Sa(n, e, t, r = Ea, i = ba) {
  const s = Math.max((window.screen.availHeight - i) / 2, 0).toString(), o = Math.max((window.screen.availWidth - r) / 2, 0).toString();
  let a = "";
  const c = {
    ...wa,
    width: r.toString(),
    height: i.toString(),
    top: s,
    left: o
  }, l = I().toLowerCase();
  t && (a = Yn(l) ? Ta : t), Kn(l) && (e = e || va, c.scrollbars = "yes");
  const h = Object.entries(c).reduce((d, [g, _]) => `${d}${g}=${_},`, "");
  if (Ps(l) && a !== "_self")
    return Pa(e || "", a), new mn(null);
  const f = window.open(e || "", a, h);
  u(
    f,
    n,
    "popup-blocked"
    /* AuthErrorCode.POPUP_BLOCKED */
  );
  try {
    f.focus();
  } catch {
  }
  return new mn(f);
}
function Pa(n, e) {
  const t = document.createElement("a");
  t.href = n, t.target = e;
  const r = document.createEvent("MouseEvent");
  r.initMouseEvent("click", !0, !0, window, 1, 0, 0, 0, 0, !1, !1, !1, !1, 1, null), t.dispatchEvent(r);
}
const Ca = "__/auth/handler", ka = "emulator/auth/handler", Ra = encodeURIComponent("fac");
async function gn(n, e, t, r, i, s) {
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
    v: Ne,
    eventId: i
  };
  if (e instanceof sr) {
    e.setDefaultLanguage(n.languageCode), o.providerId = e.providerId || "", jr(e.getCustomParameters()) || (o.customParameters = JSON.stringify(e.getCustomParameters()));
    for (const [h, f] of Object.entries({}))
      o[h] = f;
  }
  if (e instanceof Me) {
    const h = e.getScopes().filter((f) => f !== "");
    h.length > 0 && (o.scopes = h.join(","));
  }
  n.tenantId && (o.tid = n.tenantId);
  const a = o;
  for (const h of Object.keys(a))
    a[h] === void 0 && delete a[h];
  const c = await n._getAppCheckToken(), l = c ? `#${Ra}=${encodeURIComponent(c)}` : "";
  return `${Aa(n)}?${he(a).slice(1)}${l}`;
}
function Aa({ config: n }) {
  return n.emulator ? kt(n, ka) : `https://${n.authDomain}/${Ca}`;
}
const dt = "webStorageSupport";
class Oa {
  constructor() {
    this.eventManagers = {}, this.iframes = {}, this.originValidationPromises = {}, this._redirectPersistence = mr, this._completeRedirectFn = ta, this._overrideRedirectResult = Qo;
  }
  // Wrapping in async even though we don't await anywhere in order
  // to make sure errors are raised as promise rejections
  async _openPopup(e, t, r, i) {
    H(this.eventManagers[e._key()]?.manager, "_initialize() not called before _openPopup()");
    const s = await gn(e, t, r, wt(), i);
    return Sa(e, s, Dt());
  }
  async _openRedirect(e, t, r, i) {
    await this._originValidation(e);
    const s = await gn(e, t, r, wt(), i);
    return So(s), new Promise(() => {
    });
  }
  _initialize(e) {
    const t = e._key();
    if (this.eventManagers[t]) {
      const { manager: i, promise: s } = this.eventManagers[t];
      return i ? Promise.resolve(i) : (H(s, "If manager is not set, promise should be"), s);
    }
    const r = this.initAndGetManager(e);
    return this.eventManagers[t] = { promise: r }, r.catch(() => {
      delete this.eventManagers[t];
    }), r;
  }
  async initAndGetManager(e) {
    const t = await Ia(e), r = new ra(e);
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
    this.iframes[e._key()].send(dt, { type: dt }, (i) => {
      const s = i?.[0]?.[dt];
      s !== void 0 && t(!!s), k(
        e,
        "internal-error"
        /* AuthErrorCode.INTERNAL_ERROR */
      );
    }, gapi.iframes.CROSS_ORIGIN_IFRAMES_FILTER);
  }
  _originValidation(e) {
    const t = e._key();
    return this.originValidationPromises[t] || (this.originValidationPromises[t] = ca(e)), this.originValidationPromises[t];
  }
  get _shouldInitProactively() {
    return tr() || Jn() || At();
  }
}
const Na = Oa;
var _n = "@firebase/auth", yn = "1.13.11";
class Da {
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
function La(n) {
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
function Ma(n) {
  Pe(new ue(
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
        sdkClientVersion: nr(n)
      }, l = new Ns(r, i, s, c);
      return Gs(l, t), l;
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
  })), Pe(new ue(
    "auth-internal",
    (e) => {
      const t = U(e.getProvider(
        "auth"
        /* _ComponentName.AUTH */
      ).getImmediate());
      return ((r) => new Da(r))(t);
    },
    "PRIVATE"
    /* ComponentType.PRIVATE */
  ).setInstantiationMode(
    "EXPLICIT"
    /* InstantiationMode.EXPLICIT */
  )), se(_n, yn, La(n)), se(_n, yn, "esm2020");
}
function Ua() {
  return document.getElementsByTagName("head")?.[0] ?? document;
}
function xa(n) {
  return new Promise((e, t) => {
    const r = document.createElement("script");
    try {
      as(r, n);
    } catch (i) {
      t(i);
      return;
    }
    r.onload = e, r.onerror = (i) => {
      const s = b(
        "internal-error"
        /* AuthErrorCode.INTERNAL_ERROR */
      );
      s.customData = i, t(s);
    }, r.type = "text/javascript", r.charset = "UTF-8", Ua().appendChild(r);
  });
}
const Fa = 300, Va = Sn("authIdTokenMaxAge") || Fa;
let In = null;
const Ba = (n) => async (e) => {
  const t = e && await e.getIdTokenResult(), r = t && ((/* @__PURE__ */ new Date()).getTime() - Date.parse(t.issuedAtTime)) / 1e3;
  if (r && r > Va)
    return;
  const i = t?.token;
  In !== i && (In = i, await fetch(n, {
    method: i ? "POST" : "DELETE",
    headers: i ? {
      Authorization: `Bearer ${i}`
    } : {}
  }));
};
function Ha(n = Nn()) {
  const e = An(n, "auth");
  if (e.isInitialized())
    return e.getImmediate();
  const t = qs(n, {
    popupRedirectResolver: Na,
    persistence: [
      Lo,
      bo,
      mr
    ]
  }), r = Sn("authTokenSyncURL");
  if (r && typeof isSecureContext == "boolean" && isSecureContext) {
    const s = new URL(r, location.origin);
    if (location.origin === s.origin) {
      const o = Ba(s.toString());
      Io(t, o, () => o(t.currentUser)), yo(t, (a) => o(a));
    }
  }
  const i = Lr("auth");
  return i && Ks(t, `http://${i}`), t;
}
Ds({
  loadJS: xa,
  gapiScript: "https://apis.google.com/js/api.js",
  recaptchaV2Script: "https://www.google.com/recaptcha/api.js",
  recaptchaEnterpriseScript: "https://www.google.com/recaptcha/enterprise.js?render="
});
Ma(
  "Browser"
  /* ClientPlatform.BROWSER */
);
const $a = "https://nrtvvddlnreqskzqksss.supabase.co", Wa = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ydHZ2ZGRsbnJlcXNrenFrc3NzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2NDU5MzUsImV4cCI6MjExMTIyMTkzNX0.Z6MFpPUTTnoL_hRrHXL6rnyZqogyrz7YNLPTiwof9tA", ye = {
  apiKey: "AIzaSyAAG67uPgEQLuqr0P2r5WQ9sgbQif7daLU",
  authDomain: "primegram-86331.firebaseapp.com",
  projectId: "primegram-86331",
  appId: "1:897353327893:web:51ba7c56cd8220c8e2f51c"
}, qe = !!(ye.apiKey && ye.authDomain && ye.projectId && ye.appId);
class J extends Error {
  constructor() {
    super(...arguments), this.billing = !1;
  }
}
const vr = {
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
  "auth/operation-not-allowed": "This sign-in method isn't switched on in Firebase yet.",
  "auth/unauthorized-domain": "This site isn't authorised in Firebase yet.",
  "auth/network-request-failed": "No connection. Check your internet and try again.",
  "auth/billing-not-enabled": "Live SMS codes need Firebase's Blaze plan. A Firebase test number still works."
}, xe = (n) => {
  if (n instanceof J) return n;
  const e = n?.code || "", t = e === "auth/billing-not-enabled" || /billing[-_ ]not[-_ ]enabled/i.test(String(n?.message)), r = new J(vr[t ? "auth/billing-not-enabled" : e] || n?.message || "Something went wrong. Try again.");
  return r.billing = t, r;
};
let ft = null;
const Ut = () => {
  if (!qe) throw new J("Verification isn't switched on yet.");
  return ft || (ft = Ha(Ki().length ? Nn() : On(ye))), ft;
}, xt = () => {
  try {
    const n = JSON.parse(localStorage.getItem("aurora-chat-auth") || "null");
    return n?.access_token ? n : null;
  } catch {
    return null;
  }
}, ja = () => !!xt();
async function Sr(n, e = {}) {
  const t = xt();
  if (!t) throw new J("Please sign in first.");
  return fetch(`${$a}${n}`, { ...e, headers: { apikey: Wa, Authorization: `Bearer ${t.access_token}`, "Content-Type": "application/json", ...e.headers || {} } });
}
async function za() {
  const n = xt();
  if (!n) return { email: !1, phone: !1 };
  try {
    const e = JSON.parse(atob(n.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub, t = await Sr(`/rest/v1/profiles?select=email_verified,phone_verified&user_id=eq.${e}`), [r] = await t.json();
    return { email: !!r?.email_verified, phone: !!r?.phone_verified };
  } catch {
    return { email: !1, phone: !1 };
  }
}
async function Ft(n) {
  const e = await n.getIdToken(!0), t = await Sr("/functions/v1/firebase-verify-sync", { method: "POST", body: JSON.stringify({ idToken: e }) }), r = await t.json().catch(() => ({}));
  if (!t.ok) throw new J(r.error || "Could not save your verification.");
  return r;
}
async function qa(n, e) {
  const t = Ut();
  try {
    let r;
    try {
      r = (await mo(t, n, e)).user;
    } catch (i) {
      if (i.code !== "auth/email-already-in-use") throw i;
      r = (await go(t, n, e)).user;
    }
    return r.emailVerified ? (await Ft(r), !0) : (await _o(r), !1);
  } catch (r) {
    throw xe(r);
  }
}
async function Ga() {
  const n = Ut().currentUser;
  if (!n) throw new J("Send the verification link first.");
  try {
    return await n.reload(), n.emailVerified ? (await Ft(n), !0) : !1;
  } catch (e) {
    throw xe(e);
  }
}
const Ka = (n, e) => {
  const t = e.replace(/[^\d+]/g, "");
  return t.startsWith("+") ? t : `${n}${t.replace(/^0+/, "")}`;
};
let ve = null, Ge = null;
const bt = () => {
  try {
    ve?.clear();
  } catch {
  }
  ve = null;
};
async function Ja(n, e) {
  if (!/^\+[1-9]\d{7,14}$/.test(n)) throw new J(vr["auth/invalid-phone-number"]);
  const t = Ut();
  try {
    bt(), ve = new Bo(t, e, { size: "invisible" });
    const r = t.currentUser;
    Ge = r && !r.phoneNumber ? await Wo(r, n, ve) : await $o(t, n, ve);
  } catch (r) {
    throw bt(), xe(r);
  }
}
async function Ya(n) {
  if (!Ge) throw new J("Send a code first.");
  try {
    const e = await Ge.confirm(n), t = await Ft(e.user);
    return Ge = null, bt(), t.phone || e.user.phoneNumber || "";
  } catch (e) {
    throw xe(e);
  }
}
const Xa = [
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
], Qa = `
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
.acpv .otp{display:flex;gap:6px;margin-top:8px}.acpv .otp input{text-align:center;font-size:18px;font-weight:700;padding:10px 0;min-width:0}
`, p = (n, e = {}, ...t) => {
  const r = document.createElement(n), { class: i, ...s } = e;
  return i && (r.className = i), Object.assign(r, s), t.forEach((o) => r.append(o)), r;
};
function Za(n) {
  if (n.dataset.acpv) return;
  n.dataset.acpv = "1", document.getElementById("acpv-css") || document.head.append(p("style", { id: "acpv-css", textContent: Qa }));
  const e = p("div", { class: "acpv" });
  n.append(e);
  let t = !1, r = !1, i = !1, s = !1, o = "", a = "", c = !1, l = "", h = "", f = "+254", d = "";
  const g = Array(6).fill(""), _ = [], R = async (E, A) => {
    o = E, a = "", ne();
    try {
      await A();
    } catch (O) {
      const N = xe(O);
      N.billing ? c = !0 : a = N.message;
    }
    o = "", ne();
  }, ne = () => {
    if (e.replaceChildren(), e.append(p("h3", {}, "🛡️ Account security", t && r ? p("span", { class: "ok", textContent: "· Fully verified" }) : "")), !ja()) {
      e.append(p("p", { class: "mute", textContent: "Sign in to verify your email and phone." }));
      return;
    }
    qe || e.append(p("p", { class: "note", textContent: "Verification isn't switched on yet." })), c && e.append(p("p", { class: "note", textContent: "Live SMS codes need Firebase's Blaze plan, which isn't on for this project. Email still works, and a Firebase test number can complete phone verification." })), a && e.append(p("p", { class: "err", textContent: a }));
    const E = p("div", { class: "step" }, p("b", {}, "✉️ Step 1 · Email verified ", t ? p("span", { class: "ok", textContent: "✓" }) : ""));
    if (t) E.append(p("span", { class: "mute", textContent: "Your email is verified." }));
    else {
      const O = p("input", { type: "email", placeholder: "you@example.com", value: l, autocomplete: "email" });
      O.oninput = () => l = O.value;
      const N = p("input", { type: "password", placeholder: "Choose a password for this check (6+ characters)", value: h, autocomplete: "new-password" });
      N.oninput = () => h = N.value;
      const fe = p("button", { textContent: o === "link" ? "Sending…" : "Send verification link", disabled: !qe || !!o });
      if (fe.onclick = () => R("link", async () => {
        await qa(l.trim(), h) ? t = !0 : i = !0;
      }), E.append(p("div", { class: "row" }, O), p("div", { class: "row" }, N), p("div", { class: "row" }, fe)), i) {
        const $ = p("button", { textContent: o === "chk" ? "Checking…" : "I've clicked the link — check status", disabled: !!o });
        $.onclick = () => R("chk", async () => {
          await Ga() ? t = !0 : a = "Not verified yet. Open the link in your email, then tap again.";
        }), E.append(p("div", { class: "row" }, $));
      }
    }
    e.append(E);
    const A = p("div", { class: "step" }, p("b", {}, "📱 Step 2 · Phone verified ", r ? p("span", { class: "ok", textContent: "✓" }) : ""));
    if (r) A.append(p("span", { class: "mute", textContent: "Your phone number is verified and kept private." }));
    else {
      const O = p("select", { ariaLabel: "Country code" });
      Xa.forEach(([$, Fe]) => O.append(p("option", { value: $, textContent: Fe, selected: $ === f }))), O.onchange = () => f = O.value;
      const N = p("input", { type: "tel", placeholder: "712 345 678", value: d, autocomplete: "tel-national" });
      N.oninput = () => d = N.value;
      const fe = p("button", { textContent: o === "otp" ? "Sending…" : s ? "Resend 6-digit code" : "Send 6-digit code", disabled: !qe || !!o });
      if (fe.onclick = () => R("otp", async () => {
        await Ja(Ka(f, d), "acpv-recaptcha"), s = !0, g.fill(""), setTimeout(() => _[0]?.focus(), 50);
      }), A.append(p("div", { class: "row" }, O, N), p("div", { class: "row" }, fe)), s) {
        const $ = p("div", { class: "otp" });
        _.length = 0;
        const Fe = (v) => R("confirm", async () => {
          await Ya(v), r = !0;
        });
        for (let v = 0; v < 6; v++) {
          const re = p("input", { inputMode: "numeric", maxLength: 6, value: g[v], autocomplete: v === 0 ? "one-time-code" : "off" });
          re.oninput = () => {
            const D = re.value.replace(/\D/g, "");
            if (D.length > 1) {
              D.slice(0, 6).split("").forEach((Vt, rt) => {
                g[rt] = Vt, _[rt] && (_[rt].value = Vt);
              }), _[Math.min(D.length, 5)]?.focus(), D.length >= 6 && Fe(D.slice(0, 6));
              return;
            }
            g[v] = D, re.value = D, D && v < 5 && _[v + 1].focus(), g.every(Boolean) && Fe(g.join(""));
          }, re.onkeydown = (D) => {
            D.key === "Backspace" && !g[v] && v > 0 && _[v - 1].focus();
          }, _.push(re), $.append(re);
        }
        A.append($), o === "confirm" && A.append(p("p", { class: "mute", textContent: "Checking code…" }));
      }
    }
    A.append(p("div", { id: "acpv-recaptcha" })), e.append(A);
  };
  ne(), za().then((E) => {
    t = E.email, r = E.phone, o || ne();
  });
}
export {
  Za as mount
};
