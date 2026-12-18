import { existsSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { createMessageConnection, ErrorCodes, ResponseError } from "vscode-jsonrpc/node";
import { transform } from "./transform.ts";

interface Project {
  config: string;
}

/** Codes for option diagnostics reported on the tsconfig entry. */
const OPTION_CONFIG_MISSING = 1001;
const OPTION_CONFIG_NOT_FOUND = 1002;
const OPTION_TARGET_UNSUPPORTED = 1003;

const projects = new Map<string, Project | undefined>();
const connection = createMessageConnection(process.stdin, process.stdout);

connection.onRequest("initialize", (params: { positionEncodings: string[] }) => {
  if (!params.positionEncodings.includes("utf-16")) {
    throw new ResponseError(ErrorCodes.InvalidParams, "koron needs UTF-16 positions.");
  }
  return { protocolVersion: 1, positionEncoding: "utf-16", diagnosticSource: "koron" };
});

connection.onRequest(
  "openProject",
  (params: { configFileName: string; projectHandle: string; options?: Record<string, unknown> }): unknown => {
    const options = params.options ?? {};
    const diagnostics: { path: (string | number)[]; messageText: string; code: number }[] = [];
    let project: Project | undefined;

    if (options.target !== undefined && options.target !== "tanstack") {
      diagnostics.push({
        path: ["target"],
        messageText: `koron: unsupported target ${JSON.stringify(options.target)}; the only target is "tanstack".`,
        code: OPTION_TARGET_UNSUPPORTED,
      });
    }
    if (typeof options.config !== "string" || options.config === "") {
      diagnostics.push({
        path: ["config"],
        messageText: 'koron: set "config" to the module that default-exports defineDirectives(...).',
        code: OPTION_CONFIG_MISSING,
      });
    } else {
      const base = params.configFileName ? dirname(params.configFileName) : process.cwd();
      const config = isAbsolute(options.config) ? options.config : resolve(base, options.config);
      if (existsSync(config)) project = { config };
      else {
        diagnostics.push({
          path: ["config"],
          messageText: `koron: the config module '${options.config}' does not exist.`,
          code: OPTION_CONFIG_NOT_FOUND,
        });
      }
    }

    projects.set(params.projectHandle, project);
    return diagnostics.length ? { optionDiagnostics: diagnostics } : {};
  },
);

connection.onRequest("closeProject", (params: { projectHandle: string }) => {
  projects.delete(params.projectHandle);
  return null;
});

connection.onRequest("transform", (params: { fileName: string; content: string; projectHandle: string }): unknown => {
  if (!projects.has(params.projectHandle)) {
    throw new ResponseError(ErrorCodes.InvalidParams, `Unknown project: ${params.projectHandle}`);
  }
  const project = projects.get(params.projectHandle);
  // Without a usable config, still produce valid (empty) TypeScript.
  if (!project) return { text: "export {};\n", extension: ".ts", mappings: [] };
  return transform(params.content, { configSpecifier: specifier(params.fileName, project.config) });
});

/** A relative module specifier from a Markdown file to the config module. */
function specifier(fileName: string, config: string): string {
  let path = relative(dirname(fileName), config).split(sep).join("/");
  if (!path.startsWith(".")) path = `./${path}`;
  return path;
}

connection.listen();
