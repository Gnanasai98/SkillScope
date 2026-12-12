import { readFileSync } from "node:fs";
import { main } from "./cli.js";

main(process.argv.slice(2), {
  readStdin: () => readFileSync(0, "utf8"),
  out: (s) => process.stdout.write(`${s}\n`),
  err: (s) => process.stderr.write(`${s}\n`),
  cwd: process.cwd(),
  env: process.env,
}).then(
  (code) => process.exit(code),
  (err) => {
    process.stderr.write(`skillscope: ${(err as Error).message}\n`);
    process.exit(2);
  },
);
