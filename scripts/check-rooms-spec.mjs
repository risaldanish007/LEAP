import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDirectory = resolve(fileURLToPath(new URL("..", import.meta.url)));
const spec = readFileSync(resolve(rootDirectory, "docs/ROOMS.md"), "utf8");
const cases = [...spec.matchAll(/^\| ([A-M]-\d+) \| ([^|]+) \|/gmu)].map(
  (match) => match[1],
);
const failures = [];
const covered = new Map();
const roomTestTitle =
  /\bit\s*(?:\.each\s*\([\s\S]*?\)\s*)?\(\s*(["'`])((?:(?!\1)[\s\S])*)\1/gu;

function scanTests(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) scanTests(path);
    else if (entry.isFile() && entry.name.endsWith(".test.ts")) {
      const source = readFileSync(path, "utf8");
      if (
        /it\.each\s*\(\s*(?:roomCases|caseIds|specCases)\s*\)/u.test(source)
      ) {
        failures.push(
          `${path}: test cases must be handwritten, not generated from IDs.`,
        );
      }
      for (const match of source.matchAll(roomTestTitle)) {
        const title = match[2];
        const ids = [...title.matchAll(/\[([A-M]-\d+)\]/gu)].map(
          (item) => item[1],
        );
        if (ids.length === 0) continue;
        if (ids.length !== 1) {
          failures.push(
            `${path}: test title must contain exactly one case ID: ${title}`,
          );
          continue;
        }
        const id = ids[0];
        if (!title.startsWith(`[${id}]`)) {
          failures.push(
            `${path}: test title must start with [${id}]: ${title}`,
          );
          continue;
        }
        covered.set(id, (covered.get(id) ?? 0) + 1);
      }
    }
  }
}

scanTests(resolve(rootDirectory, "client/src"));
scanTests(resolve(rootDirectory, "server/src"));
scanTests(resolve(rootDirectory, "shared/src"));

if (new Set(cases).size !== cases.length)
  failures.push("ROOMS.md has duplicate case IDs.");
if (cases.length === 0) {
  failures.push("No room case IDs were found in docs/ROOMS.md.");
}
for (const id of cases) {
  if (!covered.has(id))
    failures.push(`No handwritten test starts with [${id}].`);
}

if (failures.length > 0) {
  console.error("Room spec coverage check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`Room spec test-name check passed (${cases.length} case IDs).`);
}
