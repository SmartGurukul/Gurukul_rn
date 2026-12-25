import { edgeId, MAX_EDGES, MAX_NODES, MAX_STEPS, normalizeVisual, stepCount, visibleAtStep } from '../utils/tutorVisual';

const good = {
  title: 'Photosynthesis',
  kind: 'flow',
  nodes: [
    { id: 'sun', label: 'Sunlight', x: 15, y: 20, shape: 'circle' },
    { id: 'leaf', label: 'Leaf', x: 50, y: 50, emphasis: true },
    { id: 'glu', label: 'Glucose', x: 85, y: 50, shape: 'pill' },
  ],
  edges: [
    { from: 'sun', to: 'leaf', label: 'energy' },
    { from: 'leaf', to: 'glu' },
  ],
  reveal: [['sun'], ['leaf', 'edge:sun-leaf'], ['glu', 'edge:leaf-glu']],
  caption: 'The leaf turns sunlight into food.',
};

describe('normalizeVisual', () => {
  it('accepts and normalises a valid spec', () => {
    const v = normalizeVisual(good);
    expect(v).not.toBeNull();
    expect(v!.nodes).toHaveLength(3);
    expect(v!.edges).toHaveLength(2);
    expect(v!.nodes[0].shape).toBe('circle');
    expect(v!.nodes[1].emphasis).toBe(true);
    expect(v!.edges[1].arrow).toBe(true); // defaults to true
    expect(v!.reveal).toHaveLength(3);
  });

  it('returns null for junk or no drawable nodes', () => {
    expect(normalizeVisual(null)).toBeNull();
    expect(normalizeVisual('nope')).toBeNull();
    expect(normalizeVisual({ kind: 'flow', nodes: [], edges: [] })).toBeNull();
    expect(normalizeVisual({ kind: 'flow', nodes: [{ id: 'a' }] })).toBeNull(); // no label
  });

  it('drops edges that dangle, duplicate nodes, and clamps coords', () => {
    const v = normalizeVisual({
      kind: 'weird',
      nodes: [
        { id: 'a', label: 'A', x: -10, y: 200 },
        { id: 'a', label: 'dup', x: 5, y: 5 },
        { id: 'b', label: 'B', x: 50, y: 50 },
      ],
      edges: [
        { from: 'a', to: 'ghost' }, // dangling
        { from: 'a', to: 'b' },
      ],
    });
    expect(v).not.toBeNull();
    expect(v!.kind).toBe('flow'); // unknown kind -> default
    expect(v!.nodes).toHaveLength(2); // dup collapsed
    expect(v!.nodes[0].x).toBe(0); // clamped from -10
    expect(v!.nodes[0].y).toBe(100); // clamped from 200
    expect(v!.edges).toHaveLength(1); // dangling dropped
  });

  it('caps nodes, edges and reveal steps', () => {
    const nodes = Array.from({ length: 20 }, (_, i) => ({ id: `n${i}`, label: `N${i}`, x: i, y: i }));
    const edges = Array.from({ length: 20 }, (_, i) => ({ from: `n${i}`, to: `n${(i + 1) % 20}` }));
    const reveal = Array.from({ length: 20 }, (_, i) => [`n${i}`]);
    const v = normalizeVisual({ kind: 'flow', nodes, edges, reveal });
    expect(v!.nodes.length).toBeLessThanOrEqual(MAX_NODES);
    expect(v!.edges.length).toBeLessThanOrEqual(MAX_EDGES);
    expect(v!.reveal!.length).toBeLessThanOrEqual(MAX_STEPS);
  });
});

describe('reveal helpers', () => {
  const v = normalizeVisual(good)!;

  it('edgeId matches the reveal convention', () => {
    expect(edgeId({ from: 'sun', to: 'leaf' })).toBe('edge:sun-leaf');
  });

  it('reveals step by step, cumulatively', () => {
    expect(stepCount(v)).toBe(3);
    const s0 = visibleAtStep(v, 0);
    expect(s0.has('sun')).toBe(true);
    expect(s0.has('leaf')).toBe(false);
    const s1 = visibleAtStep(v, 1);
    expect(s1.has('sun')).toBe(true);
    expect(s1.has('leaf')).toBe(true);
    expect(s1.has('edge:sun-leaf')).toBe(true);
    expect(s1.has('glu')).toBe(false);
    const s2 = visibleAtStep(v, 2);
    expect(s2.has('glu')).toBe(true);
  });

  it('shows everything when there is no reveal', () => {
    const flat = normalizeVisual({ ...good, reveal: undefined })!;
    expect(stepCount(flat)).toBe(1);
    const vis = visibleAtStep(flat, 0);
    expect(vis.size).toBe(flat.nodes.length + flat.edges.length);
  });
});
