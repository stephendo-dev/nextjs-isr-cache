// Minimal mock CMS — the durable "source of truth" the blog fetches from.
//
// An artificial delay makes Next's fetch-cache benefit obvious: the first render
// of a post is slow, cached renders are instant. `servedAt` changes only when
// the CMS is actually hit, so a frozen `servedAt` on a page proves a cache hit.
import http from "node:http";
import os from "node:os";

const PORT = Number(process.env.PORT ?? 8080);
const DELAY_MS = Number(process.env.DELAY_MS ?? 500);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makePost(id) {
  return {
    id,
    title: `Post #${id}: The Tiered Cache`,
    body:
      `This is the body of post ${id}, served by the mock CMS. ` +
      `Re-fetching from the CMS takes ~${DELAY_MS}ms, so a warm fetch cache ` +
      `is easy to feel.`,
    servedAt: new Date().toISOString(),
    servedBy: os.hostname(),
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");

  if (url.pathname === "/health") {
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("ok");
    return;
  }

  const match = url.pathname.match(/^\/posts\/(\d+)$/);
  if (match) {
    const id = Number(match[1]);
    if (id < 1 || id > 50) {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "post not found" }));
      return;
    }
    await sleep(DELAY_MS);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(makePost(id)));
    return;
  }

  res.writeHead(404, { "content-type": "application/json" });
  res.end(JSON.stringify({ error: "not found" }));
});

server.listen(PORT, () => {
  console.log(`[mock-cms] listening on :${PORT} (delay ${DELAY_MS}ms)`);
});
