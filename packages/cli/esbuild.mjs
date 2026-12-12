import { build } from "esbuild";
await build({
  entryPoints: ["src/main.ts"],
  bundle: true,
  outfile: "dist/skillscope.cjs",
  format: "cjs",
  platform: "node",
  target: "node20",
  banner: { js: "#!/usr/bin/env node" },
  logLevel: "info",
});
