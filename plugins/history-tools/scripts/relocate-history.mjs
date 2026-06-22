#!/usr/bin/env node
// relocate-history.mjs
//
// Move Claude Code CLI session history from the directory that encodes an OLD
// project path to the directory that encodes a NEW project path, so that
// `claude --resume` / `--continue` keep finding your history after you move or
// rename a project.
//
// Claude Code stores history under ~/.claude/projects/<encoded-path>/, where the
// directory name is the project's absolute path with every non-alphanumeric
// character replaced by "-". That encoding is LOSSY (both "/" and " " and "-"
// all become "-"), so it cannot be reversed. This tool therefore only ever
// encodes forward, and confirms the source directory against the ground-truth
// `cwd` recorded inside the session .jsonl files.
//
// Zero runtime dependencies. Runs on Node 18+.
//
// Usage:
//   node relocate-history.mjs <OLD_PATH> <NEW_PATH> [options]
//
// Options:
//   --apply               Perform changes. Without this, runs in dry-run mode.
//   --backup              Copy the source directory to <name>.bak-<timestamp>
//                         before making any change.
//   --merge               If the target directory already exists, merge the
//                         source contents into it instead of refusing.
//   --projects-dir <dir>  Override the projects directory
//                         (default: ~/.claude/projects). Mainly for testing.
//   -h, --help            Show this help.

import {
  readdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  statSync,
  renameSync,
  cpSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import os from "node:os";

/**
 * Forward-encode an absolute path to a Claude Code projects directory name.
 * Rule confirmed empirically against real ~/.claude/projects data:
 * every non-alphanumeric character becomes "-".
 * @param {string} absPath
 * @returns {string}
 */
export function encode(absPath) {
  return String(absPath).replace(/[^a-zA-Z0-9]/g, "-");
}

/**
 * Normalize a path string for comparison/encoding: trim surrounding whitespace
 * and remove trailing slashes/backslashes (but keep a lone root "/").
 * @param {string} p
 * @returns {string}
 */
export function normalizePath(p) {
  let s = String(p).trim();
  if (s.length > 1) s = s.replace(/[\\/]+$/, "");
  return s;
}

/** Recursively collect every *.jsonl file path under a directory. */
function listJsonlFiles(dir) {
  const out = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...listJsonlFiles(full));
    else if (e.isFile() && e.name.endsWith(".jsonl")) out.push(full);
  }
  return out;
}

/** The exact token a session file uses to store a cwd value, e.g. "cwd":"/a/b". */
function cwdToken(path) {
  return '"cwd":' + JSON.stringify(path);
}

/** Does any .jsonl in `dir` record the given cwd? (fast substring check) */
function dirHasCwd(dir, cwd) {
  const token = cwdToken(cwd);
  for (const f of listJsonlFiles(dir)) {
    try {
      if (readFileSync(f, "utf8").includes(token)) return true;
    } catch {
      /* ignore unreadable file */
    }
  }
  return false;
}

/** Return the first `cwd` value recorded in any .jsonl under `dir`, or null. */
function firstCwd(dir) {
  for (const f of listJsonlFiles(dir)) {
    let txt;
    try {
      txt = readFileSync(f, "utf8");
    } catch {
      continue;
    }
    for (const line of txt.split("\n")) {
      if (!line.trim()) continue;
      try {
        const o = JSON.parse(line);
        if (o && typeof o.cwd === "string") return o.cwd;
      } catch {
        /* skip malformed line */
      }
    }
  }
  return null;
}

