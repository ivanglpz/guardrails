export function stripJsonComments(source: string): string {
  const out: string[] = [];
  let index = 0;
  let inString = false;
  while (index < source.length) {
    const char = source.charAt(index);
    const next = source.charAt(index + 1);
    if (inString) {
      out.push(char);
      if (char === "\\") {
        out.push(next);
        index += 2;
        continue;
      }
      if (char === '"') inString = false;
      index += 1;
      continue;
    }
    if (char === '"') {
      inString = true;
      out.push(char);
      index += 1;
      continue;
    }
    if (char === "/" && next === "/") {
      const end = source.indexOf("\n", index);
      index = end === -1 ? source.length : end;
      continue;
    }
    if (char === "/" && next === "*") {
      const end = source.indexOf("*/", index + 2);
      index = end === -1 ? source.length : end + 2;
      continue;
    }
    out.push(char);
    index += 1;
  }
  return out.join("").replace(/,(\s*[}\]])/g, "$1");
}

export function parseJsonc(source: string): unknown {
  try {
    return JSON.parse(stripJsonComments(source));
  } catch {
    return null;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function stringifyJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function parseStrictJson(source: string): unknown {
  const parsed: unknown = JSON.parse(source);
  return parsed;
}
