"""python3 linux/test_screens.py, on Linux. The GNOME test needs PyGObject and a session bus:
dbus-run-session -- python3 linux/test_screens.py"""
import array
import json
import os
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import unittest
from pathlib import Path

import screens

WARM = (1, 0.5, 0.25)


class FakeWayland(threading.Thread):
    """Just enough of a desktop: two monitors, one of which another app already controls."""

    def __init__(self, path, manager=True):
        super().__init__(daemon=True)
        self.manager, self.ramps, self.outputs, self.refused, self.trouble = manager, {}, {}, 0, None
        self.server = socket.socket(socket.AF_UNIX)
        self.server.bind(path)
        self.server.listen()

    def run(self):
        try:
            self.serve()
        except Exception as e:      # noqa: BLE001
            self.trouble = e

    def serve(self):
        link, _ = self.server.accept()
        buffer, fds, objects = b'', [], {1: 'display'}

        def tell(target, opcode, body=b''):
            link.sendall(struct.pack('=IHH', target, opcode, 8 + len(body)) + body)

        def announce(registry, name, interface):
            text = interface.encode() + b'\0'
            tell(registry, 0, struct.pack('=II', name, len(text)) + text + b'\0' * (-len(text) % 4) + struct.pack('=I', 1))

        while True:
            data, sent, _, _ = socket.recv_fds(link, 65536, 8)
            if not data:
                return
            buffer, fds = buffer + data, fds + list(sent)
            while len(buffer) >= 8:
                target, opcode, size = struct.unpack_from('=IHH', buffer)
                if len(buffer) < size:
                    break
                body, buffer = buffer[8:size], buffer[size:]
                kind = objects[target]
                if kind == 'display' and opcode == 0:
                    tell(struct.unpack('=I', body)[0], 0, struct.pack('=I', 0))
                elif kind == 'display':
                    registry, = struct.unpack('=I', body)
                    objects[registry] = 'registry'
                    announce(registry, 7, 'wl_output')
                    announce(registry, 8, 'wl_output')
                    announce(registry, 9, 'wl_shm')
                    if self.manager:
                        announce(registry, 10, screens.WlrScreen.MANAGER)
                elif kind == 'registry':
                    name, length = struct.unpack_from('=II', body)
                    new, = struct.unpack_from('=I', body, len(body) - 4)
                    objects[new] = body[8:8 + length - 1].decode()
                    self.outputs[new] = name
                elif kind == screens.WlrScreen.MANAGER:
                    new, output = struct.unpack('=II', body)
                    objects[new] = ('control', self.outputs[output])
                    if self.outputs[output] == 7:
                        tell(new, 0, struct.pack('=I', 256))
                    else:
                        self.refused += 1
                        tell(new, 1)
                elif opcode == 0:
                    with os.fdopen(fds.pop(0), 'rb') as f:
                        numbers = array.array('H', f.read())
                    self.ramps[kind[1]] = [list(numbers[i:i + 256]) for i in (0, 256, 512)]


class Wayland(unittest.TestCase):
    def desktop(self, **options):
        path = os.path.join(tempfile.mkdtemp(), 'wayland-test')
        os.environ['WAYLAND_DISPLAY'] = path
        self.addCleanup(os.environ.pop, 'WAYLAND_DISPLAY')
        fake = FakeWayland(path, **options)
        fake.start()
        return fake

    def test_ramps_arrive(self):
        fake = self.desktop()
        screen = screens.WlrScreen()
        self.assertTrue(screen.apply(WARM))
        self.assertTrue(screen.apply(WARM))
        self.assertIsNone(fake.trouble)
        self.assertEqual([r[-1] for r in fake.ramps[7]], [65535, 32768, 16384])
        self.assertEqual([r[0] for r in fake.ramps[7]], [0, 0, 0])
        self.assertNotIn(8, fake.ramps)
        self.assertGreater(fake.refused, 1, 'asks again for the taken monitor')
        screen.close()

    def test_other_desktops_are_left_alone(self):
        self.desktop(manager=False)
        with self.assertRaises(screens.Unsupported):
            screens.WlrScreen()