/** True if a path exists and is a directory. */
function isDir(p) {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/** True if a directory has no entries. */
function isEmptyDir(p) {
  try {
    return readdirSync(p).length === 0;
  } catch {
    return true;
  }
}

/**
 * Locate the source history directory for OLD_PATH.
 * 1. Try the encoded candidate, confirm via stored cwd.
 * 2. Fall back to scanning every dir and matching the stored cwd (ground truth).
 * @returns {{ name: string, confirmedByCwd: boolean, method: 'encoded'|'scan' } | null}
 */
export function locateSource(projectsDir, oldPath) {
  const candidate = encode(oldPath);
  const candidatePath = join(projectsDir, candidate);
  if (isDir(candidatePath)) {
    return {
      name: candidate,
      confirmedByCwd: dirHasCwd(candidatePath, oldPath),
      method: "encoded",
    };
  }
  let entries;
  try {
    entries = readdirSync(projectsDir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    if (dirHasCwd(join(projectsDir, e.name), oldPath)) {
      return { name: e.name, confirmedByCwd: true, method: "scan" };
    }
  }
  return null;
}

/**
 * Rewrite every `"cwd":"<old>"` occurrence to `"cwd":"<new>"` in all .jsonl
 * files under `dir`. Returns the number of files changed.
 */
function rewriteCwd(dir, oldPath, newPath) {
  const from = cwdToken(oldPath);
  const to = cwdToken(newPath);
  let changed = 0;
  for (const f of listJsonlFiles(dir)) {
    let txt;
    try {
      txt = readFileSync(f, "utf8");
    } catch {
      continue;
    }
    if (!txt.includes(from)) continue;
    writeFileSync(f, txt.split(from).join(to));
    changed++;
  }
  return changed;
}

/** Count how many .jsonl files under `dir` contain the given cwd token. */
function countFilesWithCwd(dir, cwd) {
  const token = cwdToken(cwd);
  let n = 0;
  for (const f of listJsonlFiles(dir)) {
    try {
      if (readFileSync(f, "utf8").includes(token)) n++;
    } catch {
      /* ignore */
    }
  }
  return n;
}

/** Merge contents of srcDir into destDir without overwriting existing files. */
function mergeInto(srcDir, destDir) {
  for (const e of readdirSync(srcDir, { withFileTypes: true })) {
    const from = join(srcDir, e.name);
    let target = join(destDir, e.name);
    if (existsSync(target)) {
      // Avoid clobbering: suffix the incoming entry.
      const suffix = `.from-${Date.now()}`;
      target = join(destDir, e.name + suffix);
    }
    renameSync(from, target);
  }
  rmSync(srcDir, { recursive: true, force: true });
}

const HELP = `relocate-history — move Claude Code session history after a project move

Usage:
  node relocate-history.mjs <OLD_PATH> <NEW_PATH> [options]

Options:
  --apply               Perform changes (default is a safe dry-run).
  --backup              Back up the source dir before changing it.
  --merge               Merge into the target dir if it already exists.
  --projects-dir <dir>  Override projects dir (default: ~/.claude/projects).
  -h, --help            Show this help.

Examples:
  # Preview (no changes):
  node relocate-history.mjs "/old/path/proj" "/new/path/proj"
  # Actually do it, with a backup first:
  node relocate-history.mjs "/old/path/proj" "/new/path/proj" --apply --backup
`;

/** Parse argv into positionals and options. */
export function parseArgs(argv) {
  const opts = {
    apply: false,
    backup: false,
    merge: false,
    help: false,
    projectsDir: null,
  };
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case "--apply":
        opts.apply = true;
        break;
      case "--backup":
        opts.backup = true;
        break;
      case "--merge":
        opts.merge = true;
        break;
      case "--projects-dir":
        opts.projectsDir = argv[++i];
        break;
      case "-h":
      case "--help":
        opts.help = true;
        break;
      default:
        if (a.startsWith("--projects-dir=")) {
          opts.projectsDir = a.slice("--projects-dir=".length);
        } else if (a.startsWith("-")) {
          throw new Error(`Unknown option: ${a}`);
        } else {
          positionals.push(a);
        }
    }
  }
  return { positionals, opts };
}

/**
 * Core routine. Returns a result object; never calls process.exit so it can be
 * tested. `log` is an injectable line printer.
 */
