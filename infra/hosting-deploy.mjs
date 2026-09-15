// Firebase Hosting REST API로 web/dist를 배포한다 (대화형 firebase login 없이 gcloud 자격 증명 사용).
// 사용: PROJECT_ID=project-997c0b43-cf4f-49ad-932 node infra/hosting-deploy.mjs
import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { gzipSync } from "node:zlib";

const PROJECT = process.env.PROJECT_ID;
if (!PROJECT) throw new Error("PROJECT_ID required");
const SITE = process.env.SITE_ID || PROJECT;
const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const firebaseJson = JSON.parse(readFileSync(join(ROOT, "firebase.json"), "utf8")).hosting;
const DIST = join(ROOT, firebaseJson.public);
const API = "https://firebasehosting.googleapis.com/v1beta1";

const token = execSync("gcloud auth print-access-token", { encoding: "utf8", shell: true }).trim();
const headers = { Authorization: `Bearer ${token}`, "x-goog-user-project": PROJECT, "Content-Type": "application/json" };

async function call(method, url, body) {
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : {};
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const files = {};
const blobs = {};
for (const file of walk(DIST)) {
  const gz = gzipSync(readFileSync(file), { level: 9 });
  const hash = createHash("sha256").update(gz).digest("hex");
  const path = "/" + relative(DIST, file).split(sep).join("/");
  files[path] = hash;
  blobs[hash] = gz;
}

const config = {
  rewrites: (firebaseJson.rewrites || []).map((r) => ({ glob: r.source, path: r.destination })),
  headers: (firebaseJson.headers || []).map((h) => ({
    glob: h.source,
    headers: Object.fromEntries(h.headers.map(({ key, value }) => [key, value])),
  })),
};

const version = await call("POST", `${API}/sites/${SITE}/versions`, { config });
console.log("version", version.name);
const pop = await call("POST", `${API}/${version.name}:populateFiles`, { files });
for (const hash of pop.uploadRequiredHashes || []) {
  const res = await fetch(`${pop.uploadUrl}/${hash}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/octet-stream" },
    body: blobs[hash],
  });
  if (!res.ok) throw new Error(`upload ${hash} -> ${res.status}`);
}
console.log("uploaded", (pop.uploadRequiredHashes || []).length, "of", Object.keys(files).length);
await call("PATCH", `${API}/${version.name}?update_mask=status`, { status: "FINALIZED" });
const release = await call("POST", `${API}/sites/${SITE}/releases?versionName=${encodeURIComponent(version.name)}`, {});
console.log("released", release.name, `https://${SITE}.web.app`);
