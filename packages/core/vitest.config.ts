import { defineConfig } from "vitest/config";

// The performance check runs on its own (pnpm test:perf), after the other suites,
// so parallel test workers do not compete with it for CPU.
export default defineConfig({ test: { include: ["test/**/*.test.ts"], exclude: ["test/performance.test.ts", "**/node_modules/**"] } });
