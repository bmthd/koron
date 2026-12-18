# koron

Type-check Generic Directives against real components.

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
// src/koron.config.ts
import { defineDirectives, directive } from "koron";
import * as z from "zod";
import { Abbr, Note, Video } from "./components.tsx";

export default defineDirectives({
  note: Note, // props: { type: "info" | "warn"; label?: ReactNode; children?: ReactNode }
  abbr: Abbr, // props: { title: string; children: ReactNode }
  video: directive(Video, {
    // string 以外の props は、スキーマ（Standard JSON Schema）か coerce で変換する
    attributes: z.object({ id: z.string(), start: z.number().int().optional() }),
  }),
});
```

- props の型から、使える属性、label の要否、使える形（text / leaf / container）が決まります。
- 既定では、text と leaf の label は `children` に、container の label は `label` に、本文は `children` に渡ります。`defineDirectives(…, { mapping })` や `directive(C, { label, body, kind })` で変えられます。

### 2. tsconfig に content mapper を登録する

```jsonc
{
  "include": ["src/**/*", "docs/**/*.md"],
  "contentMappers": [
    {
      "package": "koron",
      "extensions": [".md"],
      "options": { "config": "./src/koron.config.ts", "target": "tanstack" }
    }
  ]
}
```

```sh
tsc -p . --runExternalCode
```

### 3. TanStack Markdown で描画する

```tsx
import { Markdown } from "@tanstack/markdown/react";
import { koron } from "koron/tanstack";
import directives from "./koron.config.ts";

const k = koron(directives);

<Markdown extensions={[...k.extensions]} components={{ ...k.components }}>
  {source}
</Markdown>;
```

動くサンプルは [examples/tanstack-react](examples/tanstack-react) にあります。

## 開発

```sh
pnpm install
pnpm check   # ビルド、型検査（サンプルの .md を含む）、テスト
```

設計: [docs/design.md](docs/design.md)
