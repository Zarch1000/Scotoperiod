"""Colors the whole screen, the mouse pointer included, on each kind of Linux desktop.

Every way in here multiplies what the screen shows by one number each for red, green and blue:

  X11                          the graphics card's gamma ramps, through XRandR
  Sway, Hyprland and others    the same ramps, through the wlr-gamma-control protocol
  GNOME on Wayland             the same ramps, through GNOME's own D-Bus interface
  KDE Plasma on Wayland        a color profile whose calibration curves are the ramps
"""
import array
import ctypes
import ctypes.util
import json
import math
import os
import re
import shutil
import socket
import struct
import subprocess
import time
from pathlib import Path

WHITE = (1.0, 1.0, 1.0)


class Unsupported(Exception):
    """This way of coloring the screen isn't available here."""


def ramps(rgb, size):
    """Red, green and blue ramps, as three runs of 16-bit numbers."""
    top = max(size - 1, 1)
    return [array.array('H', (round(65535 * c * i / top) for i in range(size))) for c in rgb]


def open_screen(folder):
    """The way that works on this desktop, or Unsupported."""
    if os.environ.get('WAYLAND_DISPLAY') and os.environ.get('XDG_SESSION_TYPE') != 'x11':
        ways = [WlrScreen, GnomeScreen, lambda: KdeScreen(folder)]
    else:
        ways = [XScreen]
    for way in ways:
        try:
            return way()
        except (Unsupported, OSError):
            pass
    raise Unsupported("This desktop doesn't let apps color the screen, so only the calculator works here.")


# ---------- X11 ----------

class _Resources(ctypes.Structure):     # the start of XRRScreenResources
    _fields_ = [('timestamp', ctypes.c_ulong), ('configured', ctypes.c_ulong),
                ('ncrtc', ctypes.c_int), ('crtcs', ctypes.POINTER(ctypes.c_ulong))]


class _Gamma(ctypes.Structure):         # XRRCrtcGamma
    _fields_ = [('size', ctypes.c_int)] + [(c, ctypes.POINTER(ctypes.c_ushort)) for c in ('red', 'green', 'blue')]


def _library(name, fallback):
    return ctypes.CDLL(ctypes.util.find_library(name) or fallback)


_ErrorHandler = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_void_p, ctypes.c_void_p)


class XConnection:
    """A connection of our own. Its errors, such as a monitor unplugged a moment ago, are counted, not fatal."""

    def __init__(self):
        self.x = x = _library('X11', 'libX11.so.6')
        x.XOpenDisplay.restype = ctypes.c_void_p
        x.XOpenDisplay.argtypes = [ctypes.c_char_p]
        x.XDefaultRootWindow.restype = ctypes.c_ulong
        x.XSetErrorHandler.restype = ctypes.c_void_p
        x.XSetErrorHandler.argtypes = [ctypes.c_void_p]
        for name in ('XDefaultRootWindow', 'XCloseDisplay', 'XPending', 'XConnectionNumber'):
            getattr(x, name).argtypes = [ctypes.c_void_p]
        x.XSync.argtypes = [ctypes.c_void_p, ctypes.c_int]
        self.display = x.XOpenDisplay(None)
        if not self.display:
            raise Unsupported('No X display')
        self.root = x.XDefaultRootWindow(self.display)
        self.errors = 0
        self._handler = _ErrorHandler(self._error)      # kept, or Python would free it
        self._previous = x.XSetErrorHandler(ctypes.cast(self._handler, ctypes.c_void_p))

    def _error(self, display, event):
        if display == self.display or not self._previous:
            self.errors += 1
            return 0
        return _ErrorHandler(self._previous)(display, event)    # GTK's business

    def sync(self):
        """Waits for the server. True if everything since the last time went well."""
        self.errors = 0
        self.x.XSync(self.display, 0)
        return self.errors == 0


