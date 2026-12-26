import type { TutorScene, TutorVisual, TutorVisualEdge, TutorVisualKind, TutorVisualNode, TutorVisualShape } from '../api/types';

/**
 * Client-side guard for a tutor-sent concept diagram (docs/features/ai-tutor-concept-diagrams). The
 * server validates too, but a malformed `visual` must never break a reply, so we normalise defensively
 * and return null on anything we can't render. Limits match the spec: small enough for a phone.
 */
export const MAX_NODES = 8;
export const MAX_EDGES = 10;
export const MAX_STEPS = 5;
const LABEL_MAX = 24;
const CAPTION_MAX = 80;
const TITLE_MAX = 40;

const KINDS: TutorVisualKind[] = ['flow', 'labeled', 'steps', 'cycle', 'compare'];
const SHAPES: TutorVisualShape[] = ['box', 'circle', 'pill'];

function clampCoord(n: unknown): number {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : 0;
  return Math.max(0, Math.min(100, v));
}

function str(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t ? t.slice(0, max) : undefined;
}

/** The canonical id for an edge, used in `reveal` groups. */
export function edgeId(edge: Pick<TutorVisualEdge, 'from' | 'to'>): string {
  return `edge:${edge.from}-${edge.to}`;
}

function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

/** Parse an animated scene spec, or null if it isn't a kind we can play. */
function normalizeScene(raw: unknown): TutorScene | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  if (s.kind === 'projectile') {
    return {
      kind: 'projectile',
      speed: num(s.speed),
      angleDeg: num(s.angleDeg),
      gravity: num(s.gravity),
      labels: s.labels === false ? false : undefined,
    };
  }
  return null;
}

/** Parse and normalise an unknown value into a renderable TutorVisual, or null if it isn't one. */
export function normalizeVisual(raw: unknown): TutorVisual | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Record<string, unknown>;

  const scene = normalizeScene(v.scene);
  const kind = (KINDS as string[]).includes(v.kind as string) ? (v.kind as TutorVisualKind) : 'flow';

  const rawNodes = Array.isArray(v.nodes) ? v.nodes : [];
  const nodes: TutorVisualNode[] = [];
  const ids = new Set<string>();
  for (const n of rawNodes) {
    if (nodes.length >= MAX_NODES) break;
    if (!n || typeof n !== 'object') continue;
    const node = n as Record<string, unknown>;
    const id = str(node.id, 40);
    const label = str(node.label, LABEL_MAX);
    if (!id || !label || ids.has(id)) continue;
    ids.add(id);
    nodes.push({
      id,
      label,
      x: clampCoord(node.x),
      y: clampCoord(node.y),
      shape: (SHAPES as string[]).includes(node.shape as string) ? (node.shape as TutorVisualShape) : 'box',
      emphasis: node.emphasis === true,
    });
  }
  if (nodes.length === 0) {
    // A scene plays on its own, with no node diagram; without one there's nothing to draw.
    return scene
      ? { title: str(v.title, TITLE_MAX), kind, nodes: [], edges: [], caption: str(v.caption, CAPTION_MAX), scene }
      : null;
  }

  const rawEdges = Array.isArray(v.edges) ? v.edges : [];
  const edges: TutorVisualEdge[] = [];
  for (const e of rawEdges) {
    if (edges.length >= MAX_EDGES) break;
    if (!e || typeof e !== 'object') continue;
    const edge = e as Record<string, unknown>;
    const from = str(edge.from, 40);
    const to = str(edge.to, 40);
    if (!from || !to || !ids.has(from) || !ids.has(to)) continue; // dangling edge
    edges.push({ from, to, label: str(edge.label, LABEL_MAX), arrow: edge.arrow !== false });
  }

  const validIds = new Set<string>([...ids, ...edges.map(edgeId)]);
  let reveal: string[][] | undefined;
  if (Array.isArray(v.reveal)) {
    reveal = [];
    for (const group of v.reveal) {
      if (reveal.length >= MAX_STEPS) break;
      if (!Array.isArray(group)) continue;
      const g = group.filter((id): id is string => typeof id === 'string' && validIds.has(id));
      if (g.length > 0) reveal.push(g);
    }
    if (reveal.length === 0) reveal = undefined;
  }

  return {
    title: str(v.title, TITLE_MAX),
    kind,
    nodes,
    edges,
    reveal,
    caption: str(v.caption, CAPTION_MAX),
    scene: scene ?? undefined,
  };
}

/**
 * The set of element ids visible at a given reveal step (0-based). Elements not named in any reveal
 * group are always visible. With no `reveal`, everything is visible from the start.
 */
export function visibleAtStep(visual: TutorVisual, step: number): Set<string> {
  const all = new Set<string>([...visual.nodes.map((n) => n.id), ...visual.edges.map(edgeId)]);
  if (!visual.reveal || visual.reveal.length === 0) return all;
  const staged = new Set<string>(visual.reveal.flat());
  const visible = new Set<string>();
  // Unstaged elements are always on.
  for (const id of all) if (!staged.has(id)) visible.add(id);
  for (let i = 0; i <= step && i < visual.reveal.length; i += 1) {
    for (const id of visual.reveal[i]) visible.add(id);
  }
  return visible;
}

/** How many reveal steps this diagram has (1 when it reveals everything at once). */
export function stepCount(visual: TutorVisual): number {
  return visual.reveal && visual.reveal.length > 0 ? visual.reveal.length : 1;
}
