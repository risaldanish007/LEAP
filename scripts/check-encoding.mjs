import { existsSync, readdirSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDirectory = resolve(fileURLToPath(new URL("..", import.meta.url)));
const scanPaths = [
  "client/src",
  "client/index.html",
  "server/src",
  "server/content",
  "shared/src",
  "supabase/migrations",
  "docs",
  "README",
  "README.md",
];
const ignoredNames = new Set([
  "node_modules",
  "dist",
  ".git",
  "package-lock.json",
]);
const garblePattern = /\u00E2\u20AC|\u00C2|\u00C3|\u00F0\u0178|\uFFFD/u;
const matches = [];

function scanFile(filePath) {
  const contents = readFileSync(filePath);
  if (contents.includes(0)) return;
  const text = contents.toString("utf8");
  const lines = text.split(/\r?\n/u);
  for (let index = 0; index < lines.length; index += 1) {
    if (garblePattern.test(lines[index])) {
      matches.push(`${relative(rootDirectory, filePath)}:${index + 1}: encoding artifact found`);
    }
  }
}

function scanDirectory(directoryPath) {
  for (const entry of readdirSync(directoryPath, { withFileTypes: true })) {
    if (ignoredNames.has(entry.name)) continue;
    const entryPath = resolve(directoryPath, entry.name);
    if (entry.isDirectory()) scanDirectory(entryPath);
    else if (entry.isFile()) scanFile(entryPath);
  }
}

for (const scanPath of scanPaths) {
  const fullPath = resolve(rootDirectory, scanPath);
  if (!existsSync(fullPath)) continue;
  if (scanPath === "README" || scanPath === "README.md") {
    if (fullPath.endsWith("README") || fullPath.endsWith("README.md")) scanFile(fullPath);
  } else if (scanPath.includes(".")) {
    scanFile(fullPath);
  } else {
    scanDirectory(fullPath);
  }
}

if (matches.length > 0) {
  console.error("Encoding artifacts found:");
  for (const match of matches) console.error(match);
  process.exitCode = 1;
} else {
  console.log("Encoding check passed.");
}
