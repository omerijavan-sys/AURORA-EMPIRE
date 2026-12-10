"use client";

// Document lifecycle: save scanned pages → OCR every page → classify and analyse → keep the expense up to date.

import { useSyncExternalStore } from "react";
import { newId } from "../bytes.ts";
import { blobToImg, encodingFor, imgToBlob, imgToDataUrl, nextFrame, renderPage, type PageEdit } from "../image/canvas.ts";
import type { Img } from "../image/filters.ts";
import { analyze, classify, type DocKind } from "../intel/classify.ts";
import { receiptAlerts, type ReceiptData } from "../intel/receipt.ts";
import { ocrErrorMessage, recognize, type OcrProgress } from "../ocr/engine.ts";
import type { PageSize } from "../pdf/build.ts";
import { recordDeletion, sync } from "../sync/client.ts";
import { expenseOf } from "../vault/csv.ts";
import { vault } from "../vault/db.ts";
import type { DocRecord, PageMeta } from "../vault/types.ts";

/** A page waiting to be saved. The full-size original stays compressed (JPEG blob) to spare phone memory; a small
 *  decoded preview drives the editor. */
export interface DraftPage {
  id: string;
  blob: Blob;
  preview: Img;
  edit: PageEdit;
}

// ---------- live OCR progress, per document ----------

export interface OcrJob {
  page: number;
  pages: number;
  label: string;
  progress: number; // 0..1 over the whole document
}
const jobs = new Map<string, OcrJob>();
let jobsSnap = new Map(jobs);
const jobListeners = new Set<() => void>();
function setJob(id: string, job: OcrJob | null) {
  if (job) jobs.set(id, job);
  else jobs.delete(id);
  jobsSnap = new Map(jobs);
  jobListeners.forEach((l) => l());
}
export function useOcrJob(id: string): OcrJob | undefined {
  return useSyncExternalStore(
    (l) => (jobListeners.add(l), () => jobListeners.delete(l)),
    () => jobsSnap.get(id),
    () => undefined,
  );
}

// ---------- create ----------

