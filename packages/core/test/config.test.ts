import { describe, expect, it } from "vitest";
import { parseConfig, ConfigError, getRules, ruleSetting, lint } from "../src/index.js";

const known = () => getRules().map((r) => r.id);

describe(".skillscoperc", () => {
  it("accepts JSON and YAML", () => {
    expect(parseConfig('{"rules": {"vague-wording": "off"}}', known()).rules["vague-wording"]).toBe("off");
    expect(parseConfig("rules:\n  section-size: [error, { maxLines: 80 }]\n", known()).rules["section-size"]).toEqual(["error", { maxLines: 80 }]);
  });
  it("reports the line of an unknown rule", () => {
    try {
      parseConfig("rules:\n  vague-wording: off\n  no-such-rule: error\n", known());
      expect.fail("should throw");
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      expect((e as ConfigError).line).toBe(2);
    }
  });
  it("reports invalid levels and YAML errors with lines", () => {
    expect(() => parseConfig("rules:\n  vague-wording: loud\n", known())).toThrow(/Invalid level/);
    expect(() => parseConfig("rules: [\n", known())).toThrow(ConfigError);
  });
  it("turns rules off and overrides severity", () => {
    const off = parseConfig("rules:\n  vague-wording: off\n");
    expect(lint("- Maybe do it now please.\n", { only: ["vague-wording"], config: off })).toEqual([]);
    const err = parseConfig("rules:\n  vague-wording: error\n");
    expect(lint("- Maybe do it now please.\n", { only: ["vague-wording"], config: err })[0]!.severity).toBe("error");
    const rule = getRules().find((r) => r.id === "section-size")!;
    expect(ruleSetting(parseConfig("rules:\n  section-size: { maxLines: 10 }\n"), rule)).toEqual({ severity: "warning", options: { maxLines: 10 }, explicit: false });
  });
});
