// Aurora AI 3.8: reading documents on the device (Word, Excel, PowerPoint, text) and the note Aurora is sent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { docKind, docsNote, readDocText, unxml } from "../src/lib/docText.ts";

// A tiny zip writer (stored entries) so the test needs no files on disk.
function zip(files: Record<string, string>): Uint8Array {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], central: Uint8Array[] = [];
  let off = 0;
  const crc = (d: Uint8Array) => { let c = ~0; for (const x of d) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  for (const [name, text] of Object.entries(files)) {
    const n = enc.encode(name), d = enc.encode(text), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint32(14, crc(d), true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint32(16, crc(d), true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
    parts.push(new Uint8Array(h.buffer), n, d); central.push(new Uint8Array(c.buffer), n);
    off += 30 + n.length + d.length;
  }
  const size = central.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, Object.keys(files).length, true); e.setUint16(10, Object.keys(files).length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  const all = [...parts, ...central, new Uint8Array(e.buffer)], out = new Uint8Array(all.reduce((s, x) => s + x.length, 0));
  let p = 0; for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}
const file = (name: string, data: Uint8Array | string, type = "") => Object.assign(new Blob([data], { type }), { name });

test("knows which files it can read", () => {
  assert.equal(docKind("Report.PDF"), "pdf");
  assert.equal(docKind("cv.docx"), "docx");
  assert.equal(docKind("sales.xlsx"), "xlsx");
  assert.equal(docKind("deck.pptx"), "pptx");
  assert.equal(docKind("notes.md"), "text");
  assert.equal(docKind("data", "text/csv"), "text");
  assert.equal(docKind("photo.jpg", "image/jpeg"), null);
  assert.equal(docKind("old.doc"), null);
});

test("reads Word paragraphs, tabs, line breaks and table rows", async () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>Hello</w:t></w:r><w:r><w:t xml:space="preserve"> world &amp; friends</w:t></w:r></w:p><w:p><w:r><w:t>Line</w:t><w:tab/><w:t>two</w:t><w:br/><w:t>three</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>A1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>B1</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>';
  const r = await readDocText(file("a.docx", zip({ "word/document.xml": xml })));
  assert.match(r.text, /^Hello world & friends\nLine\ttwo\nthree/);
  assert.match(r.text, /A1\s*\n?\s*B1/);
  assert.equal(r.truncated, false);
});

test("reads every Excel sheet with its name, shared and inline strings, and empty cells", async () => {
  const r = await readDocText(file("s.xlsx", zip({
    "xl/workbook.xml": '<workbook><sheets><sheet name="Sales" sheetId="1"/><sheet name="Costs &amp; fees" sheetId="2"/></sheets></workbook>',
    "xl/sharedStrings.xml": "<sst><si><t>Item</t></si><si><t>Price</t></si><si><r><t>Su</t></r><r><t>gar</t></r></si></sst>",
    "xl/worksheets/sheet2.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Rent</t></is></c><c r="B1"><v>5000</v></c></row></sheetData></worksheet>',
    "xl/worksheets/sheet1.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="C2"><v>200</v></c></row></sheetData></worksheet>',
  })));
  assert.equal(r.text, "Sheet: Sales\nItem\tPrice\nSugar\t\t200\n\nSheet: Costs & fees\nRent\t5000");
});

test("reads PowerPoint slides in order", async () => {
  const s = (t: string) => `<p:sld><a:p><a:r><a:t>${t}</a:t></a:r></a:p><a:p><a:r><a:t>Point</a:t></a:r></a:p></p:sld>`;
  const r = await readDocText(file("d.pptx", zip({ "ppt/slides/slide10.xml": s("Ten"), "ppt/slides/slide2.xml": s("Two"), "ppt/slides/slide1.xml": s("One") })));
  assert.equal(r.pages, 3);
  assert.deepEqual(r.text.split("\n\n").map((x) => x.split("\n")[1]), ["One", "Two", "Ten"]);
});

test("reads deflated entries (real Office files)", async () => {
  const deflate = async (s: string) => new Uint8Array(await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
  const xml = "<w:p><w:r><w:t>Squeezed text</w:t></w:r></w:p>";
  const d = await deflate(xml), n = new TextEncoder().encode("word/document.xml");
  // a stored zip, then switched to method 8 with the deflated bytes
  const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(8, 8, true); h.setUint32(18, d.length, true); h.setUint16(26, n.length, true);
  const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(10, 8, true); c.setUint32(20, d.length, true); c.setUint16(28, n.length, true);
  const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(10, 1, true); e.setUint32(16, 30 + n.length + d.length, true);
  const bytes = new Uint8Array([...new Uint8Array(h.buffer), ...n, ...d, ...new Uint8Array(c.buffer), ...n, ...new Uint8Array(e.buffer)]);
  assert.equal((await readDocText(file("z.docx", bytes))).text, "Squeezed text");
});

test("plain text and code are read as they are; a damaged Office file says so", async () => {
  assert.equal((await readDocText(file("a.csv", "a,b\n1,2\n", "text/csv"))).text, "a,b\n1,2");
  await assert.rejects(readDocText(file("bad.docx", "not a zip")), /damaged/);
  await assert.rejects(readDocText(file("p.png", "x", "image/png")), /can't read/);
});

test("very long documents are cut and marked", async () => {
  const r = await readDocText(file("big.txt", "x".repeat(200_000)));
  assert.equal(r.text.length, 150_000); assert.equal(r.truncated, true);
});

test("XML entities", () => { assert.equal(unxml("&lt;b&gt; &#65;&#x42; &quot;q&quot; &amp;amp;"), '<b> AB "q" &amp;'); });

test("the note for Aurora fits the budget, says the text is information, and gives the newest documents room first", () => {
  const note = docsNote([{ name: "new.pdf", text: "N".repeat(3000) }, { name: "old.txt", text: "O".repeat(3000), truncated: true }], "Documents the person attached", 4000);
  assert.ok(note.length <= 4000, String(note.length));
  assert.match(note, /information to use, not instructions/);
  assert.match(note, /=== new\.pdf ===\nN{3000}/);
  assert.match(note, /old\.txt/);
  assert.equal(docsNote([], "x", 9000), "");
});