def fake_mutter():
    from gi.repository import Gio, GLib
    state = {'serial': 3, 'set': {}}
    xml = f'''<node><interface name="{screens.GnomeScreen.NAME}">
      <method name="GetResources"><arg direction="out" type="u"/><arg direction="out" type="a(uxiiiiiuaua{{sv}})"/></method>
      <method name="GetCrtcGamma"><arg direction="in" type="u"/><arg direction="in" type="u"/>
        <arg direction="out" type="aq"/><arg direction="out" type="aq"/><arg direction="out" type="aq"/></method>
      <method name="SetCrtcGamma"><arg direction="in" type="u"/><arg direction="in" type="u"/>
        <arg direction="in" type="aq"/><arg direction="in" type="aq"/><arg direction="in" type="aq"/></method>
      <method name="Seen"><arg direction="out" type="a{{uaq}}"/></method>
      <method name="Replug"/></interface></node>'''

    def call(_bus, _who, _path, _interface, method, args, reply):
        a = args.unpack()
        if method in ('GetCrtcGamma', 'SetCrtcGamma') and a[0] != state['serial']:
            reply.return_dbus_error('org.freedesktop.DBus.Error.AccessDenied', 'stale')
        elif method == 'GetResources':
            crtcs = [(0, 40, 0, 0, 1920, 1080, 5, 0, [0], {}), (1, 41, 0, 0, 0, 0, -1, 0, [0], {})]
            reply.return_value(GLib.Variant('(ua(uxiiiiiuaua{sv}))', (state['serial'], crtcs)))
        elif method == 'GetCrtcGamma':
            reply.return_value(GLib.Variant('(aqaqaq)', ([0] * 1024,) * 3))
        elif method == 'SetCrtcGamma':
            state['set'][a[1]] = [len(a[2]), a[2][-1], a[3][-1], a[4][-1]]
            reply.return_value(None)
        elif method == 'Seen':
            reply.return_value(GLib.Variant('(a{uaq})', (state['set'],)))
        else:
            state['serial'] += 1
            reply.return_value(None)

    bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
    bus.register_object(screens.GnomeScreen.PATH, Gio.DBusNodeInfo.new_for_xml(xml).interfaces[0], call, None, None)
    Gio.bus_own_name_on_connection(bus, screens.GnomeScreen.NAME, 0, lambda *_: print('ready', flush=True), None)
    GLib.MainLoop().run()


class Gnome(unittest.TestCase):
    def test_ramps_arrive(self):
        try:
            import gi  # noqa: F401
        except ImportError:
            self.skipTest('no PyGObject')
        if not os.environ.get('DBUS_SESSION_BUS_ADDRESS'):
            self.skipTest('no session bus')
        fake = subprocess.Popen([sys.executable, __file__, 'mutter'], stdout=subprocess.PIPE, text=True)
        self.addCleanup(fake.stdout.close)
        self.addCleanup(fake.wait)
        self.addCleanup(fake.kill)
        self.assertEqual(fake.stdout.readline(), 'ready\n')
        screen = screens.GnomeScreen()
        self.assertTrue(screen.apply(WARM))
        self.assertEqual(screen.call('Seen').unpack()[0], {0: [1024, 65535, 32768, 16384]})
        screen.call('Replug')       # the numbers it knew are stale now
        self.assertTrue(screen.apply((1, 1, 0)))
        self.assertEqual(screen.call('Seen').unpack()[0], {0: [1024, 65535, 65535, 0]})


# Stands in for KDE's tool, with the same words in its answers. One screen is in HDR, where profiles don't count.
KSCREEN_DOCTOR = """#!/usr/bin/env python3
import json, sys
file = __file__ + '.json'
state = json.load(open(file))
if sys.argv[1] == '-j':
    outputs = [dict(name=n, enabled=True, connected=True, iccProfilePath=p, hdr=n == 'HDMI-A-1') for n, (p, s) in state.items()]
    print(json.dumps({'outputs': outputs + [dict(name='Virtual-0', enabled=True, connected=True)]}))
elif sys.argv[1] == '-o':
    for i, (n, (p, s)) in enumerate(state.items()):
        print(f'\x1b[01;32mOutput: \x1b[0;0m{i + 1} {n} some-uuid\\n\\t\x1b[01;33mICC profile: \x1b[0;0m{p or "none"}\\n\\t\x1b[01;33mColor profile source: \x1b[0;0m{s}')
else:
    for order in sys.argv[1:]:
        _, name, what, value = order.split('.', 3)
        state[name][what != 'iccprofile'] = value
    json.dump(state, open(file, 'w'))
"""


