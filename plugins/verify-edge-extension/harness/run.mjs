#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// CLI wrapper around harness.verify().
//
// Usage:
//   node run.mjs --ext <extension-dir> --scenarios <scenarios.mjs> [--artifacts <dir>]
//
//   --ext         Path to the unpacked extension (default: ./extension)
//   --scenarios   Path to a scenarios module exporting { setup?, scenarios }
//                 (or a default export of the same shape)
//   --artifacts   Output dir for screenshots + summary.json
//                 (default: ./.verify-artifacts)
//
// Prints the JSON summary to stdout. Exit 0 = all scenarios pass AND zero
// console errors; exit 1 otherwise.
// ─────────────────────────────────────────────────────────────────────────────
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { verify } from './harness.mjs';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) out[a.slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const cwd = process.cwd();
const extPath = resolve(cwd, args.ext || 'extension');
const artifactsDir = resolve(cwd, args.artifacts || '.verify-artifacts');

if (!args.scenarios) {
  console.error('error: --scenarios <file> is required (a module exporting { setup?, scenarios })');
  process.exit(2);
}
const scenariosPath = resolve(cwd, args.scenarios);

const mod = await import(pathToFileURL(scenariosPath).href);
const cfg = mod.default && (mod.default.scenarios || mod.default.setup) ? mod.default : mod;
const { setup, scenarios } = cfg;

if (!Array.isArray(scenarios) || scenarios.length === 0) {
  console.error(`error: ${scenariosPath} must export a non-empty "scenarios" array`);
  process.exit(2);
}

const summary = await verify({ extPath, artifactsDir, setup, scenarios });
console.log(JSON.stringify(summary, null, 2));
process.exit(summary.ok ? 0 : 1);
