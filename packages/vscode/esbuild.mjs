import { build, context } from "esbuild";
import { cpSync, mkdirSync } from "node:fs";

const production = process.argv.includes("--production");
const watch = process.argv.includes("--watch");

// Ship the JSON schemas next to the extension for yamlValidation/jsonValidation.
mkdirSync("schemas", { recursive: true });
cpSync("../core/schemas", "schemas", { recursive: true });

const options = {
  entryPoints: ["src/extension.ts"],
  bundle: true,
  outfile: "dist/extension.js",
  format: "cjs",
  platform: "node",
  target: "node20",
  external: ["vscode"],
  sourcemap: !production,
  minify: production,
  logLevel: "info",
};

if (watch) await (await context(options)).watch();
else await build(options);
