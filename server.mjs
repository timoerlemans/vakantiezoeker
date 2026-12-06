import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const host = "127.0.0.1";
const root = dirname(fileURLToPath(import.meta.url));
const rootFiles = new Set(["/index.html", "/styles.css", "/startup.js", "/app.mjs", "/campings.json"]);
const assetFolders = ["/src/", "/vendor/", "/photos/"];
const contentTypes = new Map([
  [".html", "text/html"],
  [".css", "text/css"],
  [".js", "text/javascript"],
  [".mjs", "text/javascript"],
  [".json", "application/json"],
  [".webp", "image/webp"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
]);

// Geeft het bestandspad en content-type van een toegestaan bestand, of null.
// Alleen vaste bestanden in de hoofdmap en bestanden in de assetmappen worden
// geserveerd; verborgen bestanden en padsegmenten als ".." nooit. Het pad wordt
// één keer gedecodeerd en daarna alleen als bestandspad gebruikt, zodat een
// dubbel gecodeerd "%252e%252e" geen ".." meer kan worden.
export function resolveAsset(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const segments = decoded.split("/").slice(1);
  if (segments.some((segment) => segment === "" || segment.startsWith(".") || /[\\%\0]/.test(segment))) return null;
  if (!rootFiles.has(decoded) && !assetFolders.some((folder) => decoded.startsWith(folder))) return null;
  const contentType = contentTypes.get(decoded.slice(decoded.lastIndexOf(".")));
  if (!contentType) return null;
  const file = resolve(root, `.${decoded}`);
  if (!file.startsWith(root + sep)) return null;
  return { file, contentType };
}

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
    const resolved = resolveAsset(asset);
    if (!resolved) {
      response.writeHead(404).end();
      return;
    }
    const { file, contentType } = resolved;

    try {
      const contents = await readFile(file);
      response.writeHead(200, {
        "Content-Type": contentType.startsWith("image/") && contentType !== "image/svg+xml" ? contentType : `${contentType}; charset=utf-8`,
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
