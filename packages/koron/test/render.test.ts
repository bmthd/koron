import type { MarkdownExtension } from "@tanstack/markdown";
import { Markdown } from "@tanstack/markdown/react";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { toStandardJsonSchema } from "@valibot/to-json-schema";
import * as v from "valibot";
import * as z from "zod";
import { defineDirectives, type Directives } from "../src/index.ts";
import { InvalidDirectiveError, tanstack, type TanstackOptions } from "../src/tanstack/index.ts";

function Note(props: { type: "info" | "warn"; label?: ReactNode; children?: ReactNode }) {
  return createElement("aside", { "data-type": props.type }, createElement("h4", null, props.label), props.children);
}
function Abbr(props: { title: string; children: ReactNode }) {
  return createElement("abbr", { title: props.title }, props.children);
}
function Badge(props: { className?: string; id?: string; children?: ReactNode }) {
  return createElement("span", { className: props.className, id: props.id }, props.children);
}
function Video(props: { id: string; start?: number; autoplay?: boolean }) {
  return createElement("video", { "data-props": JSON.stringify(props) });
}
function Figure(props: { caption: ReactNode; children?: ReactNode }) {
  return createElement("figure", null, props.children, createElement("figcaption", null, props.caption));
}

const directives = defineDirectives(
  {
    note: Note,
    abbr: Abbr,
    badge: Badge,
    video: {
      component: Video,
      attributes: z.object({
        id: z.string(),
        start: z.number().int().optional(),
        autoplay: z.boolean().optional(),
      }),
    },
    vvideo: {
      component: Video,
      attributes: toStandardJsonSchema(
        v.object({ id: v.string(), start: v.optional(v.pipe(v.number(), v.integer())), autoplay: v.optional(v.boolean()) }),
      ),
    },
    hinted: { component: Video, coerce: { start: "number", autoplay: "boolean" } },
    figure: { component: Figure, kind: "container", label: "caption" },
  },
  { mapping: { attributes: { class: "className" } } },
);

function render(source: string, definitions: Directives<any, any, any> = directives, options?: TanstackOptions): string {
  const markdown = tanstack(definitions, options);
  return renderToStaticMarkup(createElement(Markdown, { ...markdown, children: source }));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("koron/tanstack", () => {
  it("renders text directives with their label as children", () => {
    expect(render('Use :abbr[HTML]{title="HyperText Markup Language"} here.')).toBe(
      '<p>Use <abbr title="HyperText Markup Language">HTML</abbr> here.</p>',
    );
  });

  it("renders inline Markdown in labels", () => {
    expect(render(':badge[**new**]{.green #b1}')).toBe('<p><span class="green" id="b1"><strong>new</strong></span></p>');
  });

  it("renders containers with label and body", () => {
    expect(render(':::note[Careful *now*]{type="warn"}\nBody **text**.\n:::')).toBe(
      '<aside data-type="warn"><h4>Careful <em>now</em></h4><p>Body <strong>text</strong>.</p></aside>',
    );
  });

  it("renders nested containers and ignores fences inside code", () => {
    const html = render('::::note{type="warn"}\n:::note{type="info"}\n```\n:::\n```\n:::\n::::');
    expect(html).toMatch(/^<aside data-type="warn"><h4><\/h4><aside data-type="info"><h4><\/h4><pre[^>]*><code[^>]*>:::<\/code><\/pre><\/aside><\/aside>$/);
  });

  it("converts attributes with the schema's JSON Schema", () => {
    expect(render("::video{id=x start=30 autoplay}")).toBe(
      '<video data-props="{&quot;id&quot;:&quot;x&quot;,&quot;start&quot;:30,&quot;autoplay&quot;:true}"></video>',
    );
  });

  it("converts attributes with a valibot schema wrapped by toStandardJsonSchema", () => {
    expect(render("::vvideo{id=x start=30 autoplay}")).toBe(
      '<video data-props="{&quot;id&quot;:&quot;x&quot;,&quot;start&quot;:30,&quot;autoplay&quot;:true}"></video>',
    );
  });

  it("converts attributes with explicit coercers", () => {
    expect(render('::hinted{id=x start="5" autoplay=false}')).toBe(
      '<video data-props="{&quot;id&quot;:&quot;x&quot;,&quot;start&quot;:5,&quot;autoplay&quot;:false}"></video>',
    );
  });

  it("passes the label to a per-directive prop", () => {
    expect(render(":::figure[A cat]\n![cat](cat.png)\n:::")).toContain(
      '<figure><p><img src="cat.png" alt="cat"/></p><figcaption>A cat</figcaption></figure>',
    );
  });

  it("leaves undefined directives as text", () => {
    expect(render("key:value and :::nope\n\n:::nope\nbody\n:::")).toBe(
      "<p>key:value and :::nope</p><p>:::nope\nbody\n:::</p>",
    );
  });

  it("warns once per undefined name when unknown is 'warn'", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const lenient = defineDirectives({ note: Note }, { unknown: "warn" });
    render(":a and :a and :b", lenient);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("combines your own extensions and components with koron's", () => {
    const shout: MarkdownExtension = {
      name: "shout",
      transformInline: (nodes) => nodes.map((node) => (node.type === "text" ? { ...node, value: node.value.toUpperCase() } : node)),
    };
    const html = render(":abbr[html]{title=x} and [a link](/x)", directives, {
      extensions: [shout],
      components: { a: (props: { href?: string; children?: ReactNode }) => createElement("b", null, props.children) },
    });
    // transformInline sees top-level text only, so "and" changes but the label and link text do not.
    expect(html).toBe('<p><abbr title="x">html</abbr> AND <b>a link</b></p>');
  });

  describe("invalid attributes", () => {
    it("throw by default", () => {
      expect(() => render("::video{id=x start=soon}")).toThrow(InvalidDirectiveError);
      expect(() => render("::video{id=x start=soon}")).toThrow(/'video' in `::video\{id=x start=soon\}`: start:/);
    });

    it("render the source with onInvalid 'source'", () => {
      expect(render("Watch :video{id=x start=soon} now", directives, { onInvalid: "source" })).toBe(
        "<p>Watch :video{id=x start=soon} now</p>",
      );
    });

    it("render a custom fallback", () => {
      const html = render("::video{start=1}", directives, {
        onInvalid: (issue) => createElement("mark", null, issue.directive),
      });
      expect(html).toBe("<mark>video</mark>");
    });
  });
});