class XScreen:
    smooth = True

    def __init__(self):
        self.c = XConnection()
        self.rr = rr = _library('Xrandr', 'libXrandr.so.2')
        rr.XRRGetScreenResourcesCurrent.restype = ctypes.POINTER(_Resources)
        rr.XRRGetScreenResourcesCurrent.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
        rr.XRRFreeScreenResources.argtypes = [ctypes.POINTER(_Resources)]
        rr.XRRGetCrtcGammaSize.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
        rr.XRRAllocGamma.restype = ctypes.POINTER(_Gamma)
        rr.XRRSetCrtcGamma.argtypes = [ctypes.c_void_p, ctypes.c_ulong, ctypes.POINTER(_Gamma)]
        rr.XRRFreeGamma.argtypes = [ctypes.POINTER(_Gamma)]
        if not self.apply(WHITE):
            raise Unsupported('No gamma ramps')

    def apply(self, rgb):
        d, rr, done = self.c.display, self.rr, 0
        found = rr.XRRGetScreenResourcesCurrent(d, self.c.root)
        if not found:
            return False
        for i in range(found.contents.ncrtc):
            crtc = found.contents.crtcs[i]
            size = rr.XRRGetCrtcGammaSize(d, crtc)
            if size < 2:
                continue
            gamma = rr.XRRAllocGamma(size)
            for ramp, to in zip(ramps(rgb, size), (gamma.contents.red, gamma.contents.green, gamma.contents.blue)):
                ctypes.memmove(to, ramp.tobytes(), 2 * size)
            rr.XRRSetCrtcGamma(d, crtc, gamma)
            rr.XRRFreeGamma(gamma)
            done += 1
        rr.XRRFreeScreenResources(found)
        self.c.sync()
        return done > 0

    def close(self):
        self.apply(WHITE)


# ---------- Sway, Hyprland, niri, river, labwc, Wayfire ----------

