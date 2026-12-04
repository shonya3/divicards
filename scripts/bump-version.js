#!/usr/bin/env node
/**
 * Bump the Divicards version everywhere it is declared.
 *
 * Matches the files touched by previous `vX.Y.Z` commits:
 *
 *   package.json
 *   packages/app/package.json
 *   packages/app/src-tauri/tauri.conf.json
 *   Cargo.toml                        [workspace.package] version
 *   Cargo.lock                        workspace crates that inherit it
 *
 * Usage:
 *   node scripts/bump-version.js [version] [options]
 *   vp run bump-version [version] [options]
 *
 * Run without a version to print the current version.
 *
 * Options:
 *   --dry-run           Print what would change without writing files
 *   --root <dir>        Repository root (default: parent of this script)
 *   -h, --help          Show this help
 *
 * Examples:
 *   vp run bump-version                    # print the current version
 *   vp run bump-version 0.13.0 --dry-run
 *   vp run bump-version 0.13.0
 *   vp run bump-version v0.13.0
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** JSON files that carry the top-level app version. */
const JSON_FILES = ["package.json", "packages/app/package.json", "packages/app/src-tauri/tauri.conf.json"];

/** Cargo workspace manifest and lockfile. */
const CARGO_MANIFEST = "Cargo.toml";
const CARGO_LOCK = "Cargo.lock";

/** Semver, optionally with a leading `v`. */
const VERSION = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)$/;

function usage() {
  const header = readFileSync(fileURLToPath(import.meta.url), "utf8")
    .split("*/")[0]
    .replace(/^#!.*\r?\n/, "")
    .replace(/^\/\*\*\r?\n/, "")
    .split("\n")
    .map((line) => line.replace(/^ \* ?/, ""))
    .join("\n")
    .trim();
  console.log(header);
}

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const options = {
    version: undefined,
    dryRun: false,
    root: undefined,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    if (arg === "-h" || arg === "--help") {
      options.help = true;
    } else if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (arg === "--root") {
      options.root = argv[++i];
      if (!options.root) fail("--root requires a directory");
    } else if (arg.startsWith("-")) {
      fail(`unknown option: ${arg}`);
    } else if (options.version === undefined) {
      options.version = arg;
    } else {
      fail(`unexpected argument: ${arg}`);
    }
  }

  return options;
}

function readVersion(content, file) {
  const match = content.match(/^\s*"version"\s*:\s*"([^"]+)"/m);
  if (!match) fail(`no top-level "version" field in ${file}`);
  return match[1];
}

function currentVersion(root) {
  const file = join(root, "package.json");
  if (!existsSync(file)) return undefined;
  return readVersion(readFileSync(file, "utf8"), "package.json");
}

