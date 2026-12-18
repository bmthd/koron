import type { StandardSchemaV1 } from "@standard-schema/spec";
import type { Coercer, CoercerName } from "../types.ts";

/**
 * Conversion rules from a written attribute string. These mirror `Encode<T>`
 * in `types.ts`: whatever `Encode` accepts, the matching rule converts.
 * A value a rule cannot convert is returned unchanged, so that the schema
 * (or the component) sees the original string and reports it.
 */
export const coercers: Record<CoercerName, (value: string) => unknown> = {
  string: (value) => value,
  number: (value) => {
    if (value.trim() === "") return value;
    const number = Number(value);
    return Number.isNaN(number) ? value : number;
  },
  boolean: (value) => (value === "" || value === "true" ? true : value === "false" ? false : value),
};

export function applyCoercer(coercer: Coercer, value: string): unknown {
  return typeof coercer === "function" ? coercer(value) : coercers[coercer](value);
}

type JsonSchema = Record<string, unknown>;

/** Per-property coercers derived from a schema, or undefined when unavailable. */
export type SchemaCoercers = Record<string, CoercerName>;

const cache = new WeakMap<object, SchemaCoercers | null>();

/**
 * Read the input JSON Schema of a Standard JSON Schema and work out which
 * properties need converting. Returns `null` when the schema does not expose
 * `~standard.jsonSchema` (or its conversion throws).
 */
export function coercersFromSchema(schema: StandardSchemaV1): SchemaCoercers | null {
  const cached = cache.get(schema);
  if (cached !== undefined) return cached;
  let result: SchemaCoercers | null = null;
  const converter = (schema["~standard"] as { jsonSchema?: { input?: (options: { target: string }) => JsonSchema } })
    .jsonSchema;
  if (converter?.input) {
    try {
      const json = converter.input({ target: "draft-2020-12" });
      result = {};
      const properties = json.properties;
      if (properties && typeof properties === "object") {
        for (const [key, property] of Object.entries(properties as Record<string, JsonSchema>)) {
          const coercer = coercerForJson(property);
          if (coercer) result[key] = coercer;
        }
      }
    } catch {
      result = null;
    }
  }
  cache.set(schema, result);
  return result;
}

function coercerForJson(schema: JsonSchema): CoercerName | undefined {
  const types = new Set<string>();
  collectTypes(schema, types);
  types.delete("null");
  if (types.size === 0 || types.has("string")) return undefined;
  if ([...types].every((type) => type === "number" || type === "integer")) return "number";
  if (types.size === 1 && types.has("boolean")) return "boolean";
  return undefined;
}

function collectTypes(schema: JsonSchema, into: Set<string>): void {
  const type = schema.type;
  if (typeof type === "string") into.add(type);
  else if (Array.isArray(type)) for (const t of type) if (typeof t === "string") into.add(t);
  if (Array.isArray(schema.enum)) for (const value of schema.enum) into.add(value === null ? "null" : typeof value);
  if ("const" in schema) into.add(schema.const === null ? "null" : typeof schema.const);
  for (const key of ["anyOf", "oneOf", "allOf"] as const) {
    const branches = schema[key];
    if (Array.isArray(branches)) for (const branch of branches) collectTypes(branch as JsonSchema, into);
  }
}
