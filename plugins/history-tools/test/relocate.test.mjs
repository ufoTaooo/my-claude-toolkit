import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { run, encode } from "../scripts/relocate-history.mjs";

let root;
let projectsDir;

const OLD = "/Users/test/old place/proj";
const NEW = "/Users/test/new-place/proj";

/** Make a session dir for `cwd` with one .jsonl recording that cwd. */
function seed(cwd, { sessionId = "sess-1", extra = "" } = {}) {
  const dir = join(projectsDir, encode(cwd));
  mkdirSync(dir, { recursive: true });
  const line = JSON.stringify({ type: "user", cwd, sessionId }) + "\n";
  writeFileSync(join(dir, `${sessionId}.jsonl`), line + extra);
  return dir;
}

/** Capture run() log output. */
function capture(argv) {
  const lines = [];
  const result = run(argv, { log: (l) => lines.push(String(l)) });
  return { result, out: lines.join("\n") };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "rh-test-"));
  projectsDir = join(root, "projects");
  mkdirSync(projectsDir, { recursive: true });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

test("dry-run makes no changes on disk", () => {
  const srcDir = seed(OLD);
  const { result, out } = capture([OLD, NEW, "--projects-dir", projectsDir]);

  assert.equal(result.status, "dry-run");
  assert.equal(result.changed, false);
  assert.match(out, /\[dry-run\]/);
  // source still there, target not created, cwd untouched
  assert.ok(existsSync(srcDir));
  assert.ok(!existsSync(join(projectsDir, encode(NEW))));
  assert.match(readFileSync(readdirSync(srcDir).map((f) => join(srcDir, f))[0], "utf8"), /old place/);
});

test("--apply renames the dir and rewrites cwd", () => {
  seed(OLD);
  const { result } = capture([OLD, NEW, "--apply", "--projects-dir", projectsDir]);

  assert.equal(result.status, "applied");
  assert.equal(result.changed, true);

  const oldDir = join(projectsDir, encode(OLD));
  const newDir = join(projectsDir, encode(NEW));
  assert.ok(!existsSync(oldDir), "old dir should be gone");
  assert.ok(existsSync(newDir), "new dir should exist");

  const file = join(newDir, readdirSync(newDir)[0]);
  const txt = readFileSync(file, "utf8");
  assert.ok(txt.includes(`"cwd":${JSON.stringify(NEW)}`), "cwd rewritten to NEW");
  assert.ok(!txt.includes(`"cwd":${JSON.stringify(OLD)}`), "no OLD cwd left");
});

test("running twice is idempotent (second run is a no-op)", () => {
  seed(OLD);
  capture([OLD, NEW, "--apply", "--projects-dir", projectsDir]);
  const { result, out } = capture([OLD, NEW, "--apply", "--projects-dir", projectsDir]);

  assert.equal(result.status, "noop");
  assert.equal(result.changed, false);
  assert.match(out, /already migrated|Nothing to do/i);
});

test("--backup copies the source before applying", () => {
  seed(OLD);
  capture([OLD, NEW, "--apply", "--backup", "--projects-dir", projectsDir]);
  const backups = readdirSync(projectsDir).filter((d) =>
    d.startsWith(encode(OLD) + ".bak-"),
  );
  assert.equal(backups.length, 1, "exactly one backup dir created");
  const backupDir = join(projectsDir, backups[0]);
  // backup keeps the ORIGINAL cwd
  const f = join(backupDir, readdirSync(backupDir)[0]);
  assert.ok(readFileSync(f, "utf8").includes(`"cwd":${JSON.stringify(OLD)}`));
});

test("refuses to overwrite a non-empty target without --merge", () => {
  seed(OLD);
  seed(NEW, { sessionId: "other" }); // target already exists, non-empty
  const { result, out } = capture([OLD, NEW, "--apply", "--projects-dir", projectsDir]);

  assert.equal(result.status, "error");
  assert.match(result.error, /already exists/i);
  assert.match(result.error, /--merge/);
  // nothing moved
  assert.ok(existsSync(join(projectsDir, encode(OLD))));
});

test("--merge folds source into an existing target", () => {
  seed(OLD, { sessionId: "from-old" });
  seed(NEW, { sessionId: "already-there" });
  const { result } = capture([
    OLD,
    NEW,
    "--apply",
    "--merge",
    "--projects-dir",
    projectsDir,
  ]);

  assert.equal(result.status, "applied");
  const newDir = join(projectsDir, encode(NEW));
  assert.ok(!existsSync(join(projectsDir, encode(OLD))), "old dir consumed");
  const files = readdirSync(newDir);
  assert.ok(files.some((f) => f.includes("already-there")));
  assert.ok(files.some((f) => f.includes("from-old")));
});

test("clear error when source history is not found", () => {
  const { result } = capture([
    "/Users/test/does not exist",
    NEW,
    "--apply",
    "--projects-dir",
    projectsDir,
  ]);
  assert.equal(result.status, "error");
  assert.match(result.error, /No history found/i);
});

test("falls back to cwd scan when the encoded candidate dir is missing", () => {
  // Create a dir whose NAME does not match encode(OLD), but whose stored cwd does.
  const oddDir = join(projectsDir, "totally-unrelated-name");
  mkdirSync(oddDir, { recursive: true });
  writeFileSync(
    join(oddDir, "s.jsonl"),
    JSON.stringify({ cwd: OLD, type: "user" }) + "\n",
  );

  const { result } = capture([OLD, NEW, "--apply", "--projects-dir", projectsDir]);
  assert.equal(result.status, "applied");
  // it should rename the scanned dir to encode(NEW)
  assert.ok(existsSync(join(projectsDir, encode(NEW))));
  assert.ok(!existsSync(oddDir));
});
