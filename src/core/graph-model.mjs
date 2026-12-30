/** This pure factory is also embedded in the classic, offline player script. */
export function createGraphModel() {
  const eps = 1e-9;
  const round = n => Number(n.toPrecision(13));
  const initial = p => Number.isFinite(p.value) ? p.value : (p.min + p.max) / 2;
  const defaults = graph => Object.fromEntries((graph.params || []).map(p => [p.name, initial(p)]));
  const gcd = (a, b) => b ? gcd(b, a % b) : a;
  function pi(value, tex = false, digits = 2) {
    if (!Number.isFinite(value)) return '—';
    if (Math.abs(value) < eps) return '0';
    for (let denominator = 1; denominator <= 120; denominator++) {
      const numerator = Math.round(value * denominator / Math.PI);
      if (Math.abs(numerator * Math.PI / denominator - value) > eps) continue;
      const sign = numerator < 0 ? '-' : '';
      const factor = gcd(Math.abs(numerator), denominator);
      const n = Math.abs(numerator) / factor, d = denominator / factor;
      const top = (n === 1 ? '' : String(n)) + (tex ? '\\pi' : 'π');
      if (d === 1) return sign + top;
      return sign + (tex ? '\\frac{' + top + '}{' + d + '}' : top + '/' + d);
    }
    return String(Number(value.toFixed(digits)));
  }

  function bounds(graph, p, params) {
    let lo = p.min, hi = p.max;
    for (const c of graph.constraints || []) {
      const gap = c.gap ?? Math.max(...graph.params.filter(v => [c.lower, c.upper].includes(v.name)).map(v => v.step || 0.05));
      if (p.name === c.lower) hi = Math.min(hi, params[c.upper] - gap);
      if (p.name === c.upper) lo = Math.max(lo, params[c.lower] + gap);
    }
    return [round(lo), round(hi)];
  }

  // Clamp on the original lattice, not a new grid anchored at a moving bound.
  function valueFor(graph, p, params, requested) {
    const [lo, hi] = bounds(graph, p, params);
    if (lo > hi || !Number.isFinite(requested)) return params[p.name];
    if (p.values?.length) {
      let best = params[p.name], distance = Infinity;
      for (const v of p.values) {
        if (v < lo - eps || v > hi + eps) continue;
        if (Math.abs(v - requested) < distance) {
          best = v;
          distance = Math.abs(best - requested);
        }
      }
      return best;
    }
    const step = p.step || 0.05;
    const min = Math.ceil((lo - p.min) / step - eps), max = Math.floor((hi - p.min) / step + eps);
    if (min > max) return params[p.name];
    const i = Math.min(max, Math.max(min, Math.round((requested - p.min) / step)));
    const value = round(p.min + step * i);
    return Math.abs(value) < eps ? 0 : value;
  }

  function violation(graph, values) {
    for (const p of graph.params || []) {
      const v = values[p.name];
      if (!Number.isFinite(v) || v < p.min - eps || v > p.max + eps) return p.name + ' 超出范围';
      if (p.values && !p.values.some(t => Math.abs(t - v) < eps)) return p.name + ' 不在指定刻度上';
    }
    for (const c of graph.constraints || []) {
      const minGap = c.gap ?? Math.max(...graph.params.filter(p => [c.lower,c.upper].includes(p.name)).map(p => p.step || 0.05));
      if (values[c.upper] - values[c.lower] < minGap - eps) return c.lower + ' 与 ' + c.upper + ' 的间距应至少为 ' + minGap;
    }
    return '';
  }

  function sineTex(values, paint = (_, text) => text) {
    const { A = 1, w = 1, phi = 0 } = values;
    if (!A) return 'y=0';
    const coeff = (k, x) => x === 1 ? '' : x === -1 ? '-' : paint(k, String(round(x)));
    const offset = Math.abs(phi) < eps ? '' : (phi < 0 ? '-' : '+') + paint('phi', pi(Math.abs(phi), true));
    return 'y=' + coeff('A', A) + '\\sin' + (offset ? '\\left(' : ' ') + coeff('w', w) + 'x' + offset + (offset ? '\\right)' : '');
  }

  // Old lessons with a stated strict order can use the new drag guard without being rewritten.
  function forSlide(slide) {
    const g = slide.graph || {};
    const [p1, p2] = ['x1', 'x2'].map(name => g.params?.find(p => p.name === name));
    if (!g.constraints && p1 && p2 && /x_?\{?1\}?\s*<\s*x_?\{?2/.test(slide.task || '') &&
        initial(p1) < initial(p2)) {
      return { ...g, constraints: [{ lower: 'x1', upper: 'x2', gap: Math.min(initial(p2) - initial(p1), Math.max(p1.step || .05, p2.step || .05)) }] };
    }
    return g;
  }
  return { initial, defaults, pi, bounds, valueFor, violation, sineTex, forSlide };
}
export const graphModel = createGraphModel();
