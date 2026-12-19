import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDirectory = resolve(fileURLToPath(new URL("..", import.meta.url)));
const spec = readFileSync(resolve(rootDirectory, "docs/ROOMS.md"), "utf8");
const cases = [...spec.matchAll(/^\| ([A-M]-\d+) \| ([^|]+) \|/gmu)].map(
  (match) => match[1],
);
const coveragePath = resolve(
  rootDirectory,
  "server/src/rooms/roomsSpecCases.test.ts",
);
const coverage = readFileSync(coveragePath, "utf8");
const failures = [];

if (new Set(cases).size !== cases.length)
  failures.push("ROOMS.md has duplicate case IDs.");
if (!coverage.includes("it.each<RoomCase>(roomCases)")) {
  failures.push(
    "Room case tests must be generated from the parsed ROOMS.md cases.",
  );
}
if (
  !coverage.includes(
    "(roomCase: RoomCase) => `[${roomCase.id}] ${roomCase.situation}`",
  )
) {
  failures.push(
    "Every generated room case test name must start with its [ID].",
  );
}
if (!coverage.includes("assertRoomInvariants(manager)")) {
  failures.push("Every room case must check the manager invariants.");
}
if (cases.length === 0) {
  failures.push("No room case IDs were found in docs/ROOMS.md.");
}

if (failures.length > 0) {
  console.error("Room spec coverage check failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`Room spec coverage check passed (${cases.length} case IDs).`);
}
