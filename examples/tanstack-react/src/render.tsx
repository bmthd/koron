import { readFileSync } from "node:fs";
import { Markdown } from "@tanstack/markdown/react";
import { tanstack } from "koron/tanstack";
import { renderToStaticMarkup } from "react-dom/server";
import { directives } from "./markdown.ts";

const markdown = tanstack(directives);
const source = readFileSync(new URL("../docs/guide.md", import.meta.url), "utf8");
console.log(renderToStaticMarkup(<Markdown {...markdown}>{source}</Markdown>));
