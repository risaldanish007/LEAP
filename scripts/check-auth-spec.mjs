import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const spec = readFileSync(join(root, "docs/AUTH.md"), "utf8");
const ids = [...new Set(spec.match(/\b(?:UE|UP|US|UV|UO|UA)-\d{2}\b/g) ?? [])];
const allowedManual = new Set(["US-06", "US-09", "UA-01", "UA-07"]);
const manualIds = new Set(
  [...spec.matchAll(/^\s*-\s+\[([A-Z]{2}-\d{2})\]/gm)].map((match) => match[1]),
);
const testFiles = [];

function collect(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) collect(path);
    else if (/\.test\.[tj]sx?$/.test(entry.name)) testFiles.push(path);
  }
}

for (const source of ["client/src", "server/src", "shared/src"]) collect(join(root, source));
const covered = new Set();
const errors = [];
for (const file of testFiles) {
  const source = readFileSync(file, "utf8");
  const declaration = /\b(?:it|test)(?:\.each\([^)]*\))?\s*\(\s*(["'`])([\s\S]*?)\1/g;
  for (const match of source.matchAll(declaration)) {
    const title = match[2] ?? "";
    const titleIds = title.match(/\b(?:UE|UP|US|UV|UO|UA)-\d{2}\b/g) ?? [];
    if (titleIds.length > 1) errors.push(`${file}: test title contains multiple IDs: ${title}`);
    for (const id of titleIds) {
      if (!title.startsWith(`[${id}]`)) errors.push(`${file}: test title must start with [${id}]: ${title}`);
      covered.add(id);
    }
  }
}

for (const id of ids) {
  if (covered.has(id)) continue;
  if (!allowedManual.has(id) || !manualIds.has(id)) errors.push(`${id}: no specific test title or allowed manual check`);
}

if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`Auth spec test-name check passed (${ids.length} case IDs).`);
}
