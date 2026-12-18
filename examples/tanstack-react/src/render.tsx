import { readFileSync } from "node:fs";
import { Markdown } from "@tanstack/markdown/react";
import { koron } from "koron/tanstack";
import { renderToStaticMarkup } from "react-dom/server";
import directives from "./koron.config.ts";

const k = koron(directives);
const source = readFileSync(new URL("../docs/guide.md", import.meta.url), "utf8");
console.log(
  renderToStaticMarkup(
    <Markdown extensions={[...k.extensions]} components={{ ...k.components }}>
      {source}
    </Markdown>,
  ),
);
