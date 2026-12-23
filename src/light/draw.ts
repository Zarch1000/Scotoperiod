// Everything painted on the canvas: one 24-hour sky with two lines of light in it,
// and the sleep dial's two rings unrolled below each.
import { DAY, STEP, N, GAMMA, AXIS, Axis, Lines, SkyDay, clamp, lerp, smooth, linearRGB } from './engine';

const INK = '230,236,245';
const DIM = '#94A3B8';
const FONT = '"IBM Plex Mono", ui-monospace, monospace';
const BACK = '11,14,20';
const SUN = '#E5A93C', TWILIGHT = '#7A5A2F';
export const SLEEP = { first: '#5B7CFA', watch: '#4FD1C5', second: '#819BFF' };

type C2D = CanvasRenderingContext2D;
export interface Rect { left: number; top: number; width: number; height: number }
export interface Hover { k: Axis; m: number; held: boolean; near: boolean }
export interface Scene {
  rects: Record<Axis, Rect>; shown: Lines; day: SkyDay; now: number; hover: Hover | null;
}

export const at = (arr: ArrayLike<number>, m: number) => {
  const x = clamp(m / STEP, 0, N - 1), i = Math.min(Math.floor(x), N - 2);
  return lerp(arr[i], arr[i + 1], x - i);
};

export const lightAt = (u: number) => linearRGB(AXIS.t.fromU(u)).map(v => Math.round(255 * v ** (1 / GAMMA)));

export function clock(m: number) {
  m = ((Math.round(m) % DAY) + DAY) % DAY;
  return `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m < 720 ? 'AM' : 'PM'}`;
}

/* ---------- sky ---------- */

const SKY = [[-18, 11, 14, 20], [-12, 13, 18, 31], [-6, 22, 30, 54], [-1, 50, 44, 52], [4, 44, 54, 76], [20, 36, 50, 76], [60, 38, 57, 90]];
function skyColor(alt: number): number[] {
  if (alt <= SKY[0][0]) return SKY[0].slice(1);
  for (let i = 1; i < SKY.length; i++) {
    if (alt > SKY[i][0]) continue;
    const a = SKY[i - 1], b = SKY[i], k = (alt - a[0]) / (b[0] - a[0]);
    return [1, 2, 3].map(j => lerp(a[j], b[j], k));
  }
  return SKY[SKY.length - 1].slice(1);
}

const STARS = (() => {
  let s = 20261222;
  const r = () => (s = (s * 48271) % 2147483647) / 2147483647;
  return Array.from({ length: 340 }, () => ({ x: r(), y: r(), a: 0.12 + 0.6 * r() ** 4, r: 0.5 + 0.7 * r() ** 3 }));
})();

// Alpha of the light falling away below a line.
const strip = document.createElement('canvas');
strip.width = 1; strip.height = 256;
{
  const c = strip.getContext('2d')!, g = c.createLinearGradient(0, 0, 0, 256);
  for (let i = 0; i <= 16; i++) g.addColorStop(i / 16, `rgba(0,0,0,${0.03 + 0.67 * (1 - i / 16) ** 2.1})`);
  c.fillStyle = g;
  c.fillRect(0, 0, 1, 256);
}
const layer = document.createElement('canvas');

