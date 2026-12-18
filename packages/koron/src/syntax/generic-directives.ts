/**
 * Low-level scanners for the Generic Directives syntax.
 *
 * Every scanner works on a source string and an offset, and reports the
 * ranges it consumed. Both the runtime extension and the content mapper use
 * these scanners, so they always agree on what a directive is.
 */

export type DirectiveKind = "text" | "leaf" | "container";

/** A half-open range `[start, end)` in UTF-16 code units. */
export interface Span {
  start: number;
  end: number;
}

export interface RawAttribute {
  /** Attribute name after shortcut expansion (`#x` → `id`, `.x` → `class`). */
  name: string;
  /** Decoded value. Bare attributes have the empty string. */
  value: string;
  /** How the attribute was written. */
  form: "shortcut-id" | "shortcut-class" | "quoted" | "unquoted" | "bare";
  /** Span of the attribute name, or of the shortcut including `#` / `.`. */
  nameSpan: Span;
  /** Span of the value as written, including quotes; absent for bare attributes. */
  valueSpan?: Span;
  /** Raw source of the value as written, including quotes. */
  rawValue?: string;
}

export interface ScannedDirective {
  kind: DirectiveKind;
  name: string;
  /** Span covering the leading colons. */
  markerSpan: Span;
  nameSpan: Span;
  /** Label text without the brackets, if a label is present. */
  label?: string;
  /** Span of the label including brackets. */
  labelSpan?: Span;
  /** Span of the label content (inside the brackets). */
  labelContentSpan?: Span;
  /** Attributes in source order (before merging). */
  attributes: RawAttribute[];
  /** Span of the attribute block including braces. */
  attributesSpan?: Span;
  /** End offset of the directive's opening construct. */
  end: number;
}

