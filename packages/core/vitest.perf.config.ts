import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["test/performance.test.ts"], fileParallelism: false } });