export function run(argv, { log = console.log } = {}) {
  const { positionals, opts } = parseArgs(argv);

  if (opts.help || positionals.length === 0) {
    log(HELP);
    return { status: opts.help ? "help" : "usage", changed: false };
  }
  if (positionals.length < 2) {
    return {
      status: "error",
      changed: false,
      error: "Both OLD_PATH and NEW_PATH are required.",
    };
  }

  const projectsDir =
    opts.projectsDir || join(os.homedir(), ".claude", "projects");
  const oldPath = normalizePath(positionals[0]);
  const newPath = normalizePath(positionals[1]);
  const apply = opts.apply;
  const tag = apply ? "" : "[dry-run] ";

  if (!isDir(projectsDir)) {
    return {
      status: "error",
      changed: false,
      error: `Projects directory not found: ${projectsDir}`,
    };
  }

  const targetName = encode(newPath);
  const targetPath = join(projectsDir, targetName);

  const src = locateSource(projectsDir, oldPath);

  // --- Source not found: maybe already migrated, otherwise a clear error. ---
  if (!src) {
    if (isDir(targetPath) && dirHasCwd(targetPath, newPath)) {
      log(
        `${tag}Nothing to do: history for NEW_PATH already present at:\n  ${targetPath}`,
      );
      return { status: "noop", changed: false, reason: "already-migrated" };
    }
    return {
      status: "error",
      changed: false,
      error:
        `No history found for OLD_PATH:\n  ${oldPath}\n` +
        `Tried encoded dir "${encode(oldPath)}" and scanned ${projectsDir} ` +
        `for a session with that cwd, but found nothing.`,
    };
  }

  const srcName = src.name;
  const srcPath = join(projectsDir, srcName);

  log(`${tag}Source : ${srcPath}`);
  log(
    `${tag}         (matched by ${src.method}${
      src.confirmedByCwd ? ", cwd-confirmed" : ", NOT cwd-confirmed"
    })`,
  );
  log(`${tag}Target : ${targetPath}`);

  if (src.method === "encoded" && !src.confirmedByCwd) {
    log(
      `${tag}Warning: the source directory name matches the encoding of OLD_PATH,\n` +
        `${tag}         but no session file inside records that exact cwd. It may be\n` +
        `${tag}         a different project that happens to encode the same way, or the\n` +
        `${tag}         files predate cwd logging. Proceeding based on the directory name.`,
    );
  }

  const renameNeeded = srcName !== targetName;
  const cwdRewriteNeeded = oldPath !== newPath;

  // --- Idempotency: source already at target name and cwd already new. ---
  if (!renameNeeded && (!cwdRewriteNeeded || !dirHasCwd(srcPath, oldPath))) {
    log(`${tag}Nothing to do: history is already at the target location.`);
    return { status: "noop", changed: false, reason: "idempotent" };
  }

  // --- Target collision handling. ---
  if (renameNeeded && isDir(targetPath) && !isEmptyDir(targetPath)) {
    if (!opts.merge) {
      return {
        status: "error",
        changed: false,
        error:
          `Target directory already exists and is not empty:\n  ${targetPath}\n` +
          `Refusing to overwrite. Re-run with --merge to merge the source into it.`,
      };
    }
    log(`${tag}Target exists; will MERGE source contents into it (--merge).`);
  }

  // --- Plan summary. ---
  const filesToRewrite = cwdRewriteNeeded
    ? countFilesWithCwd(srcPath, oldPath)
    : 0;
  if (renameNeeded && !(isDir(targetPath) && !isEmptyDir(targetPath))) {
    log(`${tag}Plan   : rename "${srcName}" -> "${targetName}"`);
  } else if (renameNeeded) {
    log(`${tag}Plan   : merge "${srcName}" into "${targetName}"`);
  }
  if (cwdRewriteNeeded) {
    log(
      `${tag}Plan   : rewrite cwd in ${filesToRewrite} .jsonl file(s): ` +
        `"${oldPath}" -> "${newPath}"`,
    );
  }
  if (opts.backup) log(`${tag}Plan   : back up source before changes`);

  if (!apply) {
    log(`[dry-run] No changes made. Re-run with --apply to perform them.`);
    return {
      status: "dry-run",
      changed: false,
      srcName,
      targetName,
      filesToRewrite,
    };
  }

  // --- Apply. ---
  if (opts.backup) {
    const backupPath = `${srcPath}.bak-${Date.now()}`;
    cpSync(srcPath, backupPath, { recursive: true });
    log(`Backed up source to: ${backupPath}`);
  }

  let finalDir = srcPath;
  if (renameNeeded) {
    if (isDir(targetPath) && !isEmptyDir(targetPath)) {
      mergeInto(srcPath, targetPath);
      finalDir = targetPath;
      log(`Merged into: ${targetPath}`);
    } else {
      // Target may exist but be empty; remove it so rename is clean.
      if (isDir(targetPath)) rmSync(targetPath, { recursive: true, force: true });
      renameSync(srcPath, targetPath);
      finalDir = targetPath;
      log(`Renamed to: ${targetPath}`);
    }
  }

  let rewritten = 0;
  if (cwdRewriteNeeded) {
    rewritten = rewriteCwd(finalDir, oldPath, newPath);
    log(`Rewrote cwd in ${rewritten} file(s).`);
  }

  log(`Done.`);
  return {
    status: "applied",
    changed: true,
    srcName,
    targetName,
    finalDir,
    rewritten,
  };
}

// --- CLI entry point ---
const isMain =
  process.argv[1] &&
  import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isMain) {
  try {
    const result = run(process.argv.slice(2));
    if (result.status === "error") {
      console.error(`Error: ${result.error}`);
      process.exit(1);
    }
    process.exit(0);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}
