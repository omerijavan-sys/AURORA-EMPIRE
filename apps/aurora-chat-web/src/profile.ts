import { sbFetch, myId, session, SUPABASE_URL } from "./verify";

export interface Me { display_name: string; username: string; avatar_url: string | null }

/** Name, @username and photo live on the Primegram profile; Aurora Chat copies them, so we edit the Primegram row and re-sync. */
export async function loadMe(): Promise<Me | null> {
  const uid = myId();
  if (!uid) return null;
  const r = await sbFetch(`/rest/v1/profiles?select=display_name,username,avatar_url&user_id=eq.${uid}`);
  const [row] = await r.json().catch(() => []);
  return row ? { display_name: row.display_name || "", username: row.username || "", avatar_url: row.avatar_url || null } : null;
}

const resize = (file: File, max = 512): Promise<Blob> => new Promise((resolve, reject) => {
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = () => {
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't read that photo."))), "image/jpeg", 0.85);
  };
  img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file isn't a photo.")); };
  img.src = url;
});

export async function uploadAvatar(file: File): Promise<string> {
  const uid = myId(), s = session();
  if (!uid || !s) throw new Error("Please sign in first.");
  const blob = await resize(file);
  const path = `${uid}/${Date.now()}.jpg`;
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/ac-avatars/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${s.access_token}`, "Content-Type": "image/jpeg", "x-upsert": "false" },
    body: blob,
  });
  if (!r.ok) throw new Error("Couldn't upload your photo. Try a smaller one.");
  return `${SUPABASE_URL}/storage/v1/object/public/ac-avatars/${path}`;
}

export async function saveMe(patch: Partial<Me>): Promise<void> {
  const uid = myId();
  if (!uid) throw new Error("Please sign in first.");
  const body: Record<string, unknown> = {};
  if (patch.display_name !== undefined) {
    const n = patch.display_name.trim();
    if (n.length < 1 || n.length > 50) throw new Error("Your name must be 1 to 50 characters.");
    body.display_name = n;
  }
  if (patch.username !== undefined) {
    const u = patch.username.trim().replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(u)) throw new Error("Username: 3 to 20 letters, numbers or underscores.");
    body.username = u;
  }
  if (patch.avatar_url !== undefined) body.avatar_url = patch.avatar_url;
  const r = await sbFetch(`/rest/v1/profiles?user_id=eq.${uid}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(body) });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new Error(e.code === "23505" ? "That username is taken. Try another." : "Couldn't save. Try again.");
  }
  await sbFetch("/rest/v1/rpc/ac_ensure_profile", { method: "POST", body: "{}" }); // copy the change into Aurora Chat
}
