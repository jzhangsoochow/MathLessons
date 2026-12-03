/* ==========================================================================
   Math Lesson Studio · Interactive Slide Player Runtime (Zero external deps)
   Features:
     - 1280x720 scaled logical stage (projection-safe >=18px body / >=20px math)
     - Safe math expression parser (identical to src/core/expr.mjs, no eval)
     - High-DPI coordinate plane: adaptive 1/2/5 & pi ticks, equalAspect,
       pan/zoom, hover readout, world-coord freehand draw/erase, answer overlay,
       parameter sliders + auto-animate + ghost trace, curve trace animation
     - Step-by-step reveal + auto-play + linked graph + scratchpad
     - Instant-feedback quiz (single / multi / judge) with animations
     - Per-slide global ink annotation overlay
     - Animations strictly clamped to 0.3s-0.8s, skippable / replayable / toggleable
   ========================================================================== */

(function (global) {
  'use strict';

  const STAGE_W = 1280;
  const STAGE_H = 720;
  const CURVE_COLORS = ['#4338ca', '#e11d48', '#0d9488', '#d97706', '#7c3aed', '#0284c7'];
  const PARAM_COLORS = ['#e11d48', '#0d9488', '#d97706', '#7c3aed', '#0284c7', '#db2777'];

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const esc = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  const fmt = (v, d = 2) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
    const p = Math.pow(10, d);
    let r = Math.round(v * p) / p;
    if (Object.is(r, -0)) r = 0;
    return String(r);
  };
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const el = (html) => {
    const t = document.createElement('template');
    t.innerHTML = String(html).trim();
    return t.content.firstElementChild;
  };

  /* -------------------- Safe Math Expression Compiler -------------------- */
  const CONSTS = { pi: Math.PI, PI: Math.PI, e: Math.E, E: Math.E };
  const FUNCS = {
    sin: Math.sin, cos: Math.cos, tan: Math.tan,
    asin: Math.asin, acos: Math.acos, atan: Math.atan,
    sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs,
    ln: Math.log, lg: Math.log10,
    log: (a, b) => (b === undefined ? Math.log10(a) : Math.log(b) / Math.log(a)),
    exp: Math.exp, floor: Math.floor, ceil: Math.ceil, round: Math.round,
    sign: Math.sign, min: Math.min, max: Math.max, pow: Math.pow,
  };

  function compileExpr(input) {
    if (typeof input === 'number') return () => input;
    const src = String(input ?? '').trim();
    if (!src) return () => NaN;

    const raw = [];
    let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] || ''))) {
        const s = i; let dot = false;
        while (i < src.length && (/[0-9]/.test(src[i]) || (!dot && src[i] === '.'))) {
          if (src[i] === '.') dot = true; i++;
        }
        if ((src[i] === 'e' || src[i] === 'E') && /[+\-0-9]/.test(src[i + 1] || '')) {
          const es = i; i++;
          if (src[i] === '+' || src[i] === '-') i++;
          if (/[0-9]/.test(src[i] || '')) { while (i < src.length && /[0-9]/.test(src[i])) i++; }
          else i = es;
        }
        raw.push({ t: 'n', v: Number(src.slice(s, i)) });
        continue;
      }
      if (/[a-zA-Z_]/.test(ch)) {
        const s = i; while (i < src.length && /[a-zA-Z0-9_]/.test(src[i])) i++;
        raw.push({ t: 'id', v: src.slice(s, i) }); continue;
      }
      if (ch === 'π') { raw.push({ t: 'id', v: 'pi' }); i++; continue; }
      if (ch === '×' || ch === '·') { raw.push({ t: 'op', v: '*' }); i++; continue; }
      if (ch === '÷') { raw.push({ t: 'op', v: '/' }); i++; continue; }
      if (ch === '−') { raw.push({ t: 'op', v: '-' }); i++; continue; }
      if ('+-*/^'.includes(ch)) { raw.push({ t: 'op', v: ch }); i++; continue; }
      if (ch === '(' || ch === ')' || ch === ',') { raw.push({ t: ch, v: ch }); i++; continue; }
      return () => NaN;
    }

    const toks = [];
    for (let k = 0; k < raw.length; k++) {
      const cur = raw[k], prev = toks[toks.length - 1];
      if (prev) {
        const isFn = prev.t === 'id' && Object.prototype.hasOwnProperty.call(FUNCS, prev.v);
        const is1Var = prev.t === 'id' && prev.v.length === 1 && !isFn;
        const isMVar = prev.t === 'id' && prev.v.length > 1 && !isFn;
        const shouldMul =
          (prev.t === 'n' && (cur.t === 'id' || cur.t === '(')) ||
          (prev.t === ')' && (cur.t === 'n' || cur.t === 'id' || cur.t === '(')) ||
          (is1Var && (cur.t === 'id' || cur.t === '(')) ||
          (isMVar && cur.t === 'id');
        if (shouldMul) toks.push({ t: 'op', v: '*' });
      }
      toks.push(cur);
    }

    let p = 0;
    const peek = () => toks[p];
    const next = () => toks[p++];
    function add() {
      let l = mul();
      while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
        const op = next().v; l = { t: 'b', op, l, r: mul() };
      }
      return l;
    }
    function mul() {
      let l = unary();
      while (peek() && peek().t === 'op' && (peek().v === '*' || peek().v === '/')) {
        const op = next().v; l = { t: 'b', op, l, r: unary() };
      }
      return l;
    }
    function unary() {
      if (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) {
        const op = next().v; const a = unary(); return op === '-' ? { t: 'neg', a } : a;
      }
      return pow();
    }
    function pow() {
      const b = prim();
      if (peek() && peek().t === 'op' && peek().v === '^') { next(); return { t: 'b', op: '^', l: b, r: unary() }; }
      return b;
    }
    function prim() {
      const tk = peek(); if (!tk) return { t: 'n', v: NaN };
      if (tk.t === 'n') { next(); return tk; }
      if (tk.t === 'id') {
        next();
        if (peek() && peek().t === '(' && Object.prototype.hasOwnProperty.call(FUNCS, tk.v)) {
          next();
          const args = [];
          if (peek() && peek().t !== ')') {
            args.push(add());
            while (peek() && peek().t === ',') { next(); args.push(add()); }
          }
          if (peek() && peek().t === ')') next();
          return { t: 'call', fn: FUNCS[tk.v], args };
        }
        if (Object.prototype.hasOwnProperty.call(CONSTS, tk.v)) return { t: 'n', v: CONSTS[tk.v] };
        return { t: 'var', v: tk.v };
      }
      if (tk.t === '(') {
        next(); const e = add(); if (peek() && peek().t === ')') next(); return e;
      }
      next(); return { t: 'n', v: NaN };
    }

    const ast = add();
    function ev(n, sc) {
      switch (n.t) {
        case 'n': return n.v;
        case 'var': return typeof sc[n.v] === 'number' ? sc[n.v] : NaN;
        case 'neg': return -ev(n.a, sc);
        case 'b': {
          const l = ev(n.l, sc), r = ev(n.r, sc);
          if (n.op === '+') return l + r;
          if (n.op === '-') return l - r;
          if (n.op === '*') return l * r;
          if (n.op === '/') return r === 0 ? NaN : l / r;
          if (n.op === '^') return Math.pow(l, r);
          return NaN;
        }
        case 'call': return n.fn(...n.args.map((a) => ev(a, sc)));
        default: return NaN;
      }
    }
    return (sc) => { const v = ev(ast, sc || {}); return Number.isFinite(v) ? v : NaN; };
  }

  /* -------------------- Rich Text & Math Rendering -------------------- */
  const TEX_MAP = {
    '\\displaystyle': '', '\\left': '', '\\right': '', '\\cdots': '⋯', '\\ldots': '…', '\\dots': '…',
    '\\cdot': '·', '\\times': '×', '\\div': '÷', '\\pm': '±', '\\mp': '∓',
    '\\pi': 'π', '\\omega': 'ω', '\\varphi': 'φ', '\\phi': 'φ', '\\Delta': 'Δ',
    '\\alpha': 'α', '\\beta': 'β', '\\gamma': 'γ', '\\theta': 'θ', '\\lambda': 'λ',
    '\\mu': 'μ', '\\sigma': 'σ', '\\leqslant': '≤', '\\geqslant': '≥', '\\leq': '≤',
    '\\geq': '≥', '\\le': '≤', '\\ge': '≥', '\\neq': '≠', '\\ne': '≠',
    '\\infty': '∞', '\\in': '∈', '\\notin': '∉', '\\to': '→', '\\rightarrow': '→',
    '\\Rightarrow': '⇒', '\\Leftrightarrow': '⇔', '\\Longleftrightarrow': '⟺', '\\iff': '⇔', '\\approx': '≈',
    '\\forall': '∀', '\\exists': '∃', '\\cup': '∪', '\\cap': '∩', '\\subseteq': '⊆',
    '\\subset': '⊂', '\\angle': '∠', '\\triangle': '△', '\\circ': '°', '\\perp': '⊥', '\\parallel': '∥',
    '\\qquad': '\u2003\u2003', '\\quad': '\u2003', '\\,': ' ', '\\;': ' ', '\\:': ' ', '\\ ': ' ',
    '\\lim': 'lim', '\\sin': 'sin', '\\cos': 'cos', '\\tan': 'tan', '\\ln': 'ln',
    '\\log': 'log', '\\lg': 'lg', '\\{': '{', '\\}': '}', '\\lvert': '|', '\\rvert': '|',
    '\\mathbf': '', '\\mathrm': '',
  };
  const TEX_KEYS = Object.keys(TEX_MAP).sort((a, b) => b.length - a.length);
  const TEX_SETS = { R: 'ℝ', N: 'ℕ', Z: 'ℤ', Q: 'ℚ', C: 'ℂ' };

  function texFallback(tex) {
    let s = esc(tex);
    s = s.replace(/\\mathbb\s*(?:\{\s*([RNZQC])\s*\}|([RNZQC]))/g,
      (_, grouped, token) => TEX_SETS[grouped || token]);
    s = s.replace(/\\textcolor\{([^{}]*)\}\{([^{}]*)\}/g, '<b style="color:$1">$2</b>');
    s = s.replace(/\\text\{([^{}]*)\}/g, '<span class="up">$1</span>');
    for (let k = 0; k < 4; k++) {
      s = s.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, '<span class="fr"><span>$1</span><span>$2</span></span>');
      s = s.replace(/\\sqrt\{([^{}]*)\}/g, '<span class="rad">√<span class="rad-body">$1</span></span>');
    }
    s = s.replace(/\\xrightarrow\{([^{}]*)\}/g, '<span class="annotated-arrow"><span>$1</span><span>⟶</span></span>');
    TEX_KEYS.forEach((k) => { s = s.split(k).join(TEX_MAP[k]); });
    s = s
      .replace(/\^\{([^{}]*)\}/g, '<sup>$1</sup>')
      .replace(/\^(-?[\w′'])/g, '<sup>$1</sup>')
      .replace(/_\{([^{}]*)\}/g, '<sub>$1</sub>')
      .replace(/_(\w)/g, '<sub>$1</sub>')
      .replace(/[{}]/g, '')
      .replace(/\\/g, '');
    return `<span class="mls-mfb">${s}</span>`;
  }

  let katexReady = typeof global.katex?.render === 'function';
  let katexLoad;

  function renderTexInto(node, tex, displayMode) {
    if (katexReady) {
      try {
        global.katex.render(tex, node, { throwOnError: false, displayMode: !!displayMode, strict: 'ignore' });
        node.dataset.done = 'k';
        return;
      } catch { /* fallback */ }
    }
    node.innerHTML = texFallback(tex);
    node.dataset.done = 'f';
  }

  function richTextPlain(t) {
    return esc(t)
      .replace(/\*\*(.+?)\*\*/g, '<mark class="mls-hl">$1</mark>')
      .replace(/\n/g, '<br>');
  }

  function richHTML(src) {
    if (src == null) return '';
    const s = String(src);
    const re = /\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g;
    const tokens = [];
    const masked = s.replace(re, (_, dispTex, inlineTex) => {
      const disp = dispTex != null;
      const tex = disp ? dispTex : inlineTex;
      const idx = tokens.push(
        `<span class="mls-math${disp ? ' mls-math-display' : ''}" data-tex="${esc(tex)}">${esc(tex)}</span>`
      ) - 1;
      return `\uE000M${idx}\uE001`;
    });
    return richTextPlain(masked).replace(/\uE000M(\d+)\uE001/g, (_, idx) => tokens[Number(idx)] || '');
  }

  function hydrateMath(root) {
    if (!root) return;
    root.querySelectorAll('.mls-math[data-tex]').forEach((node) => {
      if (node.dataset.done === 'k') return;
      if (node.dataset.done === 'f' && !katexReady) return;
      renderTexInto(node, node.dataset.tex, node.classList.contains('mls-math-display'));
    });
  }

  // Keep the immediate fallback visible until the font and stylesheet can render together.
  function loadKatexBundle(base) {
    return new Promise((resolve) => {
      let finished = false;
      let loaded = 0;
      const script = document.createElement('script');
      const style = document.createElement('link');
      const timer = setTimeout(() => finish(false), 3800);
      function finish(ok) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        if (!ok) {
          script.remove();
          style.remove();
        }
        resolve(ok);
      }
      async function ready() {
        if (++loaded !== 2 || finished) return;
        if (typeof global.katex?.render !== 'function') {
          finish(false);
          return;
        }
        try {
          await Promise.all([
            document.fonts?.load('20px KaTeX_Main'),
            document.fonts?.load('italic 20px KaTeX_Math'),
            document.fonts?.load('20px KaTeX_Size1'),
          ]);
          finish(true);
        } catch {
          finish(false);
        }
      }
      script.onload = style.onload = ready;
      script.onerror = style.onerror = () => finish(false);
      script.src = base + 'katex.min.js';
      style.rel = 'stylesheet';
      style.href = base + 'katex.min.css';
      document.head.append(style, script);
    });
  }

  function ensureKatex(onReady) {
    if (katexReady) {
      onReady?.();
      return;
    }
    if (location.protocol === 'file:') return;
    katexLoad ??= (async () => {
      for (const base of ['/vendor/katex/', 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/',
        'https://registry.npmmirror.com/katex/0.16.11/files/dist/']) {
        if (await loadKatexBundle(base)) {
          katexReady = true;
          return true;
        }
      }
      return false;
    })();
    katexLoad.then((ready) => { if (ready) onReady?.(); });
  }

  /* -------------------- Interactive Ink Layer (Global + Scratchpad) -------------------- */
  class InkCanvas {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.strokes = [];
      this.activeStroke = null;
      this.tool = opts.tool || 'pen'; // 'pen' | 'highlight' | 'erase'
      this.color = opts.color || '#e11d48';
      this.width = opts.width || 3.5;
      this.onChange = opts.onChange || null;
      this.enabled = opts.enabled !== false;
      this._bind();
      this.resize();
    }

    setStrokes(list) {
      this.strokes = Array.isArray(list) ? JSON.parse(JSON.stringify(list)) : [];
      this.render();
    }

    getStrokes() {
      return JSON.parse(JSON.stringify(this.strokes));
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(this.canvas.clientWidth || rect.width || STAGE_W));
      const h = Math.max(1, Math.round(this.canvas.clientHeight || rect.height || STAGE_H));
      this.w = w;
      this.h = h;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.render();
    }

    _pt(e) {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / (rect.width || 1)) * this.w,
        y: ((e.clientY - rect.top) / (rect.height || 1)) * this.h,
      };
    }

    _bind() {
      const down = (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        this.canvas.setPointerCapture(e.pointerId);
        const pt = this._pt(e);
        if (this.tool === 'erase') {
          this._eraseAt(pt);
          this.activeStroke = { erase: true };
          return;
        }
        this.activeStroke = {
          color: this.tool === 'highlight' ? '#facc15' : this.color,
          alpha: this.tool === 'highlight' ? 0.36 : 0.95,
          width: this.tool === 'highlight' ? 18 : this.width,
          pts: [pt],
        };
        this.strokes.push(this.activeStroke);
        this.render();
      };
      const move = (e) => {
        if (!this.activeStroke) return;
        const pt = this._pt(e);
        if (this.activeStroke.erase) {
          this._eraseAt(pt);
          return;
        }
        this.activeStroke.pts.push(pt);
        this.render();
      };
      const up = () => {
        if (!this.activeStroke) return;
        this.activeStroke = null;
        this.onChange && this.onChange(this.getStrokes());
      };
      this.canvas.addEventListener('pointerdown', down);
      this.canvas.addEventListener('pointermove', move);
      this.canvas.addEventListener('pointerup', up);
      this.canvas.addEventListener('pointercancel', up);
    }

    _eraseAt(pt) {
      const r2 = 18 * 18;
      const before = this.strokes.length;
      this.strokes = this.strokes.filter((st) =>
        !st.pts.some((p) => (p.x - pt.x) ** 2 + (p.y - pt.y) ** 2 < r2)
      );
      if (this.strokes.length !== before) {
        this.render();
        this.onChange && this.onChange(this.getStrokes());
      }
    }

    undo() {
      if (!this.strokes.length) return;
      this.strokes.pop();
      this.render();
      this.onChange && this.onChange(this.getStrokes());
    }

    clear() {
      if (!this.strokes.length) return;
      this.strokes = [];
      this.render();
      this.onChange && this.onChange(this.getStrokes());
    }

    render() {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.w, this.h);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const st of this.strokes) {
        if (!st.pts || !st.pts.length) continue;
        ctx.save();
        ctx.globalAlpha = st.alpha ?? 1;
        const playerEl = this.canvas.closest('.mls-player');
        const theme = playerEl?.dataset.theme;
        const palette = playerEl?.dataset.palette || 'obsidian';
        ctx.strokeStyle = theme === 'dark'
          ? readableChartColor(st.color || '#e11d48', theme, palette)
          : st.color || '#e11d48';
        ctx.lineWidth = st.width || 3.5;
        ctx.beginPath();
        ctx.moveTo(st.pts[0].x, st.pts[0].y);
        for (let i = 1; i < st.pts.length; i++) {
          ctx.lineTo(st.pts[i].x, st.pts[i].y);
        }
        if (st.pts.length === 1) ctx.lineTo(st.pts[0].x + 0.5, st.pts[0].y + 0.5);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  /* -------------------- Interactive Coordinate Graph Widget -------------------- */
  const chartColors = new Map();
  let colorParser;

  function readableChartColor(color, theme, palette = 'obsidian') {
    const key = theme + ':' + palette + ':' + color;
    if (chartColors.has(key)) return chartColors.get(key);
    const source = String(color);
    const match = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(source);
    let rgb;
    if (match) {
      const hex = match[1].length === 3 ? [...match[1]].map((digit) => digit + digit).join('') : match[1];
      rgb = [0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16));
    } else {
      if (!colorParser) {
        const pixel = document.createElement('canvas');
        pixel.width = pixel.height = 1;
        colorParser = pixel.getContext('2d', { willReadFrequently: true });
      }
      colorParser.clearRect(0, 0, 1, 1);
      colorParser.fillStyle = '#2563eb';
      colorParser.fillStyle = source;
      colorParser.fillRect(0, 0, 1, 1);
      rgb = Array.from(colorParser.getImageData(0, 0, 1, 1).data).slice(0, 3);
    }
    const dark = theme === 'dark';
    const warm = palette === 'warm';
    const luminance = (channels) => channels
      .map((channel) => channel / 255)
      .map((channel) => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4)
      .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
    const canvasRgb = dark
      ? (warm ? [20, 20, 19] : [14, 14, 17])
      : (warm ? [253, 251, 247] : [255, 255, 255]);
    const canvas = luminance(canvasRgb);
    const extreme = dark ? 255 : 0;
    let ratio = 0;
    let adjusted = rgb;
    for (let amount = 0; amount <= 20 && ratio < 4.6; amount++) {
      adjusted = rgb.map((value) => Math.round(value + (extreme - value) * amount / 20));
      const ink = luminance(adjusted);
      ratio = (Math.max(ink, canvas) + .05) / (Math.min(ink, canvas) + .05);
    }
    const result = '#' + adjusted.map((value) => value.toString(16).padStart(2, '0')).join('');
    chartColors.set(key, result);
    return result;
  }

  class GraphWidget {
    constructor(hostEl, cfg, player) {
      this.host = hostEl;
      this.cfg = cfg || {};
      this.player = player;
      this.initView = Object.assign({ xmin: -6, xmax: 6, ymin: -4, ymax: 4 }, this.cfg.view || {});
      this.view = { ...this.initView };
      this.params = {};
      (this.cfg.params || []).forEach((p) => {
        this.params[p.name] = Number.isFinite(p.value) ? p.value : (p.min + p.max) / 2;
      });
      this.mode = this.cfg.drawMode ? 'draw' : 'pan'; // 'pan' | 'draw' | 'erase'
      this.drawColor = '#e11d48';
      this.userStrokes = []; // stored in WORLD coordinates!
      this.ghosts = [];
      this.showAnswer = !this.cfg.drawMode;
      this.visibleStep = Infinity;
      this.hover = null;
      this.animProgress = player.animEnabled ? 0 : 1;
      this.animStart = 0;
      this.autoPlayParam = null;
      this.autoPlayDir = 1;
      this.rafId = 0;
      this.entryFrame = 0;
      this.drawFrame = 0;
      this.gridCanvas = document.createElement('canvas');
      this.gridKey = '';
      this.destroyed = false;

      this._compileCurves();
      this._buildDOM();
      this._bindPointer();
      this.resize();
      this.playEntryAnim();
    }

    _compileCurves() {
      this.compiled = (this.cfg.curves || []).map((c, idx) => {
        const kind = c.kind || 'fx';
        const color = c.color || CURVE_COLORS[idx % CURVE_COLORS.length];
        const base = { ...c, kind, color };
        if (kind === 'fx') {
          base._fn = compileExpr(c.expr);
          base._d0 = Array.isArray(c.domain) ? compileExpr(c.domain[0]) : null;
          base._d1 = Array.isArray(c.domain) ? compileExpr(c.domain[1]) : null;
        } else if (kind === 'param') {
          base._fx = compileExpr(c.x);
          base._fy = compileExpr(c.y);
          base._t0 = c.tmin !== undefined ? compileExpr(c.tmin) : () => 0;
          base._t1 = c.tmax !== undefined ? compileExpr(c.tmax) : () => Math.PI * 2;
        } else if (kind === 'seq') {
          base._fn = compileExpr(c.expr);
        } else if (kind === 'point') {
          base._fx = compileExpr(c.x);
          base._fy = compileExpr(c.y);
        } else if (kind === 'segment') {
          base._x1 = compileExpr(c.x1);
          base._y1 = compileExpr(c.y1);
          base._x2 = compileExpr(c.x2);
          base._y2 = compileExpr(c.y2);
        } else if (kind === 'vline') {
          base._fx = compileExpr(c.x);
        } else if (kind === 'hline') {
          base._fy = compileExpr(c.y);
        }
        return base;
      });
    }

    _buildDOM() {
      const hasAnswerCurves = this.compiled.some((c) => c.answer);
      this.host.innerHTML = '';
      this.wrap = el(`
        <div class="mls-graph-wrap">
          <div class="mls-graph-toolbar">
            <div class="mls-segmented mls-graph-modes" role="group" aria-label="画板工具">
              <button class="mls-gbtn" data-mode="pan" title="拖拽平移，滚轮缩放">漫游</button>
              <button class="mls-gbtn" data-mode="draw" title="在坐标系上鼠标手绘">手绘</button>
              <button class="mls-gbtn" data-mode="erase" title="擦除手绘笔迹">擦除</button>
            </div>
            <button class="mls-gbtn" data-act="clear-draw" title="清空手绘">清绘</button>
            <button class="mls-gbtn" data-act="ghost" title="保留当前曲线淡色轨迹作对比">留痕</button>
            <button class="mls-gbtn" data-act="reset-view" title="视图复位">复位</button>
            ${hasAnswerCurves ? '<button class="mls-gbtn" data-act="toggle-ans">显示答案</button>' : ''}
          </div>
          <ul class="mls-graph-legend" aria-label="图例" hidden></ul>
          <div class="mls-canvas-box">
            <canvas></canvas>
            <div class="mls-graph-tip"></div>
          </div>
        </div>
      `);
      this.host.appendChild(this.wrap);
      this.canvas = this.wrap.querySelector('canvas');
      this.ctx = this.canvas.getContext('2d', { alpha: false });
      this.tip = this.wrap.querySelector('.mls-graph-tip');
      this.legend = this.wrap.querySelector('.mls-graph-legend');
      this._syncToolbar();
      this._syncLegend();

      this.wrap.querySelector('.mls-graph-toolbar').addEventListener('click', (e) => {
        const btn = e.target.closest('button');
        if (!btn) return;
        if (btn.dataset.mode) {
          this.mode = btn.dataset.mode;
          this._syncToolbar();
        } else if (btn.dataset.act === 'clear-draw') {
          this.userStrokes = [];
          this.draw();
        } else if (btn.dataset.act === 'ghost') {
          this.ghosts.push({ params: { ...this.params } });
          if (this.ghosts.length > 4) this.ghosts.shift();
          this.draw();
        } else if (btn.dataset.act === 'reset-view') {
          this.view = { ...this.initView };
          this.draw();
        } else if (btn.dataset.act === 'toggle-ans') {
          this.showAnswer = !this.showAnswer;
          btn.textContent = this.showAnswer ? '隐藏答案' : '显示答案';
          this.resize();
          if (this.showAnswer) this.playEntryAnim();
          else this.draw();
        }
      });
    }

    _syncToolbar() {
      this.wrap.querySelector('.mls-graph-modes').style.setProperty('--mls-segment-index', ['pan', 'draw', 'erase'].indexOf(this.mode));
      this.wrap.querySelectorAll('[data-mode]').forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset.mode === this.mode));
      });
      this.canvas.style.cursor = this.mode === 'pan' ? 'grab' : 'crosshair';
    }

    _syncLegend() {
      const visible = this.compiled.filter((curve) => curve.label && this._isCurveVisible(curve)
        && ['fx', 'param', 'seq'].includes(curve.kind)).slice(0, 4);
      const signature = this.player.theme + ':' + this.player.palette + ':' + visible.map((curve) => curve.label + curve.color).join('|');
      if (this.legendSignature === signature) return;
      this.legendSignature = signature;
      this.legend.hidden = !visible.length;
      this.legend.replaceChildren(...visible.map((curve) => {
        const item = document.createElement('li');
        item.style.setProperty('--mls-series', readableChartColor(curve.color, this.player.theme, this.player.palette));
        item.textContent = curve.label;
        return item;
      }));
    }

    resize() {
      this._syncLegend();
      const box = this.wrap.querySelector('.mls-canvas-box');
      const w = Math.max(200, Math.round(box.clientWidth || 720));
      const h = Math.max(200, Math.round(box.clientHeight || 540));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      this.w = w;
      this.h = h;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this._applyEqualAspect();
      this.draw();
    }

    _applyEqualAspect() {
      if (!this.cfg.equalAspect || !this.w || !this.h) return;
      const cx = (this.view.xmin + this.view.xmax) / 2;
      const cy = (this.view.ymin + this.view.ymax) / 2;
      const dx = this.view.xmax - this.view.xmin;
      const dy = this.view.ymax - this.view.ymin;
      const scale = Math.max(dx / this.w, dy / this.h);
      this.view.xmin = cx - (scale * this.w) / 2;
      this.view.xmax = cx + (scale * this.w) / 2;
      this.view.ymin = cy - (scale * this.h) / 2;
      this.view.ymax = cy + (scale * this.h) / 2;
    }

    w2sx(x) { return ((x - this.view.xmin) / (this.view.xmax - this.view.xmin)) * this.w; }
    w2sy(y) { return ((this.view.ymax - y) / (this.view.ymax - this.view.ymin)) * this.h; }
    s2wx(sx) { return this.view.xmin + (sx / this.w) * (this.view.xmax - this.view.xmin); }
    s2wy(sy) { return this.view.ymax - (sy / this.h) * (this.view.ymax - this.view.ymin); }

    _bindPointer() {
      let dragging = false;
      let lastX = 0, lastY = 0;
      let activeStroke = null;

      const relPos = (e) => {
        const r = this.canvas.getBoundingClientRect();
        return {
          sx: ((e.clientX - r.left) / (r.width || 1)) * this.w,
          sy: ((e.clientY - r.top) / (r.height || 1)) * this.h,
        };
      };

      this.canvas.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.canvas.setPointerCapture(e.pointerId);
        const { sx, sy } = relPos(e);
        if (this.mode === 'pan') {
          dragging = true;
          lastX = sx; lastY = sy;
          this.canvas.style.cursor = 'grabbing';
        } else if (this.mode === 'draw') {
          activeStroke = { color: this.drawColor, pts: [{ x: this.s2wx(sx), y: this.s2wy(sy) }] };
          this.userStrokes.push(activeStroke);
          this.draw();
        } else if (this.mode === 'erase') {
          dragging = true;
          this._eraseWorldNear(sx, sy);
        }
      });

      this.canvas.addEventListener('pointermove', (e) => {
        const { sx, sy } = relPos(e);
        if (dragging && this.mode === 'pan') {
          const dx = ((sx - lastX) / this.w) * (this.view.xmax - this.view.xmin);
          const dy = ((sy - lastY) / this.h) * (this.view.ymax - this.view.ymin);
          this.view.xmin -= dx; this.view.xmax -= dx;
          this.view.ymin += dy; this.view.ymax += dy;
          lastX = sx; lastY = sy;
          this.draw();
        } else if (activeStroke && this.mode === 'draw') {
          activeStroke.pts.push({ x: this.s2wx(sx), y: this.s2wy(sy) });
          this.draw();
        } else if (dragging && this.mode === 'erase') {
          this._eraseWorldNear(sx, sy);
        } else if (this.mode === 'pan') {
          this._updateHover(sx, sy);
        }
      });

      const end = () => {
        dragging = false;
        activeStroke = null;
        if (this.mode === 'pan') this.canvas.style.cursor = 'grab';
      };
      this.canvas.addEventListener('pointerup', end);
      this.canvas.addEventListener('pointercancel', end);
      this.canvas.addEventListener('pointerleave', () => {
        this.hover = null;
        this.tip.style.display = 'none';
        this.draw();
      });

      this.canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        const { sx, sy } = relPos(e);
        const wx = this.s2wx(sx), wy = this.s2wy(sy);
        const factor = e.deltaY > 0 ? 1.14 : 1 / 1.14;
        this.view.xmin = wx + (this.view.xmin - wx) * factor;
        this.view.xmax = wx + (this.view.xmax - wx) * factor;
        this.view.ymin = wy + (this.view.ymin - wy) * factor;
        this.view.ymax = wy + (this.view.ymax - wy) * factor;
        this.draw();
      }, { passive: false });
    }

    _eraseWorldNear(sx, sy) {
      const r2 = 16 * 16;
      const before = this.userStrokes.length;
      this.userStrokes = this.userStrokes.filter((st) =>
        !st.pts.some((p) => (this.w2sx(p.x) - sx) ** 2 + (this.w2sy(p.y) - sy) ** 2 < r2)
      );
      if (this.userStrokes.length !== before) this.draw();
    }

    _updateHover(sx, sy) {
      const wx = this.s2wx(sx);
      let best = null;
      let bestDist = 24;
      for (const c of this.compiled) {
        if (!this._isCurveVisible(c)) continue;
        if (c.kind === 'fx') {
          const y = c._fn({ ...this.params, x: wx });
          if (Number.isFinite(y)) {
            const cy = this.w2sy(y);
            const d = Math.abs(cy - sy);
            if (d < bestDist) { bestDist = d; best = { x: wx, y, sx, sy: cy, color: c.color }; }
          }
        } else if (c.kind === 'point') {
          const px = c._fx(this.params), py = c._fy(this.params);
          if (Number.isFinite(px) && Number.isFinite(py)) {
            const d = Math.hypot(this.w2sx(px) - sx, this.w2sy(py) - sy);
            if (d < bestDist) { bestDist = d; best = { x: px, y: py, sx: this.w2sx(px), sy: this.w2sy(py), color: c.color }; }
          }
        }
      }
      this.hover = best;
      if (best) {
        this.tip.style.display = 'block';
        this.tip.textContent = `(${fmt(best.x, 2)}, ${fmt(best.y, 2)})`;
        const tipW = this.tip.offsetWidth || 132;
        const tipH = this.tip.offsetHeight || 34;
        const preferLeft = best.sx + 14 + tipW > this.w - 8;
        const left = preferLeft ? best.sx - tipW - 14 : best.sx + 14;
        const preferBelow = best.sy - tipH - 12 < 8;
        const top = preferBelow ? best.sy + 14 : best.sy - tipH - 12;
        this.tip.style.left = clamp(left, 8, Math.max(8, this.w - tipW - 8)) + 'px';
        this.tip.style.top = clamp(top, 8, Math.max(8, this.h - tipH - 8)) + 'px';
      } else {
        this.tip.style.display = 'none';
      }
      this.draw();
    }

    _isCurveVisible(c) {
      if (c.answer && !this.showAnswer) return false;
      if (Number.isFinite(c.showAtStep) && c.showAtStep > this.visibleStep) return false;
      return true;
    }

    setParam(name, val) {
      this.params[name] = Number(val);
      this.onParamChange?.(this.params);
      if (!this.drawFrame) {
        this.drawFrame = requestAnimationFrame(() => {
          this.drawFrame = 0;
          this.draw();
        });
      }
    }

    setVisibleStep(stepIndex) {
      if (this.visibleStep === stepIndex) return;
      this.visibleStep = stepIndex;
      this.resize();
      this.playEntryAnim();
    }

    toggleAutoPlay(paramName, onTick) {
      if (this.autoPlayParam === paramName) {
        this.stopAutoPlay();
        return false;
      }
      this.stopAutoPlay();
      const pDef = (this.cfg.params || []).find((p) => p.name === paramName);
      if (!pDef) return false;
      this.skipAnim();
      this.autoPlayParam = paramName;
      this.autoPlayDir = 1;
      let lastTs = performance.now();
      let nextPaint = lastTs;
      const frameInterval = 1000 / 60;
      const loop = (now) => {
        if (this.destroyed || this.autoPlayParam !== paramName) return;
        // Cap automatic playback at 60 updates per second, even on high-refresh displays.
        if (now < nextPaint) {
          this.rafId = requestAnimationFrame(loop);
          return;
        }
        nextPaint = now + frameInterval - ((now - nextPaint) % frameInterval);
        const dt = Math.min(0.05, (now - lastTs) / 1000);
        lastTs = now;
        const span = pDef.max - pDef.min;
        const speed = span / (pDef.loopSec || 4.5);
        let v = this.params[paramName] + this.autoPlayDir * speed * dt;
        if (pDef.wrap) {
          if (v > pDef.max) v = pDef.min;
        } else {
          if (v >= pDef.max) { v = pDef.max; this.autoPlayDir = -1; }
          if (v <= pDef.min) { v = pDef.min; this.autoPlayDir = 1; }
        }
        this.params[paramName] = v;
        this.draw();
        onTick && onTick(v);
        this.onParamChange && this.onParamChange(this.params);
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
      return true;
    }

    stopAutoPlay() {
      const wasPlaying = this.autoPlayParam !== null;
      this.autoPlayParam = null;
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
      if (wasPlaying) this.onAutoStop?.();
    }

    playEntryAnim() {
      this.stopAutoPlay();
      cancelAnimationFrame(this.entryFrame);
      this.entryFrame = 0;
      const duration = this.player.animMs(650);
      if (!duration) {
        this.animProgress = 1;
        this.draw();
        return;
      }
      this.animProgress = 0;
      this.draw();
      const started = performance.now();
      const frame = (now) => {
        this.entryFrame = 0;
        if (this.destroyed) return;
        const progress = clamp((now - started) / duration, 0, 1);
        this.animProgress = easeOutCubic(progress);
        this.draw();
        if (progress < 1) this.entryFrame = requestAnimationFrame(frame);
      };
      this.entryFrame = requestAnimationFrame(frame);
    }

    skipAnim() {
      cancelAnimationFrame(this.entryFrame);
      this.entryFrame = 0;
      this.stopAutoPlay();
      if (this.animProgress < 1) {
        this.animProgress = 1;
        this.draw();
      }
    }

    reset() {
      this.stopAutoPlay();
      cancelAnimationFrame(this.drawFrame);
      this.drawFrame = 0;
      this.view = { ...this.initView };
      this._applyEqualAspect();
      (this.cfg.params || []).forEach((p) => {
        this.params[p.name] = Number.isFinite(p.value) ? p.value : (p.min + p.max) / 2;
      });
      this.userStrokes = [];
      this.ghosts = [];
      this.showAnswer = !this.cfg.drawMode;
      const ansBtn = this.wrap.querySelector('[data-act="toggle-ans"]');
      if (ansBtn) ansBtn.textContent = this.showAnswer ? '隐藏答案' : '显示答案';
      this.onParamChange?.(this.params);
      this.resize();
      this.playEntryAnim();
    }

    destroy() {
      this.destroyed = true;
      this.stopAutoPlay();
      cancelAnimationFrame(this.entryFrame);
      cancelAnimationFrame(this.drawFrame);
    }

    _niceStep(span, targetTicks) {
      const raw = span / Math.max(2, targetTicks);
      const pow = Math.pow(10, Math.floor(Math.log10(raw)));
      const norm = raw / pow;
      if (norm <= 1.5) return pow;
      if (norm <= 3.5) return 2 * pow;
      if (norm <= 7.5) return 5 * pow;
      return 10 * pow;
    }

    _fmtPi(v) {
      const k = Math.round((v / Math.PI) * 2);
      if (k === 0) return '0';
      if (k === 2) return 'π';
      if (k === -2) return '-π';
      if (k % 2 === 0) return `${k / 2}π`;
      if (k === 1) return 'π/2';
      if (k === -1) return '-π/2';
      return `${k}π/2`;
    }

    _paintGrid() {
      const key = [this.player.theme, this.player.palette, this.player.accent, this.canvas.width, this.canvas.height, this.w, this.h,
        this.view.xmin, this.view.xmax, this.view.ymin, this.view.ymax].join(':');
      if (key === this.gridKey) return;
      this.gridKey = key;
      this.gridCanvas.width = this.canvas.width;
      this.gridCanvas.height = this.canvas.height;
      const ctx = this.gridCanvas.getContext('2d');
      ctx.setTransform(this.canvas.width / this.w, 0, 0, this.canvas.height / this.h, 0, 0);
      const st = getComputedStyle(this.player.root);
      const colBg = st.getPropertyValue('--mls-canvas-bg').trim() || '#fff';
      const colGrid = st.getPropertyValue('--mls-grid').trim() || '#e2e8f0';
      const colAxis = st.getPropertyValue('--mls-axis').trim() || '#334155';
      this.gridBackground = colBg;

      ctx.fillStyle = colBg;
      ctx.fillRect(0, 0, this.w, this.h);

      const { xmin, xmax, ymin, ymax } = this.view;
      const xStep = this.cfg.piScale ? Math.PI / 2 : this._niceStep(xmax - xmin, 8);
      const yStep = this._niceStep(ymax - ymin, 6);

      // Grid lines
      ctx.strokeStyle = colGrid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = Math.ceil(xmin / xStep) * xStep; x <= xmax; x += xStep) {
        const sx = Math.round(this.w2sx(x)) + 0.5;
        ctx.moveTo(sx, 0); ctx.lineTo(sx, this.h);
      }
      for (let y = Math.ceil(ymin / yStep) * yStep; y <= ymax; y += yStep) {
        const sy = Math.round(this.w2sy(y)) + 0.5;
        ctx.moveTo(0, sy); ctx.lineTo(this.w, sy);
      }
      ctx.stroke();

      // Axes
      const ox = clamp(this.w2sx(0), 28, this.w - 28);
      const oy = clamp(this.w2sy(0), 26, this.h - 28);
      ctx.strokeStyle = colAxis;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, oy); ctx.lineTo(this.w - 6, oy);
      ctx.moveTo(ox, this.h); ctx.lineTo(ox, 6);
      ctx.stroke();

      // Arrows
      ctx.fillStyle = colAxis;
      ctx.beginPath();
      ctx.moveTo(this.w - 2, oy); ctx.lineTo(this.w - 13, oy - 5); ctx.lineTo(this.w - 13, oy + 5); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(ox, 2); ctx.lineTo(ox - 5, 13); ctx.lineTo(ox + 5, 13); ctx.closePath(); ctx.fill();

      // Ticks & labels (>= 18px projection-readable!)
      ctx.fillStyle = colAxis;
      ctx.font = '600 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let x = Math.ceil(xmin / xStep) * xStep; x <= xmax; x += xStep) {
        if (Math.abs(x) < xStep * 0.05) continue;
        const sx = this.w2sx(x);
        if (sx < 26 || sx > this.w - 30) continue;
        ctx.beginPath(); ctx.moveTo(sx, oy - 4); ctx.lineTo(sx, oy + 4); ctx.stroke();
        const lbl = this.cfg.piScale ? this._fmtPi(x) : fmt(x, 2);
        ctx.fillText(lbl, sx, oy + 7);
      }
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (let y = Math.ceil(ymin / yStep) * yStep; y <= ymax; y += yStep) {
        if (Math.abs(y) < yStep * 0.05) continue;
        const sy = this.w2sy(y);
        if (sy < 22 || sy > this.h - 24) continue;
        ctx.beginPath(); ctx.moveTo(ox - 4, sy); ctx.lineTo(ox + 4, sy); ctx.stroke();
        ctx.fillText(fmt(y, 2), ox - 8, sy);
      }
      ctx.fillText('O', ox - 8, oy + 16);
      ctx.textAlign = 'right';
      ctx.font = 'italic 700 20px Georgia, serif';
      ctx.fillText(this.cfg.xLabel || 'x', this.w - 10, oy - 16);
      ctx.textAlign = 'left';
      ctx.fillText(this.cfg.yLabel || 'y', ox + 10, 18);

    }

    draw() {
      this._paintGrid();
      const ctx = this.ctx;
      const colBg = this.gridBackground;
      ctx.drawImage(this.gridCanvas, 0, 0, this.w, this.h);

      // Ghost curves (faded snapshots)
      for (const g of this.ghosts) {
        this._drawAllCurves(g.params, 0.3, 1, true);
      }

      // Active curves with entry animation progress
      this._drawAllCurves(this.params, 1, this.animProgress, false);

      // World-coordinate freehand student strokes
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const stroke of this.userStrokes) {
        if (!stroke.pts.length) continue;
        ctx.strokeStyle = readableChartColor(stroke.color, this.player.theme, this.player.palette);
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(this.w2sx(stroke.pts[0].x), this.w2sy(stroke.pts[0].y));
        for (let i = 1; i < stroke.pts.length; i++) {
          ctx.lineTo(this.w2sx(stroke.pts[i].x), this.w2sy(stroke.pts[i].y));
        }
        ctx.stroke();
      }
      ctx.restore();

      // Hover crosshair point
      if (this.hover) {
        ctx.save();
        ctx.fillStyle = readableChartColor(this.hover.color, this.player.theme, this.player.palette);
        ctx.beginPath();
        ctx.arc(this.hover.sx, this.hover.sy, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = colBg;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();
      }

    }

    _drawAllCurves(scope, alpha, prog, isGhost) {
      const ctx = this.ctx;
      const sampleScope = { ...scope };
      const { xmin, xmax, ymin, ymax } = this.view;

      for (const c of this.compiled) {
        if (!this._isCurveVisible(c)) continue;
        if (isGhost && (c.kind === 'point' || c.kind === 'segment')) continue;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = readableChartColor(c.color, this.player.theme, this.player.palette);
        ctx.fillStyle = readableChartColor(c.color, this.player.theme, this.player.palette);
        ctx.lineWidth = c.width || 3.2;
        if (c.dashed || isGhost) ctx.setLineDash([8, 6]);

        if (c.kind === 'fx') {
          let lo = xmin, hi = xmax;
          if (c._d0) lo = Math.max(lo, c._d0(scope));
          if (c._d1) hi = Math.min(hi, c._d1(scope));
          const drawHi = lo + (hi - lo) * prog;
          const samples = Math.max(240, Math.round(this.w * 0.75));
          let penDown = false;
          let lastSy = 0;
          let tipX = null, tipY = null;
          ctx.beginPath();
          for (let i = 0; i <= samples; i++) {
            const x = lo + ((drawHi - lo) * i) / samples;
            sampleScope.x = x;
            const y = c._fn(sampleScope);
            if (!Number.isFinite(y) || Math.abs(y) > (ymax - ymin) * 18) {
              penDown = false;
              continue;
            }
            const sx = this.w2sx(x), sy = this.w2sy(y);
            if (penDown && Math.abs(sy - lastSy) > this.h * 0.85) {
              penDown = false;
            }
            if (!penDown) { ctx.moveTo(sx, sy); penDown = true; }
            else ctx.lineTo(sx, sy);
            lastSy = sy;
            tipX = sx; tipY = sy;
          }
          ctx.stroke();

          // Glowing pen tip during curve draw-in animation
          if (!isGhost && prog < 0.99 && tipX != null) {
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.arc(tipX, tipY, 8, 0, Math.PI * 2);
            ctx.fillStyle = readableChartColor(c.color, this.player.theme, this.player.palette);
            ctx.globalAlpha = 0.28;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(tipX, tipY, 4.5, 0, Math.PI * 2);
            ctx.globalAlpha = 1;
            ctx.fill();
          }
        } else if (c.kind === 'param') {
          const t0 = c._t0(scope), t1 = c._t1(scope);
          const drawT1 = t0 + (t1 - t0) * prog;
          const steps = 280;
          let penDown = false;
          let tipX = null, tipY = null;
          ctx.beginPath();
          for (let i = 0; i <= steps; i++) {
            const t = t0 + ((drawT1 - t0) * i) / steps;
            sampleScope.t = t;
            const x = c._fx(sampleScope), y = c._fy(sampleScope);
            if (!Number.isFinite(x) || !Number.isFinite(y)) { penDown = false; continue; }
            const sx = this.w2sx(x), sy = this.w2sy(y);
            if (!penDown) { ctx.moveTo(sx, sy); penDown = true; } else ctx.lineTo(sx, sy);
            tipX = sx; tipY = sy;
          }
          ctx.stroke();
          if (!isGhost && prog < 0.99 && tipX != null) {
            ctx.setLineDash([]);
            ctx.beginPath(); ctx.arc(tipX, tipY, 5, 0, Math.PI * 2); ctx.fill();
          }
        } else if (c.kind === 'seq') {
          const nmin = Number.isInteger(c.nmin) ? c.nmin : 1;
          const nmax = Number.isInteger(c.nmax) ? c.nmax : 10;
          const total = Math.max(1, nmax - nmin + 1);
          for (let n = nmin; n <= nmax; n++) {
            const frac = (n - nmin) / total;
            const localP = clamp((prog - frac * 0.65) / 0.35, 0, 1);
            if (localP <= 0) continue;
            sampleScope.n = n;
            const y = c._fn(sampleScope);
            if (!Number.isFinite(y)) continue;
            const sx = this.w2sx(n), sy = this.w2sy(y);
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1.5;
            ctx.globalAlpha = alpha * 0.35 * localP;
            ctx.beginPath(); ctx.moveTo(sx, this.w2sy(0)); ctx.lineTo(sx, sy); ctx.stroke();
            ctx.setLineDash([]);
            ctx.globalAlpha = alpha;
            ctx.beginPath();
            ctx.arc(sx, sy, 6.5 * localP, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (c.kind === 'segment') {
          const x1 = c._x1(scope), y1 = c._y1(scope), x2 = c._x2(scope), y2 = c._y2(scope);
          if ([x1, y1, x2, y2].every(Number.isFinite)) {
            ctx.beginPath();
            ctx.moveTo(this.w2sx(x1), this.w2sy(y1));
            ctx.lineTo(this.w2sx(x2), this.w2sy(y2));
            ctx.stroke();
          }
        } else if (c.kind === 'vline') {
          const x = c._fx(scope);
          if (Number.isFinite(x)) {
            const sx = this.w2sx(x);
            ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, this.h); ctx.stroke();
          }
        } else if (c.kind === 'hline') {
          const y = c._fy(scope);
          if (Number.isFinite(y)) {
            const sy = this.w2sy(y);
            ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(this.w, sy); ctx.stroke();
          }
        } else if (c.kind === 'point') {
          const x = c._fx(scope), y = c._fy(scope);
          if (Number.isFinite(x) && Number.isFinite(y)) {
            const sx = this.w2sx(x), sy = this.w2sy(y);
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.arc(sx, sy, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2.2;
            ctx.stroke();
            if (c.label) {
              ctx.font = '800 18px system-ui, sans-serif';
              ctx.fillStyle = readableChartColor(c.color, this.player.theme, this.player.palette);
              ctx.textAlign = 'left';
              ctx.textBaseline = 'bottom';
              ctx.fillText(c.label, sx + 10, sy - 6);
            }
          }
        }

        ctx.restore();
      }
    }
  }

  /* -------------------- Main Player Controller -------------------- */
  function visibleCardArea(body, bounds) {
    const selector = '.mls-card, .mls-title-hero, .mls-obj-card, .mls-graph-wrap, .mls-formula-box, .mls-qcard, .mls-table-box';
    const rects = [];
    for (const card of body.querySelectorAll(selector)) {
      const rect = card.getBoundingClientRect();
      let left = Math.max(rect.left, bounds.left);
      let right = Math.min(rect.right, bounds.right);
      let top = Math.max(rect.top, bounds.top);
      let bottom = Math.min(rect.bottom, bounds.bottom);
      for (let parent = card.parentElement; parent && parent !== body; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
        const clip = parent.getBoundingClientRect();
        if (style.overflowX !== 'visible') {
          left = Math.max(left, clip.left);
          right = Math.min(right, clip.right);
        }
        if (style.overflowY !== 'visible') {
          top = Math.max(top, clip.top);
          bottom = Math.min(bottom, clip.bottom);
        }
      }
      if (right > left && bottom > top) rects.push({ left, right, top, bottom });
    }

    const edges = [...new Set(rects.flatMap(({ left, right }) => [left, right]))].sort((a, b) => a - b);
    let area = 0;
    for (let i = 1; i < edges.length; i++) {
      const start = edges[i - 1], end = edges[i];
      const intervals = rects.filter((r) => r.left < end && r.right > start).sort((a, b) => a.top - b.top);
      let coveredTo = -Infinity;
      for (const { top, bottom } of intervals) {
        area += (end - start) * Math.max(0, bottom - Math.max(top, coveredTo));
        coveredTo = Math.max(coveredTo, bottom);
      }
    }
    return area;
  }

  class MathLessonPlayer {
    constructor(container, lesson, opts = {}) {
      this.container = typeof container === 'string' ? document.querySelector(container) : container;
      this.lesson = lesson;
      this.opts = opts;
      this.index = clamp(opts.startSlide || 0, 0, Math.max(0, (lesson.slides || []).length - 1));
      this.motionQuery = global.matchMedia?.('(prefers-reduced-motion: reduce)');
      this.motionRequested = opts.anim !== false;
      this.animEnabled = Boolean(this.motionRequested && !this.motionQuery?.matches);
      this.theme = opts.theme === 'dark' ? 'dark' : 'light';
      this.palette = opts.palette === 'warm' ? 'warm' : 'obsidian';
      this.accent = ['auto', 'cobalt', 'iris', 'amber', 'mono'].includes(opts.accent) ? opts.accent : 'auto';
      this.annotations = JSON.parse(JSON.stringify(opts.annotations || {}));
      this.inkOpen = false;
      this.activeSlideCtrl = null;
      this.slideEl = null;
      this.outgoingSlide = null;
      this.hideTimer = 0;
      this.transitionTimer = 0;

      this._buildShell();
      this._bindEvents();
      this._resizeStage();
      if (!opts.offline) ensureKatex(() => {
        if (!this.root.isConnected) return;
        hydrateMath(this.stageShell);
      });
      this.go(this.index, 'none');
    }

    animMs(base) {
      return this.animEnabled ? this.motionDuration(base) : 0;
    }

    motionDuration(base) {
      const override = Number(this.currentSlide()?.animMs);
      return clamp(Math.round(Number.isFinite(override) ? override : base), 300, 800);
    }

    setTheme(theme) {
      this.setAppearance({ theme });
    }

    setAppearance({ theme, palette, accent } = {}) {
      const nextTheme = theme === 'dark' || theme === 'light' ? theme : this.theme;
      const nextPalette = palette === 'warm' || palette === 'obsidian' ? palette : this.palette;
      const nextAccent = ['auto', 'cobalt', 'iris', 'amber', 'mono'].includes(accent) ? accent : this.accent;
      if (this.theme === nextTheme && this.palette === nextPalette && this.accent === nextAccent) return;
      this.theme = nextTheme;
      this.palette = nextPalette;
      this.accent = nextAccent;
      this._syncControls();
      this.activeSlideCtrl?.onThemeChange?.();
      this.ink.render();
    }

    _syncMotion() {
      const enabled = Boolean(this.motionRequested && !this.motionQuery?.matches);
      if (!enabled && this.animEnabled) this.skip();
      this.animEnabled = enabled;
      this._syncControls();
    }

    _buildShell() {
      this.container.innerHTML = '';
      this.root = el(`
        <div class="mls-player" data-theme="${esc(this.theme)}" data-palette="${esc(this.palette)}" data-accent="${esc(this.accent)}" tabindex="0">
          <div class="mls-viewport">
            <div class="mls-stage-shell">
              <div class="mls-slide-host" style="position:absolute;inset:0"></div>
              <div class="mls-ink-layer"><canvas></canvas></div>
              <div class="mls-ink-bar" role="group" aria-label="批注工具">
                <button type="button" class="mls-swatch active" data-col="#e11d48" style="background:#e11d48" aria-label="红笔" aria-pressed="true" title="红笔"></button>
                <button type="button" class="mls-swatch" data-col="#2563eb" style="background:#2563eb" aria-label="蓝笔" aria-pressed="false" title="蓝笔"></button>
                <button type="button" class="mls-swatch" data-col="#059669" style="background:#059669" aria-label="绿笔" aria-pressed="false" title="绿笔"></button>
                <button type="button" class="mls-swatch" data-col="#0f172a" style="background:#0f172a" aria-label="黑笔" aria-pressed="false" title="黑笔"></button>
                <button class="mls-gbtn" data-ink="highlight" title="荧光笔">荧光</button>
                <button class="mls-gbtn" data-ink="erase" title="按笔画擦除">橡皮</button>
                <button class="mls-gbtn" data-ink="undo" title="撤销">撤销</button>
                <button class="mls-gbtn" data-ink="clear" title="清空批注">清空</button>
                <button class="mls-gbtn" data-ink="close" title="关闭批注(保留笔迹)">完成</button>
              </div>
            </div>
          </div>
          <div class="mls-bar" role="group" aria-label="播放控制">
            <div class="mls-bar-group">
              <button class="mls-pbtn" data-act="prev" title="上一页 (←)">上页</button>
              <span class="mls-pnum" aria-live="polite">1 / 1</span>
              <button class="mls-pbtn" data-act="next" title="下一步/下一页 (→ / 空格)">下页</button>
            </div>
            <input class="mls-progress" type="range" min="1" max="1" value="1" aria-label="跳转课件页">
            <div class="mls-bar-group">
              <button class="mls-pbtn" data-act="ink" title="手写批注 (P)">批注</button>
              <button class="mls-pbtn" data-act="reset" title="重置本页全部互动状态">重置</button>
              <div class="mls-segmented mls-theme" role="group" aria-label="课件主题">
                <button class="mls-pbtn" data-theme-choice="light" aria-pressed="true">明亮</button>
                <button class="mls-pbtn" data-theme-choice="dark" aria-pressed="false">深色</button>
              </div>
              ${this.opts.offline ? '<button class="mls-pbtn" data-act="palette" title="切换冷调 / 暖调光学预设">冷调</button>' : ''}
              <button class="mls-pbtn" data-act="fs" title="全屏演示 (F)">全屏</button>
            </div>
          </div>
          <button class="mls-dock-reveal" type="button" aria-label="显示播放控制" title="显示播放控制"></button>
        </div>
      `);
      this.container.appendChild(this.root);
      this.viewport = this.root.querySelector('.mls-viewport');
      this.stageShell = this.root.querySelector('.mls-stage-shell');
      this.slideHost = this.root.querySelector('.mls-slide-host');
      this.inkLayer = this.root.querySelector('.mls-ink-layer');
      this.inkBar = this.root.querySelector('.mls-ink-bar');
      this.bar = this.root.querySelector('.mls-bar');
      this.themeControl = this.bar.querySelector('.mls-theme');

      this.ink = new InkCanvas(this.inkLayer.querySelector('canvas'), {
        enabled: false,
        onChange: (strokes) => {
          const sid = this.currentSlide()?.id || String(this.index);
          this.annotations[sid] = strokes;
          this.opts.onAnnotationsChange && this.opts.onAnnotationsChange(this.annotations);
        },
      });
      this._syncControls();
    }

    _syncControls() {
      const total = Math.max(1, (this.lesson.slides || []).length);
      this.root.querySelector('.mls-pnum').textContent = `${this.index + 1} / ${total}`;
      const progress = this.root.querySelector('.mls-progress');
      progress.max = total;
      progress.value = this.index + 1;
      progress.disabled = total <= 1;
      this.root.querySelector('[data-act="prev"]').disabled = this.index === 0;
      this.root.classList.toggle('anim-off', !this.animEnabled);
      const inkButton = this.root.querySelector('[data-act="ink"]');
      inkButton.classList.toggle('active', this.inkOpen);
      inkButton.setAttribute('aria-pressed', String(this.inkOpen));
      this.themeControl.style.setProperty('--mls-segment-index', this.theme === 'dark' ? '1' : '0');
      this.themeControl.querySelectorAll('[data-theme-choice]').forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset.themeChoice === this.theme));
      });
      this.root.dataset.theme = this.theme;
      this.root.dataset.palette = this.palette;
      this.root.dataset.accent = this.accent;
      const paletteBtn = this.bar.querySelector('[data-act="palette"]');
      if (paletteBtn) {
        paletteBtn.textContent = this.palette === 'warm' ? '暖调' : '冷调';
        paletteBtn.setAttribute('aria-pressed', String(this.palette === 'warm'));
      }
      this.inkLayer.classList.toggle('drawing', this.inkOpen);
      this.inkBar.classList.toggle('open', this.inkOpen);
      this.ink.enabled = this.inkOpen;
    }

    _bindEvents() {
      this._onMotionChange = () => this._syncMotion();
      this.motionQuery?.addEventListener?.('change', this._onMotionChange);
      this._onResize = () => this._resizeStage();
      global.addEventListener('resize', this._onResize);
      if (global.ResizeObserver) {
        this._ro = new ResizeObserver(() => this._resizeStage());
        this._ro.observe(this.viewport);
      }

      this.bar.addEventListener('click', (e) => {
        const btn = e.target.closest('button');
        if (!btn) return;
        const act = btn.dataset.act;
        if (btn.dataset.themeChoice) {
          this.setTheme(btn.dataset.themeChoice);
          this.opts.onThemeChange?.(this.theme);
          return;
        }
        if (act === 'prev') this.prev();
        else if (act === 'next') this.next();
        else if (act === 'ink') { this.inkOpen = !this.inkOpen; this._syncControls(); }
        else if (act === 'reset') this.resetSlide();
        else if (act === 'palette') {
          this.setAppearance({ palette: this.palette === 'warm' ? 'obsidian' : 'warm' });
        } else if (act === 'fs') this.toggleFullscreen();
      });

      this.root.querySelector('.mls-progress').addEventListener('change', (event) => {
        const target = Number(event.currentTarget.value) - 1;
        if (target !== this.index) this.go(target, target > this.index ? 'next' : 'prev');
      });

      this.inkBar.addEventListener('click', (e) => {
        const sw = e.target.closest('.mls-swatch');
        if (sw) {
          this.ink.tool = 'pen';
          this.ink.color = sw.dataset.col;
          this.inkBar.querySelectorAll('.mls-swatch').forEach((button) => {
            button.classList.toggle('active', button === sw);
            button.setAttribute('aria-pressed', String(button === sw));
          });
          this.inkBar.querySelectorAll('[data-ink]').forEach((b) => b.classList.remove('active'));
          return;
        }
        const btn = e.target.closest('[data-ink]');
        if (!btn) return;
        const t = btn.dataset.ink;
        if (t === 'highlight' || t === 'erase') {
          this.ink.tool = t;
          this.inkBar.querySelectorAll('[data-ink]').forEach((b) => b.classList.toggle('active', b === btn));
        } else if (t === 'undo') this.ink.undo();
        else if (t === 'clear') this.ink.clear();
        else if (t === 'close') { this.inkOpen = false; this._syncControls(); }
      });

      this._onKeyDown = (e) => {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.target?.closest?.('textarea, select, input:not([type="range"]), [contenteditable="true"]')) return;
        if (e.target?.matches?.('input[type="range"]') && /^(Arrow|Home|End|Page)/.test(e.key)) return;
        if (e.key === ' ' && e.target?.closest?.('button,a,[role="button"]')) return;
        if (this.opts.captureKeys === false && !this.root.contains(document.activeElement) && document.fullscreenElement !== this.root) return;
        if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
          e.preventDefault(); this.next();
        } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
          e.preventDefault(); this.prev();
        } else if (e.key === 'r' || e.key === 'R') {
          e.preventDefault(); this.replay();
        } else if (e.key === 's' || e.key === 'S') {
          e.preventDefault(); this.skip();
        } else if (e.key === 'p' || e.key === 'P') {
          e.preventDefault(); this.inkOpen = !this.inkOpen; this._syncControls();
        } else if (e.key === 'f' || e.key === 'F') {
          e.preventDefault(); this.toggleFullscreen();
        }
      };
      global.addEventListener('keydown', this._onKeyDown);

      const reveal = () => {
        if (!this.root.classList.contains('is-fullscreen')) return;
        this.bar.classList.add('peek');
        clearTimeout(this.hideTimer);
        this.hideTimer = setTimeout(() => this.bar.classList.remove('peek'), 2200);
      };

      this._onFsChange = () => {
        const isFs = document.fullscreenElement === this.root;
        this.root.classList.toggle('is-fullscreen', isFs);
        this.bar.classList.toggle('autohide', isFs);
        if (isFs) reveal();
        else {
          clearTimeout(this.hideTimer);
          this.bar.classList.remove('peek');
        }
        this._resizeStage();
      };
      document.addEventListener('fullscreenchange', this._onFsChange);

      this.root.addEventListener('pointermove', (event) => {
        if (!this.root.classList.contains('is-fullscreen')) return;
        const bottom = this.root.getBoundingClientRect().bottom;
        if (event.clientY > bottom - 90) reveal();
      }, { passive: true });
      this.root.querySelector('.mls-dock-reveal').addEventListener('click', () => {
        reveal();
        this.bar.querySelector('[data-act="next"]').focus({ preventScroll: true });
      });
    }

    _resizeStage() {
      const fullscreen = this.root.classList.contains('is-fullscreen');
      const dockGutter = fullscreen ? this.bar.offsetHeight + 24 : 0;
      this.viewport.style.paddingBottom = fullscreen ? dockGutter + 'px' : '';
      const vw = Math.max(1, this.viewport.clientWidth - (fullscreen ? 14 : 12));
      const vh = Math.max(1, this.viewport.clientHeight - (fullscreen ? dockGutter + 8 : 12));
      const scale = Math.min(vw / STAGE_W, vh / STAGE_H);
      this.stageScale = scale;
      this.stageShell.style.transform = `scale(${scale})`;
      this.ink.resize();
    }

    currentSlide() {
      return (this.lesson.slides || [])[this.index];
    }

    setLesson(nextLesson, { keepIndex = true, silent = false } = {}) {
      this.lesson = nextLesson;
      const maxIdx = Math.max(0, (nextLesson.slides || []).length - 1);
      this.index = keepIndex ? clamp(this.index, 0, maxIdx) : 0;
      this.go(this.index, 'none', { silent });
    }

    toggleFullscreen() {
      if (document.fullscreenElement === this.root) {
        document.exitFullscreen && document.exitFullscreen();
      } else if (this.root.requestFullscreen) {
        this.root.requestFullscreen().catch(() => {});
      }
    }

    next() {
      if (this.activeSlideCtrl?.advance && this.activeSlideCtrl.advance()) return;
      if (this.index < (this.lesson.slides || []).length - 1) {
        this.go(this.index + 1, 'next');
      }
    }

    prev() {
      if (this.activeSlideCtrl?.retreat && this.activeSlideCtrl.retreat()) return;
      if (this.index > 0) {
        this.go(this.index - 1, 'prev');
      }
    }

    _clearOutgoing() {
      clearTimeout(this.transitionTimer);
      this.outgoingSlide?.remove();
      this.outgoingSlide = null;
    }

    replay() {
      if (!this.slideEl || !this.animEnabled) return;
      this._clearOutgoing();
      const slide = this.slideEl;
      slide.classList.remove('mls-anim-ready', 'enter-next', 'enter-prev');
      void slide.offsetWidth;
      slide.classList.add('mls-anim-ready');
      this.activeSlideCtrl?.replayAnim?.();
    }

    skip() {
      this._clearOutgoing();
      this.activeSlideCtrl?.skipAnim?.();
      for (const animation of this.slideEl?.getAnimations?.({ subtree: true }) || []) {
        if (animation.playState === 'running' && Number.isFinite(animation.effect?.getComputedTiming().endTime)) {
          animation.finish();
        }
      }
    }

    resetSlide() {
      this.ink.clear();
      const sid = this.currentSlide()?.id || String(this.index);
      delete this.annotations[sid];
      if (this.activeSlideCtrl?.reset) this.activeSlideCtrl.reset();
      else this.go(this.index, 'none');
    }

    _applySlideStyle(slideEl, style) {
      if (!style || typeof style !== 'object') return;
      const textScale = Number(style.textScale);
      if (Number.isFinite(textScale) && textScale > 0) {
        slideEl.style.setProperty('--mls-text-scale', String(clamp(textScale, 0.8, 1.3)));
      }
      const mathScale = Number(style.mathScale);
      if (Number.isFinite(mathScale) && mathScale > 0) {
        slideEl.style.setProperty('--mls-math-scale', String(clamp(mathScale, 0.8, 1.4)));
      }
      const densityMap = { compact: '0.8', normal: '1', airy: '1.22' };
      if (densityMap[style.density]) {
        slideEl.style.setProperty('--mls-pad-scale', densityMap[style.density]);
      }
      const split = Number(style.split);
      if (Number.isFinite(split) && split > 0) {
        slideEl.style.setProperty('--mls-split', clamp(split, 32, 68) + '%');
      }
    }

    go(idx, dir = 'none', { silent = false } = {}) {
      const slides = this.lesson.slides || [];
      if (!slides.length) return;
      this._clearOutgoing();
      this.activeSlideCtrl?.destroy?.();
      this.activeSlideCtrl = null;
      const previous = this.slideEl;
      const nextIndex = clamp(idx, 0, slides.length - 1);
      const turn = !silent && this.animEnabled && previous && nextIndex !== this.index && (dir === 'next' || dir === 'prev');
      this.index = nextIndex;
      const slide = slides[this.index];

      const slideEl = el('<section class="mls-slide"></section>');
      this.slideEl = slideEl;
      this._applySlideStyle(slideEl, slide.style);
      slideEl.style.setProperty('--mls-d1', this.motionDuration(360) + 'ms');
      slideEl.style.setProperty('--mls-d2', this.motionDuration(520) + 'ms');
      if (this.animEnabled && !silent) slideEl.classList.add('mls-anim-ready');
      if (turn) {
        const hadFocus = previous.contains(document.activeElement);
        previous.classList.remove('mls-anim-ready', 'enter-next', 'enter-prev');
        previous.classList.add('mls-slide-exit', 'exit-' + dir);
        previous.style.setProperty('--mls-d2', this.motionDuration(520) + 'ms');
        previous.inert = true;
        previous.setAttribute('aria-hidden', 'true');
        if (hadFocus) this.root.focus({ preventScroll: true });
        this.outgoingSlide = previous;
        this.transitionTimer = setTimeout(() => this._clearOutgoing(), this.motionDuration(520));
        slideEl.classList.add('enter-' + dir);
      } else {
        previous?.remove();
      }

      this.slideHost.appendChild(slideEl);
      this.activeSlideCtrl = this._renderSlide(slideEl, slide, this.index, slides.length);
      if (silent) this.activeSlideCtrl?.skipAnim?.();
      if (slide.type !== 'graph') {
        slideEl.querySelectorAll('.mls-title-hero, .mls-table-box, .mls-card-accent, .mls-card-rose').forEach((node) => {
          node.classList.add('mls-glass-focus');
        });
      }

      const delayBudget = 800 - Math.max(this.motionDuration(360), this.motionDuration(520));
      slideEl.querySelectorAll('.a-rise,.a-pop').forEach((node, i) => {
        node.style.setProperty('--mls-stagger', Math.min(i * 42, 220, delayBudget) + 'ms');
      });
      slideEl.style.setProperty('--mls-highlight-delay', Math.min(130, delayBudget) + 'ms');
      hydrateMath(slideEl);

      const sid = slide.id || String(this.index);
      this.ink.setStrokes(this.annotations[sid] || []);
      this._syncControls();
      if (!silent) this.opts.onSlideChange?.(this.index, slide);
    }

    _headerHTML(slide, idx, total) {
      return `
        <header class="mls-slide-header">
          <div class="mls-header-left">
            ${slide.section ? `<span class="mls-badge">${esc(slide.section)}</span>` : ''}
            <h1 class="mls-slide-title">${richHTML(slide.title || '')}</h1>
          </div>
          <span class="mls-page-tag">第 ${idx + 1} / ${total} 页</span>
        </header>
      `;
    }

    _renderSlide(root, slide, idx, total) {
      switch (slide.type) {
        case 'title': return this._renderTitle(root, slide);
        case 'concept': return this._renderConcept(root, slide, idx, total);
        case 'graph': return this._renderGraph(root, slide, idx, total);
        case 'steps': return this._renderSteps(root, slide, idx, total);
        case 'quiz': return this._renderQuiz(root, slide, idx, total);
        case 'table': return this._renderTable(root, slide, idx, total);
        case 'summary': return this._renderSummary(root, slide, idx, total);
        default:
          root.innerHTML = this._headerHTML(slide, idx, total) + `<div class="mls-slide-body"><div class="mls-card">暂不支持页面类型：${esc(slide.type)}</div></div>`;
          return {};
      }
    }

    _renderTitle(root, slide) {
      const objs = Array.isArray(slide.objectives) && slide.objectives.length
        ? slide.objectives
        : (this.lesson.design?.objectives || []);
      const lits = Array.isArray(slide.literacy) && slide.literacy.length
        ? slide.literacy
        : (this.lesson.design?.literacy || []);
      root.innerHTML = `
        <div class="mls-title-grid">
          <div class="mls-title-hero a-rise a-rise-primary">
            <div class="mls-title-hero-top">
              <span class="mls-badge">${esc(slide.section || `${this.lesson.textbook || ''} · ${this.lesson.grade || ''}`)}</span>
              <h1 class="mls-title-main">${richHTML(slide.title || this.lesson.topic)}</h1>
              <p class="mls-title-sub">${richHTML(slide.subtitle || `${this.lesson.type || '新授课'} · ${this.lesson.duration || 45} 分钟`)}</p>
            </div>
            <div class="mls-title-literacy">
              <div class="mls-literacy-label">核心素养</div>
              <div class="mls-chip-row">${lits.map((l) => `<span class="mls-chip">${esc(l)}</span>`).join('')}</div>
            </div>
          </div>
          <div class="mls-title-right">
            ${objs.slice(0, 4).map((o, i) => `
              <div class="mls-obj-card a-rise">
                <div class="mls-obj-num">${String(i + 1).padStart(2, '0')}</div>
                <div>${richHTML(o)}</div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
      return {};
    }

    _renderConcept(root, slide, idx, total) {
      root.innerHTML = `
        ${this._headerHTML(slide, idx, total)}
        <div class="mls-slide-body">
          <div class="mls-concept-grid">
            <div class="mls-col">
              ${slide.lead ? `<div class="mls-card mls-card-accent a-rise"><h2 class="mls-card-title">问题情境</h2><div class="mls-card-body">${richHTML(slide.lead)}</div></div>` : ''}
              <div class="mls-card a-rise${slide.definition ? '' : ' a-rise-primary'}">
                <h2 class="mls-card-title">核心要点</h2>
                <ul class="mls-list">${(slide.points || []).map((p) => `<li>${richHTML(p)}</li>`).join('')}</ul>
              </div>
            </div>
            <div class="mls-col">
              ${slide.definition ? `
                <div class="mls-card mls-card-rose a-rise a-rise-primary">
                  <h2 class="mls-card-title" style="color:var(--mls-rose)">${esc(slide.definition.label || '核心定义')}</h2>
                  <div class="mls-card-body">${richHTML(slide.definition.text || '')}</div>
                </div>` : ''}
              ${slide.formula ? `<div class="mls-card a-rise a-rise-primary"><div class="mls-formula-box">${richHTML('$$' + slide.formula + '$$')}</div></div>` : ''}
              ${slide.think ? `
                <div class="mls-card mls-card-teal a-rise">
                  <h2 class="mls-card-title" style="color:var(--mls-teal)">辨析思考</h2>
                  <div class="mls-think-box">
                    <div>${richHTML(slide.think.q || '')}</div>
                    <button class="mls-reveal-btn" aria-expanded="false">点击显示参考解析</button>
                    <div class="mls-reveal-ans" style="display:none">${richHTML(slide.think.a || '')}</div>
                  </div>
                </div>` : ''}
            </div>
          </div>
        </div>
      `;
      const btn = root.querySelector('.mls-reveal-btn');
      const ans = root.querySelector('.mls-reveal-ans');
      const thinkBox = root.querySelector('.mls-think-box');
      if (btn && ans) {
        btn.onclick = () => {
          const open = ans.style.display === 'none';
          ans.style.display = open ? 'block' : 'none';
          btn.textContent = open ? '隐藏参考解析' : '点击显示参考解析';
          btn.setAttribute('aria-expanded', String(open));
          if (open) {
            hydrateMath(ans);
            thinkBox?.scrollTo?.({ top: thinkBox.scrollHeight, behavior: this.animEnabled ? 'smooth' : 'auto' });
          }
        };
      }
      return {
        reset: () => {
          if (ans && btn) {
            ans.style.display = 'none';
            btn.textContent = '点击显示参考解析';
            btn.setAttribute('aria-expanded', 'false');
          }
        },
      };
    }

    _renderGraph(root, slide, idx, total) {
      const graph = slide.graph || {};
      const params = Array.isArray(graph.params) ? graph.params : [];
      const readouts = Array.isArray(graph.readouts) ? graph.readouts : [];
      const observations = Array.isArray(slide.observe) ? slide.observe : [];
      const hasSide = slide.task || graph.display || params.length || readouts.length || observations.length;
      const compact = hasSide && !params.length && !readouts.length && !graph.display;
      root.innerHTML = `
        ${this._headerHTML(slide, idx, total)}
        <div class="mls-slide-body">
          <div class="mls-graph-layout ${!hasSide ? 'is-wide' : compact ? 'is-compact' : ''}">
            <div class="mls-graph-slot"></div>
            ${hasSide ? `<div class="mls-graph-side">
              ${slide.task ? `<div class="mls-card mls-graph-task a-rise a-rise-primary">
                <h2 class="mls-card-title">探究任务</h2><div>${richHTML(slide.task)}</div>
              </div>` : ''}
              ${graph.display ? '<div class="mls-formula-box mls-graph-formula a-rise a-rise-primary"><span class="mls-math mls-math-display" data-tex=""></span></div>' : ''}
              ${params.length ? `<div class="mls-card mls-graph-parameters a-rise">
                <div class="mls-param-heading">
                  <h2 class="mls-card-title">参数联动</h2>
                  <button class="mls-gbtn mls-auto-btn" aria-pressed="false">自动演示</button>
                </div>
                <div class="mls-param-list"></div>
              </div>` : ''}
              ${readouts.length ? '<div class="mls-card mls-graph-readouts a-rise"><div class="mls-readout-grid"></div></div>' : ''}
              ${observations.length ? `<div class="mls-card mls-graph-observation a-rise">
                <h2 class="mls-card-title">观察与归纳</h2>
                <div class="mls-obs-list"></div>
              </div>` : ''}
            </div>` : ''}
          </div>
        </div>
      `;

      const widget = new GraphWidget(root.querySelector('.mls-graph-slot'), graph, this);
      const formula = root.querySelector('.mls-graph-formula [data-tex]');
      const readoutGrid = root.querySelector('.mls-readout-grid');
      const readings = readouts.map((item) => {
        const card = el(`<div class="mls-readout-item">
          <span class="mls-readout-lbl">${richHTML(item.label || '')}</span><span class="mls-readout-val"></span>
        </div>`);
        readoutGrid.appendChild(card);
        return { element: card.lastElementChild, evaluate: compileExpr(item.expr), digits: item.digits ?? 2, unit: item.unit || '' };
      });

      const paramList = root.querySelector('.mls-param-list');
      const sliderMap = new Map();
      const autoButton = root.querySelector('.mls-auto-btn');
      function setAutoState(running) {
        if (!autoButton) return;
        autoButton.textContent = running ? '暂停' : '自动演示';
        autoButton.classList.toggle('active', running);
        autoButton.setAttribute('aria-pressed', String(running));
      }
      widget.onAutoStop = () => setAutoState(false);

      function updateSlider(param, value) {
        const row = sliderMap.get(param.name);
        const position = clamp((Number(value) - param.min) / Math.max(Number.EPSILON, param.max - param.min), 0, 1);
        row.control.style.setProperty('--mls-slider-fill', (position * 100) + '%');
        const formatted = fmt(value, param.digits ?? 2);
        if (row.bubble.textContent !== formatted) row.bubble.textContent = formatted;
      }

      params.forEach((param, i) => {
        const color = param.color || PARAM_COLORS[i % PARAM_COLORS.length];
        const row = el(`
          <div class="mls-param-row">
            <span class="mls-param-label">${richHTML('$' + (param.tex || param.name) + '$')}</span>
            <div class="mls-slider-control">
              <output class="mls-pval" aria-hidden="true"></output>
              <input type="range" aria-label="调整参数 ${esc(param.name)}" min="${param.min}"
                max="${param.max}" step="${param.step || 0.05}" value="${widget.params[param.name]}">
            </div>
          </div>
        `);
        const input = row.querySelector('input');
        const control = row.querySelector('.mls-slider-control');
        control.style.setProperty('--p-col', readableChartColor(color, this.theme, this.palette));
        sliderMap.set(param.name, { input, control, color, bubble: row.querySelector('output') });
        updateSlider(param, widget.params[param.name]);
        input.addEventListener('input', () => {
          widget.stopAutoPlay();
          if (widget.animProgress < 1) widget.skipAnim();
          const value = Number(input.value);
          updateSlider(param, value);
          widget.setParam(param.name, value);
        });
        paramList.appendChild(row);
      });

      const updateDerived = (values) => {
        if (formula) {
          let tex = graph.display;
          for (const param of params) {
            const color = readableChartColor(sliderMap.get(param.name).color, this.theme, this.palette);
            tex = tex.split('{' + param.name + '}')
              .join('\\textcolor{' + color + '}{' + fmt(values[param.name], param.digits ?? 2) + '}');
          }
          if (formula.dataset.tex !== tex) {
            formula.dataset.tex = tex;
            renderTexInto(formula, tex, true);
          }
        }
        for (const reading of readings) {
          const value = fmt(reading.evaluate(values), reading.digits) + reading.unit;
          if (reading.element.textContent !== value) reading.element.textContent = value;
        }
      };

      if (autoButton) {
        const target = params.find((param) => param.animate) || params[0];
        autoButton.onclick = () => setAutoState(widget.toggleAutoPlay(target.name, (value) => {
          const row = sliderMap.get(target.name);
          row.input.value = String(value);
          updateSlider(target, value);
        }));
      }

      const obsList = root.querySelector('.mls-obs-list');
      observations.forEach((observation) => {
        const box = el(`<div class="mls-observation">
          <div>${richHTML(observation.q || '')}</div>
          <button class="mls-reveal-btn" aria-expanded="false">查看结论</button>
          <div class="mls-reveal-ans" hidden>${richHTML(observation.a || '')}</div>
        </div>`);
        const button = box.querySelector('button');
        const answer = box.querySelector('.mls-reveal-ans');
        button.onclick = () => {
          answer.hidden = !answer.hidden;
          button.textContent = answer.hidden ? '查看结论' : '收起结论';
          button.setAttribute('aria-expanded', String(!answer.hidden));
          if (!answer.hidden) hydrateMath(answer);
        };
        obsList.appendChild(box);
      });

      widget.onParamChange = updateDerived;
      updateDerived(widget.params);

      return {
        skipAnim: () => widget.skipAnim(),
        replayAnim: () => widget.playEntryAnim(),
        onThemeChange: () => {
          for (const { control, color } of sliderMap.values()) {
            control.style.setProperty('--p-col', readableChartColor(color, this.theme, this.palette));
          }
          widget.resize();
          updateDerived(widget.params);
        },
        reset: () => {
          widget.reset();
          setAutoState(false);
          for (const param of params) {
            sliderMap.get(param.name).input.value = String(widget.params[param.name]);
            updateSlider(param, widget.params[param.name]);
          }
          root.querySelectorAll('.mls-obs-list .mls-reveal-ans').forEach((answer) => { answer.hidden = true; });
          root.querySelectorAll('.mls-obs-list .mls-reveal-btn').forEach((button) => {
            button.textContent = '查看结论';
            button.setAttribute('aria-expanded', 'false');
          });
        },
        destroy: () => widget.destroy(),
      };
    }

    _renderSteps(root, slide, idx, total) {
      const steps = Array.isArray(slide.steps) ? slide.steps : [];
      let shown = steps.length ? 1 : 0;
      let timer = 0;

      root.innerHTML = `
        ${this._headerHTML(slide, idx, total)}
        <div class="mls-slide-body">
          <div class="mls-steps-layout">
            <div class="mls-col">
              <div class="mls-card mls-card-accent a-rise">
                <h2 class="mls-card-title">典型例题</h2>
                <div class="mls-problem-body">${richHTML(slide.problem || '')}</div>
              </div>
              ${slide.graph
                ? '<div class="mls-step-graph-slot a-pop" style="flex:1;min-height:0;display:flex;flex-direction:column"></div>'
                : `<div class="mls-card mls-scratch-card a-rise">
                    <div class="mls-scratch-head">
                      <div class="mls-scratch-title">
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/></svg>
                        <span>课堂演算区（支持手写演算）</span>
                      </div>
                      <div class="mls-scratch-bar">
                        <button class="mls-gbtn" data-sc="undo" title="撤销上一笔">撤销</button>
                        <button class="mls-gbtn" data-sc="clear" title="清空演算区">清空</button>
                      </div>
                    </div>
                    <div class="mls-scratchpad">
                      <canvas></canvas>
                    </div>
                  </div>`}
            </div>
            <div class="mls-card mls-steps-card a-rise">
              <div class="mls-steps-list">
                ${steps.map((st, i) => `
                  <div class="mls-step-item" data-i="${i}">
                    <div class="mls-step-head">
                      <span class="mls-step-tag">${esc(st.tag || `步骤 ${i + 1}`)}</span>
                      <span>${richHTML(st.title || '')}</span>
                    </div>
                    <div class="mls-step-body">${richHTML(st.body || '')}</div>
                  </div>
                `).join('')}
              </div>
              <div class="mls-steps-ctrl">
                <span class="mls-step-status">步骤 1 / ${steps.length}</span>
                <div class="mls-ctrl-btns">
                  <button class="mls-gbtn" data-st="prev">上一步</button>
                  <button class="mls-gbtn active" data-st="next">下一步</button>
                  <button class="mls-gbtn" data-st="play">回放</button>
                  <button class="mls-gbtn" data-st="all">全部显示</button>
                  <button class="mls-gbtn" data-st="reset">重置</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;

      let gw = null;
      if (slide.graph) {
        gw = new GraphWidget(root.querySelector('.mls-step-graph-slot'), slide.graph, this);
        gw.setVisibleStep(shown);
      }

      let scratch = null;
      const scCanvas = root.querySelector('.mls-scratchpad canvas');
      if (scCanvas) {
        scratch = new InkCanvas(scCanvas, { color: '#2563eb', width: 3, enabled: true });
        root.querySelector('[data-sc="undo"]').onclick = () => scratch.undo();
        root.querySelector('[data-sc="clear"]').onclick = () => scratch.clear();
      }

      const items = Array.from(root.querySelectorAll('.mls-step-item'));
      const statusEl = root.querySelector('.mls-step-status');
      const playBtn = root.querySelector('[data-st="play"]');

      const stopPlay = () => {
        if (timer) { clearInterval(timer); timer = 0; }
        playBtn.textContent = '回放';
        playBtn.classList.remove('active');
      };

      const renderStepsState = (animateIdx = -1) => {
        items.forEach((it, i) => {
          it.hidden = i >= shown;
          it.classList.toggle('shown', i < shown);
          it.classList.toggle('current', i === shown - 1);
          it.classList.toggle('just-shown', i === animateIdx && this.animEnabled);
        });
        statusEl.textContent = `步骤 ${shown} / ${steps.length}`;
        if (gw) gw.setVisibleStep(shown);
        if (shown > 0 && items[shown - 1]) {
          const list = root.querySelector('.mls-steps-list');
          const current = items[shown - 1];
          const top = current.offsetTop - list.offsetTop;
          if (top < list.scrollTop) list.scrollTop = top;
          else if (top + current.offsetHeight > list.scrollTop + list.clientHeight) {
            list.scrollTop = top + current.offsetHeight - list.clientHeight;
          }
        }
      };

      const advance = () => {
        if (shown < steps.length) {
          shown++;
          renderStepsState(shown - 1);
          return true;
        }
        return false;
      };
      const retreat = () => {
        if (shown > 1) {
          shown--;
          renderStepsState(-1);
          return true;
        }
        return false;
      };

      root.querySelector('.mls-steps-ctrl').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-st]');
        if (!btn) return;
        const a = btn.dataset.st;
        if (a === 'prev') { stopPlay(); retreat(); }
        else if (a === 'next') { stopPlay(); advance(); }
        else if (a === 'all') { stopPlay(); shown = steps.length; renderStepsState(-1); }
        else if (a === 'reset') { stopPlay(); shown = steps.length ? 1 : 0; renderStepsState(0); scratch && scratch.clear(); }
        else if (a === 'play') {
          if (timer) { stopPlay(); return; }
          shown = 0; renderStepsState(-1);
          playBtn.textContent = '停止';
          playBtn.classList.add('active');
          advance();
          timer = setInterval(() => {
            if (!advance()) stopPlay();
          }, 1200);
        }
      });

      renderStepsState(0);

      return {
        advance,
        retreat,
        skipAnim: () => { stopPlay(); gw?.skipAnim(); },
        replayAnim: () => {
          stopPlay();
          const current = items[shown - 1];
          if (current) {
            current.classList.remove('just-shown');
            void current.offsetWidth;
            current.classList.add('just-shown');
          }
          gw?.playEntryAnim();
        },
        onThemeChange: () => gw?.resize(),
        reset: () => { stopPlay(); shown = steps.length ? 1 : 0; renderStepsState(0); scratch && scratch.clear(); gw && gw.reset(); },
        destroy: () => { stopPlay(); gw && gw.destroy(); },
      };
    }

    _renderQuiz(root, slide, idx, total) {
      const qs = Array.isArray(slide.questions) ? slide.questions : [];
      const state = qs.map(() => ({ answered: false, correct: false, picked: new Set() }));

      root.innerHTML = `
        ${this._headerHTML(slide, idx, total)}
        <div class="mls-slide-body">
          <div class="mls-quiz-wrap">
            <div class="mls-quiz-grid q-${Math.min(4, Math.max(1, qs.length))}"></div>
            <div class="mls-quiz-footer">
              <span class="mls-qstat">已答 0 / ${qs.length} · 正确 0</span>
              <button class="mls-gbtn mls-qreset">重置本题组</button>
            </div>
          </div>
        </div>
      `;

      const grid = root.querySelector('.mls-quiz-grid');
      const statEl = root.querySelector('.mls-qstat');

      const updateStat = () => {
        const ans = state.filter((s) => s.answered).length;
        const ok = state.filter((s) => s.correct).length;
        statEl.textContent = `已答 ${ans} / ${qs.length} · 正确 ${ok}`;
      };

      const renderCards = () => {
        grid.innerHTML = '';
        qs.forEach((q, qi) => {
          const kind = q.kind || 'single';
          const opts = kind === 'judge' ? ['正确 ✔', '错误 ✘'] : (q.options || []);
          const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
          const card = el(`
            <div class="mls-qcard a-rise">
              <div class="mls-qstem"><span class="mls-badge" style="margin-right:8px">${qi + 1}. ${kind === 'judge' ? '判断' : kind === 'multi' ? '多选' : '单选'}</span>${richHTML(q.stem || '')}</div>
              <div class="mls-qopts ${opts.some((o) => String(o).length > 22) ? 'single-col' : ''}">
                ${opts.map((o, oi) => `<button class="mls-opt" data-oi="${oi}"><strong>${kind === 'judge' ? '' : letters[oi] + '.'}</strong><span>${richHTML(o)}</span></button>`).join('')}
              </div>
              ${kind === 'multi' ? '<button class="mls-gbtn active mls-submit-multi" style="align-self:flex-start">提交答案</button>' : ''}
              <div class="mls-qexplain" style="display:none"><strong>解析：</strong>${richHTML(q.explain || '结合本课定义与性质核对即可。')}</div>
            </div>
          `);

          const optBtns = Array.from(card.querySelectorAll('.mls-opt'));
          const expEl = card.querySelector('.mls-qexplain');

          const finalize = (isOk, rightSet, pickedSet) => {
            state[qi].answered = true;
            state[qi].correct = isOk;
            optBtns.forEach((b, oi) => {
              b.disabled = true;
              if (rightSet.has(oi)) b.classList.add('correct');
              else if (pickedSet.has(oi)) b.classList.add('wrong');
            });
            expEl.style.display = 'block';
            expEl.style.borderColor = isOk ? 'var(--mls-ok-bd)' : 'var(--mls-err-bd)';
            expEl.style.borderLeftColor = isOk ? 'var(--mls-ok)' : 'var(--mls-err)';
            hydrateMath(expEl);
            card.scrollTo?.({ top: card.scrollHeight, behavior: this.animEnabled ? 'smooth' : 'auto' });
            updateStat();
          };

          if (kind === 'multi') {
            const sub = card.querySelector('.mls-submit-multi');
            optBtns.forEach((b, oi) => {
              b.onclick = () => {
                if (state[qi].answered) return;
                if (state[qi].picked.has(oi)) state[qi].picked.delete(oi);
                else state[qi].picked.add(oi);
                b.classList.toggle('selected', state[qi].picked.has(oi));
              };
            });
            sub.onclick = () => {
              if (state[qi].answered || !state[qi].picked.size) return;
              const right = new Set(Array.isArray(q.answer) ? q.answer : []);
              const ok = right.size === state[qi].picked.size && [...right].every((x) => state[qi].picked.has(x));
              sub.remove();
              finalize(ok, right, state[qi].picked);
            };
          } else {
            optBtns.forEach((b, oi) => {
              b.onclick = () => {
                if (state[qi].answered) return;
                const rightIdx = kind === 'judge' ? (q.answer ? 0 : 1) : Number(q.answer);
                finalize(oi === rightIdx, new Set([rightIdx]), new Set([oi]));
              };
            });
          }

          grid.appendChild(card);
        });
        hydrateMath(grid);
        updateStat();
      };

      const reset = () => {
        state.forEach((s) => { s.answered = false; s.correct = false; s.picked.clear(); });
        renderCards();
      };
      root.querySelector('.mls-qreset').onclick = reset;
      renderCards();
      return { reset };
    }

    _renderTable(root, slide, idx, total) {
      const headers = Array.isArray(slide.headers) ? slide.headers : [];
      const rows = Array.isArray(slide.rows) ? slide.rows : [];
      let shown = rows.length ? 1 : 0;

      root.innerHTML = `
        ${this._headerHTML(slide, idx, total)}
        <div class="mls-slide-body">
          <div class="mls-table-wrap">
            <div class="mls-table-box a-rise">
              <table class="mls-table">
                <thead><tr>${headers.map((h) => `<th>${richHTML(h)}</th>`).join('')}</tr></thead>
                <tbody>
                  ${rows.map((r, ri) => `<tr data-ri="${ri}">${(Array.isArray(r) ? r : []).map((c) => `<td>${richHTML(c)}</td>`).join('')}</tr>`).join('')}
                </tbody>
              </table>
            </div>
            <div class="mls-quiz-footer">
              <span class="mls-tstat">已显示 1 / ${rows.length} 行</span>
              <div style="display:flex;gap:8px">
                <button class="mls-gbtn active" data-tb="next">揭示下一行 ▶</button>
                <button class="mls-gbtn" data-tb="all">全部显示</button>
                <button class="mls-gbtn" data-tb="reset">重置</button>
              </div>
            </div>
          </div>
        </div>
      `;

      const trs = Array.from(root.querySelectorAll('tbody tr'));
      const stat = root.querySelector('.mls-tstat');
      const sync = () => {
        trs.forEach((tr, i) => {
          tr.classList.toggle('shown-row', i < shown);
          tr.classList.toggle('hidden-row', i >= shown);
        });
        stat.textContent = `已显示 ${shown} / ${rows.length} 行`;
      };
      const advance = () => { if (shown < rows.length) { shown++; sync(); return true; } return false; };
      const retreat = () => { if (shown > 1) { shown--; sync(); return true; } return false; };
      root.querySelector('[data-tb="next"]').onclick = () => advance();
      root.querySelector('[data-tb="all"]').onclick = () => { shown = rows.length; sync(); };
      root.querySelector('[data-tb="reset"]').onclick = () => { shown = rows.length ? 1 : 0; sync(); };
      sync();
      return { advance, retreat, reset: () => { shown = rows.length ? 1 : 0; sync(); } };
    }

    _renderSummary(root, slide, idx, total) {
      const branches = Array.isArray(slide.branches) ? slide.branches : [];
      const hw = Array.isArray(slide.homework) ? slide.homework : [];
      const lineDelay = Math.min(80, Math.max(0, 800 - this.motionDuration(520)));
      const maxDotDelay = Math.max(0, 800 - this.motionDuration(360));
      root.innerHTML = `
        ${this._headerHTML(slide, idx, total)}
        <div class="mls-slide-body">
          <div class="mls-summary-grid">
            <div class="mls-card a-rise">
              <h2 class="mls-card-title">知识结构</h2>
              <div class="mls-mindmap">
                <svg class="mls-mm-svg" aria-hidden="true">
                  <path class="mls-mm-path" pathLength="1" style="--mls-line-delay:${lineDelay}ms" />
                  ${branches.map((_, i) => `
                    <circle class="mls-mm-dot" r="3" style="--mls-dot-delay:${Math.min(lineDelay + 120 + i * 45, maxDotDelay)}ms" />
                  `).join('')}
                </svg>
                <div class="mls-mm-center a-pop">${richHTML(slide.center || this.lesson.topic)}</div>
                <div class="mls-mm-branches">
                  ${branches.map((b) => `
                    <div class="mls-mm-branch a-rise">
                      <div class="mls-mm-btitle">${richHTML(b.title || '')}</div>
                      <div class="mls-mm-bitems">${(b.items || []).map((it) => `<span>• ${richHTML(it)}</span>`).join('')}</div>
                    </div>
                  `).join('')}
                </div>
              </div>
            </div>
            <div class="mls-card mls-card-rose a-rise" style="gap:10px">
              <h2 class="mls-card-title" style="color:var(--mls-rose)">分层作业布置</h2>
              <div class="mls-hw-list">
                ${hw.map((h) => `
                  <div class="mls-hw-card a-rise">
                    <span class="mls-hw-lvl">${esc(typeof h === 'string' ? '作业' : (h.level || '作业'))}</span>
                    <div>${richHTML(typeof h === 'string' ? h : (h.content || ''))}</div>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>
        </div>
      `;

      if (!branches.length) return {};

      const mindmap = root.querySelector('.mls-mindmap');
      const path = root.querySelector('.mls-mm-path');
      const dots = root.querySelectorAll('.mls-mm-dot');
      const centerEl = root.querySelector('.mls-mm-center');
      const branchList = root.querySelector('.mls-mm-branches');
      const branchEls = Array.from(branchList.children);
      const drawConnectors = () => {
        if (!mindmap.isConnected) return;

        // Layout offsets stay in slide coordinates while the cards animate or the stage scales.
        const startX = centerEl.offsetLeft + centerEl.offsetWidth;
        const centerY = centerEl.offsetTop + centerEl.offsetHeight / 2;
        const endX = branchList.offsetLeft + branchEls[0].offsetLeft;
        const branchYs = branchEls.map((branch) => branchList.offsetTop + branch.offsetTop + branch.offsetHeight / 2);
        // Round-off in the offsets can differ by a pixel even on the same grid row.
        const startY = branchYs.find((y) => Math.abs(y - centerY) <= 1) ?? centerY;
        const spineX = (startX + endX) / 2;
        const firstY = branchYs[0];
        const lastIndex = branchYs.length - 1;
        const lastY = branchYs[lastIndex];
        const radius = Math.min(12, (endX - spineX) / 2);
        const topBend = Math.max(0, Math.min(radius, startY - firstY));
        const bottomBend = Math.max(0, Math.min(radius, lastY - startY));
        const segments = [
          `M ${startX} ${startY} H ${spineX}`,
          `M ${spineX} ${Math.min(startY, firstY + topBend)} V ${Math.max(startY, lastY - bottomBend)}`,
        ];
        branchYs.forEach((y, i) => {
          const bend = (i === 0 ? topBend : 0) - (i === lastIndex ? bottomBend : 0);
          const corner = bend ? `Q ${spineX} ${y} ${spineX + Math.abs(bend)} ${y} ` : '';
          segments.push(`M ${spineX} ${y + bend} ${corner}H ${endX}`);
          dots[i].setAttribute('cx', endX - 4);
          dots[i].setAttribute('cy', y);
        });
        path.setAttribute('d', segments.join(' '));
      };
      const frame = requestAnimationFrame(drawConnectors);
      const observer = global.ResizeObserver ? new ResizeObserver(drawConnectors) : null;
      observer?.observe(mindmap);
      observer?.observe(centerEl);
      branchEls.forEach((branch) => observer?.observe(branch));
      return {
        destroy: () => {
          cancelAnimationFrame(frame);
          observer?.disconnect();
        },
      };
    }

    destroy() {
      this.activeSlideCtrl?.destroy?.();
      this._clearOutgoing();
      clearTimeout(this.hideTimer);
      this.motionQuery?.removeEventListener?.('change', this._onMotionChange);
      global.removeEventListener('resize', this._onResize);
      global.removeEventListener('keydown', this._onKeyDown);
      document.removeEventListener('fullscreenchange', this._onFsChange);
      this._ro && this._ro.disconnect();
    }
  }

  global.MathLessonPlayer = MathLessonPlayer;
  global.MathLessonRich = { richHTML, hydrateMath, renderTexInto, ensureKatex };
})(window);
