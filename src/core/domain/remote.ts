export function parseRemote(url: string): { readonly owner: string; readonly repo: string } | null {
  const match = /github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url.trim());
  return match === null ? null : { owner: match[1] ?? "", repo: match[2] ?? "" };
}