class WlrScreen:
    """Speaks Wayland directly, since that is less than what a library would ask people to install.

    The desktop puts the ramps back by itself when the connection closes, even after a crash."""
    smooth = True
    MANAGER = 'zwlr_gamma_control_manager_v1'

    def __init__(self):
        path = os.environ['WAYLAND_DISPLAY']
        if not path.startswith('/'):
            path = os.path.join(os.environ.get('XDG_RUNTIME_DIR', ''), path)
        self.path = path
        self.connect()
        if not self.manager:
            self.socket.close()
            raise Unsupported(self.MANAGER)

    def connect(self):
        self.socket = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM | socket.SOCK_CLOEXEC)
        self.socket.settimeout(3)
        self.socket.connect(self.path)
        self.buffer = b''
        self.last_id = 1
        self.manager = None
        self.outputs = {}       # the desktop's name for each output -> our id for it
        self.controls = {}      # our id for each control -> [output name, ramp size]
        self.synced = set()
        self.registry = self.new_id()
        self.send(1, 1, struct.pack('=I', self.registry))       # wl_display.get_registry
        self.roundtrip()
        self.take_control()

    def new_id(self):
        self.last_id += 1
        return self.last_id

    def send(self, target, opcode, body=b'', fd=None):
        message = struct.pack('=IHH', target, opcode, 8 + len(body)) + body
        extra = [] if fd is None else [(socket.SOL_SOCKET, socket.SCM_RIGHTS, struct.pack('i', fd))]
        self.socket.sendmsg([message], extra)

    def bind(self, name, interface, version):
        new = self.new_id()
        text = interface.encode() + b'\0'
        text += b'\0' * (-len(text) % 4)
        self.send(self.registry, 0, struct.pack('=II', name, len(interface) + 1) + text + struct.pack('=II', version, new))
        return new

    def roundtrip(self):
        """Everything asked so far has been answered once this returns."""
        mark = self.new_id()
        self.send(1, 0, struct.pack('=I', mark))                # wl_display.sync
        while mark not in self.synced:
            data = self.socket.recv(65536)
            if not data:
                raise ConnectionError('The desktop closed the connection')
            self.buffer += data
            self.read()

    def read(self):
        while len(self.buffer) >= 8:
            target, opcode, size = struct.unpack_from('=IHH', self.buffer)
            if len(self.buffer) < size:
                break
            body, self.buffer = self.buffer[8:size], self.buffer[size:]
            self.event(target, opcode, body)

    def event(self, target, opcode, body):
        if target == 1 and opcode == 0:
            raise ConnectionError('Wayland error')
        if target == self.registry and opcode == 0:
            name, length = struct.unpack_from('=II', body)
            interface = body[8:8 + length - 1].decode()
            if interface == 'wl_output':
                self.outputs[name] = self.bind(name, interface, 1)
            elif interface == self.MANAGER:
                self.manager = self.bind(name, interface, 1)
        elif target == self.registry and opcode == 1:
            name, = struct.unpack('=I', body)
            self.outputs.pop(name, None)
            self.controls = {i: c for i, c in self.controls.items() if c[0] != name}
        elif target in self.controls:
            if opcode == 0:                                     # gamma_size
                self.controls[target][1], = struct.unpack('=I', body)
            else:                                               # failed: another app has it, or it has no ramps
                del self.controls[target]
                self.send(target, 1)
        elif opcode == 0 and target not in self.outputs.values():
            self.synced.add(target)

    def take_control(self):
        if not self.manager:
            return
        held = {c[0] for c in self.controls.values()}
        for name, output in self.outputs.items():
            if name not in held:
                control = self.new_id()
                self.controls[control] = [name, 0]
                self.send(self.manager, 0, struct.pack('=II', control, output))
        self.roundtrip()

    def apply(self, rgb):
        try:
            self.roundtrip()        # hears about monitors that came or went
            self.take_control()     # and asks again for any another app had
            done = 0
            for control, (_, size) in list(self.controls.items()):
                if not size:
                    continue
                fd = os.memfd_create('scotoperiod', os.MFD_CLOEXEC)
                try:
                    os.write(fd, b''.join(r.tobytes() for r in ramps(rgb, size)))
                    os.lseek(fd, 0, os.SEEK_SET)
                    self.send(control, 0, fd=fd)
                finally:
                    os.close(fd)
                done += 1
            self.roundtrip()
            return done > 0
        except OSError:
            self.socket.close()
            try:
                self.connect()      # so the next try has a fresh start
            except OSError:
                pass
            return False

    def close(self):
        self.socket.close()


# ---------- GNOME on Wayland ----------

class GnomeScreen:
    smooth = True
    NAME, PATH = 'org.gnome.Mutter.DisplayConfig', '/org/gnome/Mutter/DisplayConfig'

    def __init__(self):
        from gi.repository import Gio, GLib
        self.GLib = GLib
        self.sizes = None
        try:
            self.bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
            self.bus.signal_subscribe(self.NAME, self.NAME, 'MonitorsChanged', self.PATH, None,
                                      Gio.DBusSignalFlags.NONE, lambda *_: setattr(self, 'sizes', None))
            self.look()
        except GLib.Error as e:
            raise Unsupported(str(e))
        if not self.sizes:
            raise Unsupported('No gamma ramps')

    def call(self, method, args=None):
        from gi.repository import Gio
        return self.bus.call_sync(self.NAME, self.PATH, self.NAME, method, args, None,
                                  Gio.DBusCallFlags.NO_AUTO_START, 3000, None)

    def look(self):
        V = self.GLib.Variant
        found = self.call('GetResources')
        self.serial = found.get_child_value(0).unpack()
        self.sizes = {}
        for crtc in found.get_child_value(1).unpack():
            if crtc[6] < 0:     # no mode, so nothing is plugged in
                continue
            size = self.call('GetCrtcGamma', V('(uu)', (self.serial, crtc[0]))).get_child_value(0).n_children()
            if size > 1:
                self.sizes[crtc[0]] = size

    def apply(self, rgb):
        G = self.GLib
        for _ in range(2):      # the second time with news about the monitors
            try:
                if self.sizes is None:
                    self.look()
                for crtc, size in self.sizes.items():
                    curves = [G.Variant.new_from_bytes(G.VariantType('aq'), G.Bytes.new(r.tobytes()), True) for r in ramps(rgb, size)]
                    self.call('SetCrtcGamma', G.Variant.new_tuple(G.Variant('u', self.serial), G.Variant('u', crtc), *curves))
                return bool(self.sizes)
            except G.Error:
                self.sizes = None
        return False

    def close(self):
        self.apply(WHITE)


