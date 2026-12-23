import { buildFixtures } from "./fixtures";
import { buildReport } from "./report";
import { runLive } from "./run-live";

export async function main([command, ...args]: string[]) {
  if (command === "fixtures") return buildFixtures();
  if (command === "report") return buildReport();
  if (command === "live") {
    const at = args.indexOf("--tier");
    return runLive(at === -1 ? "smoke" : args[at + 1], args.includes("--confirm"));
  }
  throw new Error("Usage: cli.mjs fixtures | report | live --tier smoke|core|stress --confirm");
}
