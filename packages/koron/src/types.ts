import type { StandardSchemaV1 } from "@standard-schema/spec";
import type { DirectiveKind } from "./syntax/generic-directives.ts";

export type { DirectiveKind };

// ---------------------------------------------------------------------------
// Mapping: how the parts of a directive map to props
// ---------------------------------------------------------------------------

/** How the parts of each directive form map to component props. */
export interface Mapping {
  readonly text: { readonly label: string };
  readonly leaf: { readonly label: string };
  readonly container: { readonly label: string; readonly body: string };
  readonly attributes: { readonly id: string; readonly class: string };
}

/** Partial mapping accepted by `defineDirectives`. */
export interface MappingInput {
  readonly text?: { readonly label: string };
  readonly leaf?: { readonly label: string };
  readonly container?: { readonly label?: string; readonly body?: string };
  readonly attributes?: { readonly id?: string; readonly class?: string };
}

export type DefaultMapping = {
  readonly text: { readonly label: "children" };
  readonly leaf: { readonly label: "children" };
  readonly container: { readonly label: "label"; readonly body: "children" };
  readonly attributes: { readonly id: "id"; readonly class: "class" };
};

type Pick2<T, K extends string, F extends string, D> = T extends { readonly [P in K]?: infer O }
  ? O extends { readonly [Q in F]?: infer V }
    ? V extends string
      ? string extends V
        ? D
        : V
      : D
    : D
  : D;

/** Merge a mapping input over the default mapping, at the type level. */
export type ResolveMapping<M> = {
  readonly text: { readonly label: Pick2<M, "text", "label", "children"> };
  readonly leaf: { readonly label: Pick2<M, "leaf", "label", "children"> };
  readonly container: {
    readonly label: Pick2<M, "container", "label", "label">;
    readonly body: Pick2<M, "container", "body", "children">;
  };
  readonly attributes: {
    readonly id: Pick2<M, "attributes", "id", "id">;
    readonly class: Pick2<M, "attributes", "class", "class">;
  };
};

// ---------------------------------------------------------------------------
// Attribute coercion
// ---------------------------------------------------------------------------

/** Built-in coercers for attribute values. */
export type CoercerName = "string" | "number" | "boolean";

/** A coercer: a built-in name, or a function from the written string. */
export type Coercer = CoercerName | ((value: string) => unknown);

/** What can be written in Markdown for a prop of type `T`. */
export type Encode<T> = T extends unknown ? EncodeOne<T> : never;

type EncodeOne<T> = T extends undefined | null
  ? never
  : T extends true
    ? "" | "true"
    : T extends false
      ? "false"
      : T extends number
        ? number extends T
          ? `${number}`
          : `${T}`
        : T extends string
          ? T
          : never;

/** What can be written for an attribute with an explicit coercer. */
type EncodeCoerced<C, T> = C extends "number"
  ? `${number}`
  : C extends "boolean"
    ? "" | "true" | "false"
    : C extends "string"
      ? string
      : C extends (value: string) => unknown
        ? string
        : Encode<T>;

// ---------------------------------------------------------------------------
// Directive definitions
// ---------------------------------------------------------------------------

/** Any component: a function or class taking a props object. */
export type AnyComponent =
  | ((props: any) => any)
  | (abstract new (props: any) => any);

/** The props of a component. */
export type PropsOf<C> = C extends (props: infer P, ...rest: any[]) => any
  ? P
  : C extends abstract new (props: infer P, ...rest: any[]) => any
    ? P
    : never;

export type KindInput = DirectiveKind | readonly DirectiveKind[];

/**
 * A directive with options. Write it as a plain object in `defineDirectives`,
 * or give it a type with `satisfies DirectiveDefinition` to share it.
 */
export interface DirectiveDefinition<C extends AnyComponent = AnyComponent> {
  /** The component that renders the directive. */
  readonly component: C;
  /** Which forms the directive may be written in. Inferred when omitted. */
  readonly kind?: KindInput;
  /** Prop that receives the label, for every form. */
  readonly label?: string;
  /** Prop that receives a container's body. */
  readonly body?: string;
  /** Schema for the attributes, keyed by prop name. */
  readonly attributes?: StandardSchemaV1;
  /**
   * Per-attribute coercers, keyed by prop name. They override the conversion
   * derived from the schema. `false` turns conversion off entirely.
   */
  readonly coerce?: false | { readonly [key: string]: Coercer };
}

/** An entry of `defineDirectives`: a component, a definition, or `undefined` to disable. */
export type DirectiveEntry = AnyComponent | DirectiveDefinition<any> | undefined;

/** How unknown directives are treated. */
export type UnknownPolicy = "error" | "warn" | "ignore";