# ---------- KDE Plasma on Wayland ----------

class KdeScreen:
    """KWin has no gamma ramps to set, but it follows the calibration curves in a screen's color
    profile. This copies the profile each screen has, or plain sRGB, and scales those curves.

    KWin remembers the profile, so what was there before is written down first. If the app never gets
    to put it back, a small entry in the desktop's autostart does so at the next sign-in."""
    smooth = False      # each change starts a program, so no fading in small steps

    def __init__(self, folder):
        self.folder = Path(folder) / 'profiles'
        self.before = self.folder / 'before.json'
        self.now = None
        if not shutil.which('kscreen-doctor') or not self.screens():
            raise Unsupported('Not KDE')

    def screens(self):
        try:
            told = subprocess.run(['kscreen-doctor', '-j'], capture_output=True, text=True, timeout=5).stdout
            found = json.loads(told[told.index('{'):])['outputs']
        except (ValueError, KeyError, subprocess.SubprocessError):
            return []
        # The path is only listed for screens that take a profile, and KWin sets profiles aside in HDR.
        return [o for o in found if o.get('enabled') and 'iccProfilePath' in o and not o.get('hdr')]

    def sources(self):
        """Where each screen's colors come from: sRGB, ICC or EDID. Only the listing for people says."""
        try:
            told = subprocess.run(['kscreen-doctor', '-o'], capture_output=True, text=True, timeout=5).stdout
        except subprocess.SubprocessError:
            return {}
        told = re.sub(r'\x1b\[[0-9;]*m', '', told)
        return dict(re.findall(r'^Output: \d+ (\S+)(?:(?!^Output:).)*?Color profile source: (\w+)', told, re.M | re.S))

    def set(self, profiles):
        orders = []
        for name, (path, source) in profiles.items():
            orders += [f'output.{name}.iccprofile.{path}', f'output.{name}.colorProfileSource.{source}']
        if not orders:
            return False
        try:
            return subprocess.run(['kscreen-doctor', *orders], capture_output=True, timeout=10).returncode == 0
        except subprocess.SubprocessError:
            return False

    def apply(self, rgb):
        if rgb == WHITE:
            self.close()
            return True
        before = self.remembered()
        here = {o['name']: o['iccProfilePath'] or '' for o in self.screens()}
        if here.keys() - before.keys():
            sources = self.sources()
            for name in here.keys() - before.keys():
                ours = here[name].startswith(str(self.folder))
                before[name] = ['', 'sRGB'] if ours else [here[name], sources.get(name, 'ICC' if here[name] else 'sRGB')]
        self.folder.mkdir(parents=True, exist_ok=True)
        self.before.write_text(json.dumps(before))
        self.autostart(True)
        stamp = time.time_ns()      # KWin only reads a profile whose name is new
        old = list(self.folder.glob('*.icc'))
        profiles = {}
        for i, name in enumerate(here):
            path, source = before[name]
            file = self.folder / f'{stamp}-{i}.icc'
            file.write_bytes(tinted_profile(path if source == 'ICC' else '', rgb))
            profiles[name] = file, 'ICC'
        done = self.set(profiles)
        for file in old:
            file.unlink(missing_ok=True)
        return done

    def remembered(self):
        try:
            return json.loads(self.before.read_text())
        except (OSError, ValueError):
            return {}

    def autostart(self, on):
        entry = Path(os.environ.get('XDG_CONFIG_HOME') or Path.home() / '.config') / 'autostart' / 'scotoperiod-restore.desktop'
        if not on:
            entry.unlink(missing_ok=True)
        elif not entry.exists():
            entry.parent.mkdir(parents=True, exist_ok=True)
            entry.write_text('[Desktop Entry]\nType=Application\nName=Scotoperiod (restore color)\nNoDisplay=true\n'
                             f'Exec="{Path(__file__).with_name("scotoperiod")}" --restore\n')

    def close(self):
        before = self.remembered()
        here = {o['name'] for o in self.screens()}
        if self.set({name: was for name, was in before.items() if name in here}):
            away = {name: was for name, was in before.items() if name not in here}
            if away:        # unplugged for now, so their turn comes later
                self.before.write_text(json.dumps(away))
                return
            self.before.unlink(missing_ok=True)
            for file in self.folder.glob('*.icc'):
                file.unlink(missing_ok=True)
            self.autostart(False)


