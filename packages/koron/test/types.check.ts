// Type-level tests, checked by `tsc -p .`. Each call has the shape the
// content mapper generates for a directive in a Markdown file.
import { toStandardJsonSchema } from "@valibot/to-json-schema";
import * as v from "valibot";
import * as z from "zod";
import { defineDirectives, type Check, type Label, type NoLabel } from "../src/index.ts";

declare const label: Label;
declare const none: NoLabel;

function Note(_: { type: "info" | "warn"; label?: string; children?: unknown }) {
  return null;
}
function Abbr(_: { title: string; children: unknown }) {
  return null;
}
function Embed(_: { id: string; start?: number; autoplay?: boolean }) {
  return null;
}
function Badge(_: { className?: string; id?: string; children?: unknown }) {
  return null;
}
function Figure(_: { caption: string; children?: unknown }) {
  return null;
}
function Counter(_: { count: number }) {
  return null;
}

const directives = defineDirectives(
  {
    note: Note,
    abbr: Abbr,
    embed: { component: Embed, coerce: { start: "number", autoplay: "boolean" } },
    badge: Badge,
    figure: { component: Figure, kind: "container", label: "caption" },
    counter: { component: Counter, attributes: z.object({ count: z.number().int() }) },
    vcounter: { component: Counter, attributes: toStandardJsonSchema(v.object({ count: v.pipe(v.number(), v.integer()) })) },
  },
  { mapping: { attributes: { class: "className" } } },
);

declare const k: Check<typeof directives>;

// --- Attributes --------------------------------------------------------------
k.container<"note">(none, { type: "warn" });
// @ts-expect-error value outside the literal union
k.container<"note">(none, { type: "danger" });
// @ts-expect-error missing required attribute
k.container<"note">(none, {});
// @ts-expect-error unknown attribute
k.container<"note">(none, { type: "info", colour: "red" });

// Numbers and booleans are written as strings.
k.leaf<"embed">(none, { id: "x", start: "30", autoplay: "" });
k.leaf<"embed">(none, { id: "x", autoplay: "false" });
// @ts-expect-error not a number
k.leaf<"embed">(none, { id: "x", start: "soon" });

// Schema input decides the attributes.
k.leaf<"counter">(none, { count: "3" });
// @ts-expect-error schema requires count
k.leaf<"counter">(none, {});

// valibot wrapped for Standard JSON Schema works the same way.
k.leaf<"vcounter">(none, { count: "3" });
// @ts-expect-error not a number
k.leaf<"vcounter">(none, { count: "x" });

// `class` is written in Markdown and maps to `className`.
k.text<"badge">(none, { class: "a b", id: "x" });
// @ts-expect-error the prop name is not an attribute name
k.text<"badge">(none, { className: "a" });

// --- Forms (kind) ------------------------------------------------------------
// Components that take children may be text or container.
k.text<"note">(none, { type: "info" });
// @ts-expect-error components that take children are not leaf
k.leaf<"note">(none, { type: "info" });
// @ts-expect-error components without children are leaf only
k.container<"embed">(none, { id: "x" });
// @ts-expect-error explicit kind
k.text<"figure">(label, {});

// --- Labels ------------------------------------------------------------------
// Container labels go to `label` (optional here).
k.container<"note">(label, { type: "info" });
// Text labels go to `children`, which Abbr requires.
k.text<"abbr">(label, { title: "HyperText Markup Language" });
// @ts-expect-error required label is missing
k.text<"abbr">(none, { title: "x" });
// @ts-expect-error Embed has no prop for a label
k.leaf<"embed">(label, { id: "x" });
// Per-directive label target.
k.container<"figure">(label, {});
// @ts-expect-error caption is required
k.container<"figure">(none, {});

// --- Unknown names -----------------------------------------------------------
// @ts-expect-error not defined
k.text<"nope">(none, {});

const lenient = defineDirectives({ note: Note }, { unknown: "ignore" });
declare const l: Check<typeof lenient>;
l.text<"anything">(none, { whatever: "x" });
// Defined names are still checked.
// @ts-expect-error
l.container<"note">(none, { type: "danger" });

// --- Definitions -------------------------------------------------------------
function NeedsCallback(_: { onClick: () => void }) {
  return null;
}
// @ts-expect-error a required prop that Markdown cannot write
defineDirectives({ bad: NeedsCallback });

function NeedsNumber(_: { count: number }) {
  return null;
}
// @ts-expect-error a number prop without a schema or coercer
defineDirectives({ bad: NeedsNumber });
defineDirectives({ ok: { component: NeedsNumber, coerce: { count: "number" } } });

export {};
