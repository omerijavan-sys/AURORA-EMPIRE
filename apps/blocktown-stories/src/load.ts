/** Loads a part of the app once. A dropped connection is tried again; after three failures the next call starts afresh. */
function once<T>(get: () => Promise<T>): () => Promise<T> {
  let going: Promise<T> | null = null;
  const attempt = async (n: number): Promise<T> => {
    try { return await get(); } catch (e) {
      if (n >= 3) throw e;
      await new Promise((r) => setTimeout(r, n * 1500));
      return attempt(n + 1);
    }
  };
  return () => (going ??= attempt(1).catch((e) => { going = null; throw e; }));
}

/** The interface of the studio: small. */
export const loadStudio = once(() => import('./ui/App'));
/** The 3D town and the video maker: big. */
export const loadEngine = once(() => import('./engine'));

/** Somebody is signed in or about to be: fetch it all, what they see first comes first. */
export const getReady = () => {
  new Image().src = './poster.webp';
  void loadStudio().then(loadEngine).catch(() => undefined);
};
