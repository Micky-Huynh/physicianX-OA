// Runs the TypeScript eval with the app's own import aliases.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const root = new URL("../../", import.meta.url);
if (existsSync(new URL(".env.local", root))) process.loadEnvFile(fileURLToPath(new URL(".env.local", root)));
const { module } = await runnerImport(fileURLToPath(new URL("./cli.ts", import.meta.url)), {
  configFile: false,
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("src", root)),
      "server-only": fileURLToPath(new URL("tests/server-only.ts", root)),
    },
  },
});
try {
  await module.main(process.argv.slice(2));
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
}
