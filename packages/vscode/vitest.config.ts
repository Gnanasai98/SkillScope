import { defineConfig } from "vitest/config";
// Unit tests for code that does not import vscode. Extension tests run in VS Code via `pnpm test:extension`.
export default defineConfig({ test: { include: ["test/**/*.test.ts"] } });