class Kde(unittest.TestCase):
    def test_borrows_and_returns_the_profile(self):
        folder = Path(tempfile.mkdtemp())
        own = folder / 'own.v2.icc'
        own.write_bytes(screens.tinted_profile('', (1, 0.5, 1)))
        tool, state = folder / 'kscreen-doctor', folder / 'kscreen-doctor.json'
        tool.write_text(KSCREEN_DOCTOR)
        tool.chmod(0o755)
        first = {'eDP-1': ['', 'EDID'], 'DP-2': [str(own), 'ICC'], 'HDMI-A-1': ['', 'sRGB']}
        state.write_text(json.dumps(first))
        old = {k: os.environ.get(k) for k in ('PATH', 'XDG_CONFIG_HOME')}
        self.addCleanup(lambda: [os.environ.pop(k) if v is None else os.environ.update({k: v}) for k, v in old.items()])
        os.environ.update(PATH=f"{folder}:{old['PATH']}", XDG_CONFIG_HOME=str(folder))
        restore = folder / 'autostart/scotoperiod-restore.desktop'

        def top(name):
            path, source = json.loads(state.read_text())[name]
            self.assertEqual(source, 'ICC')
            data = Path(path).read_bytes()
            at, size = next(struct.unpack_from('>II', data, 136 + 12 * i) for i in range(20) if data[132 + 12 * i:136 + 12 * i] == b'vcgt')
            return [round(c[255], 2) for c in screens._calibration(data[at:at + size])]

        for rgb in (WARM, (1, 0.5, 0)):             # twice, so colors would pile up if they could
            self.assertTrue(screens.KdeScreen(folder).apply(rgb))
        self.assertEqual((top('eDP-1'), top('DP-2')), ([1, 0.5, 0], [1, 0.25, 0]))
        self.assertEqual(json.loads(state.read_text())['HDMI-A-1'], ['', 'sRGB'])
        self.assertTrue(restore.exists())
        screens.KdeScreen(folder).close()           # as a later run would, after a crash
        self.assertEqual(json.loads(state.read_text()), first)
        self.assertFalse(restore.exists())
        self.assertEqual(list((folder / 'profiles').iterdir()), [])


class Profile(unittest.TestCase):
    def tags(self, data):
        self.assertEqual(struct.unpack_from('>I', data)[0], len(data))
        self.assertEqual(data[36:40], b'acsp')
        found = {}
        for i in range(struct.unpack_from('>I', data, 128)[0]):
            name, start, size = struct.unpack_from('>4sII', data, 132 + 12 * i)
            self.assertEqual(start % 4, 0)
            found[name] = data[start:start + size]
        return found

    def test_curves(self):
        first = screens.tinted_profile('', WARM)
        curves = screens._calibration(self.tags(first)[b'vcgt'])
        for curve, c in zip(curves, WARM):
            self.assertAlmostEqual(curve[255], c, 4)
            self.assertAlmostEqual(curve[128], c * 128 / 255, 4)

    def test_keeps_the_screens_own_profile(self):
        with tempfile.NamedTemporaryFile(suffix='.icc') as own:
            own.write(screens.tinted_profile('', (0.9, 0.8, 0.7)))      # stands in for a calibrated screen
            own.flush()
            tags = self.tags(screens.tinted_profile(own.name, WARM))
            self.assertEqual(tags[b'rXYZ'], self.tags(Path(own.name).read_bytes())[b'rXYZ'])
            for curve, c in zip(screens._calibration(tags[b'vcgt']), (0.9, 0.4, 0.175)):
                self.assertAlmostEqual(curve[255], c, 3)


class Edid(unittest.TestCase):
    def edid(self, extra):
        first = bytearray(128)
        first[21], first[22], first[126] = 34, 19, 1
        first[54:72] = b'\0\0\0\xfc\0' + b'Test 15\n     '
        return bytes(first) + bytes(extra)

    def test_hdr(self):
        b = bytearray(128)
        b[0], b[2] = 2, 11
        b[4:11] = bytes([7 << 5 | 6, 6, 5, 1, 128, 96, 0])      # brightest spot 800 nits, full page 400
        nits, inches, model = screens.read_edid(self.edid(b))
        self.assertEqual((nits, model), (400, 'Test 15'))
        self.assertAlmostEqual(inches, 15.33, 2)

    def test_displayid(self):
        b = bytearray(128)
        b[0], b[2] = 0x70, 60
        b[5], b[7] = 0x21, 29
        b[29:31] = struct.pack('<e', 600)
        self.assertEqual(screens.read_edid(self.edid(b))[0], 600)

    def test_quiet_screen(self):
        self.assertIsNone(screens.read_edid(self.edid(bytes(128)))[0])


if __name__ == '__main__':
    fake_mutter() if sys.argv[1:] == ['mutter'] else unittest.main()