export function draw(canvas: HTMLCanvasElement, { rects, shown, day, now, hover }: Scene) {
  const dpr = devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }
  if (layer.width !== W || layer.height !== H) { layer.width = W; layer.height = H; }
  const c = canvas.getContext('2d')!;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);

  const { left, width } = rects.t, right = left + width;
  const X = (m: number) => left + m / DAY * width;
  const M = (x: number) => clamp((x - left) / width, 0, 1) * DAY;
  const across = (color: (m: number) => string, n = 96) => {
    const g = c.createLinearGradient(left, 0, right, 0);
    for (let i = 0; i <= n; i++) g.addColorStop(i / n, color(i / n * DAY));
    return g;
  };

  for (const k of ['t', 'b'] as const) {
    const r = rects[k], axis = AXIS[k], base = r.top + r.height;
    const Y = (u: number) => base - u * r.height;

    /* sky */
    c.save();
    c.beginPath(); c.rect(left, r.top - 14, width, r.height + 14); c.clip();
    c.fillStyle = across(m => `rgb(${skyColor(at(day.sun, m))})`);
    c.fillRect(left, r.top - 14, width, r.height + 14);
    c.fillStyle = `rgb(${INK})`;
    for (const s of STARS) {
      const x = left + s.x * width, dark = smooth((-5 - at(day.sun, M(x))) / 9);
      if (dark <= 0) continue;
      c.globalAlpha = s.a * dark;
      c.beginPath(); c.arc(x, r.top - 14 + (k === 't' ? s.y : 1 - s.y) * (r.height + 14), s.r, 0, 7); c.fill();
    }
    c.globalAlpha = 1;
    c.restore();

    /* grid and axis labels */
    c.lineWidth = 1;
    c.font = `11px ${FONT}`;
    c.textBaseline = 'middle';
    c.textAlign = 'right';
    for (const v of axis.ticks) {
      const y = Math.round(Y(axis.toU(v))) + 0.5;
      c.strokeStyle = `rgba(${INK},.08)`;
      c.beginPath(); c.moveTo(left, y); c.lineTo(right, y); c.stroke();
      c.fillStyle = DIM;
      c.fillText(axis.text(v), left - 12, y);
    }

    /* light below the line, in the color the screen will have */
    const l = layer.getContext('2d')!;
    l.globalCompositeOperation = 'source-over';
    l.clearRect(0, 0, W, H);
    l.save();
    l.beginPath(); l.rect(left, 0, width, H); l.clip();
    for (let x = Math.floor(left); x < right; x += 2) {        // whole pixels, so columns don't seam
      const u = at(shown[k], M(x + 1)), y = Y(u);
      if (k === 'b') l.globalAlpha = 0.35 + 0.65 * u;
      l.drawImage(strip, x, y, 2, Math.max(0, base - y));
    }
    l.restore();
    l.globalAlpha = 1;
    l.globalCompositeOperation = 'source-in';
    l.fillStyle = across(m => `rgb(${lightAt(at(shown.t, m))})`);
    l.fillRect(0, r.top - 1, W, r.height + 2);
    c.globalCompositeOperation = 'screen';
    c.drawImage(layer, 0, 0);

    /* the line */
    const path = new Path2D();
    for (let i = 0; i < N; i++) path[i ? 'lineTo' : 'moveTo'](X(i * STEP), Y(shown[k][i]));
    c.lineJoin = c.lineCap = 'round';
    c.strokeStyle = across(m => `rgb(${lightAt(at(shown.t, m))})`, 180);
    for (const [w, blur, a] of [[14, 16, 0.3], [5, 5, 0.5]]) {
      c.filter = `blur(${blur}px)`;
      c.globalAlpha = a;
      c.lineWidth = w;
      c.stroke(path);
    }
    c.filter = 'none';
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = across(m => `rgb(${lightAt(at(shown.t, m)).map(v => Math.round(lerp(v, 255, 0.4)))})`, 180);
    c.lineWidth = 2.5;
    c.stroke(path);

    /* the dial, unrolled: sun above, sleep below */
    const bar = (color: string, from: number, to: number, y: number, h: number) => {
      const a = clamp(from, 0, DAY), b = clamp(to, 0, DAY);
      if (b <= a) return;
      c.fillStyle = color;
      c.fillRect(X(a), y, X(b) - X(a), h);
    };
    bar('#131A29', 0, DAY, base + 5, 4);
    bar('#121824', 0, DAY, base + 11, 6);
    for (const [low, color] of [[-6, TWILIGHT], [-0.833, SUN]] as const) {
      let from = -1;
      for (let i = 0; i <= N; i++) {
        const up = i < N && day.sun[i] > low;
        if (up && from < 0) from = i;
        if (!up && from >= 0) { bar(color, from * STEP, (i - 1) * STEP, base + 5, 4); from = -1; }
      }
    }
    for (const p of day.phases) bar(SLEEP[p.kind], p.from, p.to, base + (p.kind === 'watch' ? 13 : 11), p.kind === 'watch' ? 2 : 6);
    c.font = `11px ${FONT}`;
    c.fillStyle = DIM;
    for (let h = 0; h <= 24; h += 3) {
      const x = X(h * 60);
      if (hover && Math.abs(x - X(hover.m)) < 58) continue;
      c.textAlign = h === 0 ? 'left' : h === 24 ? 'right' : 'center';
      c.fillText(`${h % 12 || 12} ${h % 24 < 12 ? 'AM' : 'PM'}`, x, base + 31);
    }
  }

  markers(c, rects, day, X);

  /* now, and the time under the pointer */
  for (const k of ['t', 'b'] as const) {
    const r = rects[k], base = r.top + r.height;
    const Y = (m: number) => base - at(shown[k], m) * r.height;
    const rule = (m: number, a: number) => { c.fillStyle = `rgba(${INK},${a})`; c.fillRect(Math.round(X(m)), r.top, 1, r.height); };

    rule(now, 0.35);
    dot(c, X(now), Y(now), 4, `rgb(${INK})`);

    if (!hover) continue;
    rule(hover.m, 0.5);
    const own = hover.k === k;
    if (!own || !hover.held) dot(c, X(hover.m), Y(hover.m), own && hover.near ? 6 : 4, `rgb(${INK})`);

    const y = Y(hover.m), label = y < r.top + 26 ? y + 20 : y - 18, flip = X(hover.m) > right - 120;
    c.textAlign = flip ? 'right' : 'left';
    tag(c, AXIS[k].text(AXIS[k].fromU(at(shown[k], hover.m))), X(hover.m) + (flip ? -14 : 14), label, 15);
    c.textAlign = 'center';
    tag(c, clock(hover.m), clamp(X(hover.m), left + 28, right - 28), base + 31, 11);
  }
}

