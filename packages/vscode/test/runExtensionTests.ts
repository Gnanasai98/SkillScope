import * as path from "node:path";
import { runTests } from "@vscode/test-electron";

async function main() {
  // Compiled to out/test/runExtensionTests.js; the package root is two levels up.
  const root = path.resolve(__dirname, "../..");
  await runTests({
    extensionDevelopmentPath: root,
    extensionTestsPath: path.resolve(__dirname, "suite/index.js"),
    launchArgs: [path.join(root, "test/fixture-workspace"), "--disable-extensions", "--disable-workspace-trust"],
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