def tinted_profile(path, rgb):
    """A display profile with its calibration curves multiplied by a color."""
    tags = {}
    head = None
    if path:
        try:
            data = Path(path).read_bytes()
            head = data[:128]
            for i in range(struct.unpack_from('>I', data, 128)[0]):
                name, start, size = struct.unpack_from('>4sII', data, 132 + 12 * i)
                tags[name] = data[start:start + size]
        except (OSError, struct.error):
            tags = {}
    if not tags:
        head, tags = _srgb()
    curves = _calibration(tags.get(b'vcgt'))
    table = b''.join(struct.pack('>256H', *(round(65535 * min(1, c * v)) for v in curve)) for c, curve in zip(rgb, curves))
    tags[b'vcgt'] = b'vcgt' + struct.pack('>IIHHH', 0, 0, 3, 256, 2) + table
    tags.pop(b'MHC2', None)     # Windows' version of the same thing, which would win

    start = 132 + 12 * len(tags)
    listed = struct.pack('>I', len(tags))
    body = b''
    for name, tag in tags.items():
        listed += struct.pack('>4sII', name, start + len(body), len(tag))
        body += tag + b'\0' * (-len(tag) % 4)
    head = struct.pack('>I', start + len(body)) + head[4:84] + b'\0' * 16 + head[100:128]    # the old checksum is gone
    return head + listed + body


def _calibration(tag):
    """The three curves in a vcgt tag, as 256 numbers each from 0 to 1. Straight lines without one."""
    line = [i / 255 for i in range(256)]
    try:
        kind, = struct.unpack_from('>I', tag, 8)
        if kind == 1:           # a formula: gamma, lowest and highest value
            values = [v / 65536 for v in struct.unpack_from('>9i', tag, 12)]
            return [[lo + (hi - lo) * x ** g for x in line] for g, lo, hi in (values[0:3], values[3:6], values[6:9])]
        channels, count, width = struct.unpack_from('>HHH', tag, 12)
        numbers = struct.unpack_from(f'>{channels * count}{"B" if width == 1 else "H"}', tag, 18)
        top = 255 if width == 1 else 65535
        curves = [[n / top for n in numbers[c * count:(c + 1) * count]] for c in range(channels)]
        if channels == 1:
            curves *= 3

        def at(curve, x):
            p = x * (count - 1)
            i = min(int(p), count - 2)
            return curve[i] + (curve[i + 1] - curve[i]) * (p - i)
        return [[at(c, x) for x in line] for c in curves[:3]]
    except (TypeError, struct.error, IndexError):
        return [line] * 3


