/**
 * A quick textual check that `source` may export `name`. It errs on the side
 * of "yes": any `export *` counts, and a wrong answer only costs a clearer
 * message, since the generated import fails to type-check anyway.
 */
export function mayExport(source: string, name: string): boolean {
  if (/\bexport\s*\*/.test(source)) return true;
  if (name === "default") return /\bexport\s+default\b|\bas\s+default\b/.test(source);
  const escaped = name.replace(/[$]/g, "\\$");
  const declaration = new RegExp(`\\bexport\\s+(?:declare\\s+)?(?:const|let|var|function|class)\\s+${escaped}\\b`);
  const list = new RegExp(`\\bexport\\s*(?:type\\s*)?\\{[^}]*\\b${escaped}\\b[^}]*\\}`);
  return declaration.test(source) || list.test(source);
}
