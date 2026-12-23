/** 16-bit PCM WAV from an AudioBuffer (what the export saves). Pure, so it is tested without a browser. */
export interface PcmSource { numberOfChannels: number; sampleRate: number; length: number; getChannelData(ch: number): Float32Array }

export function encodeWav(b: PcmSource): ArrayBuffer {
  const ch = Math.min(2, b.numberOfChannels), n = b.length, bytes = n * ch * 2;
  const buf = new ArrayBuffer(44 + bytes);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + bytes, true); str(8, "WAVE");
  str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
  v.setUint32(24, b.sampleRate, true); v.setUint32(28, b.sampleRate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, bytes, true);
  const data = Array.from({ length: ch }, (_, i) => b.getChannelData(i));
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, data[c][i]));
      v.setInt16(o, s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), true);
      o += 2;
    }
  }
  return buf;
}

/** A file name from the project name. */
export const fileName = (name: string, ext: string) => `${(name.replace(/[^\p{L}\p{N} _.-]+/gu, "").trim() || "Astria Studio").slice(0, 80)}.${ext}`;
