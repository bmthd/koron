import type { StandardSchemaV1 } from "@standard-schema/spec";
import { isDefinition } from "../index.ts";
import type { AnyComponent, DirectiveDefinition, DirectiveKind, Directives, Mapping } from "../types.ts";
import { applyCoercer, coercersFromSchema } from "./coerce.ts";

/** A directive definition normalised for the runtime. */
export interface ResolvedDefinition {
  name: string;
  component: AnyComponent;
  options: Omit<DirectiveDefinition, "component">;
}

export function definitionsOf(directives: Directives): Map<string, ResolvedDefinition> {
  const map = new Map<string, ResolvedDefinition>();
  for (const [name, entry] of Object.entries(directives.entries)) {
    if (entry === undefined) continue;
    if (isDefinition(entry)) {
      const { component, ...options } = entry;
      map.set(name, { name, component, options });
    } else {
      map.set(name, { name, component: entry, options: {} });
    }
  }
  return map;
}

/** Where the label and body go for a definition in a given form. */
export function targetsOf(
  definition: ResolvedDefinition,
  mapping: Mapping,
  kind: DirectiveKind,
): { label: string; body: string | undefined } {
  return {
    label: definition.options.label ?? mapping[kind].label,
    body: kind === "container" ? (definition.options.body ?? mapping.container.body) : undefined,
  };
}

export interface InvalidIssue {
  /** Directive name. */
  directive: string;
  kind: DirectiveKind;
  message: string;
  /** Issues reported by the attribute schema, if any. */
  issues?: readonly StandardSchemaV1.Issue[];
  /** The directive's source text (its opening line for block directives). */
  source: string;
}

export type AttributeResult =
  | { ok: true; props: Record<string, unknown> }
  | { ok: false; issue: InvalidIssue };

/**
 * Turn the attributes written in Markdown into props: rename `id` / `class`
 * per the mapping, convert values, and validate them with the schema.
 */
export function resolveAttributes(
  definition: ResolvedDefinition,
  mapping: Mapping,
  kind: DirectiveKind,
  attributes: Readonly<Record<string, string>>,
  source: string,
): AttributeResult {
  const renamed: Record<string, string> = {};
  for (const [key, value] of Object.entries(attributes)) {
    const prop = key === "id" ? mapping.attributes.id : key === "class" ? mapping.attributes.class : key;
    renamed[prop] = value;
  }

  const schema = definition.options.attributes;
  const enabled = definition.options.coerce !== false;
  const coerce = (enabled && definition.options.coerce) || {};
  const fromSchema = schema && enabled ? coercersFromSchema(schema) : null;
  if (schema && enabled && fromSchema === null && !warnedSchemas.has(schema)) {
    warnedSchemas.add(schema);
    console.warn(
      `koron: the attribute schema of '${definition.name}' does not expose '~standard.jsonSchema', so its attributes are validated without conversion.`,
    );
  }

  const converted: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(renamed)) {
    const coercer = coerce[key] ?? fromSchema?.[key];
    converted[key] = coercer ? applyCoercer(coercer, value) : value;
  }

  if (!schema) return { ok: true, props: converted };
  const result = schema["~standard"].validate(converted);
  if (result instanceof Promise) {
    throw new TypeError(`koron: the attribute schema of '${definition.name}' is asynchronous; only synchronous schemas are supported.`);
  }
  if (result.issues) {
    return {
      ok: false,
      issue: {
        directive: definition.name,
        kind,
        message: result.issues.map((issue) => formatIssue(issue)).join("; "),
        issues: result.issues,
        source,
      },
    };
  }
  return { ok: true, props: (result.value ?? {}) as Record<string, unknown> };
}

const warnedSchemas = new WeakSet<object>();

function formatIssue(issue: StandardSchemaV1.Issue): string {
  const path = issue.path
    ?.map((segment) => (typeof segment === "object" ? String(segment.key) : String(segment)))
    .join(".");
  return path ? `${path}: ${issue.message}` : issue.message;
}
