// Clears the last build from ../../chat before a new one, but keeps phone-verify.js,
// which apps/aurora-chat-web builds into the same folder.
import { readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const assets = fileURLToPath(new URL("../../../chat/assets/", import.meta.url));
for (const name of readdirSync(assets)) {
  if (name !== "phone-verify.js") rmSync(assets + name);
}
