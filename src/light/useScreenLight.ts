import { useEffect, useMemo, useRef, useState } from 'react';
import { listen, saveState, send, Start } from './bridge';
import {
  AXIS, Axis, DAY, Lines, Pt, Screen, SkyDay, STEP,
  autoLight, clamp, fit, sampleCurve, skyDay, tint,
} from './engine';
import { at } from './draw';
import { placeFromTimezone } from '../lib/locations';

/** What the calculator is set to, and so what the screen follows in Auto. */
export interface Plan {
  name: string;
  latitude: number;
  longitude: number;
  timezone: string | null;
  age: number;
}

export interface LightSettings {
  auto: boolean; // follow the calculator; otherwise the points below
  edited: Record<Axis, boolean>;
  points: Record<Axis, Pt[]>;
  paused: boolean;
}

const points = (k: Axis, list: [hour: number, value: number][]) =>
  list.map(([h, v]) => ({ t: h * 60, u: AXIS[k].toU(v) }));

const DEFAULTS: LightSettings = {
  auto: true,
  edited: { t: false, b: false },
  points: {
    t: points('t', [[5.5, 2000], [8, 6500], [17, 6500], [20, 3000], [22.5, 2000]]),
    b: points('b', [[6, 0.3], [8, 1], [17, 1], [19, 0.6], [21.5, 0.6], [22.5, 0.3]]),
  },
  paused: false,
};

export function readState(json: string | null): { plan: Plan; light: LightSettings } {
  let plan: Plan = { ...placeFromTimezone(), age: 35 };
  try {
    const s = JSON.parse(json ?? '');
    const good = (k: Axis) =>
      Array.isArray(s.light.points[k]) && s.light.points[k].length > 0 &&
      s.light.points[k].every((p: Pt) => p.t >= 0 && p.t < DAY && p.u >= 0 && p.u <= 1);
    if (s.home && [s.home.latitude, s.home.longitude, s.home.age].every(Number.isFinite)) plan = s.home;
    if (good('t') && good('b')) {
      // Version 1.0 had one switch per line.
      const auto = typeof s.light.auto === 'boolean' ? s.light.auto : !s.home || (s.light.auto.t && s.light.auto.b);
      const { edited, points, paused } = { ...DEFAULTS, ...s.light };
      return { plan, light: { auto, edited, points, paused } };
    }
  } catch {
    // first run
  }
  return { plan, light: DEFAULTS };
}

const startOfDay = (offset = 0) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset);
};

export type ScreenLight = ReturnType<typeof useScreenLight>;

/** Works out the light for today and tomorrow and keeps the real screen following it. */
export function useScreenLight(start: Start) {
  const [first] = useState(() => readState(start.state));
  const [plan, setPlan] = useState(first.plan);
  const [settings, setSettings] = useState(first.light);
  const [device, setDevice] = useState(start.device);
  const [now, setNow] = useState(() => new Date());
  const [dragging, setDragging] = useState(false);
  const past = useRef<LightSettings[]>([]);
  const future = useRef<LightSettings[]>([]);

  const today = startOfDay().getTime();

  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = window.setInterval(tick, 15000);
    const stop = listen((m) => {
      if (m.type === 'tick' || m.type === 'shown') tick();
      if (m.type === 'pause') setSettings((s) => ({ ...s, paused: m.on }));
      if (m.type === 'blocked') setDevice((d) => ({ ...d, blocked: m.on }));
      if (m.type === 'backlight') setDevice((d) => ({ ...d, backlight: m.value }));
    });
    return () => {
      window.clearInterval(timer);
      stop();
    };
  }, []);

  /* ---------- the lines ---------- */

  const { auto, points: pts } = settings;
  const days = useMemo<SkyDay[]>(
    () => [0, 1].map((i) => skyDay(startOfDay(i), plan, plan.age)),
    [plan, today]
  );

  // The system can report no screen at all while the display is off or the app is hidden.
  const { width: w, height: h } = window.screen.width > 0 ? window.screen : { width: 16, height: 9 };
  const screen = useMemo<Screen>(() => {
    const cm = (device.inches ?? 15.6) * 2.54;
    const d = Math.hypot(w, h);
    return {
      nits: device.nits ?? 300, backlight: device.backlight ?? 1,
      width: (cm * w) / d, height: (cm * h) / d, distance: 60, // about arm's length
    };
  }, [device, w, h]);

  // Today's and tomorrow's. By hand, every day is the same.
  const automatic = useMemo(() => days.map((day) => autoLight(day, screen)), [days, screen]);
  const manual = useMemo((): Lines[] => [{ t: sampleCurve(pts.t), b: sampleCurve(pts.b) }], [pts]);
  const lines = auto ? automatic : manual;

  /* ---------- the real screen ---------- */

  useEffect(() => {
    if (dragging) return;
    const push = () => {
      const t0 = today, tomorrow = startOfDay(1).getTime(), step = STEP * 6e4, rgb: number[] = [];
      for (let ms = t0; ms <= t0 + 2 * 864e5; ms += step) {
        const d = new Date(ms), m = d.getHours() * 60 + d.getMinutes();
        const l = lines[ms >= tomorrow ? lines.length - 1 : 0];
        for (const v of tint(AXIS.t.fromU(at(l.t, m)), AXIS.b.fromU(at(l.b, m)))) rgb.push(+v.toFixed(4));
      }
      send({ type: 'schedule', t0, step, rgb });
    };
    // Opened at login there is no window yet, and WebKit holds back the timers of a hidden page.
    if (document.hidden) return push();
    const timer = window.setTimeout(push, 40);
    return () => window.clearTimeout(timer);
  }, [lines, dragging, today]);

  useEffect(() => send({ type: 'pause', on: settings.paused }), [settings.paused]);

  useEffect(() => {
    if (!dragging) saveState(JSON.stringify({ home: plan, light: settings }));
  }, [plan, settings, dragging]);

  /* ---------- changes ---------- */

  const remember = (was: LightSettings) => {
    past.current = [...past.current.slice(-199), was];
    future.current = [];
  };

  // Undo covers the lines, not the settings around them.
  const travel = (from: typeof past, to: typeof past) => {
    const next = settings.auto ? undefined : from.current.pop();
    if (!next) return;
    to.current.push(settings);
    setSettings({ ...settings, points: next.points, edited: next.edited });
  };

  // Turning Auto off keeps the light as it is, as points to move, unless a line was
  // already set by hand. Then that one comes back.
  const toggleAuto = () => {
    past.current = [];
    future.current = [];
    const own = (k: Axis) =>
      settings.edited[k] ? pts[k] : fit(lines[0][k]).map((p) => ({ t: p.t, u: clamp(p.u, 0, 1) }));
    setSettings({ ...settings, auto: !auto, points: auto ? { t: own('t'), b: own('b') } : pts });
  };

  return {
    plan, setPlan,
    settings, setSettings, toggleAuto, remember,
    undo: () => travel(past, future),
    redo: () => travel(future, past),
    day: days[0], lines: lines[0], now, device,
    setDragging,
  };
}
