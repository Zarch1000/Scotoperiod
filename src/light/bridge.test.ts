import test from 'node:test';
import assert from 'node:assert/strict';

const INIT = { type: 'init', state: '{}', nits: 400, inches: 14, backlight: 0.5, blocked: false, startup: true };

// Each import gets its own copy of the bridge, which looks for the app around it when it loads.
async function load(name: string, around: object) {
  Object.assign(globalThis, { window: around });
  return (await import(`./bridge.ts?${name}`)) as typeof import('./bridge');
}

test('Windows: messages go both ways through WebView2', async () => {
  const sent: unknown[] = [];
  let hear = (_: { data: unknown }) => {};
  const webview = { postMessage: (m: unknown) => sent.push(m), addEventListener: (_: string, fn: typeof hear) => (hear = fn) };
  const bridge = await load('windows', { chrome: { webview } });
  const start = bridge.connect();
  assert.deepEqual(sent, [{ type: 'ready' }]);
  hear({ data: INIT });
  assert.deepEqual(await start, { state: '{}', device: { nits: 400, inches: 14, backlight: 0.5, blocked: false }, startup: true, hotkey: 'Ctrl+Alt+L' });
});

test('Mac and Linux: text goes out, and the app calls window.scotoperiod', async () => {
  const sent: string[] = [];
  const page: { webkit: object; scotoperiod?: (m: unknown) => void } = {
    webkit: { messageHandlers: { scotoperiod: { postMessage: (json: string) => sent.push(json) } } },
  };
  const bridge = await load('webkit', page);
  const heard: unknown[] = [];
  bridge.listen((m) => heard.push(m));
  const start = bridge.connect();
  assert.deepEqual(sent, ['{"type":"ready"}']);
  page.scotoperiod!({ ...INIT, hotkey: null });
  assert.equal((await start).hotkey, null);
  page.scotoperiod!({ type: 'pause', on: true });
  assert.deepEqual(heard.at(-1), { type: 'pause', on: true });
});

test('a plain browser has no app around it', async () => {
  const bridge = await load('browser', { webkit: {} });
  assert.equal(bridge.isNative, false);
  assert.equal((await bridge.connect()).startup, false);
});
