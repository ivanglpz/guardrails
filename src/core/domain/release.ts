export type Bump = "major" | "minor" | "patch";

export interface Version {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

export interface ReleasePlan {
  readonly base: string;
  readonly bump: Bump | null;
  readonly next: string | null;
}

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)$/;
const CONVENTIONAL = /^(\w+)(?:\([^)]*\))?(!)?:\s/;
const BREAKING_FOOTER = /^BREAKING[ -]CHANGE:/m;
const PATCH_TYPES: readonly string[] = ["fix", "perf", "revert"];

export function parseVersion(text: string): Version | null {
  const match = VERSION.exec(text.trim());
  return match === null ? null : { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

export function formatVersion(version: Version): string {
  return `${String(version.major)}.${String(version.minor)}.${String(version.patch)}`;
}

export function compareVersions(a: Version, b: Version): number {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}

export function highestVersion(texts: readonly string[]): Version | null {
  return texts.flatMap((text) => parseVersion(text) ?? []).toSorted(compareVersions).at(-1) ?? null;
}

function bumpOfCommit(message: string): Bump | null {
  const subject = message.split("\n")[0] ?? "";
  const match = CONVENTIONAL.exec(subject);
  if (match === null) return null;
  if (match[2] === "!" || BREAKING_FOOTER.test(message)) return "major";
  const type = match[1] ?? "";
  if (type === "feat") return "minor";
  return PATCH_TYPES.includes(type) ? "patch" : null;
}

const RANK: Readonly<Record<Bump, number>> = { major: 3, minor: 2, patch: 1 };

export function bumpOf(messages: readonly string[]): Bump | null {
  return messages.map(bumpOfCommit).reduce<Bump | null>((best, bump) => (bump !== null && (best === null || RANK[bump] > RANK[best]) ? bump : best), null);
}

export function applyBump(base: Version, bump: Bump): Version {
  const effective: Bump = bump === "major" && base.major === 0 ? "minor" : bump;
  if (effective === "major") return { major: base.major + 1, minor: 0, patch: 0 };
  return effective === "minor" ? { major: base.major, minor: base.minor + 1, patch: 0 } : { ...base, patch: base.patch + 1 };
}

export function planRelease(published: string | null, tagged: string | null, messages: readonly string[]): ReleasePlan {
  const base = highestVersion([published ?? "", tagged ?? ""]) ?? { major: 0, minor: 0, patch: 0 };
  const bump = bumpOf(messages);
  return { base: formatVersion(base), bump, next: bump === null ? null : formatVersion(applyBump(base, bump)) };
}
