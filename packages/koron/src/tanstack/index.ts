import type { MarkdownExtension } from "@tanstack/markdown";
import { Children, createElement, Fragment, isValidElement, type ComponentType, type ReactElement, type ReactNode } from "react";
import { definitionsOf, resolveAttributes, targetsOf, type InvalidIssue, type ResolvedDefinition } from "../runtime/resolve.ts";
import type { Directives, Mapping } from "../types.ts";
import { DATA_PROPERTY, directivesExtension, LABEL_TAG, readData, tagOf, type DirectiveData } from "./extension.ts";

export { directivesExtension, type DirectiveData, type ExtensionOptions } from "./extension.ts";
export type { InvalidIssue } from "../runtime/resolve.ts";

/** What to do when a directive's attributes fail conversion or validation. */
export type OnInvalid = "throw" | "source" | ((issue: InvalidIssue) => ReactNode);

export interface TanstackOptions<C extends MarkdownComponents = {}> {
  /** What to do with invalid attributes. Defaults to `"throw"`. */
  onInvalid?: OnInvalid;
  /** Your own extensions. They run after koron's. */
  extensions?: readonly MarkdownExtension[];
  /** Your own components, e.g. `{ a: Link }`. */
  components?: C;
}

type MarkdownComponents = Record<string, string | ComponentType<any> | undefined>;

/** Options for `<Markdown>`; spread them: `<Markdown {...markdown}>`. */
export interface TanstackMarkdown<C extends MarkdownComponents = {}> {
  readonly extensions: MarkdownExtension[];
  readonly components: C & Record<string, ComponentType<any>>;
}

/** Thrown when a directive's attributes are invalid and `onInvalid` is `"throw"`. */
export class InvalidDirectiveError extends Error {
  readonly issue: InvalidIssue;
  constructor(issue: InvalidIssue) {
    super(`koron: invalid attributes on '${issue.directive}' in \`${issue.source}\`: ${issue.message}`);
    this.name = "InvalidDirectiveError";
    this.issue = issue;
  }
}

/**
 * Connect directives to TanStack Markdown. Pass your own extensions and
 * components here too, so that they are combined with koron's.
 *
 * ```tsx
 * const markdown = tanstack(directives, { components: { a: Link } });
 * <Markdown {...markdown}>{source}</Markdown>
 * ```
 */
export function tanstack<const C extends MarkdownComponents = {}>(
  directives: Directives<any, any, any>,
  options: TanstackOptions<C> = {},
): TanstackMarkdown<C> {
  const definitions = definitionsOf(directives);
  const warned = new Set<string>();
  const extension = directivesExtension({
    isKnown: (name) => definitions.has(name),
    onUnknown: (directive, source) => {
      if (directives.unknown !== "warn" || warned.has(directive.name)) return;
      warned.add(directive.name);
      console.warn(`koron: '${directive.name}' is not a defined directive, so \`${source}\` is rendered as text.`);
    },
  });

  const components: Record<string, unknown> = { ...options.components, [LABEL_TAG]: LabelSlot };
  for (const definition of definitions.values()) {
    components[tagOf(definition.name)] = createWrapper(definition, directives.mapping, options.onInvalid ?? "throw");
  }
  return {
    extensions: [extension, ...(options.extensions ?? [])],
    components: components as TanstackMarkdown<C>["components"],
  };
}

function LabelSlot({ children }: { children?: ReactNode }): ReactNode {
  return children;
}

/** Take the inline content out of a label slot (`LabelSlot > p > inlines`). */
function labelContent(slot: ReactElement<{ children?: ReactNode }>): ReactNode {
  const paragraph = Children.toArray(slot.props.children)[0];
  return isValidElement<{ children?: ReactNode }>(paragraph) ? paragraph.props.children : paragraph;
}

type WrapperProps = { [DATA_PROPERTY]?: string; children?: ReactNode };

function createWrapper(definition: ResolvedDefinition, mapping: Mapping, onInvalid: OnInvalid): ComponentType<WrapperProps> {
  function KoronDirective(props: WrapperProps): ReactNode {
    const data = readData(props[DATA_PROPERTY]);
    if (!data) return null;

    let label: ReactNode | undefined;
    let body: ReactNode[] = [];
    if (data.kind === "text") {
      if (data.label) label = props.children;
    } else {
      const children = Children.toArray(props.children);
      const first = children[0];
      if (data.label && isValidElement<{ children?: ReactNode }>(first) && first.type === LabelSlot) {
        label = labelContent(first);
        children.shift();
      }
      body = children;
    }

    const result = resolveAttributes(definition, mapping, data.kind, data.attributes, data.source);
    if (!result.ok) return renderInvalid(result.issue, data, body, onInvalid);

    const targets = targetsOf(definition, mapping, data.kind);
    const componentProps: Record<string, unknown> = { ...result.props };
    if (label !== undefined) componentProps[targets.label] = label;
    if (targets.body !== undefined && body.length) componentProps[targets.body] = body;
    return createElement(definition.component as ComponentType<any>, componentProps);
  }
  KoronDirective.displayName = `KoronDirective(${definition.name})`;
  return KoronDirective;
}

function renderInvalid(issue: InvalidIssue, data: DirectiveData, body: ReactNode[], onInvalid: OnInvalid): ReactNode {
  if (onInvalid === "throw") throw new InvalidDirectiveError(issue);
  if (onInvalid === "source") {
    if (data.kind === "text") return data.source;
    return createElement(Fragment, null, createElement("p", null, data.source), ...body);
  }
  return onInvalid(issue);
}
