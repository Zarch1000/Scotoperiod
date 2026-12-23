import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AXIS, Axis, DAY, Lines, Pt, clamp, lerp, tint } from '../light/engine';
import { Hover, Rect, at, clock, draw, lightAt } from '../light/draw';
import { send } from '../light/bridge';
import { LightSettings, ScreenLight } from '../light/useScreenLight';

interface Drag {
  k: Axis;
  was: LightSettings;
  index: number; // -1 moves the whole line
  list: Pt[];
  m: number;
  u: number;
  dm: number;
  du: number;
}

const GRAPHS: { k: Axis; name: string }[] = [
  { k: 't', name: 'Temperature' },
  { k: 'b', name: 'Brightness' },
];
const GAP = 6; // minutes kept between neighboring points
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

/** Today's light. In Auto it can only be looked at; otherwise the lines can be dragged. */
export const LightGraphs: React.FC<{ light: ScreenLight }> = ({ light }) => {
  const { settings, setSettings, lines, day, now } = light;
  const { auto } = settings;
  const frame = useRef<HTMLDivElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const plots = useRef<Record<Axis, HTMLDivElement | null>>({ t: null, b: null });
  const [hover, setHover] = useState<Hover | null>(null);
  const drag = useRef<Drag | null>(null);
  const tap = useRef<{ time: number; k: Axis; index: number } | null>(null);
  const [shown, setShown] = useState<Lines>(lines);
  const shownRef = useRef(shown);
  const [size, setSize] = useState(0); // bumps when the layout or fonts change

  const nowMinute = now.getHours() * 60 + now.getMinutes();

  /* ---------- painting ---------- */

  // Lines glide to a new shape, except while a point is held.
  useEffect(() => {
    const show = (l: Lines) => {
      shownRef.current = l;
      setShown(l);
    };
    if (drag.current || reduced.matches) return show(lines);
    const from = shownRef.current, start = performance.now();
    let id = requestAnimationFrame(function step(time) {
      const x = clamp((time - start) / 420, 0, 1), k = 1 - (1 - x) ** 3;
      const mix = (key: Axis) => lines[key].map((v, i) => lerp(from[key][i], v, k));
      show(x < 1 ? { t: mix('t'), b: mix('b') } : lines);
      if (x < 1) id = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(id);
  }, [lines]);

  useEffect(() => {
    const bump = () => setSize((n) => n + 1);
    const watch = new ResizeObserver(bump);
    watch.observe(frame.current!);
    document.fonts.load('11px "IBM Plex Mono"').then(bump, bump);
    return () => watch.disconnect();
  }, []);

  useLayoutEffect(() => {
    const outer = frame.current!.getBoundingClientRect();
    const rect = (k: Axis): Rect => {
      const r = plots.current[k]!.getBoundingClientRect();
      return { left: r.left - outer.left, top: r.top - outer.top, width: r.width, height: r.height };
    };
    draw(canvas.current!, {
      rects: { t: rect('t'), b: rect('b') },
      shown, day, hover, now: nowMinute,
    });
  }, [shown, day, hover, nowMinute, size]);

  // The real screen shows the held point's light until it is let go.
  useEffect(() => {
    if (drag.current && hover) {
      send({ type: 'preview', rgb: tint(AXIS.t.fromU(at(lines.t, hover.m)), AXIS.b.fromU(at(lines.b, hover.m))) });
    }
  }, [lines, hover]);

  /* ---------- editing ---------- */

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as Element).matches?.('input:not([type=range])')) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) light.undo();
      else if (key === 'y' || key === 'z') light.redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  });

  const withPoints = (s: LightSettings, k: Axis, list: Pt[]): LightSettings => ({
    ...s,
    edited: { ...s.edited, [k]: true },
    points: { ...s.points, [k]: list },
  });

  const moved = (list: Pt[], i: number, t: number, u: number) =>
    list.map((p, j) =>
      j === i
        ? {
            t: Math.round(clamp(t, i ? list[i - 1].t + GAP : 0, i < list.length - 1 ? list[i + 1].t - GAP : DAY - 1)),
            u: clamp(u, 0, 1),
          }
        : p
    );

  const remove = (k: Axis, i: number) => {
    const list = settings.points[k];
    if (list.length < 2) return;
    light.remember(settings);
    setSettings(withPoints(settings, k, list.filter((_, j) => j !== i)));
  };

  const locate = (k: Axis, e: React.PointerEvent) => {
    const r = plots.current[k]!.getBoundingClientRect();
    const m = clamp((e.clientX - r.left) / r.width, 0, 1) * DAY;
    const u = clamp(1 - (e.clientY - r.top) / r.height, 0, 1);
    const line = at(lines[k], m);
    return { m, u, line, near: Math.abs(line - u) * r.height < 26, width: r.width };
  };

  const pointIndex = (e: React.SyntheticEvent) => {
    const i = (e.target as HTMLElement).dataset.index;
    return i === undefined ? -1 : Number(i);
  };

  const down = (k: Axis) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || auto) return;
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
    const { m, u, line, near, width } = locate(k, e);
    let next = settings, list = next.points[k], index = pointIndex(e);

    if (e.shiftKey) index = -1;
    else if (index >= 0) {
      const last = tap.current;
      if (last && last.k === k && last.index === index && e.timeStamp - last.time < 350) {
        tap.current = null;
        return remove(k, index);
      }
      tap.current = { time: e.timeStamp, k, index };
    } else {
      tap.current = null;
      const t = clamp(Math.round(m), 0, DAY - 1), reach = near ? Math.max((12 / width) * DAY, GAP) : GAP;
      index = list.findIndex((p) => Math.abs(p.t - t) < reach);
      if (index < 0) {
        index = list.filter((p) => p.t < t).length;
        list = [...list.slice(0, index), { t, u: near ? line : u }, ...list.slice(index)];
      } else if (!near) list = moved(list, index, list[index].t, u);
      next = withPoints(next, k, list);
    }
    const p = list[index];
    drag.current = { k, was: settings, index, list, m, u, dm: p ? p.t - m : 0, du: p ? p.u - u : 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
    light.setDragging(true);
    setSettings(next);
    setHover({ k, m: p?.t ?? m, held: true, near: true });
  };

  const move = (k: Axis) => (e: React.PointerEvent<HTMLDivElement>) => {
    const { m, u, near } = locate(k, e), d = drag.current;
    if (!d) {
      const i = pointIndex(e);
      return setHover({ k, m: i >= 0 ? settings.points[k][i].t : m, held: i >= 0, near: near && !auto });
    }
    if (d.k !== k) return;
    const list =
      d.index < 0
        ? d.list
            .map((p) => ({ t: Math.round(p.t + m - d.m + DAY) % DAY, u: clamp(p.u + u - d.u, 0, 1) }))
            .sort((a, b) => a.t - b.t)
            .filter((p, i, all) => !i || p.t > all[i - 1].t)
        : moved(d.list, d.index, m + d.dm, u + d.du);
    setSettings((s) => withPoints(s, k, list));
    setHover({ k, m: d.index < 0 ? m : list[d.index].t, held: true, near: true });
  };

  const drop = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    if (JSON.stringify(d.was.points) !== JSON.stringify(settings.points)) light.remember(d.was);
    light.setDragging(false);
    send({ type: 'preview', rgb: null });
  };

  const nudge = (k: Axis, i: number) => (e: React.KeyboardEvent) => {
    const big = e.shiftKey ? 5 : 1, p = settings.points[k][i];
    if (e.key === 'Delete' || e.key === 'Backspace') remove(k, i);
    else {
      const dt = { ArrowLeft: -5, ArrowRight: 5 }[e.key] ?? 0, du = { ArrowDown: -0.01, ArrowUp: 0.01 }[e.key] ?? 0;
      if (!dt && !du) return;
      light.remember(settings);
      setSettings(withPoints(settings, k, moved(settings.points[k], i, p.t + dt * big, p.u + du * big)));
    }
    e.preventDefault();
  };

  return (
    <div ref={frame} className="relative flex flex-col gap-5 h-[640px]">
      {GRAPHS.map(({ k, name }) => (
        <section
          key={k}
          aria-label={name}
          className="flex-1 min-h-0 flex flex-col bg-[#111621] border border-[#1E2738] px-5 pt-4 pb-3"
        >
          <div className="flex items-baseline gap-3 pb-3 border-b border-[#1A2232]">
            <span
              className="font-mono tabular-nums text-2xl leading-none font-semibold text-[#F8FAFC] tracking-tight"
              data-testid={`now-${k}`}
            >
              {AXIS[k].text(AXIS[k].fromU(at(lines[k], drag.current && hover ? hover.m : nowMinute)))}
            </span>
            <h2 className="text-xs text-[#94A3B8]">{name}</h2>
          </div>
          <div
            ref={(el) => {
              plots.current[k] = el;
            }}
            data-testid={`plot-${k}`}
            className={`light-plot ${auto ? '' : 'editable'} relative z-10 flex-1 min-h-0 ml-12 mr-1 mb-10 ${k === 't' ? 'mt-12' : 'mt-7'}`}
            onPointerDown={down(k)}
            onPointerMove={move(k)}
            onPointerUp={drop}
            onPointerCancel={drop}
            onPointerLeave={() => {
              if (!drag.current) setHover(null);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              const i = pointIndex(e);
              if (i >= 0 && !drag.current) remove(k, i);
            }}
          >
            {!auto &&
              settings.points[k].map((p, i) => (
                <div
                  key={i}
                  data-index={i}
                  tabIndex={0}
                  role="slider"
                  aria-label={`${name} point`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(p.u * 100)}
                  aria-valuetext={`${clock(p.t)}, ${AXIS[k].text(AXIS[k].fromU(p.u))}`}
                  onKeyDown={nudge(k, i)}
                  className={`light-point ${hover?.held && hover.k === k && hover.m === p.t ? 'held' : ''}`}
                  style={{
                    left: `${(p.t / DAY) * 100}%`,
                    top: `${(1 - at(shown[k], p.t)) * 100}%`,
                    ['--light' as string]: lightAt(at(shown.t, p.t)).join(' '),
                  }}
                />
              ))}
          </div>
        </section>
      ))}
      <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 w-full h-full pointer-events-none" />
    </div>
  );
};
