const DIRECTIVE = /eslint-disable(?:-next-line|-line)?\b/;
const REASON = /\s--\s+\S/;
const TOKEN = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\/\/([^\n]*)|\/\*([\s\S]*?)\*\//g;

export interface DisableLine {
  readonly line: number;
  readonly hasReason: boolean;
}

export function findDisableDirectives(text: string): readonly DisableLine[] {
  return [...text.matchAll(TOKEN)].flatMap((match) => {
    const body = match[1] ?? match[2];
    if (body === undefined || !DIRECTIVE.test(body)) return [];
    return [{ line: text.slice(0, match.index).split("\n").length, hasReason: REASON.test(body) }];
  });
}
