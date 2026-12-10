import ExifReader from "exifreader";
import { metadataText, scanMarkers, type Marker } from "./markers.ts";

export interface MetaTag {
  group: string;
  name: string;
  value: string;
}

export interface MetadataReport {
  format: string;
  width?: number;
  height?: number;
  make?: string;
  model?: string;
  lens?: string;
  software?: string;
  creatorTool?: string;
  originalDate?: string;
  modifyDate?: string;
  /** Minutes between capture and last modification, when both are known. */
  modifiedAfterMinutes?: number;
  hasGps: boolean;
  gps?: { latitude: number; longitude: number };
  hasExif: boolean;
  hasXmp: boolean;
  hasIptc: boolean;
  hasC2pa: boolean;
  /** No camera EXIF at all: typical of screenshots, social media re-uploads and generated images. */
  stripped: boolean;
  markers: Marker[];
  tags: MetaTag[];
  error?: string;
}

const SKIP = new Set(["_raw", "Thumbnail", "thumbnail", "MakerNote", "UserComment", "PrintIM"]);
const MAX_TAGS = 400;

type AnyTags = Record<string, unknown>;

function describe(tag: unknown): string | undefined {
  if (tag == null) return undefined;
  if (typeof tag === "string" || typeof tag === "number") return String(tag);
  const t = tag as { description?: unknown; value?: unknown };
  if (t.description != null && String(t.description).trim()) return String(t.description);
  if (Array.isArray(t.value)) return t.value.map((v) => describe(v) ?? "").join(", ");
  if (t.value != null && typeof t.value !== "object") return String(t.value);
  return undefined;
}

function flatten(groups: AnyTags): MetaTag[] {
  const out: MetaTag[] = [];
  for (const [group, tags] of Object.entries(groups)) {
    if (!tags || typeof tags !== "object" || SKIP.has(group)) continue;
    for (const [name, tag] of Object.entries(tags as AnyTags)) {
      if (SKIP.has(name) || out.length >= MAX_TAGS) continue;
      const value = describe(tag);
      if (value) out.push({ group: group.toUpperCase(), name, value: value.length > 240 ? `${value.slice(0, 240)}…` : value });
    }
  }
  return out;
}

/** EXIF "2024:05:01 10:00:00" and XMP ISO dates → epoch ms. */
function parseDate(s?: string): number | undefined {
  if (!s) return undefined;
  const iso = s.trim().replace(/^(\d{4}):(\d{2}):(\d{2})[ T]/, "$1-$2-$3T");
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : undefined;
}

export async function analyzeMetadata(bytes: Uint8Array<ArrayBuffer>, mimeType: string): Promise<MetadataReport> {
  const markers = scanMarkers(metadataText(bytes));
  const hasC2paMarker = markers.some((m) => m.kind === "c2pa");
  let tags: AnyTags = {};
  let error: string | undefined;
  try {
    tags = ExifReader.load(bytes.buffer, { expanded: true, includeUnknown: false }) as unknown as AnyTags;
  } catch (err) {
    const name = (err as Error)?.name;
    if (name !== "MetadataMissingError") error = (err as Error)?.message || "Couldn't read metadata";
  }

  const g = (group: string, name: string) => describe((tags[group] as AnyTags | undefined)?.[name]);
  const exif = (n: string) => g("exif", n);
  const xmp = (n: string) => g("xmp", n);

  const originalDate = exif("DateTimeOriginal") ?? xmp("DateTimeOriginal") ?? xmp("DateCreated") ?? xmp("CreateDate") ?? exif("DateTimeDigitized");
  const modifyDate = exif("DateTime") ?? xmp("ModifyDate") ?? xmp("MetadataDate");
  const o = parseDate(originalDate);
  const m = parseDate(modifyDate);

  const gpsGroup = tags.gps as { Latitude?: number; Longitude?: number } | undefined;
  const hasGps = Boolean(gpsGroup && Number.isFinite(gpsGroup.Latitude) && Number.isFinite(gpsGroup.Longitude));

  const exifGroup = tags.exif as AnyTags | undefined;
  const hasExif = Boolean(exifGroup && Object.keys(exifGroup).length > 0);
  const make = exif("Make");
  const model = exif("Model");

  const num = (v?: string) => (v ? Number.parseInt(v, 10) || undefined : undefined);
  const width = num(g("file", "Image Width")) ?? num(g("pngFile", "Image Width")) ?? num(exif("PixelXDimension"));
  const height = num(g("file", "Image Height")) ?? num(g("pngFile", "Image Height")) ?? num(exif("PixelYDimension"));

  return {
    format: mimeType || "unknown",
    width,
    height,
    make,
    model,
    lens: exif("LensModel") ?? xmp("Lens"),
    software: exif("Software"),
    creatorTool: xmp("CreatorTool"),
    originalDate,
    modifyDate,
    modifiedAfterMinutes: o !== undefined && m !== undefined ? Math.round((m - o) / 60000) : undefined,
    hasGps,
    gps: hasGps ? { latitude: gpsGroup!.Latitude!, longitude: gpsGroup!.Longitude! } : undefined,
    hasExif,
    hasXmp: Boolean(tags.xmp),
    hasIptc: Boolean(tags.iptc),
    hasC2pa: hasC2paMarker,
    stripped: !make && !model && !originalDate,
    markers,
    tags: flatten(tags),
    error,
  };
}
