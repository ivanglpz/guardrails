export interface Shard {
  readonly index: number;
  readonly count: number;
}

export const SHARD_FILE_THRESHOLD = 400;
export const DEFAULT_SHARDS = 3;
export const SOURCE_EXTENSIONS: readonly string[] = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"];

export function parseShard(text: string): Shard | null {
  const match = /^(\d+)\/(\d+)$/.exec(text.trim());
  const index = match === null ? -1 : Number(match[1]);
  const count = match === null ? 0 : Number(match[2]);
  return count >= 1 && index < count ? { index, count } : null;
}

export function pickShard(files: readonly string[], shard: Shard): readonly string[] {
  return files.toSorted().filter((_, position) => position % shard.count === shard.index);
}

export function shardsFor(sourceFiles: number): number {
  return sourceFiles >= SHARD_FILE_THRESHOLD ? DEFAULT_SHARDS : 1;
}

export function isSourceFile(file: string): boolean {
  return SOURCE_EXTENSIONS.some((extension) => file.endsWith(extension));
}
