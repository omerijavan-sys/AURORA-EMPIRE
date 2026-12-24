// Chat folders: quick filters over the chat list.
export type Folder = "all" | "unread" | "groups" | "people";

export function inFolder(f: Folder, c: { is_group: boolean; unread?: number }): boolean {
  if (f === "unread") return (c.unread ?? 0) > 0;
  if (f === "groups") return c.is_group;
  if (f === "people") return !c.is_group;
  return true;
}
