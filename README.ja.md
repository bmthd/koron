# koron

[English](README.md) | 日本語

koron は、[Generic Directives](https://talk.commonmark.org/t/generic-directives-plugins-syntax/444) で書いた Markdown の拡張構文を自分のコンポーネントに繋ぎ、`.md` の本文をコンポーネントの props 型で検査します。型検査には TypeScript 7.1 の content mapper を使い、描画には [TanStack Markdown](https://github.com/TanStack/markdown) を使います。

```md
Write :abbr[HTML]{title="HyperText Markup Language"}.

:::note[Careful]{type="danger"}
Directives are **type-checked**.
:::
```

```
docs/guide.md(3,18): error TS2322: Type '"danger"' is not assignable to type '"info" | "warn"'.
```

## 必要なもの

- TypeScript 7.1 以上（`tsc --runExternalCode`）
- Node.js 22.18 以上
- `@tanstack/markdown` 1.2 以上と React

## 使い方

### 1. directive を定義する

```ts
// src/markdown.ts
import { toStandardJsonSchema } from "@valibot/to-json-schema";
import { defineDirectives } from "koron";
import * as v from "valibot";
import { Abbr, Note, Video } from "./components.tsx";

export const directives = defineDirectives({
  note: Note, // props: { type: "info" | "warn"; label?: ReactNode; children?: ReactNode }
  abbr: Abbr, // props: { title: string; children: ReactNode }
  video: {
    component: Video,
    // string 以外の props は、スキーマ（Standard JSON Schema）か coerce で変換する
    attributes: toStandardJsonSchema(
      v.object({ id: v.string(), start: v.optional(v.pipe(v.number(), v.integer())) }),
    ),
  },
});
```

- `toStandardJsonSchema()`（`@valibot/to-json-schema`）で包むと koron がスキーマを読めるようになり、検証の前に `start=30` を数値に変換します。ほかの [Standard Schema](https://standardschema.dev) ライブラリも、スキーマが `~standard.jsonSchema` を持っていれば使えます（zod 4 のスキーマはそのまま持っています）。持っていない場合は値が文字列のままスキーマに渡るので、string 以外の props には代わりに `coerce` を指定してください。
- props の型から、使える属性、label の要否、使える形（text / leaf / container）が決まります。
- 既定では、text と leaf の label は `children` に、container の label は `label` に、本文は `children` に渡ります。`defineDirectives(…, { mapping })` で全体を、`{ component, label, body, kind }` で directive ごとに変えられます。

`defineDirectives` は Markdown の方言を表すので、書ける内容に関わるオプション（`unknown`、`mapping`）はここに渡します。結果はアプリの普通のモジュールから export します。

### 2. tsconfig に content mapper を登録する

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

`module` と `export` で、`defineDirectives(...)` を持つ export を指します。

```sh
tsc -p . --runExternalCode
```

### 3. TanStack Markdown で描画する

```tsx
import { Markdown } from "@tanstack/markdown/react";
import { calloutsExtension } from "@tanstack/markdown/extensions/callouts";
import { tanstack } from "koron/tanstack";
import { directives } from "./markdown.ts";

const markdown = tanstack(directives, {
  onInvalid: "throw",                // 不正な属性をここでどう扱うか: "throw" | "source" | (issue) => node
  extensions: [calloutsExtension()], // 自分の extension やコンポーネントは koron の分と合成される
  components: { a: Link },
});

<Markdown {...markdown}>{source}</Markdown>;
```

描画する場所によって変わるオプション（`onInvalid`）は `tanstack()` に渡します。自分の `extensions` や `components` もここで渡してください。スプレッドの後に `<Markdown>` へ直接渡すと、koron の分が置き換えられてしまいます。

動くサンプルは [examples/tanstack-react](examples/tanstack-react) にあります。

## 開発

```sh
pnpm install
pnpm check   # ビルド、型検査（サンプルの .md を含む）、テスト
```

設計: [docs/design.md](docs/design.md)