// Sunrise, sunset, bedtime and waking, through both graphs. Times sit above the
// first graph, on whichever side has room.
function markers(c: C2D, rects: Record<Axis, Rect>, day: SkyDay, X: (m: number) => number) {
  const { left, width } = rects.t, right = left + width, y = rects.t.top - 26;
  const nights = [day.phases.filter(p => p.from < DAY / 2), day.phases.filter(p => p.from >= DAY / 2)];
  const edges = nights.flatMap(n => (n.length ? [n[0].from, n[n.length - 1].to] : []));
  const marks = [
    ...[day.rise, day.set].map(m => ({ m, color: '229,169,60', sun: true })),
    ...edges.map(m => ({ m, color: '129,155,255', sun: false })),
  ].filter((x): x is { m: number; color: string; sun: boolean } => x.m !== null && x.m >= 0 && x.m <= DAY).sort((a, b) => a.m - b.m);

  const taken: [number, number][] = marks.map(({ m }) => [X(m) - 8, X(m) + 8]);
  c.font = `11px ${FONT}`;
  marks.forEach(({ m, color, sun }, i) => {
    const x = Math.round(X(m)) + 0.5;
    for (const k of ['t', 'b'] as const) {
      const g = c.createLinearGradient(0, rects[k].top - 14, 0, rects[k].top + rects[k].height);
      g.addColorStop(0, `rgba(${color},.8)`);
      g.addColorStop(1, `rgba(${color},.15)`);
      c.fillStyle = g;
      c.fillRect(x - 0.5, rects[k].top - 14, 1, rects[k].height + 14);
    }
    c.fillStyle = c.strokeStyle = `rgb(${color})`;
    if (sun) { c.beginPath(); c.arc(x, y + 3, 4.5, Math.PI, 0); c.fill(); c.fillRect(x - 7, y + 4, 14, 1.5); }
    else c.fillRect(x - 5, y - 1, 10, 5);

    const w = c.measureText(clock(m)).width;
    const free = ([a, b]: [number, number]) => a > left - 4 && b < right + 4 && taken.every(([p, q], j) => j === i || b < p || a > q);
    const before: [number, number] = [x - 13 - w, x - 13], after: [number, number] = [x + 13, x + 13 + w];
    const spot = (m < DAY / 2 === (marks[i + 1]?.m < DAY / 2) ? [before, after] : [after, before]).find(free);
    if (!spot) return;
    taken.push(spot);
    c.fillStyle = `rgb(${INK})`;
    c.textAlign = 'left';
    c.fillText(clock(m), spot[0], y + 1);
  });
}

function dot(c: C2D, x: number, y: number, r: number, fill: string) {
  c.beginPath(); c.arc(x, y, r + 2, 0, 7); c.fillStyle = `rgb(${BACK})`; c.fill();
  c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = fill; c.fill();
}

function tag(c: C2D, text: string, x: number, y: number, size: number) {
  c.font = `500 ${size}px ${FONT}`;
  c.lineJoin = 'round';
  c.lineWidth = 3;
  c.strokeStyle = `rgba(${BACK},.6)`;
  c.strokeText(text, x, y);
  c.fillStyle = `rgb(${INK})`;
  c.fillText(text, x, y);
}
