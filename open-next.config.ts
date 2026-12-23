import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

// The only page is built ahead of time and never revalidates, so it needs no cache storage.
export default defineCloudflareConfig({ incrementalCache: staticAssetsIncrementalCache });
