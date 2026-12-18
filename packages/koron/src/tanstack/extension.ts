import type { BlockNode, ComponentNode, InlineComponentNode, MarkdownExtension } from "@tanstack/markdown";
import { mergeAttributes } from "../syntax/generic-directives.ts";
import { genericDirectives, type ScannedDirective, type Syntax } from "../syntax/index.ts";
import type { DirectiveKind } from "../types.ts";

/** Property that carries a directive's data on TanStack Markdown nodes. */
export const DATA_PROPERTY = "data-koron";
/** Tag of the node that wraps a block directive's label. */
export const LABEL_TAG = "koron--label";

export function tagOf(name: string): string {
  return `koron-${name}`;
}

/** What koron stores on each directive node. */
export interface DirectiveData {
  name: string;
  kind: DirectiveKind;
  /** Attributes after merging (`#id`, `.class` and repeats resolved). */
  attributes: Record<string, string>;
  /** Whether a label was written. */
  label: boolean;
  /** Source text: the whole directive for text, the opening line for blocks. */
  source: string;
}

export function readData(value: unknown): DirectiveData | undefined {
  if (typeof value !== "string") return undefined;
  try {
    return JSON.parse(value) as DirectiveData;
  } catch {
    return undefined;
  }
}

export interface ExtensionOptions {
  /** Whether a directive name is defined. Undefined names are left as text. */
  isKnown?: (name: string, kind: DirectiveKind) => boolean;
  /** Called for each undefined directive that is left as text. */
  onUnknown?: (directive: ScannedDirective, source: string) => void;
  syntax?: Syntax;
}

/**
 * The TanStack Markdown extension that parses directives into component
 * nodes. `tanstack()` from `koron/tanstack` creates it for you; the content
 * mapper uses it too, so both read Markdown the same way.
 */
export function directivesExtension(options: ExtensionOptions = {}): MarkdownExtension {
  const syntax = options.syntax ?? genericDirectives;
  const accept = (directive: ScannedDirective, source: string): boolean => {
    if (!options.isKnown || options.isKnown(directive.name, directive.kind)) return true;
    options.onUnknown?.(directive, source);
    return false;
  };

  return {
    name: "koron",
    parseBlock(context) {
      const scanned = syntax.scanBlock(context.lines, context.index);
      if (!scanned) return undefined;
      const { directive } = scanned;
      const source = scanned.opening.trim();
      if (!accept(directive, source)) return undefined;
      context.consume(scanned.consumed);

      const children: BlockNode[] = [];
      if (directive.label !== undefined) {
        const label: ComponentNode = {
          type: "component",
          name: LABEL_TAG,
          tagName: LABEL_TAG,
          attributes: {},
          properties: {},
          children: [{ type: "paragraph", children: context.parseInline(directive.label) }],
        };
        children.push(label);
      }
      if (directive.kind === "container" && scanned.body.length) {
        children.push(...context.parseBlocks(scanned.body.join("\n")));
      }
      return componentNode(directive, source, children);
    },
    inlineParser: {
      markers: syntax.inlineMarkers,
      parse(context) {
        const directive = syntax.scanInline(context.source, context.index);
        if (!directive) return undefined;
        const source = context.source.slice(context.index, directive.end);
        if (!accept(directive, source)) return undefined;
        const data = dataOf(directive, source);
        const node: InlineComponentNode = {
          type: "inlineComponent",
          name: directive.name,
          tagName: tagOf(directive.name),
          attributes: data.attributes,
          properties: { [DATA_PROPERTY]: JSON.stringify(data) },
          children: directive.label !== undefined ? context.parseInline(directive.label) : [],
        };
        return { node, length: directive.end - context.index };
      },
    },
  };
}

function dataOf(directive: ScannedDirective, source: string): DirectiveData {
  return {
    name: directive.name,
    kind: directive.kind,
    attributes: mergeAttributes(directive.attributes),
    label: directive.label !== undefined,
    source,
  };
}

function componentNode(directive: ScannedDirective, source: string, children: BlockNode[]): ComponentNode {
  const data = dataOf(directive, source);
  return {
    type: "component",
    name: directive.name,
    tagName: tagOf(directive.name),
    attributes: data.attributes,
    properties: { [DATA_PROPERTY]: JSON.stringify(data) },
    children,
  };
}