const NAME_START = /[A-Za-z]/;
const NAME_CHAR = /[A-Za-z0-9_-]/;
const KEY_START = /[A-Za-z_:]/;
const KEY_CHAR = /[A-Za-z0-9_.:-]/;
// Characters that end an unquoted value or a shortcut.
const UNQUOTED_STOP = /[\s"'<=>`}]/;
const SHORTCUT_STOP = /[\s"'<=>`}.#]/;

/** Scan a directive name at `index`. Returns the end offset, or -1. */
export function scanName(source: string, index: number): number {
  if (!NAME_START.test(source[index] ?? "")) return -1;
  let i = index + 1;
  while (i < source.length && NAME_CHAR.test(source[i]!)) i++;
  // A name cannot end in `-` or `_`.
  while (i > index + 1 && /[-_]/.test(source[i - 1]!)) i--;
  return i;
}

/**
 * Scan a label `[...]` at `index` (which must point at `[`). Brackets nest, and
 * backslash escapes are honoured. Returns the offset after `]`, or -1.
 */
export function scanLabel(source: string, index: number, allowNewlines: boolean): number {
  if (source[index] !== "[") return -1;
  let depth = 0;
  for (let i = index; i < source.length; i++) {
    const ch = source[i]!;
    if (ch === "\\" && i + 1 < source.length) {
      i++;
      continue;
    }
    if (ch === "\n" && !allowNewlines) return -1;
    if (ch === "[") depth++;
    else if (ch === "]") {
      depth--;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/**
 * Scan an attribute block `{...}` at `index` (which must point at `{`).
 */
export function scanAttributes(
  source: string,
  index: number,
  allowNewlines: boolean,
): { end: number; attributes: RawAttribute[] } | undefined {
  if (source[index] !== "{") return undefined;
  const attributes: RawAttribute[] = [];
  let i = index + 1;
  const isSpace = (ch: string | undefined) =>
    ch !== undefined && (ch === " " || ch === "\t" || (allowNewlines && (ch === "\n" || ch === "\r")));

  while (i < source.length) {
    while (isSpace(source[i])) i++;
    const ch = source[i];
    if (ch === undefined) return undefined;
    if (ch === "}") return { end: i + 1, attributes };

    if (ch === "#" || ch === ".") {
      const start = i;
      i++;
      const valueStart = i;
      while (i < source.length && !SHORTCUT_STOP.test(source[i]!)) i++;
      if (i === valueStart) return undefined;
      const value = source.slice(valueStart, i);
      attributes.push({
        name: ch === "#" ? "id" : "class",
        value,
        form: ch === "#" ? "shortcut-id" : "shortcut-class",
        nameSpan: { start, end: i },
        valueSpan: { start: valueStart, end: i },
        rawValue: value,
      });
      continue;
    }

    if (!KEY_START.test(ch)) return undefined;
    const nameStart = i;
    i++;
    while (i < source.length && KEY_CHAR.test(source[i]!)) i++;
    const name = source.slice(nameStart, i);
    const nameSpan = { start: nameStart, end: i };

    let j = i;
    while (isSpace(source[j]) || source[j] === " " || source[j] === "\t") j++;
    if (source[j] !== "=") {
      attributes.push({ name, value: "", form: "bare", nameSpan });
      continue;
    }
    j++;
    while (source[j] === " " || source[j] === "\t" || isSpace(source[j])) j++;
    const quote = source[j];
    if (quote === '"' || quote === "'") {
      const valueStart = j;
      j++;
      while (j < source.length && source[j] !== quote) {
        if (source[j] === "\n" && !allowNewlines) return undefined;
        j++;
      }
      if (source[j] !== quote) return undefined;
      j++;
      const rawValue = source.slice(valueStart, j);
      attributes.push({
        name,
        value: decode(rawValue.slice(1, -1)),
        form: "quoted",
        nameSpan,
        valueSpan: { start: valueStart, end: j },
        rawValue,
      });
      i = j;
      continue;
    }
    const valueStart = j;
    while (j < source.length && !UNQUOTED_STOP.test(source[j]!)) j++;
    if (j === valueStart) return undefined;
    const rawValue = source.slice(valueStart, j);
    attributes.push({
      name,
      value: decode(rawValue),
      form: "unquoted",
      nameSpan,
      valueSpan: { start: valueStart, end: j },
      rawValue,
    });
    i = j;
  }
  return undefined;
}

/**
 * Scan `name[label]{attributes}` starting at `index` (just after the colons).
 */
function scanTail(
  source: string,
  index: number,
  allowNewlines: boolean,
): Omit<ScannedDirective, "kind" | "markerSpan"> | undefined {
  const nameEnd = scanName(source, index);
  if (nameEnd < 0) return undefined;
  const result: Omit<ScannedDirective, "kind" | "markerSpan"> = {
    name: source.slice(index, nameEnd),
    nameSpan: { start: index, end: nameEnd },
    attributes: [],
    end: nameEnd,
  };
  let i = nameEnd;
  if (source[i] === "[") {
    const labelEnd = scanLabel(source, i, allowNewlines);
    if (labelEnd < 0) return undefined;
    result.label = source.slice(i + 1, labelEnd - 1);
    result.labelSpan = { start: i, end: labelEnd };
    result.labelContentSpan = { start: i + 1, end: labelEnd - 1 };
    i = labelEnd;
  }
  if (source[i] === "{") {
    const scanned = scanAttributes(source, i, allowNewlines);
    if (!scanned) return undefined;
    result.attributes = scanned.attributes;
    result.attributesSpan = { start: i, end: scanned.end };
    i = scanned.end;
  }
  result.end = i;
  return result;
}

/**
 * Scan a text directive at `index`, which must point at a single `:`.
 */
export function scanTextDirective(source: string, index: number): ScannedDirective | undefined {
  if (source[index] !== ":") return undefined;
  // `::` is never a text directive, from either colon.
  if (source[index - 1] === ":" || source[index + 1] === ":") return undefined;
  const tail = scanTail(source, index + 1, true);
  if (!tail) return undefined;
  return { kind: "text", markerSpan: { start: index, end: index + 1 }, ...tail };
}

/** Length of leading indentation (at most 3 spaces) of a block line. */
function indentOf(line: string): number {
  let i = 0;
  while (i < 3 && line[i] === " ") i++;
  return i;
}

/**
 * Scan a leaf (`::name`) or container (`:::name`) opening line.
 * Offsets are relative to `line`.
 */
export function scanBlockOpening(
  line: string,
): (ScannedDirective & { fence: number }) | undefined {
  const indent = indentOf(line);
  let i = indent;
  while (line[i] === ":") i++;
  const colons = i - indent;
  if (colons < 2) return undefined;
  const tail = scanTail(line, i, false);
  if (!tail) return undefined;
  if (line.slice(tail.end).trim() !== "") return undefined;
  return {
    kind: colons === 2 ? "leaf" : "container",
    markerSpan: { start: indent, end: i },
    ...tail,
    fence: colons,
  };
}

/** Whether `line` closes a container opened with `fence` colons. */
export function isContainerClose(line: string, fence: number): boolean {
  const indent = indentOf(line);
  let i = indent;
  while (line[i] === ":") i++;
  return i - indent >= fence && line.slice(i).trim() === "";
}

const CODE_FENCE = /^ {0,3}(`{3,}|~{3,})/;

/**
 * Find the line index that closes a container opened at `openIndex`.
 * Closing fences inside fenced code blocks are ignored. Returns
 * `lines.length` when the container runs to the end of the input.
 */
export function findContainerEnd(lines: readonly string[], openIndex: number, fence: number): number {
  let code: { char: string; size: number } | undefined;
  for (let i = openIndex + 1; i < lines.length; i++) {
    const line = lines[i]!;
    const fenceMatch = CODE_FENCE.exec(line);
    if (code) {
      if (fenceMatch && fenceMatch[1]![0] === code.char && fenceMatch[1]!.length >= code.size && line.slice(fenceMatch[0].length).trim() === "") {
        code = undefined;
      }
      continue;
    }
    if (fenceMatch) {
      code = { char: fenceMatch[1]![0]!, size: fenceMatch[1]!.length };
      continue;
    }
    if (isContainerClose(line, fence)) return i;
  }
  return lines.length;
}

/**
 * Merge raw attributes into a record: the last `id` wins, classes are
 * joined with spaces, and other repeated keys take the last value.
 */
export function mergeAttributes(attributes: readonly RawAttribute[]): Record<string, string> {
  const merged: Record<string, string> = {};
  const classes: string[] = [];
  for (const attribute of attributes) {
    if (attribute.name === "class") {
      for (const part of attribute.value.split(/\s+/)) if (part) classes.push(part);
    } else {
      merged[attribute.name] = attribute.value;
    }
  }
  if (classes.length) merged.class = classes.join(" ");
  return merged;
}

const NAMED_REFERENCES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};

/** Decode backslash escapes and character references in an attribute value. */
export function decode(value: string): string {
  if (!value.includes("\\") && !value.includes("&")) return value;
  return value.replace(/\\([!-/:-@[-`{-~])|&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z][A-Za-z0-9]{1,31});/g, (match, escaped: string | undefined, ref: string | undefined) => {
    if (escaped !== undefined) return escaped;
    if (ref!.startsWith("#x") || ref!.startsWith("#X")) return safeCodePoint(Number.parseInt(ref!.slice(2), 16), match);
    if (ref!.startsWith("#")) return safeCodePoint(Number.parseInt(ref!.slice(1), 10), match);
    return NAMED_REFERENCES[ref!] ?? match;
  });
}

function safeCodePoint(code: number, fallback: string): string {
  if (!Number.isFinite(code) || code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return "\ufffd";
  try {
    return String.fromCodePoint(code);
  } catch {
    return fallback;
  }
}
