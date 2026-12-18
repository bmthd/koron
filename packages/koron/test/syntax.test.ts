import { describe, expect, it } from "vitest";
import {
  decode,
  mergeAttributes,
  scanBlockOpening,
  scanName,
  scanTextDirective,
} from "../src/syntax/generic-directives.ts";

describe("Generic Directives scanner", () => {
  it("scans names that start with a letter and do not end in - or _", () => {
    expect(scanName("abc-d_e1 ", 0)).toBe(8);
    expect(scanName("ab- ", 0)).toBe(2);
    expect(scanName("1ab", 0)).toBe(-1);
  });

  it("scans text directives but not double colons", () => {
    expect(scanTextDirective(":a[b [c]]{x=1}", 0)).toMatchObject({ kind: "text", name: "a", label: "b [c]", end: 14 });
    expect(scanTextDirective("::a", 0)).toBeUndefined();
    expect(scanTextDirective("::a", 1)).toBeUndefined();
    expect(scanTextDirective(":1", 0)).toBeUndefined();
  });

  it("scans every attribute form", () => {
    const directive = scanTextDirective(`:a{#i .c1 .c2 k=v q="x y" s='z' bare}`, 0)!;
    expect(directive.attributes.map(({ name, value, form }) => [name, value, form])).toEqual([
      ["id", "i", "shortcut-id"],
      ["class", "c1", "shortcut-class"],
      ["class", "c2", "shortcut-class"],
      ["k", "v", "unquoted"],
      ["q", "x y", "quoted"],
      ["s", "z", "quoted"],
      ["bare", "", "bare"],
    ]);
    expect(mergeAttributes(directive.attributes)).toEqual({ id: "i", class: "c1 c2", k: "v", q: "x y", s: "z", bare: "" });
  });

  it("rejects malformed attribute blocks", () => {
    expect(scanTextDirective(":a{k=}", 0)).toBeUndefined();
    expect(scanTextDirective(':a{k="x}', 0)).toBeUndefined();
    expect(scanTextDirective(":a{=v}", 0)).toBeUndefined();
  });

  it("scans block openings, with nothing after them", () => {
    expect(scanBlockOpening("  ::a[l]{x=1}  ")).toMatchObject({ kind: "leaf", name: "a", fence: 2 });
    expect(scanBlockOpening(":::::a")).toMatchObject({ kind: "container", fence: 5 });
    expect(scanBlockOpening("::a trailing")).toBeUndefined();
    expect(scanBlockOpening("    ::a")).toBeUndefined();
  });

  it("decodes escapes and character references", () => {
    expect(decode("a\\\"b &amp; &#65; &#x42; &unknown;")).toBe('a"b & A B &unknown;');
  });
});
