#!/usr/bin/env node
/**
 * Fails if anything that looks like a real API key is in tracked files
 * (or, with --history, anywhere in git history).
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const PATTERNS = [
  { name: "CoinGecko key", re: /\bCG-[A-Za-z0-9]{16,}\b/ },
  { name: "Key in a URL query", re: /[?&](api[-_]?key|x_cg_pro_api_key)=[A-Za-z0-9-]{16,}/i },
  {
    name: "Env var with a value",
    re: /^[ \t]*(COINGECKO_API_KEY|JUPITER_API_KEY|SOLANA_RPC_URL)[ \t]*=[ \t]*(?!$|<|your|\.\.\.)\S+/m,
  },
  {
    name: "Hard-coded key or secret",
    re: /(api[_-]?key|secret|private[_-]?key)["']?\s*[:=]\s*["'][A-Za-z0-9_\-]{24,}["']/i,
  },
  { name: "Solana secret key array", re: /\[(\s*\d{1,3}\s*,){63}\s*\d{1,3}\s*\]/ },
];

const SKIP = [/^package-lock\.json$/, /^scripts\/check-secrets\.mjs$/, /\.(png|jpe?g|gif|ico|webp|mp4)$/];

function scan(label, text) {
  const hits = [];
  for (const { name, re } of PATTERNS) if (re.test(text)) hits.push(`${label}: ${name}`);
  return hits;
}

let hits = [];
if (process.argv.includes("--history")) {
  const log = execSync(
    "git log -p --all --no-color -- . ':(exclude)package-lock.json' ':(exclude)scripts/check-secrets.mjs'",
    { encoding: "utf8", maxBuffer: 1024 * 1024 * 200 },
  );
  const added = log
    .split("\n")
    .filter((l) => l.startsWith("+") && !l.startsWith("+++"))
    .join("\n");
  hits = scan("git history", added);
} else {
  const files = execSync("git ls-files", { encoding: "utf8" }).split("\n").filter(Boolean);
  for (const f of files) {
    if (SKIP.some((re) => re.test(f))) continue;
    let text;
    try {
      text = readFileSync(f, "utf8");
    } catch {
      continue;
    }
    hits.push(...scan(f, text));
  }
}

if (hits.length) {
  console.error("Possible secrets found:\n  " + hits.join("\n  "));
  process.exit(1);
}
console.log("check:secrets passed: no keys found.");
