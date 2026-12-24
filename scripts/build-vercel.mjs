// Packages the app for Vercel using the Build Output API (https://vercel.com/docs/build-output-api/v3):
//   static/              the built React app (from `vite build`)
//   functions/api.func/  the Express API, bundled into a single file with esbuild
//
// Bundling matters here: sanitize-html is CommonJS but requires the ESM-only
// htmlparser2, which Vercel's function loader refuses to load. esbuild resolves
// that at build time, so we can stay on the patched versions.
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";

const out = ".vercel/output";
const fn = `${out}/functions/api.func`;
rmSync(out, { recursive: true, force: true });
mkdirSync(fn, { recursive: true });

cpSync("dist", `${out}/static`, { recursive: true });

await build({
  entryPoints: ["server/src/vercel.ts"],
  outfile: `${fn}/index.mjs`,
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  // pg-native is an optional add-on pg never needs here; PGlite is only for local dev.
  external: ["pg-native", "@electric-sql/pglite"],
  // Bundled CommonJS code still calls require() for Node built-ins.
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: "warning",
});

writeFileSync(
  `${fn}/.vc-config.json`,
  JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", regions: ["iad1"], maxDuration: 30 }, null, 2),
);

writeFileSync(
  `${out}/config.json`,
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: "/assets/(.*)", headers: { "cache-control": "public, max-age=31536000, immutable" }, continue: true },
        { handle: "filesystem" },
        { src: "/api/(.*)", dest: "/api" },
        { src: "/(.*)", dest: "/index.html" },
      ],
    },
    null,
    2,
  ),
);

console.log(`Vercel output written to ${out}`);
