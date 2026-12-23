// OpenNext copies .env files into its build, which would upload local API keys inside the worker's code.
// On Cloudflare, keys come from `wrangler secret`, so empty that file and check that nothing is left.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";

const BUILD = ".open-next";
const EMBEDDED = join(BUILD, "cloudflare/next-env.mjs");
const MIN_SECRET_LENGTH = 16;

if (!existsSync(EMBEDDED)) throw new Error(`${EMBEDDED} is missing. OpenNext may have changed where it puts .env values.`);
writeFileSync(EMBEDDED, ["production", "development", "test"].map((mode) => `export const ${mode} = {};\n`).join(""));

const secrets = readdirSync(".")
  .filter((f) => (f.startsWith(".env") && f !== ".env.example") || f.startsWith(".dev.vars"))
  .flatMap((f) => Object.values(parseEnv(readFileSync(f, "utf8"))))
  .filter((v) => v.length >= MIN_SECRET_LENGTH);
const leaks = readdirSync(BUILD, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => join(f.parentPath, f.name))
  .filter((path) => {
    const text = readFileSync(path, "utf8");
    return secrets.some((s) => text.includes(s));
  });
if (leaks.length) {
  console.error(`A local secret is in the build, so don't deploy it:\n${leaks.join("\n")}`);
  process.exit(1);
}
console.log("No local secrets in the build.");