export interface DefineOptions<M extends MappingInput = MappingInput, U extends UnknownPolicy = UnknownPolicy> {
  readonly mapping?: M;
  readonly unknown?: U;
}

declare const directivesBrand: unique symbol;

/** The result of `defineDirectives`. */
export interface Directives<
  D extends Record<string, DirectiveEntry> = Record<string, DirectiveEntry>,
  M extends Mapping = Mapping,
  U extends UnknownPolicy = UnknownPolicy,
> {
  readonly [directivesBrand]: { d: D; m: M; u: U };
  readonly entries: D;
  readonly mapping: Mapping;
  readonly unknown: UnknownPolicy;
}

// ---------------------------------------------------------------------------
// Resolving a directive at the type level
// ---------------------------------------------------------------------------

type ComponentOf<E> = E extends { readonly component: infer C } ? C : E;
type OptionsOf<E> = E extends { readonly component: unknown } ? E : {};

type ToKinds<K extends KindInput> = K extends readonly (infer U extends DirectiveKind)[] ? U : K & DirectiveKind;

type LabelProp<E, M extends Mapping, K extends DirectiveKind> = OptionsOf<E> extends { readonly label: infer L extends string }
  ? L
  : M[K]["label"];

type BodyProp<E, M extends Mapping> = OptionsOf<E> extends { readonly body: infer B extends string }
  ? B
  : M["container"]["body"];

/** The forms a directive may be written in. */
export type KindsOf<E, M extends Mapping> = OptionsOf<E> extends { readonly kind: infer K extends KindInput }
  ? ToKinds<K>
  : BodyProp<E, M> extends keyof PropsOf<ComponentOf<E>>
    ? "text" | "container"
    : "leaf";

/** Props that never come from attributes for a given form. */
type ReservedProps<E, M extends Mapping, K extends DirectiveKind> =
  | LabelProp<E, M, K>
  | (K extends "container" ? BodyProp<E, M> : never)
  | "key"
  | "ref";

/** Rename a prop key to the attribute name written in Markdown. */
type AttributeName<P, M extends Mapping> = P extends M["attributes"]["id"]
  ? "id"
  : P extends M["attributes"]["class"]
    ? "class"
    : P;

type SchemaInput<E> = OptionsOf<E> extends { readonly attributes: infer S extends StandardSchemaV1 }
  ? StandardSchemaV1.InferInput<S>
  : undefined;

type CoerceOf<E> = OptionsOf<E> extends { readonly coerce: infer C extends object } ? C : {};

/** The attribute source: the schema input when present, otherwise the props. */
type AttributeSource<E, M extends Mapping, K extends DirectiveKind> = SchemaInput<E> extends undefined
  ? Omit<PropsOf<ComponentOf<E>>, ReservedProps<E, M, K>>
  : SchemaInput<E>;

type EncodeAttribute<E, P extends PropertyKey, T> = P extends keyof CoerceOf<E>
  ? EncodeCoerced<CoerceOf<E>[P], T>
  : Encode<T>;

/** Whether key `P` of `T` is optional (`?`). */
type IsOptional<T, P extends keyof T> = {} extends Pick<T, P> ? true : false;

/** What may be written in the attribute block for directive `E` in form `K`. */
export type AttributesOf<E, M extends Mapping, K extends DirectiveKind> = Flatten<
  {
    [P in keyof AttributeSource<E, M, K> as P extends string
      ? IsOptional<AttributeSource<E, M, K>, P> extends true
        ? never
        : AttributeName<P, M>
      : never]: EncodeAttribute<E, P, AttributeSource<E, M, K>[P]>;
  } & {
    [P in keyof AttributeSource<E, M, K> as P extends string
      ? IsOptional<AttributeSource<E, M, K>, P> extends true
        ? AttributeName<P, M>
        : never
      : never]?: EncodeAttribute<E, P, AttributeSource<E, M, K>[P]>;
  }
>;

type Flatten<T> = { [K in keyof T]: T[K] } & {};

/** Stands for a label (`[...]`) written in Markdown, in generated code. */
export interface Label {
  readonly "koron: this directive needs a label [...]": true;
}

/** Stands for a missing label in generated code. */
export interface NoLabel {
  readonly "koron: this directive takes no label [...]": true;
}

/** Which labels a directive accepts: required, optional or none. */
export type LabelParam<E, M extends Mapping, K extends DirectiveKind> = LabelProp<E, M, K> extends keyof PropsOf<ComponentOf<E>>
  ? IsOptional<PropsOf<ComponentOf<E>>, LabelProp<E, M, K>> extends true
    ? Label | NoLabel
    : Label
  : NoLabel;

