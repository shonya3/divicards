#!/usr/bin/env node
/**
 * Rename the active Path of Exile challenge league across the divicards repo.
 *
 * It reads the current league from `packages/shared/src/lib.ts` (ACTIVE_LEAGUE)
 * and replaces it everywhere it is used as a league name, including the
 * identifier-style Rust variants:
 *
 *   Old            -> New
 *   HardcoreOld    -> HardcoreNew
 *   SSFOld         -> SSFNew
 *   SSFHCOld       -> SSFHCNew
 *   "Hardcore Old" -> "Hardcore New"
 *   "SSF Old"      -> "SSF New"
 *   "HC SSF Old"   -> "HC SSF New"
 *
 * Usage:
 *   node scripts/rename-league.js <NewLeague> [options]
 *   vp run rename-league <NewLeague> [options]
 *
 * Options:
 *   --from <OldLeague>  Override the auto-detected current league
 *   --dry-run           Print what would change without writing files
 *   --root <dir>        Repository root (default: parent of this script)
 *   -h, --help          Show this help
 *
 * Examples:
 *   node scripts/rename-league.js Covens --dry-run
 *   node scripts/rename-league.js Covens
 *   node scripts/rename-league.js Covens --from Allflame
 *
 * Updated files:
 *   crates/poe/src/league.rs
 *   crates/poe_data/src/fetchers.rs
 *   crates/googlesheets/src/sheet.rs              (only if it has a match)
 *   packages/shared/src/lib.ts
 *   packages/shared/src/types.ts
 *   packages/wc/src/wc/e-sample-card/data.ts
 *   packages/wc/src/wc/stashes/json/fragmentsTab.json
 *
 * Intentionally NOT touched:
 *   - data/*.json          ignored runtime caches; historical card metadata
 *   - node_modules, dist, target
 *   - poe-custom-elements  "Allflame Ember" there is an item name, not a league
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Permanent leagues must never be treated as the rotating challenge league. */
const PERMANENT_LEAGUES = new Set([
  "Standard",
  "Hardcore",
  "Solo Self-Found",
  "SSF Standard",
  "SSF Hardcore",
  "Hardcore SSF",
]);

/** League names are used to build Rust identifiers, so keep them single-word. */
const IDENTIFIER = /^[A-Za-z][A-Za-z0-9]*$/;

/**
 * Files that carry the challenge league name.
 * `required: true` means the file must contain the old league; this catches
 * drift if the league plumbing moves somewhere new.
 */
const FILES = [
  { path: "crates/poe/src/league.rs", required: true },
  { path: "crates/poe_data/src/fetchers.rs" },
  { path: "crates/googlesheets/src/sheet.rs" },
  { path: "packages/shared/src/lib.ts", required: true },
  { path: "packages/shared/src/types.ts", required: true },
  { path: "packages/wc/src/wc/e-sample-card/data.ts" },
  { path: "packages/wc/src/wc/stashes/json/fragmentsTab.json" },
];

const ACTIVE_LEAGUE_RE = /export\s+const\s+ACTIVE_LEAGUE\s*=\s*"([^"]+)"/;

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
    newLeague: undefined,
    from: undefined,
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
    } else if (arg === "--from") {
      options.from = argv[++i];
      if (!options.from) fail("--from requires a league name");
    } else if (arg === "--root") {
      options.root = argv[++i];
      if (!options.root) fail("--root requires a directory");
    } else if (arg.startsWith("-")) {
      fail(`unknown option: ${arg}`);
    } else if (options.newLeague === undefined) {
      options.newLeague = arg;
    } else {
      fail(`unexpected argument: ${arg}`);
    }
  }

  return options;
}

function detectOldLeague(root) {
  const file = join(root, "packages/shared/src/lib.ts");

  if (!existsSync(file)) {
    fail(`cannot detect the current league: ${file} not found; pass --from <OldLeague>`);
  }

  const match = readFileSync(file, "utf8").match(ACTIVE_LEAGUE_RE);
  if (!match) {
    fail(`cannot detect the current league from ${file}; pass --from <OldLeague>`);
  }

  return match[1];
}

function countOccurrences(text, needle) {
  let count = 0;
  let index = 0;

  while ((index = text.indexOf(needle, index)) !== -1) {
    count += 1;
    index += needle.length;
  }

  return count;
}

function pluralize(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.help || options.newLeague === undefined) {
    usage();
    process.exit(options.help ? 0 : 1);
  }

  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const root = resolve(options.root ?? join(scriptDir, ".."));
  const newLeague = options.newLeague;
  const oldLeague = options.from ?? detectOldLeague(root);

  if (!IDENTIFIER.test(newLeague)) {
    fail(`league name must be a single word of letters/digits, got "${newLeague}"`);
  }
  if (!IDENTIFIER.test(oldLeague)) {
    fail(`old league name must be a single word, got "${oldLeague}"`);
  }
  if (oldLeague === newLeague) {
    fail("the old and new league names are identical");
  }
  if (PERMANENT_LEAGUES.has(oldLeague) || PERMANENT_LEAGUES.has(newLeague)) {
    fail("refusing to rename a permanent league");
  }

  console.log(`Renaming "${oldLeague}" -> "${newLeague}"`);
  console.log(`Repository: ${root}`);
  if (options.dryRun) console.log("Dry run: no files will be written.");
  console.log("");

  const changes = [];

  for (const file of FILES) {
    const absolute = join(root, file.path);

    if (!existsSync(absolute)) {
      if (file.required) fail(`required file not found: ${file.path}`);
      console.log(`  skip    ${file.path} (not found)`);
      continue;
    }

    const content = readFileSync(absolute, "utf8");
    const count = countOccurrences(content, oldLeague);

    if (count === 0) {
      if (file.required) {
        fail(`required file ${file.path} does not contain "${oldLeague}"`);
      }
      console.log(`  skip    ${file.path} (no match)`);
      continue;
    }

    changes.push({ absolute, path: file.path, count, content });
  }

  if (changes.length === 0) {
    fail(`no occurrences of "${oldLeague}" found in the league files`);
  }

  for (const change of changes) {
    console.log(
      `  ${options.dryRun ? "would update" : "update  "} ${change.path} (${pluralize(change.count, "replacement")})`,
    );

    if (!options.dryRun) {
      // One literal pass, so overlapping names cannot cascade.
      const next = change.content.split(oldLeague).join(newLeague);
      writeFileSync(change.absolute, next, "utf8");
    }
  }

  const total = changes.reduce((sum, change) => sum + change.count, 0);
  console.log(
    `\n${options.dryRun ? "Would make" : "Made"} ${pluralize(total, "replacement")} across ${pluralize(changes.length, "file")}.`,
  );

  if (!options.dryRun) {
    console.log(`
Next steps:
  1. Review the diff:           git diff
  2. Rebuild shared typings:    cd packages/shared && vp run build
  3. Format / lint / typecheck: vp check
`);
  }
}

main();
