import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";

// Obsidian: near-black panels, warm gold/crimson accents, cool secondary tones for contrast.
export const obsidianTheme = EditorView.theme(
  {
    "&": { color: "#e4e4e7", backgroundColor: "#0D0D10", height: "100%", fontSize: "13px" },
    ".cm-scroller": { fontFamily: 'ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace', lineHeight: "1.6" },
    ".cm-content": { caretColor: "#F59E0B", padding: "10px 0" },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "#F59E0B", borderLeftWidth: "2px" },
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {
      backgroundColor: "rgba(245, 158, 11, 0.22) !important",
    },
    ".cm-activeLine": { backgroundColor: "rgba(255, 255, 255, 0.035)" },
    ".cm-gutters": { backgroundColor: "#0D0D10", color: "#52525b", border: "none", paddingRight: "4px" },
    ".cm-activeLineGutter": { backgroundColor: "transparent", color: "#F59E0B" },
    ".cm-foldPlaceholder": { backgroundColor: "rgba(255,255,255,.08)", border: "none", color: "#a1a1aa" },
    ".cm-matchingBracket": { backgroundColor: "rgba(239, 68, 68, 0.25)", outline: "none" },
    ".cm-searchMatch": { backgroundColor: "rgba(245, 158, 11, 0.25)" },
    ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "rgba(239, 68, 68, 0.35)" },
    ".cm-tooltip": { backgroundColor: "#16161b", border: "1px solid rgba(255,255,255,.1)", borderRadius: "10px", overflow: "hidden" },
    ".cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: "rgba(239, 68, 68, 0.25)", color: "#fff" },
    ".cm-panels": { backgroundColor: "#111114", color: "#e4e4e7", borderTop: "1px solid rgba(255,255,255,.08)" },
    ".cm-panel input, .cm-panel button": { color: "#e4e4e7" },
    ".cm-textfield": { backgroundColor: "#0D0D10", border: "1px solid rgba(255,255,255,.12)", borderRadius: "6px" },
    ".cm-button": { backgroundImage: "none", backgroundColor: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.12)", borderRadius: "6px" },
  },
  { dark: true },
);

export const obsidianHighlight = syntaxHighlighting(
  HighlightStyle.define([
    { tag: [t.keyword, t.modifier, t.controlKeyword, t.operatorKeyword], color: "#F87171" },
    { tag: [t.definitionKeyword, t.moduleKeyword], color: "#FB7185" },
    { tag: [t.string, t.special(t.string), t.regexp], color: "#FCD34D" },
    { tag: [t.number, t.bool, t.null, t.atom], color: "#FDBA74" },
    { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "#7DD3FC" },
    { tag: [t.definition(t.variableName), t.definition(t.propertyName)], color: "#F4F4F5" },
    { tag: [t.typeName, t.className, t.namespace], color: "#C4B5FD" },
    { tag: [t.propertyName, t.attributeName], color: "#FDE68A" },
    { tag: [t.tagName, t.angleBracket], color: "#F87171" },
    { tag: [t.comment, t.lineComment, t.blockComment], color: "#71717A", fontStyle: "italic" },
    { tag: [t.operator, t.punctuation, t.separator], color: "#A1A1AA" },
    { tag: [t.heading], color: "#F59E0B", fontWeight: "700" },
    { tag: [t.link, t.url], color: "#7DD3FC", textDecoration: "underline" },
    { tag: [t.invalid], color: "#ef4444" },
    { tag: [t.self, t.special(t.variableName)], color: "#FB923C" },
  ]),
);