// ---------------------------------------------------------------------------
// Validation of definitions
// ---------------------------------------------------------------------------

/** Required props that Markdown can never provide. */
type UnwritableRequired<E, M extends Mapping, K extends DirectiveKind> = {
  [P in keyof AttributeSource<E, M, K>]-?: IsOptional<AttributeSource<E, M, K>, P> extends true
    ? never
    : P extends keyof CoerceOf<E>
      ? never
      : [Encode<AttributeSource<E, M, K>[P]>] extends [never]
        ? P
        : never;
}[keyof AttributeSource<E, M, K>];

/** Props that are not strings and have no schema or coercer to convert them. */
type Unconvertible<E, M extends Mapping, K extends DirectiveKind> = SchemaInput<E> extends undefined
  ? {
      [P in keyof AttributeSource<E, M, K>]-?: P extends keyof CoerceOf<E>
        ? never
        : [Exclude<AttributeSource<E, M, K>[P], undefined>] extends [string]
          ? never
          : [Encode<AttributeSource<E, M, K>[P]>] extends [never]
            ? never
            : P;
    }[keyof AttributeSource<E, M, K>]
  : never;

type DefinitionError<E, M extends Mapping> = [UnwritableRequired<E, M, KindsOf<E, M>>] extends [never]
  ? [Unconvertible<E, M, KindsOf<E, M>>] extends [never]
    ? E
    : {
        readonly "koron: these props are not strings; pass an `attributes` schema or `coerce` for them": Unconvertible<E, M, KindsOf<E, M>>;
      }
  : {
      readonly "koron: these required props cannot be written as attributes": UnwritableRequired<E, M, KindsOf<E, M>>;
    };

/** Type-level checks on every entry of `defineDirectives`. */
export type ValidateEntries<D, M extends Mapping> = {
  [N in keyof D]: D[N] extends undefined ? D[N] : DefinitionError<D[N], M>;
};

// ---------------------------------------------------------------------------
// Check: the API that generated code calls
// ---------------------------------------------------------------------------

type EntriesOf<T> = T extends Directives<infer D, any, any> ? D : never;
type MappingOf<T> = T extends Directives<any, infer M, any> ? M : never;
type UnknownOf<T> = T extends Directives<any, any, infer U> ? U : never;

/** Entries that are not `undefined` (disabled). */
type Defined<T> = { [N in keyof EntriesOf<T> as EntriesOf<T>[N] extends undefined ? never : N]: EntriesOf<T>[N] };

type DefinedNames<T> = {
  [N in keyof EntriesOf<T>]: EntriesOf<T>[N] extends undefined ? never : N;
}[keyof EntriesOf<T>] &
  string;

/** Lists the forms in a fixed order, for messages. */
type FormList<K> = `${"text" extends K ? "text " : ""}${"leaf" extends K ? "leaf " : ""}${"container" extends K ? "container" : ""}`;

type AttributesArg<T, N extends string, K extends DirectiveKind> = N extends DefinedNames<T>
  ? K extends KindsOf<EntriesOf<T>[N], MappingOf<T>>
    ? AttributesOf<EntriesOf<T>[N], MappingOf<T>, K>
    : {
        readonly [P in `koron: '${N}' cannot be written as a ${K} directive; write it as: ${FormList<KindsOf<EntriesOf<T>[N], MappingOf<T>>>}`]: never;
      }
  : Record<string, string>;

type LabelArg<T, N extends string, K extends DirectiveKind> = N extends DefinedNames<T>
  ? K extends KindsOf<EntriesOf<T>[N], MappingOf<T>>
    ? LabelParam<EntriesOf<T>[N], MappingOf<T>, K>
    : Label | NoLabel
  : Label | NoLabel;

/**
 * The API that the content mapper's generated code calls. Each directive in
 * a Markdown file becomes one call, in the order the parts are written:
 * `k.container<"note">(label, { type: "warn" })`.
 */
export interface Check<T> {
  // The constraint is written inline (not as an alias) so that errors list the
  // defined names. With `unknown: "warn" | "ignore"`, any name is accepted.
  text<N extends (UnknownOf<T> extends "error" ? keyof Defined<T> & string : string)>(
    label: LabelArg<T, N, "text">,
    attributes: AttributesArg<T, N, "text">,
  ): void;
  leaf<N extends (UnknownOf<T> extends "error" ? keyof Defined<T> & string : string)>(
    label: LabelArg<T, N, "leaf">,
    attributes: AttributesArg<T, N, "leaf">,
  ): void;
  container<N extends (UnknownOf<T> extends "error" ? keyof Defined<T> & string : string)>(
    label: LabelArg<T, N, "container">,
    attributes: AttributesArg<T, N, "container">,
  ): void;
}
