/** Helpers that touch the file system. Used by the CLI and the VS Code extension. */
import { existsSync, readFileSync, statSync } from "node:fs";
import * as path from "node:path";
import { CONFIG_FILE_NAMES, ConfigError, parseConfig, ResolvedConfig, DEFAULT_CONFIG } from "./lint/config.js";
import { getRules } from "./lint/engine.js";

/** Finds the nearest .skillscoperc walking up from `startDir`. */
export function findConfigFile(startDir: string, stopAt?: string): string | undefined {
  let dir = path.resolve(startDir);
  for (;;) {
    for (const name of CONFIG_FILE_NAMES) {
      const p = path.join(dir, name);
      if (existsSync(p)) return p;
    }
    const parent = path.dirname(dir);
    if (parent === dir || (stopAt && dir === path.resolve(stopAt))) return undefined;
    dir = parent;
  }
}

export interface LoadedConfig {
  config: ResolvedConfig;
  file?: string;
  error?: ConfigError;
}

export function loadConfigFor(skillPath: string, stopAt?: string): LoadedConfig {
  const file = findConfigFile(path.dirname(skillPath), stopAt);
  if (!file) return { config: DEFAULT_CONFIG };
  try {
    return { config: parseConfig(readFileSync(file, "utf8"), getRules().map((r) => r.id)), file };
  } catch (err) {
    if (err instanceof ConfigError) return { config: DEFAULT_CONFIG, file, error: err };
    throw err;
  }
}

/** A fileExists callback for lint() that resolves paths relative to the skill. */
export function fileExistsNear(skillPath: string): (rel: string) => boolean {
  const dir = path.dirname(skillPath);
  return (rel) => {
    try {
      statSync(path.resolve(dir, rel));
      return true;
    } catch {
      return false;
    }
  };
}
