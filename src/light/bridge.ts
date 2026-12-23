// Talks to the Windows, Mac or Linux app around this page. In a plain browser everything
// still works except the screen itself, and settings live in localStorage.

interface WebView {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (e: { data: HostMessage }) => void): void;
}

export interface Device {
  nits: number | null; // peak brightness, from the screen itself or from setup
  inches: number | null;
  backlight: number | null;
  blocked: Blocked;
}

// Whether something keeps this app from coloring the screen: another app, or the reason in words.
export type Blocked = boolean | string;

export type HostMessage =
  | { type: 'init'; state: string | null; nits: number | null; inches: number | null; backlight: number | null; blocked: Blocked; startup: boolean; hotkey?: string | null }
  | { type: 'blocked'; on: Blocked }
  | { type: 'tick' }
  | { type: 'shown' } // the window was opened again
  | { type: 'pause'; on: boolean }
  | { type: 'backlight'; value: number | null };

type PageMessage =
  | { type: 'ready' }
  | { type: 'state'; json: string }
  | { type: 'schedule'; t0: number; step: number; rgb: number[] }
  | { type: 'preview'; rgb: number[] | null }
  | { type: 'pause'; on: boolean }
  | { type: 'startup'; on: boolean };

const KEY = 'scotoperiod';
const webview = findWebView();
const listeners = new Set<(m: HostMessage) => void>();

export const isNative = Boolean(webview);
export const send = (message: PageMessage) => webview?.postMessage(message);
export const listen = (fn: (m: HostMessage) => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

export function saveState(json: string) {
  if (webview) send({ type: 'state', json });
  else {
    try {
      localStorage.setItem(KEY, json);
    } catch {
      // private browsing: nothing to keep it in
    }
  }
}

export interface Start {
  state: string | null;
  device: Device;
  startup: boolean;
  hotkey: string | null; // pauses the light from anywhere
}

export function connect(): Promise<Start> {
  if (!webview) {
    let state: string | null = null;
    try {
      state = localStorage.getItem(KEY);
    } catch {
      // private browsing
    }
    return Promise.resolve({ state, device: { nits: null, inches: null, backlight: null, blocked: false }, startup: false, hotkey: null });
  }
  return new Promise((resolve) => {
    webview.addEventListener('message', ({ data }) => {
      if (data.type === 'init') {
        resolve({
          state: data.state,
          device: { nits: data.nits, inches: data.inches, backlight: data.backlight, blocked: data.blocked },
          startup: data.startup,
          hotkey: data.hotkey === undefined ? 'Ctrl+Alt+L' : data.hotkey,
        });
      }
      listeners.forEach((fn) => fn(data));
    });
    send({ type: 'ready' });
  });
}

// Windows' WebView2 has a two-way channel built in. WebKit, on Mac and Linux, only has the way
// out, so the app there answers by calling window.scotoperiod with each message.
function findWebView(): WebView | undefined {
  const w = window as unknown as {
    chrome?: { webview?: WebView };
    webkit?: { messageHandlers?: { scotoperiod?: { postMessage(json: string): void } } };
    scotoperiod?: (message: HostMessage) => void;
  };
  if (w.chrome?.webview) return w.chrome.webview;
  const out = w.webkit?.messageHandlers?.scotoperiod;
  if (!out) return undefined;
  return {
    postMessage: (message) => out.postMessage(JSON.stringify(message)),
    addEventListener: (_, listener) => {
      w.scotoperiod = (data) => listener({ data });
    },
  };
}
