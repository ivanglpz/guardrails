import { BASELINE_PATH, parseBaseline, serializeBaseline } from "../domain/ratchet.js";
import type { Baseline } from "../domain/ratchet.js";
import type { Change } from "../domain/types.js";
import { readJsonRecord, writeManaged } from "./fs.js";

export function readBaseline(root: string): Baseline {
  return parseBaseline(readJsonRecord(root, BASELINE_PATH));
}

export function writeBaseline(root: string, baseline: Baseline): Change {
  return writeManaged(root, BASELINE_PATH, serializeBaseline(baseline));
}
