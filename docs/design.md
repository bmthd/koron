# koron 設計

koron は、[Generic Directives 提案](https://talk.commonmark.org/t/generic-directives-plugins-syntax/444)に準拠した Markdown の拡張構文を、ユーザー定義のコンポーネントに繋ぎ、`.md` の本文をコンポーネントの型で検査するためのライブラリです。

- 初回リリースの接続先は [TanStack Markdown](https://github.com/TanStack/markdown)（`@tanstack/markdown`）です。
- 型検査には TypeScript 7.1 の content mapper を使います。

## 目標

- `.md` 本文に書かれた directive を、対応するコンポーネントの props 型で検査する。typo、必須属性の欠落、型の合わない値を `tsc` とエディタ上のエラーとして出す。
- 「directive 名 → コンポーネント」の対応定義そのものも型安全にする。
- 構文の対応ルール（どの形がインライン要素・ブロック要素・コンテナ要素になるか、label や本文をどの props に渡すか）は既定値を提供し、ユーザーが差し替えられるようにする。

## 対象外（v1）

- unified / remark 系のレンダラー（次のリリース以降に対応する）
- MDX（`.mdx` には MDX 自身の型検査の仕組みがあり、責務がぶつかるため）
- 記法そのもの（`:` / `::` / `:::`）の差し替えの公開（内部の差し替え口のみ用意する。後述）
- デフォルトの directive 宣言（`note` や `details` など）の提供

## 全体像

```
                      koron.config.ts（定義の正）
                       │                     │
               import type                 import
                       │                     │
 .md ──► content mapper ──► 仮想 TS ──► tsc / エディタ（型検査）
          │
          └ @tanstack/markdown の parseMarkdown + koron extension でパース

 .md ──► <Markdown extensions={k.extensions} components={k.components}>（実行時の描画）
          │
          └ 同じ koron extension でパース → ラッパーが変換・検証 → ユーザーのコンポーネント
```

定義の正は `koron.config.ts` の1ファイルです。型検査（mapper）も実行時の描画も、同じ定義と同じパーサーを使います。

## 型検査：TypeScript 7.1 content mapper

TypeScript 7.1 の content mapper は、tsconfig に登録した外部プロセスが、TS 以外のファイルを仮想的な TS テキストと span mapping に変換する仕組みです。仮想 TS 上の型エラーは、mapping を通して元のファイル上の位置で報告されます。

koron の mapper は `.md` を受け取り、次のような仮想 TS を生成します。

```ts
import type __def from "/abs/path/koron.config";
import type { Check } from "koron";
declare const __k: Check<typeof __def>;
__k.container.note({ type: "warn" }, /* label */ undefined);
//                         ^^^^^^ Verbatim mapping → .md 上の "warn" に型エラーが出る
```

- 型検査はすべて TypeScript の型で行います。独自の CLI や LSP は作りません。
- 動作には TypeScript 7.1 以上と `--runExternalCode` が必要です。エディタでは workspace trust と content mapper の許可が必要です。Node.js は 22.18 以上を前提にします。

### 設定

```jsonc
// tsconfig.json
{
  "contentMappers": [
    {
      "package": "koron",
      "extensions": [".md"],
      "options": {
        "config": "./koron.config.ts",
        "target": "tanstack"
      }
    }
  ]
}
```

- `options.config`（必須）：定義モジュールのパス。探索による自動検出はしません。設定を静的に保つことで `dynamicConfig` を不要にし、パスの誤りは `optionDiagnostics` として tsconfig 上に出します。
- `options.target`：パース方式。v1 では `"tanstack"` のみです。将来の `"unified"` に備えた項目です。
- `options.syntax`：記法の差し替え用に予約しておきます（v1 では未使用）。
- ディレクトリごとに定義を分ける場合は、エントリごとの `include` で mapper を複数登録する想定です（実機で検証してから対応します）。

### パースの一致

mapper は、TanStack Markdown の `parseMarkdown` に koron の extension を載せてパースします。実行時と同じパーサーを使うので、コードブロック内の `:::` を無視するかどうかなどの判定が、型検査と描画で一致します。

TanStack Markdown の AST には位置情報が無いので、位置は次のように求めます。

- ブロック directive（leaf / container）：`parseBlock` の `lines` と `index` から、正確な行を得ます。
- インライン directive（text）：段落の元の行の中から directive の文字列を探して特定します。特定できない場合は、段落全体を範囲とする近似の位置でエラーを出します。

### mapping の使い分け

- クォート付きの値（`"warn"`）：TS の文字列リテラルと同じ文字列になるので、`Verbatim` で写します。
- クォートなしの値、bare 属性、`#id`、`.class`：`"..."` を合成し、`Atom` で元の範囲に対応させます。
- directive 名：kind の誤用や未定義の directive のエラー位置にします。

## 定義

### directive の宣言

```ts
// koron.config.ts
import { defineDirectives, directive } from "koron";
import * as v from "valibot";

export default defineDirectives({
  // props がすべて string 系なら、コンポーネントを渡すだけでよい
  abbr: Abbr,

  // string 以外の props があれば Standard Schema を渡す
  counter: directive(Counter, {
    attributes: v.object({ count: v.number(), open: v.optional(v.boolean()) }),
  }),

  // kind や label の渡し先を directive 単位で上書きする
  figure: directive(Figure, { kind: "container", label: "caption" }),
});
```

- 型はコンポーネントの props から取るのが基本です。明示的な宣言で上書きできます。
- koron は directive の宣言を一切同梱しません。すべてユーザー定義のコンポーネントで宣言します。

### 属性値の型（codec）

Generic Directives の属性値は、構文上すべて文字列です（クォートの有無で意味は変わらず、bare 属性は空文字になります）。型検査では、props の型から「Markdown 上で書ける文字列」を逆算します。

```ts
type Encode<T> =
  T extends boolean ? "" | "true" | "false"   // bare 属性は true
  : T extends number ? `${number}`
  : T extends string ? T                     // リテラル union はそのまま検査
  : never                                    // object や関数は Markdown から渡せない
```

- `Encode` が `never` になる props（`onClick` など）は省略可能でなければならず、そうでなければ `defineDirectives` の時点で型エラーにします。
- スキーマを省略した directive に string 以外の props があれば、「`attributes` が必要」という型エラーにします。
- スキーマの出力型（`InferOutput`）がコンポーネントの props に代入できるかを、`tsc` で検査します。

### 実行時の変換と検証

- 実行時は、スキーマに沿って文字列の属性値を自動変換します（conform の `coerceFormValue` 相当）。この変換はデフォルトで有効で、`coerce: false` で無効にできます。
- 変換後に `~standard.validate` で検証します。
- スキーマの中身は、Standard JSON Schema（`~standard.jsonSchema`）から読みます。JSON Schema の `type`（`number` / `integer` / `boolean` / `array`）と `enum` だけを見るので、スキーマライブラリには依存しません。ライブラリごとのアダプタは作りません。
- JSON Schema に落ちない型（`Date` など）は、属性単位の `coerce` で上書きします。
- `~standard.jsonSchema` を持たないスキーマの場合は、変換せずに検証だけを行い、警告を出します。
- 型レベルの `Encode` と実行時の変換規則は、同じ規則表から作ります。

## 構文の対応ルール（mapping）

「デフォルトの構文」とは、Generic Directives の各部分（形・label・本文・`#id` / `.class`）を、要素や props にどう対応させるかの既定ルールのことです。

```ts
export const defaultMapping = {
  text:      { element: "inline", label: "children" },                    // :abbr[HTML]{title="..."}
  leaf:      { element: "block",  label: "children" },                    // ::embed[...]{...}
  container: { element: "block",  label: "label", body: "children" },     // :::note[タイトル]
  attributes: { id: "id", class: "class" },                               // #foo / .bar の渡し先
} as const;
```

- 差し替えは2層です。優先順位は「directive 単位の指定 > 全体の `mapping` > `defaultMapping`」です。
- `mapping` は `as const` のリテラル型として `typeof config` に含まれるので、差し替えはそのまま型検査に反映されます。
- `.class` が複数あれば、空白区切りで連結します。

### kind の推論

- `kind`（`"text" | "leaf" | "container"`、配列も可）は省略できます。省略した場合は `mapping` から推論します。
- 既定の対応では、アダプタのコンテンツ型（React なら `ReactNode`）の `children` を受け付けるコンポーネントは `["text", "container"]`、受け付けないコンポーネントは `["leaf"]` になります。
- 誤った形で使うと、`.md` 上の directive 名の位置に「`note` は container としてのみ使用できます」という型エラーを出します。
- label を受け付ける props が無いのに `[...]` を書いた場合、および必須の label を省略した場合も型エラーにします。

## 未定義の directive

text directive は `:name` だけで成立するので、`key:value` のような何気ない文字列が directive として解釈されることがあります。

```ts
koron(directives, { unknown: "error" | "warn" | "ignore" }) // デフォルトは "error"
```

- `"error"` のときのエラーには、「意図しない directive なら `\:` でエスケープしてください」という案内を付けます。
- 実行時は、未定義の directive を**元の文字列のまま描画**します（`key:value` が `key` だけになる事故を防ぐため）。

## 実行時の検証失敗

CMS から取得した Markdown など、型検査を通らない経路のための設定です。

```ts
koron(directives, {
  onInvalid: "throw" | "source" | ((issue, node) => ReactNode), // デフォルトは "throw"
})
```

- `"throw"`：描画を止めます。エラーには directive 名とスキーマの issue を含めます。TanStack Markdown の AST に位置情報が無いので、行と列は載りません。
- `"source"`：元の文字列のまま描画します。
- 関数：独自のエラー表示を描画します。

## TanStack Markdown との接続

```tsx
import { Markdown } from "@tanstack/markdown/react";
import { koron } from "koron/tanstack";
import directives from "./koron.config";

const k = koron(directives); // { extensions, components }

<Markdown extensions={[...k.extensions]} components={{ ...k.components }}>
  {markdown}
</Markdown>;
```

- **パース**：koron は Generic Directives 用の `MarkdownExtension` を提供します。`parseBlock` で leaf / container を、`inlineParser`（marker は `:`）で text を処理し、`ComponentNode` / `InlineComponentNode` を返します。
- **描画**：TanStack Markdown の React レンダラーは、`ComponentNode.tagName` をキーにして `components` からコンポーネントを引き、`properties` を props として渡します。この props は `Record<string, string>`（文字列のみ）です。そのため koron は `components` に**ラッパーコンポーネント**を登録し、ラッパーが変換と検証を行ってから、ユーザーのコンポーネントを描画します。
- **label**：container の label はインライン要素なので、文字列の props では渡せません。先頭の子要素として包んで渡し、ラッパー側で取り出して、`mapping` に従った props に割り当てます。

## 記法の差し替え（v1 では非公開）

記法そのもの（`:` / `::` / `:::`、属性の書き方など）の差し替えは、望ましい機能ですが重いため、v1 では公開しません。

- 記法を差し替えるには、型検査と実行時の両方に同じパーサーを載せ、元の文字列上の正確な位置まで返す必要があります。
- v1 では、記法アダプタのインターフェース（`Syntax`：Markdown → 中間表現 + 位置情報）を内部に定義し、Generic Directives 自体をその1実装として作ります。差し替え口を「設計上だけ存在する」状態にせず、実際に使われる経路にしておきます。
- 中間表現は、パーサーに依存しない形にします。

  ```ts
  interface DirectiveNode {
    kind: "text" | "leaf" | "container";
    name: string;
    label?: InlineContent;
    attributes: Record<string, string>;
    children?: BlockContent;
    position?: Range;
  }
  ```

- 同じ差し替え口を、将来の unified 対応（`target: "unified"`）にも使います。

## パッケージ構成

単一パッケージ `koron` として公開します。

| エントリ | 内容 |
|---|---|
| `koron` | `defineDirectives` / `directive` / `defaultMapping` / 型（`Check`、`Encode` など） |
| `koron/tanstack` | TanStack Markdown 用の extension とラッパーコンポーネント |
| content mapper | package.json の `typescript.contentMapper.exec` で宣言する |

- mapper の依存（`vscode-jsonrpc` など、Node 専用）は mapper のエントリからしか import しないので、ブラウザ向けのバンドルには入りません。
- `@tanstack/markdown` と `react` は peerDependency にします。

## 開発環境

- TypeScript 7.1、Node.js 22.18 以上、ESM のみ
- pnpm workspace、tsdown（ビルド）、vitest（テスト）
- mapper のテストは、実際の `tsc --runExternalCode` を起動し、`.md` 上の診断結果を検証します。

## 実装の初期段階で検証すること

- 同じ拡張子の `.md` に、`include` を分けて複数の mapper エントリを登録できるか（ディレクトリごとの定義分割）
- インライン directive の位置を、段落の元の行から正しく特定できるか

## 未決の論点

実装しながら決めても設計が破綻しない種類のものとして、次の論点は保留しています。

- container の本文に許す要素の制約（例：リストのみ）
- ネストした container の扱い
- frontmatter との関係
