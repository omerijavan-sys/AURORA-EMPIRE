import type { Message } from "./types";
import { clock } from "./util";
import { t } from "./i18n";

/** One line describing a message, for chat lists and replies. */
export function preview(m: Message | null | undefined): string {
  if (!m) return "";
  if (m.unreadable && m.kind === "text") return "🔒 " + t("Encrypted message");
  if (m.media_meta?.poll) return `📊 ${m.body ?? t("Poll")}`;
  if (m.media_meta?.location) return "📍 " + t("Location");
  if (m.media_meta?.contact) return `👤 ${m.media_meta.contact.name ?? t("Contact")}`;
  if (m.media_meta?.view_once && (m.kind === "image" || m.kind === "video")) return m.kind === "image" ? "① " + t("Photo") : "① " + t("Video");
  switch (m.kind) {
    case "image":
      return "📷 " + t("Photo") + (m.body ? ` · ${m.body}` : "");
    case "video":
      return "🎥 " + t("Video") + (m.body ? ` · ${m.body}` : "");
    case "audio":
      return `🎤 ${t("Voice note")} (${clock(m.media_meta?.duration ?? 0)})`;
    case "document":
      return `📄 ${m.media_meta?.name ?? t("Document")}`;
    default:
      return m.body ?? "";
  }
}
