// Copies the pipeline's derived output into public/data so the site can fetch it.
// DATA_DIR overrides the source (default: ../data). Fails loudly when there is nothing to show,
// so a build never deploys an empty site.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const site = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(site, process.env.DATA_DIR ?? "../data");
const target = join(site, "public", "data");
const index = join(source, "releases.json");

if (!existsSync(index)) {
  console.error(`sync-data: no releases.json in ${source}`);
  console.error("Run the pipeline first, or point DATA_DIR at a data folder, e.g.");
  console.error("  uv run python -m pipeline.run --dry-run --data-dir /tmp/arena-data && DATA_DIR=/tmp/arena-data npm run dev");
  process.exit(1);
}

const { latest, releases } = JSON.parse(readFileSync(index, "utf8"));
if (!latest || releases.length === 0) {
  console.error(`sync-data: ${index} lists no releases`);
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(join(target, "derived"), { recursive: true });
cpSync(index, join(target, "releases.json"));
const derived = readdirSync(join(source, "derived")).filter((name) => name.endsWith(".json"));
for (const name of derived) cpSync(join(source, "derived", name), join(target, "derived", name));
console.log(`sync-data: ${releases.length} releases (latest ${latest}) from ${source}`);