function replaceJsonVersion(content, file, version) {
  const pattern = /^(\s*"version"\s*:\s*")[^"]*(")/m;
  if (!pattern.test(content)) fail(`no top-level "version" field in ${file}`);
  return content.replace(pattern, (_, prefix, suffix) => `${prefix}${version}${suffix}`);
}

function replaceWorkspaceVersion(content, file, version) {
  const pattern = /(\[workspace\.package\][\s\S]*?^version\s*=\s*")[^"]*(")/m;
  if (!pattern.test(content)) fail(`no [workspace.package] version in ${file}`);
  return content.replace(pattern, (_, prefix, suffix) => `${prefix}${version}${suffix}`);
}

/** Workspace crates whose Cargo.toml uses `version.workspace = true`. */
function workspaceCrateNames(root) {
  const manifests = [];

  const cratesDir = join(root, "crates");
  if (existsSync(cratesDir)) {
    for (const entry of readdirSync(cratesDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const manifest = join(cratesDir, entry.name, "Cargo.toml");
      if (existsSync(manifest)) manifests.push(manifest);
    }
  }

  const tauriManifest = join(root, "packages/app/src-tauri/Cargo.toml");
  if (existsSync(tauriManifest)) manifests.push(tauriManifest);

  const names = new Set();

  for (const manifest of manifests) {
    const content = readFileSync(manifest, "utf8");
    if (!/version\.workspace\s*=\s*true/.test(content)) continue;

    const packageSection = content.match(/\[package\]([\s\S]*?)(?:\r?\n\[|$)/);
    const name = packageSection?.[1].match(/^\s*name\s*=\s*"([^"]+)"/m)?.[1];
    if (!name) fail(`cannot find [package] name in ${manifest}`);
    names.add(name);
  }

  if (names.size === 0) fail("no Cargo workspace crates inherit version.workspace");
  return names;
}

function replaceLockVersions(content, names, oldVersion, newVersion) {
  const seen = new Set();
  let mismatched = false;

  const next = content.replace(
    /(\[\[package\]\]\r?\nname = "([^"]+)"\r?\nversion = ")([^"]*)(")/g,
    (match, prefix, name, version, suffix) => {
      if (!names.has(name)) return match;

      seen.add(name);
      if (version !== oldVersion) {
        console.error(`error: ${name} is ${version} in Cargo.lock, expected ${oldVersion}`);
        mismatched = true;
        return match;
      }

      return `${prefix}${newVersion}${suffix}`;
    },
  );

  const missing = [...names].filter((name) => !seen.has(name));
  if (mismatched) fail("Cargo.lock is out of sync with Cargo.toml");
  if (missing.length > 0) fail(`missing from Cargo.lock: ${missing.join(", ")}`);

  return next;
}

function main() {
  const options = parseArgs(process.argv.slice(2));

  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const root = resolve(options.root ?? join(scriptDir, ".."));

  if (options.help || options.version === undefined) {
    if (!options.help) {
      console.log(`Current version: ${currentVersion(root) ?? "unknown"}`);
      console.log("");
    }
    usage();
    process.exit(0);
  }

  const match = options.version.match(VERSION);
  if (!match) fail(`invalid version "${options.version}"; expected something like 0.13.0`);
  const version = match[1];

  console.log(`Bumping version to ${version}`);
  console.log(`Repository: ${root}`);
  if (options.dryRun) console.log("Dry run: no files will be written.");
  console.log("");

  const changes = [];

  for (const file of JSON_FILES) {
    const absolute = join(root, file);
    if (!existsSync(absolute)) fail(`file not found: ${file}`);

    const content = readFileSync(absolute, "utf8");
    const oldVersion = readVersion(content, file);
    changes.push({
      absolute,
      file,
      oldVersion,
      next: replaceJsonVersion(content, file, version),
    });
  }

  const manifestPath = join(root, CARGO_MANIFEST);
  if (!existsSync(manifestPath)) fail(`file not found: ${CARGO_MANIFEST}`);

  const manifest = readFileSync(manifestPath, "utf8");
  const oldVersion = manifest.match(/\[workspace\.package\][\s\S]*?^version\s*=\s*"([^"]+)"/m)?.[1] ?? "unknown";

  changes.push({
    absolute: manifestPath,
    file: CARGO_MANIFEST,
    oldVersion,
    next: replaceWorkspaceVersion(manifest, CARGO_MANIFEST, version),
  });

  const lockPath = join(root, CARGO_LOCK);
  if (!existsSync(lockPath)) fail(`file not found: ${CARGO_LOCK}`);

  const names = workspaceCrateNames(root);
  const lock = readFileSync(lockPath, "utf8");
  changes.push({
    absolute: lockPath,
    file: CARGO_LOCK,
    oldVersion,
    next: replaceLockVersions(lock, names, oldVersion, version),
  });

  for (const change of changes) {
    console.log(
      `  ${options.dryRun ? "would update" : "update  "} ${change.file} (${change.oldVersion} -> ${version})`,
    );

    if (!options.dryRun) {
      writeFileSync(change.absolute, change.next, "utf8");
    }
  }

  console.log(
    `\n${options.dryRun ? "Would bump" : "Bumped"} ${changes.length} files from ${oldVersion} to ${version}.`,
  );

  if (!options.dryRun) {
    console.log(`
Next steps:
  1. Review the diff:     git diff
  2. Build the app:       cd packages/app && vp run build
  3. Check everything:    vp check
  4. Commit:              git commit -am "v${version}"
`);
  }
}

main();
