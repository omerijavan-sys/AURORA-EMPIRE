import type { Message } from "./types";
import { clock } from "./util";

/** One line describing a message, for chat lists and replies. */
export function preview(m: Message | null | undefined): string {
  if (!m) return "";
  if (m.unreadable && m.kind === "text") return "🔒 Encrypted message";
  if (m.media_meta?.poll) return `📊 ${m.body ?? "Poll"}`;
  if (m.media_meta?.location) return "📍 Location";
  if (m.media_meta?.contact) return `👤 ${m.media_meta.contact.name ?? "Contact"}`;
  if (m.media_meta?.view_once && (m.kind === "image" || m.kind === "video")) return m.kind === "image" ? "① Photo" : "① Video";
  switch (m.kind) {
    case "image":
      return "📷 Photo" + (m.body ? ` · ${m.body}` : "");
    case "video":
      return "🎥 Video" + (m.body ? ` · ${m.body}` : "");
    case "audio":
      return `🎤 Voice note (${clock(m.media_meta?.duration ?? 0)})`;
    case "document":
      return `📄 ${m.media_meta?.name ?? "Document"}`;
    default:
      return m.body ?? "";
  }
}
