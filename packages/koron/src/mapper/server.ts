import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { createMessageConnection, ErrorCodes, ResponseError } from "vscode-jsonrpc/node";
import { mayExport } from "./exports.ts";
import { transform } from "./transform.ts";

interface Project {
  /** Absolute path of the module that exports the directives. */
  module: string;
  /** Name of the export. */
  exportName: string;
}

/** Codes for option diagnostics reported on the tsconfig entry. */
const OPTION_MODULE_MISSING = 1001;
const OPTION_MODULE_NOT_FOUND = 1002;
const OPTION_TARGET_UNSUPPORTED = 1003;
const OPTION_EXPORT_MISSING = 1004;
const OPTION_EXPORT_NOT_FOUND = 1005;

type OptionDiagnostic = { path: (string | number)[]; messageText: string; code: number };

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
    const { project, diagnostics } = openProject(params.configFileName, params.options ?? {});
    projects.set(params.projectHandle, project);
    return diagnostics.length ? { optionDiagnostics: diagnostics } : {};
  },
);

function openProject(
  configFileName: string,
  options: Record<string, unknown>,
): { project: Project | undefined; diagnostics: OptionDiagnostic[] } {
  const diagnostics: OptionDiagnostic[] = [];
  if (options.target !== undefined && options.target !== "tanstack") {
    diagnostics.push({
      path: ["target"],
      messageText: `koron: unsupported target ${JSON.stringify(options.target)}; the only target is "tanstack".`,
      code: OPTION_TARGET_UNSUPPORTED,
    });
  }

  const exportName = options.export;
  if (typeof exportName !== "string" || exportName === "") {
    diagnostics.push({
      path: ["export"],
      messageText: 'koron: set "export" to the name of the export that holds defineDirectives(...), e.g. "directives".',
      code: OPTION_EXPORT_MISSING,
    });
  }

  if (typeof options.module !== "string" || options.module === "") {
    diagnostics.push({
      path: ["module"],
      messageText: 'koron: set "module" to the module that exports defineDirectives(...), e.g. "./src/markdown.ts".',
      code: OPTION_MODULE_MISSING,
    });
    return { project: undefined, diagnostics };
  }
  const base = configFileName ? dirname(configFileName) : process.cwd();
  const module = isAbsolute(options.module) ? options.module : resolve(base, options.module);
  if (!existsSync(module)) {
    diagnostics.push({
      path: ["module"],
      messageText: `koron: the module '${options.module}' does not exist.`,
      code: OPTION_MODULE_NOT_FOUND,
    });
    return { project: undefined, diagnostics };
  }
  if (typeof exportName !== "string" || exportName === "") return { project: undefined, diagnostics };

  if (!mayExport(readFileSync(module, "utf8"), exportName)) {
    diagnostics.push({
      path: ["export"],
      messageText: `koron: '${options.module}' has no export named '${exportName}'.`,
      code: OPTION_EXPORT_NOT_FOUND,
    });
  }
  return { project: { module, exportName }, diagnostics };
}


connection.onRequest("closeProject", (params: { projectHandle: string }) => {
  projects.delete(params.projectHandle);
  return null;
});

connection.onRequest("transform", (params: { fileName: string; content: string; projectHandle: string }): unknown => {
  if (!projects.has(params.projectHandle)) {
    throw new ResponseError(ErrorCodes.InvalidParams, `Unknown project: ${params.projectHandle}`);
  }
  const project = projects.get(params.projectHandle);
  // Without usable options, still produce valid (empty) TypeScript.
  if (!project) return { text: "export {};\n", extension: ".ts", mappings: [] };
  return transform(params.content, {
    moduleSpecifier: specifier(params.fileName, project.module),
    exportName: project.exportName,
  });
});

/** A relative module specifier from a Markdown file to the module. */
function specifier(fileName: string, module: string): string {
  let path = relative(dirname(fileName), module).split(sep).join("/");
  if (!path.startsWith(".")) path = `./${path}`;
  return path;
}

connection.listen();
