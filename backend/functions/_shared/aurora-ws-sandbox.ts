/** Aurora Workspace's terminal sandbox (Daytona): reading a session command's output. */
// A session command's output comes with 3-byte markers: 01 01 01 before stdout, 02 02 02 before stderr.
export class Demux {
  private kind: "out" | "err" = "out"; private carry = new Uint8Array(0);
  private dec = { out: new TextDecoder(), err: new TextDecoder() };
  push(chunk: Uint8Array, emit: (kind: "out" | "err", text: string) => void) {
    const buf = new Uint8Array(this.carry.length + chunk.length); buf.set(this.carry); buf.set(chunk, this.carry.length);
    let start = 0, i = 0;
    const flush = (end: number) => { if (end > start) { const t = this.dec[this.kind].decode(buf.subarray(start, end), { stream: true }); if (t) emit(this.kind, t); } };
    for (; i < buf.length; i++) {
      const b = buf[i];
      if (b !== 1 && b !== 2) continue;
      if (i + 2 >= buf.length) break; // a marker may be split across chunks: keep the tail for the next one
      if (buf[i + 1] === b && buf[i + 2] === b) { flush(i); this.kind = b === 1 ? "out" : "err"; i += 2; start = i + 1; }
    }
    flush(i); this.carry = buf.slice(i);
  }
}
export const stripMarkers = (s: string) => s.replace(/\u0001\u0001\u0001|\u0002\u0002\u0002/g, "");
