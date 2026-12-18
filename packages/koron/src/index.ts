import type {
  DefaultMapping,
  DefineOptions,
  DirectiveDefinition,
  DirectiveEntry,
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

/** Whether an entry is a definition object (`{ component, ... }`) rather than a component. */
export function isDefinition(entry: DirectiveEntry): entry is DirectiveDefinition<any> {
  // Components are functions or classes, or objects such as `React.memo(...)`,
  // which never have a `component` key.
  return typeof entry === "object" && entry !== null && "component" in entry;
}

/**
 * Define the directives that Markdown files may use.
 *
 * Export the result from a module of your app. Connect it to a renderer
 * (`tanstack()` from `koron/tanstack`), and point the content mapper at the
 * export (`contentMappers[].options.module` and `.export`) so that Markdown
 * files are checked against it.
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
