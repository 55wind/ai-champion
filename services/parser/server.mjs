// Cloud Run Document Parser — KORDOC 기반 HWP·HWPX·HWPML 파싱 (기획서 §9.3)
// 외부 공개 호출 금지: Cloud Run --no-allow-unauthenticated + Worker 서비스 계정만 invoker.
import http from "node:http";
import { readFileSync } from "node:fs";
import { parse } from "kordoc";

const KORDOC_VERSION = JSON.parse(readFileSync(new URL("./node_modules/kordoc/package.json", import.meta.url), "utf8")).version;
const MAX_BYTES = Number(process.env.MAX_BYTES || 20 * 1024 * 1024);
const ALLOWED = new Set(["hwp", "hwpx", "hwpml", "pdf", "docx"]);
const PORT = Number(process.env.PORT || 8081);

function send(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(data) });
  res.end(data);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BYTES) throw Object.assign(new Error("file too large"), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function handleParse(buffer, filename) {
  const ext = (filename.split(".").pop() || "").toLowerCase();
  if (!ALLOWED.has(ext)) {
    return { status: 415, body: { success: false, error: `unsupported format: .${ext}` } };
  }
  const ab = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  const result = await parse(ab);
  if (!result.success) {
    // 암호화·DRM·손상 문서는 성공으로 간주하지 않는다.
    return { status: 422, body: { success: false, error: result.error, code: result.code ?? null, version: KORDOC_VERSION } };
  }
  return {
    status: 200,
    body: {
      success: true,
      version: KORDOC_VERSION,
      fileType: result.fileType,
      pageCount: result.pageCount ?? null,
      isImageBased: result.isImageBased ?? false,
      markdown: result.markdown,
      blocks: result.blocks,
      metadata: result.metadata ?? null,
      warnings: (result.warnings || []).map((w) => (typeof w === "string" ? w : w.message || JSON.stringify(w))),
    },
  };
}

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      if (req.method === "GET" && req.url === "/healthz") return send(res, 200, { status: "ok", kordoc: KORDOC_VERSION });
      if (req.method !== "POST" || !req.url.startsWith("/parse")) return send(res, 404, { error: "not found" });
      const filename = decodeURIComponent(req.headers["x-filename"] || "");
      if (!filename) return send(res, 400, { success: false, error: "X-Filename header required" });
      const buffer = await readBody(req);
      const { status, body } = await handleParse(buffer, filename);
      send(res, status, body);
    } catch (err) {
      // 문서 내용은 로그에 남기지 않는다.
      console.error(JSON.stringify({ severity: "ERROR", message: "parse failed", error: String(err?.message || err).slice(0, 200) }));
      send(res, err?.status || 500, { success: false, error: err?.status === 413 ? "file too large" : "parser error" });
    }
  });
}

export function start() {
  return createServer().listen(PORT, () =>
    console.log(JSON.stringify({ severity: "INFO", message: `parser listening on ${PORT}`, kordoc: KORDOC_VERSION })),
  );
}
