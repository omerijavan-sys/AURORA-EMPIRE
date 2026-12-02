// A small stand-in for Supabase Realtime: just enough of the wire format for broadcast rooms.
import { createServer } from "node:http";
import { WebSocketServer } from "ws";

export function startMockRealtime(port = 0) {
  const http = createServer((_, response) => response.writeHead(404).end());
  const server = new WebSocketServer({ server: http });
  const topics = new Map();
  const seen = [];
  server.on("connection", (socket, request) => {
    seen.push(request.url);
    socket.on("message", (data, binary) => {
      if (!binary) {
        const [joinRef, ref, topic, event] = JSON.parse(data.toString());
        if (event === "phx_join") {
          if (!topics.has(topic)) topics.set(topic, new Map());
          topics.get(topic).set(socket, joinRef);
        }
        if (event === "phx_leave") topics.get(topic)?.delete(socket);
        if (["phx_join", "phx_leave", "heartbeat", "access_token"].includes(event)) {
          socket.send(JSON.stringify([joinRef, ref, topic, "phx_reply", { status: "ok", response: { postgres_changes: [] } }]));
        }
        return;
      }
      // A broadcast from a phone: kind 3, six length and type bytes, then the strings and the body.
      const bytes = Buffer.from(data);
      if (bytes[0] !== 3) return;
      const [joinLength, refLength, topicLength, eventLength, metaLength, encoding] = bytes.subarray(1, 7);
      let at = 7 + joinLength + refLength;
      const topic = bytes.subarray(at, (at += topicLength));
      const event = bytes.subarray(at, (at += eventLength));
      at += metaLength;
      const body = bytes.subarray(at);
      const out = Buffer.concat([Buffer.from([4, topic.length, event.length, 0, encoding]), topic, event, body]);
      for (const other of topics.get(topic.toString())?.keys() ?? []) {
        if (other !== socket && other.readyState === 1) other.send(out);
      }
    });
    socket.on("close", () => topics.forEach((members) => members.delete(socket)));
  });
  return new Promise((resolve) => {
    http.listen(port, () => {
      resolve({
        port: http.address().port,
        seen,
        topics,
        close: () =>
          new Promise((done) => {
            for (const socket of server.clients) socket.terminate();
            server.close(() => http.close(() => done()));
          }),
      });
    });
  });
}

if (process.argv[1]?.endsWith("mock-realtime.mjs")) {
  startMockRealtime(Number(process.argv[2]) || 4999).then((m) => console.log(`mock realtime on ${m.port}`));
}
