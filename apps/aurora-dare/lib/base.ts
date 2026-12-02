/** Folder the game is served from when it shares a website, such as "/dare". Empty at the top of a site. */
export const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** The public address of the game. The Android app uses it in invites, because its own pages have no public address. */
export const PUBLIC_URL = process.env.NEXT_PUBLIC_PUBLIC_URL ?? "";
