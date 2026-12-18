import {
  findContainerEnd,
  scanBlockOpening,
  scanTextDirective,
  type ScannedDirective,
} from "./generic-directives.ts";

export type { DirectiveKind, RawAttribute, ScannedDirective, Span } from "./generic-directives.ts";

/** A block directive found at a line. */
export interface ScannedBlock {
  directive: ScannedDirective;
  /** Text of the opening line, as written. */
  opening: string;
  /** Body lines of a container (empty for a leaf). */
  body: string[];
  /** Number of lines the directive occupies, closing fence included. */
  consumed: number;
}

/**
 * A notation for directives. koron ships one, Generic Directives; the
 * interface is internal for now so that other notations can be added later
 * without changing the runtime or the content mapper.
 */
export interface Syntax {
  readonly name: string;
  /** Characters that can start an inline directive. */
  readonly inlineMarkers: string;
  scanInline(source: string, index: number): ScannedDirective | undefined;
  scanBlock(lines: readonly string[], index: number): ScannedBlock | undefined;
}

export const genericDirectives: Syntax = {
  name: "generic-directives",
  inlineMarkers: ":",
  scanInline: scanTextDirective,
  scanBlock(lines, index) {
    const opening = lines[index];
    if (opening === undefined) return undefined;
    const directive = scanBlockOpening(opening);
    if (!directive) return undefined;
    if (directive.kind === "leaf") return { directive, opening, body: [], consumed: 1 };
    const end = findContainerEnd(lines, index, directive.fence);
    return {
      directive,
      opening,
      body: lines.slice(index + 1, end),
      consumed: end - index + (end < lines.length ? 1 : 0),
    };
  },
};
