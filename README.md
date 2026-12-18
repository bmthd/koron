# koron

English | [日本語](README.ja.md)

Type-check Generic Directives against real components.

koron connects Markdown extensions written in [Generic Directives](https://talk.commonmark.org/t/generic-directives-plugins-syntax/444) to your own components, and checks the `.md` source against their props types. Checking uses the TypeScript 7.1 content mapper; rendering uses [TanStack Markdown](https://github.com/TanStack/markdown).

```md
Write :abbr[HTML]{title="HyperText Markup Language"}.

:::note[Careful]{type="danger"}
Directives are **type-checked**.
:::
```

```
docs/guide.md(3,18): error TS2322: Type '"danger"' is not assignable to type '"info" | "warn"'.
```

## Requirements

- TypeScript 7.1 or later (`tsc --runExternalCode`)
- Node.js 22.18 or later
- `@tanstack/markdown` 1.2 or later, and React

## Usage

### 1. Define directives

```ts
// src/markdown.ts
import { defineDirectives } from "koron";
import * as z from "zod";
import { Abbr, Note, Video } from "./components.tsx";

export const directives = defineDirectives({
  note: Note, // props: { type: "info" | "warn"; label?: ReactNode; children?: ReactNode }
  abbr: Abbr, // props: { title: string; children: ReactNode }
  video: {
    component: Video,
    // Props that are not strings are converted with a schema (Standard JSON Schema) or `coerce`.
    attributes: z.object({ id: z.string(), start: z.number().int().optional() }),
  },
});
```

- The props types decide which attributes are allowed, whether a label is required, and which forms (text / leaf / container) a directive can take.
- By default, the label of a text or leaf directive goes to `children`, the label of a container goes to `label`, and its body goes to `children`. Change this with `defineDirectives(…, { mapping })`, or per directive with `{ component, label, body, kind }`.

`defineDirectives` describes the Markdown dialect, so options that affect what can be written (`unknown`, `mapping`) go here. Export the result from an ordinary module of your app.

### 2. Register the content mapper in tsconfig

```jsonc
{
  "include": ["src/**/*", "docs/**/*.md"],
  "contentMappers": [
    {
      "package": "koron",
      "extensions": [".md"],
      "options": { "module": "./src/markdown.ts", "export": "directives", "target": "tanstack" }
    }
  ]
}
```

`module` and `export` point at the export that holds `defineDirectives(...)`.

```sh
tsc -p . --runExternalCode
```

### 3. Render with TanStack Markdown

```tsx
import { Markdown } from "@tanstack/markdown/react";
import { calloutsExtension } from "@tanstack/markdown/extensions/callouts";
import { tanstack } from "koron/tanstack";
import { directives } from "./markdown.ts";

const markdown = tanstack(directives, {
  onInvalid: "throw",                // what to do with invalid attributes here: "throw" | "source" | (issue) => node
  extensions: [calloutsExtension()], // your own extensions and components are combined with koron's
  components: { a: Link },
});

<Markdown {...markdown}>{source}</Markdown>;
```

Options that depend on where you render (`onInvalid`) go to `tanstack()`. Pass your own `extensions` and `components` there too: passing them to `<Markdown>` after the spread would replace koron's.

A working example is in [examples/tanstack-react](examples/tanstack-react).

## Development

```sh
pnpm install
pnpm check   # build, type-check (including the example's .md files), and test
```

Design (Japanese): [docs/design.md](docs/design.md)