function defaultTitle(now = new Date()): string {
  return `Scan ${now.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })} ${now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
}

export async function saveDraft(drafts: DraftPage[], title?: string): Promise<string> {
  if (!drafts.length) throw new Error("Scan or upload at least one page");
  const id = newId("d_");
  const pages: PageMeta[] = [];
  let thumb: string | undefined;
  for (const d of drafts) {
    await nextFrame();
    const processed = renderPage(await blobToImg(d.blob), d.edit);
    const enc = encodingFor(d.edit.filter);
    await vault.putImage(d.id, "original", d.blob);
    await vault.putImage(d.id, "processed", await imgToBlob(processed, enc.type, enc.quality));
    thumb ??= await imgToDataUrl(processed, 360);
    pages.push({ id: d.id, width: processed.width, height: processed.height, filter: d.edit.filter, rotation: d.edit.rotation, quad: d.edit.quad });
  }
  const now = Date.now();
  await vault.save({ id, title: title?.trim() || defaultTitle(), titleAuto: !title?.trim(), createdAt: now, updatedAt: now, pages, thumb, ocr: "none", text: "", kind: "general" });
  void runOcr(id);
  return id;
}

// ---------- OCR + analysis ----------

function withAnalysis(doc: DocRecord, text: string, kind?: DocKind): Partial<DocRecord> {
  const k = kind ?? (doc.kindLocked ? doc.kind : classify(text).kind);
  const insights = text.trim() ? analyze(text, k) : undefined;
  const next = { ...doc, insights };
  // A sensible title from the content, unless the user already renamed it.
  let title = doc.title;
  if (doc.titleAuto && insights) {
    if (insights.kind === "receipt" && insights.merchant) title = `${insights.merchant}${insights.date ? ` · ${insights.date}` : ""}`;
    if (insights.kind === "contract" && insights.title) title = insights.title.length > 60 ? insights.title.slice(0, 59) + "…" : insights.title;
  }
  return { text, kind: k, insights, expense: expenseOf(next), title, titleAuto: doc.titleAuto && title === doc.title };
}

export async function runOcr(id: string, onlyPages?: string[]) {
  const doc = vault.get(id);
  if (!doc || doc.ocr === "running") return;
  await vault.update(id, { ocr: "running", ocrError: undefined }, { keepUpdatedAt: true });
  const pages = [...doc.pages];
  const todo = pages.filter((p) => !onlyPages || onlyPages.includes(p.id) || p.text === undefined);
  try {
    for (let i = 0; i < todo.length; i++) {
      const p = todo[i];
      const blob = await vault.getImage(p.id, "processed");
      if (!blob) continue; // synced from another device: no image here
      const report = (pr: OcrProgress) =>
        setJob(id, { page: i + 1, pages: todo.length, label: pr.label, progress: (i + (pr.stage === "recognizing" ? pr.progress : pr.stage === "done" ? 1 : 0)) / todo.length });
      report({ stage: "loading", label: "Starting", progress: 0 });
      const res = await recognize(blob, { width: p.width, height: p.height }, report);
      const idx = pages.findIndex((x) => x.id === p.id);
      pages[idx] = { ...p, text: res.text, confidence: res.confidence, words: res.words };
    }
    const text = pages.map((p) => p.text ?? "").filter(Boolean).join("\n\n");
    const cur = vault.get(id)!;
    await vault.update(id, { pages, ocr: "done", ...withAnalysis({ ...cur, pages }, text) });
    void sync.now();
  } catch (err) {
    await vault.update(id, { ocr: "error", ocrError: ocrErrorMessage(err) }, { keepUpdatedAt: true });
  } finally {
    setJob(id, null);
  }
}

/** Re-runs the analysis, optionally forcing a document type the user picked. */
export async function setKind(id: string, kind: DocKind) {
  const doc = vault.get(id);
  if (!doc) return;
  await vault.update(id, { kindLocked: true, ...withAnalysis(doc, doc.text, kind) });
}

/** User corrections to a receipt (total, merchant, date, category); alerts are recomputed. */
export async function editReceipt(id: string, patch: Partial<Pick<ReceiptData, "merchant" | "date" | "total" | "tax" | "category" | "currency">>) {
  const doc = vault.get(id);
  if (doc?.insights?.kind !== "receipt") return;
  const r = { ...doc.insights, ...patch };
  const insights: ReceiptData = { ...r, alerts: receiptAlerts(r) };
  await vault.update(id, { insights, expense: expenseOf({ ...doc, insights }) });
}

export async function editText(id: string, text: string) {
  const doc = vault.get(id);
  if (!doc) return;
  await vault.update(id, withAnalysis(doc, text));
}

// ---------- pages ----------

export async function editPage(docId: string, pageId: string, edit: PageEdit) {
  const doc = vault.get(docId);
  const page = doc?.pages.find((p) => p.id === pageId);
  const blob = page && (await vault.getImage(pageId, "original"));
  if (!doc || !page || !blob) throw new Error("The original image isn't on this device");
  const original = await blobToImg(blob);
  const processed = renderPage(original, edit);
  const enc = encodingFor(edit.filter);
  await vault.putImage(pageId, "processed", await imgToBlob(processed, enc.type, enc.quality));
  const pages = doc.pages.map((p) => (p.id === pageId ? { ...p, ...edit, width: processed.width, height: processed.height, text: undefined, words: undefined } : p));
  const thumb = doc.pages[0].id === pageId ? await imgToDataUrl(processed, 360) : doc.thumb;
  await vault.update(docId, { pages, thumb });
  await runOcr(docId, [pageId]);
}

export async function addPages(docId: string, drafts: DraftPage[]) {
  const doc = vault.get(docId);
  if (!doc) return;
  const pages = [...doc.pages];
  for (const d of drafts) {
    await nextFrame();
    const processed = renderPage(await blobToImg(d.blob), d.edit);
    const enc = encodingFor(d.edit.filter);
    await vault.putImage(d.id, "original", d.blob);
    await vault.putImage(d.id, "processed", await imgToBlob(processed, enc.type, enc.quality));
    pages.push({ id: d.id, width: processed.width, height: processed.height, filter: d.edit.filter, rotation: d.edit.rotation, quad: d.edit.quad });
  }
  await vault.update(docId, { pages });
  await runOcr(docId, drafts.map((d) => d.id));
}

export async function removePage(docId: string, pageId: string) {
  const doc = vault.get(docId);
  if (!doc || doc.pages.length <= 1) return;
  const pages = doc.pages.filter((p) => p.id !== pageId);
  await vault.deleteImages([pageId]);
  const text = pages.map((p) => p.text ?? "").filter(Boolean).join("\n\n");
  await vault.update(docId, { pages, stamps: doc.stamps?.filter((s) => s.page < pages.length), ...withAnalysis({ ...doc, pages }, text) });
}

export async function movePage(docId: string, pageId: string, dir: -1 | 1) {
  const doc = vault.get(docId);
  if (!doc) return;
  const i = doc.pages.findIndex((p) => p.id === pageId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= doc.pages.length) return;
  const pages = [...doc.pages];
  [pages[i], pages[j]] = [pages[j], pages[i]];
  const text = pages.map((p) => p.text ?? "").filter(Boolean).join("\n\n");
  await vault.update(docId, { pages, text });
}

export async function deleteDoc(id: string) {
  await vault.remove(id);
  recordDeletion(id);
  void sync.now();
}

// ---------- export ----------

export async function exportPdf(doc: DocRecord, opts: { pageSize: PageSize; textLayer: boolean; withSignature: boolean }): Promise<Blob> {
  const inputs = [];
  for (const p of doc.pages) {
    const blob = await vault.getImage(p.id, "processed");
    if (!blob) throw new Error("This document's images are on another device. PDFs can be made where it was scanned.");
    inputs.push({ bytes: new Uint8Array(await blob.arrayBuffer()), type: "image/jpeg" as const, width: p.width, height: p.height, words: p.words });
  }
  // pdf-lib is loaded only when a PDF is made, keeping the first load small.
  const { buildPdf } = await import("../pdf/build.ts");
  const bytes = await buildPdf(inputs, {
    title: doc.title,
    pageSize: opts.pageSize,
    textLayer: opts.textLayer,
    signature: opts.withSignature ? doc.signature : undefined,
    stamps: opts.withSignature ? doc.stamps : undefined,
  });
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}

export function safeFileName(title: string, ext: string): string {
  return `${title.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "SnapDoc"}.${ext}`;
}
