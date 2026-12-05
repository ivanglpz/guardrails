export interface ImportRef {
  readonly specifier: string;
  readonly line: number;
}

export interface GraphEdge {
  readonly to: string;
  readonly line: number;
}

export type ImportGraph = ReadonlyMap<string, readonly GraphEdge[]>;

export interface CycleEdge {
  readonly file: string;
  readonly line: number;
  readonly to: string;
}

const STATIC_IMPORT = /(?:^|[;{}\s])(?:import|export)\s+(type\s+)?([^;'"`]*?)\bfrom\s*(['"])([^'"\n]+)\3/g;
const SIDE_EFFECT_IMPORT = /(?:^|[;{}\s])import\s*(['"])([^'"\n]+)\1/g;
const DYNAMIC_IMPORT = /\bimport\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g;

export function maskComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (match) => match.replace(/[^\n]/g, " "));
}

function lineAt(text: string, index: number): number {
  return text.slice(0, index).split("\n").length;
}

function onlyTypeSpecifiers(clause: string): boolean {
  const braces = /^\s*\{([^}]*)\}\s*$/.exec(clause);
  if (braces === null) return false;
  const names = (braces[1] ?? "").split(",").map((name) => name.trim()).filter((name) => name !== "");
  return names.length > 0 && names.every((name) => name.startsWith("type "));
}

export function extractImports(source: string): readonly ImportRef[] {
  const text = maskComments(source);
  const statics = [...text.matchAll(STATIC_IMPORT)]
    .filter((match) => match[1] === undefined && !onlyTypeSpecifiers(match[2] ?? ""))
    .map((match) => ({ specifier: match[4] ?? "", line: lineAt(text, match.index + match[0].search(/\S/)) }));
  const sideEffects = [...text.matchAll(SIDE_EFFECT_IMPORT)].map((match) => ({ specifier: match[2] ?? "", line: lineAt(text, match.index + match[0].search(/\S/)) }));
  const dynamics = [...text.matchAll(DYNAMIC_IMPORT)].map((match) => ({ specifier: match[2] ?? "", line: lineAt(text, match.index) }));
  return [...statics, ...sideEffects, ...dynamics].filter((ref) => ref.specifier !== "");
}

interface Tarjan {
  readonly order: Map<string, number>;
  readonly low: Map<string, number>;
  readonly top: Map<string, Frame | null>;
  readonly component: Map<string, number>;
  readonly size: Map<number, number>;
}

interface Frame {
  readonly node: string;
  readonly below: Frame | null;
}

function popComponent(state: Tarjan, root: string): void {
  const id = state.size.size;
  const pop = (frame: Frame | null): void => {
    if (frame === null) return;
    state.component.set(frame.node, id);
    state.size.set(id, (state.size.get(id) ?? 0) + 1);
    if (frame.node === root) {
      state.top.set("top", frame.below);
      return;
    }
    pop(frame.below);
  };
  pop(state.top.get("top") ?? null);
}

function visit(graph: ImportGraph, state: Tarjan, node: string): void {
  const index = state.order.size;
  state.order.set(node, index);
  state.low.set(node, index);
  state.top.set("top", { node, below: state.top.get("top") ?? null });
  (graph.get(node) ?? []).forEach((edge) => {
    if (!graph.has(edge.to)) return;
    if (!state.order.has(edge.to)) {
      visit(graph, state, edge.to);
      state.low.set(node, Math.min(state.low.get(node) ?? index, state.low.get(edge.to) ?? index));
      return;
    }
    if (!state.component.has(edge.to)) state.low.set(node, Math.min(state.low.get(node) ?? index, state.order.get(edge.to) ?? index));
  });
  if (state.low.get(node) === index) popComponent(state, node);
}

export function findCycleEdges(graph: ImportGraph): readonly CycleEdge[] {
  const state: Tarjan = { order: new Map(), low: new Map(), top: new Map(), component: new Map(), size: new Map() };
  [...graph.keys()].forEach((node) => {
    if (!state.order.has(node)) visit(graph, state, node);
  });
  return [...graph.entries()].flatMap(([file, edges]) =>
    edges
      .filter((edge) => graph.has(edge.to) && state.component.get(edge.to) === state.component.get(file) && (edge.to === file || (state.size.get(state.component.get(file) ?? -1) ?? 0) > 1))
      .map((edge) => ({ file, line: edge.line, to: edge.to })),
  );
}

export function cycleMessage(edge: CycleEdge): string {
  return `Dependency cycle detected: ${edge.file} imports ${edge.to}, which leads back to ${edge.file}.`;
}
