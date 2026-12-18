import { defineConfig } from "tsdown";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    "tanstack/index": "src/tanstack/index.ts",
    "mapper/server": "src/mapper/server.ts",
  },
  format: "esm",
  platform: "node",
  target: "node22",
  dts: { generator: "tsgo" },
  deps: { neverBundle: [/^@tanstack\/markdown/, "react", "vscode-jsonrpc", /^vscode-jsonrpc\//] },
});
