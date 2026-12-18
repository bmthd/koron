import type {
  AnyComponent,
  DefaultMapping,
  DefineOptions,
  Directive,
  DirectiveEntry,
  DirectiveOptions,
  Directives,
  Mapping,
  MappingInput,
  ResolveMapping,
  UnknownPolicy,
  ValidateEntries,
} from "./types.ts";

export type * from "./types.ts";

/** The default mapping from directive parts to props. */
export const defaultMapping: DefaultMapping = Object.freeze({
  text: Object.freeze({ label: "children" }),
  leaf: Object.freeze({ label: "children" }),
  container: Object.freeze({ label: "label", body: "children" }),
  attributes: Object.freeze({ id: "id", class: "class" }),
}) as DefaultMapping;

const DIRECTIVE = Symbol.for("koron.directive");

/**
 * Define a directive with options: its forms, where the label and body go,
 * and how attributes are converted and validated.
 */
export function directive<const C extends AnyComponent, const O extends DirectiveOptions = {}>(
  component: C,
  options?: O,
): Directive<C, O> {
  return { [DIRECTIVE]: true, component, options: options ?? {} } as unknown as Directive<C, O>;
}

/** Whether a value was created by `directive()`. */
export function isDirective(value: unknown): value is Directive<any, any> {
  return typeof value === "object" && value !== null && DIRECTIVE in value;
}

/**
 * Define the directives that Markdown files may use.
 *
 * The result is both the runtime registry (pass it to `koron()` from
 * `koron/tanstack`) and the source of types for the content mapper (point
 * `contentMappers[].options.config` at the module that default-exports it).
 */
export function defineDirectives<
  const D extends Record<string, DirectiveEntry>,
  const M extends MappingInput = {},
  const U extends UnknownPolicy = "error",
>(
  entries: D & ValidateEntries<D, ResolveMapping<M>>,
  options?: DefineOptions<M, U>,
): Directives<D, ResolveMapping<M>, U> {
  return {
    entries,
    mapping: resolveMapping(options?.mapping),
    unknown: options?.unknown ?? "error",
  } as unknown as Directives<D, ResolveMapping<M>, U>;
}

/** Merge a mapping input over the default mapping. */
export function resolveMapping(input: MappingInput | undefined): Mapping {
  return {
    text: { label: input?.text?.label ?? defaultMapping.text.label },
    leaf: { label: input?.leaf?.label ?? defaultMapping.leaf.label },
    container: {
      label: input?.container?.label ?? defaultMapping.container.label,
      body: input?.container?.body ?? defaultMapping.container.body,
    },
    attributes: {
      id: input?.attributes?.id ?? defaultMapping.attributes.id,
      class: input?.attributes?.class ?? defaultMapping.attributes.class,
    },
  };
}
