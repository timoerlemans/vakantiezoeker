import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const host = "127.0.0.1";
const assets = new Map([
  ["/index.html", "text/html"],
  ["/styles.css", "text/css"],
  ["/startup.js", "text/javascript"],
  ["/app.mjs", "text/javascript"],
  ["/campings.json", "application/json"],
  ["/photos/groene-weide.webp", "image/webp"],
  ["/photos/dennenpad.webp", "image/webp"],
  ["/photos/aan-de-rivier.webp", "image/webp"],
  ["/photos/zonnedal.webp", "image/webp"],
  ["/photos/hoogland.webp", "image/webp"],
]);

export function createStaticServer() {
  return createServer(async (request, response) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }

    const [pathname] = request.url.split("?", 1);
    if (pathname === "/favicon.ico") {
      response.writeHead(204).end();
      return;
    }

    const asset = pathname === "/" ? "/index.html" : pathname;
    const contentType = assets.get(asset);
    if (!contentType) {
      response.writeHead(404).end();
      return;
    }

    try {
      const contents = await readFile(new URL(`.${asset}`, import.meta.url));
      response.writeHead(200, {
        "Content-Type": contentType === "image/webp" ? contentType : `${contentType}; charset=utf-8`,
        "Cache-Control": "no-store",
      });
      response.end(request.method === "HEAD" ? undefined : contents);
    } catch (error) {
      response.writeHead(error.code === "ENOENT" ? 404 : 500).end();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.argv[2] ?? 8000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("Gebruik een poortnummer tussen 1 en 65535.");
    process.exitCode = 1;
  } else {
    const server = createStaticServer();
    server.on("error", (error) => {
      console.error(`De lokale webserver kon niet starten: ${error.message}`);
      process.exitCode = 1;
    });
    server.listen(port, host, () => {
      console.log(`Vakantiezoeker staat op http://${host}:${port}`);
    });
  }
}
