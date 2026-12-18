// Runs the real `tsc --runExternalCode` against a fixture project, with the
// built content mapper. Requires `pnpm build` first.
import { execFile } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = promisify(execFile);
const packageDir = resolve(import.meta.dirname, "..");
const tsc = join(packageDir, "node_modules", "typescript", "bin", "tsc");
let project: string;

beforeAll(() => {
  if (!existsSync(join(packageDir, "dist", "mapper", "server.mjs"))) {
    throw new Error("Build koron first: pnpm --filter koron build");
  }
  project = mkdtempSync(join(tmpdir(), "koron-e2e-"));
  cpSync(join(import.meta.dirname, "fixtures", "project"), project, { recursive: true });
  mkdirSync(join(project, "node_modules"));
  symlinkSync(packageDir, join(project, "node_modules", "koron"), "dir");
  symlinkSync(join(packageDir, "node_modules", "zod"), join(project, "node_modules", "zod"), "dir");
});

afterAll(() => {
  if (project) rmSync(project, { recursive: true, force: true });
});

async function check(...files: string[]): Promise<string[]> {
  if (files.length) {
    const config = JSON.parse(readFileSync(join(project, "tsconfig.json"), "utf8")) as { include: string[] };
    config.include = ["src/**/*", ...files];
    writeFileSync(join(project, "tsconfig.check.json"), JSON.stringify({ ...config, extends: "./tsconfig.json" }));
  }
  const args = ["-p", files.length ? "tsconfig.check.json" : ".", "--runExternalCode", "--pretty", "false"];
  try {
    await run(process.execPath, [tsc, ...args], { cwd: project });
    return [];
  } catch (error) {
    const { stdout } = error as { stdout: string };
    return stdout
      .split("\n")
      .filter((line) => /^\S.*\(\d+,\d+\): error/.test(line))
      .map((line) => line.replace(/^docs\//, ""));
  }
}

describe("content mapper", () => {
  it("accepts valid documents", async () => {
    expect(await check("docs/valid.md")).toEqual([]);
  });

  it("reports errors at Markdown positions", async () => {
    expect(await check("docs/broken.md")).toMatchInlineSnapshot(`
      [
        "broken.md(3,19): error TS2561: Object literal may only specify known properties, but 'titel' does not exist in type '{ title: string; }'. Did you mean to write 'title'?",
        "broken.md(3,42): error TS2741: Property '"koron: this directive needs a label [...]"' is missing in type 'NoLabel' but required in type 'Label'.",
        "broken.md(5,9): error TS2322: Type '"danger"' is not assignable to type '"info" | "warn"'.",
        "broken.md(9,8): error TS2741: Property 'type' is missing in type '{}' but required in type '{ type: "info" | "warn"; }'.",
        "broken.md(13,16): error TS2322: Type '"soon"' is not assignable to type '\`\${number}\`'.",
        "broken.md(15,8): error TS2741: Property '"koron: this directive takes no label [...]"' is missing in type 'Label' but required in type 'NoLabel'.",
        "broken.md(19,8): error TS2353: Object literal may only specify known properties, and 'type' does not exist in type '{ readonly "koron: 'note' cannot be written as a leaf directive; write it as: text container": never; }'.",
        "broken.md(21,4): error TS2344: Type '"unknown"' does not satisfy the constraint '"abbr" | "note" | "video"'.",
        "broken.md(24,5): error TS2344: Type '"value"' does not satisfy the constraint '"abbr" | "note" | "video"'.",
      ]
    `);
  });

  async function checkWithOptions(options: Record<string, unknown>): Promise<string> {
    const config = JSON.parse(readFileSync(join(project, "tsconfig.json"), "utf8"));
    config.contentMappers[0].options = options;
    config.include = ["docs/valid.md"];
    writeFileSync(join(project, "tsconfig.options.json"), JSON.stringify(config));
    return run(process.execPath, [tsc, "-p", "tsconfig.options.json", "--runExternalCode", "--pretty", "false"], {
      cwd: project,
    }).then(
      () => "",
      (error: { stdout: string }) => error.stdout,
    );
  }

  it("reports a missing module on the tsconfig entry", async () => {
    const output = await checkWithOptions({ module: "./missing.ts", export: "directives" });
    expect(output).toContain("koron: the module './missing.ts' does not exist.");
  });

  it("reports a missing export on the tsconfig entry", async () => {
    const output = await checkWithOptions({ module: "./src/markdown.ts", export: "markdown" });
    expect(output).toContain("koron: './src/markdown.ts' has no export named 'markdown'.");
  });

  it("requires both module and export", async () => {
    const output = await checkWithOptions({});
    expect(output).toContain('koron: set "module"');
    expect(output).toContain('koron: set "export"');
  });
});