def _srgb():
    def xyz(*v):
        return b'XYZ \0\0\0\0' + struct.pack('>3i', *(round(65536 * n) for n in v))

    def linear(v):
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4

    text = b'Scotoperiod'
    curve = b'curv\0\0\0\0' + struct.pack('>I1024H', 1024, *(round(65535 * linear(i / 1023)) for i in range(1024)))
    tags = {
        b'desc': b'desc\0\0\0\0' + struct.pack('>I', len(text) + 1) + text + b'\0' * 79,
        b'cprt': b'text\0\0\0\0Public domain\0',
        b'wtpt': xyz(0.9642, 1, 0.8249),
        b'chad': b'sf32\0\0\0\0' + struct.pack('>9i', *(round(65536 * n) for n in (
            1.04788, 0.02292, -0.05022, 0.02959, 0.99048, -0.01707, -0.00925, 0.01508, 0.75168))),
        b'rXYZ': xyz(0.43607, 0.22249, 0.01392),
        b'gXYZ': xyz(0.38515, 0.71687, 0.09708),
        b'bXYZ': xyz(0.14307, 0.06061, 0.71410),
        b'rTRC': curve, b'gTRC': curve, b'bTRC': curve,
    }
    head = (struct.pack('>I4sI', 0, b'\0\0\0\0', 0x02400000) + b'mntrRGB XYZ ' + struct.pack('>6H', 2026, 1, 1, 0, 0, 0)
            + b'acsp' + b'\0' * 28 + struct.pack('>3i', 63190, 65536, 54061))
    return head + b'\0' * (128 - len(head)), tags


# ---------- what the main screen says about itself ----------

class Panel:
    """The built-in screen's size, peak brightness and backlight, or the first monitor's, where known."""

    def __init__(self, root='/sys/class'):
        self.nits = self.inches = self.model = self.light = None
        found = sorted(Path(root, 'drm').glob('card*-*'), key=lambda p: ('eDP' not in p.name and 'LVDS' not in p.name, p.name))
        for port in found:
            try:
                data = (port / 'edid').read_bytes()
            except OSError:
                continue
            if len(data) >= 128:
                self.nits, self.inches, self.model = read_edid(data)
                break
        for kind in ('firmware', 'platform', 'raw'):
            for light in sorted(Path(root, 'backlight').glob('*')):
                if self.light is None and _text(light / 'type') == kind:
                    self.light = light

    def backlight(self):
        now, top = (_text(self.light / f) for f in ('brightness', 'max_brightness')) if self.light else (None, None)
        return round(int(now) / int(top), 3) if now and top and int(top) > 0 else None


def _text(path):
    try:
        return path.read_text().strip()
    except OSError:
        return None


def read_edid(data):
    """Peak nits, inches and model from the data every monitor carries. The same as Display.cs."""
    blocks = [data[i:i + 128] for i in range(0, len(data) - 127, 128)]
    first = blocks[0]
    inches = math.hypot(first[21], first[22]) / 2.54 if first[21] and first[22] else None
    model = nits = None
    for kind in (0xFE, 0xFC):       # FC holds the name; laptop panels use FE instead
        for i in range(54, 109, 18):
            if first[i] == first[i + 1] == 0 and first[i + 3] == kind:
                text = first[i + 5:i + 18].split(b'\n')[0]
                model = ''.join(chr(b) if 32 <= b < 127 else ' ' for b in text).strip() or model
    for b in blocks[1:]:
        found = {0x02: _hdr_nits, 0x70: _displayid_nits}.get(b[0], lambda _: 0)(b)
        if 50 <= found <= 10000:
            nits = round(found)
    return nits, inches, model


def _hdr_nits(b):
    """CTA-861 HDR block: the brightest full white page if given, else the brightest spot."""
    i = 4
    while i < min(b[2], 127):
        length = b[i] & 31
        if b[i] >> 5 == 7 and i + length <= 126 and length >= 4 and b[i + 1] == 6:
            code = (b[i + 5] if length >= 5 else 0) or b[i + 4]
            return 50 * 2 ** (code / 32) if code else 0
        i += 1 + length
    return 0


def _displayid_nits(b):
    """DisplayID 2 parameters block: brightness of a full white page, as a half-precision number."""
    i = 5
    while i + 2 < min(5 + b[2], 126) and (b[i] or b[i + 2]):
        if b[i] == 0x21 and b[i + 2] >= 23 and i + 25 <= 126:
            value, = struct.unpack_from('<e', b, i + 24)
            return value if 0 < value < math.inf else 0
        i += 3 + b[i + 2]
    return 0
