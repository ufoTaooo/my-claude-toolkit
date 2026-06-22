import { test } from "node:test";
import assert from "node:assert/strict";
import { encode, normalizePath, parseArgs } from "../scripts/relocate-history.mjs";

test("encode replaces path separators with hyphens", () => {
  assert.equal(encode("/Users/me/proj"), "-Users-me-proj");
});

test("encode replaces spaces with hyphens (lossy)", () => {
  assert.equal(
    encode("/Users/me/Cornell Tech/proj"),
    "-Users-me-Cornell-Tech-proj",
  );
});

test("encode preserves case and digits", () => {
  assert.equal(
    encode("/Users/me/Documents/26NG/iSulad-master"),
    "-Users-me-Documents-26NG-iSulad-master",
  );
});

test("encode collapses dots and underscores to hyphens", () => {
  assert.equal(encode("/a/my.proj_v2"), "-a-my-proj-v2");
});

test("encode is lossy: distinct paths can map to the same dir name", () => {
  // space, hyphen and slash all become "-"
  assert.equal(encode("/a/b c"), encode("/a/b-c"));
  assert.equal(encode("/a/b c"), "-a-b-c");
});

test("encode handles every non-alphanumeric character", () => {
  assert.equal(encode("/a/b@c#d$e"), "-a-b-c-d-e");
});

test("normalizePath strips trailing slashes", () => {
  assert.equal(normalizePath("/a/b/"), "/a/b");
  assert.equal(normalizePath("/a/b///"), "/a/b");
});

test("normalizePath keeps a lone root slash", () => {
  assert.equal(normalizePath("/"), "/");
});

test("normalizePath trims surrounding whitespace", () => {
  assert.equal(normalizePath("  /a/b  "), "/a/b");
});

test("parseArgs parses positionals and flags", () => {
  const { positionals, opts } = parseArgs([
    "/old",
    "/new",
    "--apply",
    "--backup",
  ]);
  assert.deepEqual(positionals, ["/old", "/new"]);
  assert.equal(opts.apply, true);
  assert.equal(opts.backup, true);
  assert.equal(opts.merge, false);
});

test("parseArgs supports --projects-dir with value and = form", () => {
  assert.equal(parseArgs(["--projects-dir", "/tmp/p"]).opts.projectsDir, "/tmp/p");
  assert.equal(parseArgs(["--projects-dir=/tmp/p"]).opts.projectsDir, "/tmp/p");
});

test("parseArgs throws on unknown option", () => {
  assert.throws(() => parseArgs(["--nope"]), /Unknown option/);
});
