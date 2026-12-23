#!/usr/bin/python3
"""Scotoperiod for Linux: a window around the page, a tray icon, and a screen that follows it.

  scotoperiod             open the window
  scotoperiod --tray      start without a window
  scotoperiod --pause     pause or resume the light of the copy that is running
  scotoperiod --quit      close the copy that is running
"""
import ctypes
import json
import mimetypes
import os
import signal
import sys
import time
from pathlib import Path

import screens

HERE = Path(__file__).resolve().parent
HOME = Path.home()
CONFIG = Path(os.environ.get('XDG_CONFIG_HOME') or HOME / '.config')
FOLDER = Path(os.environ.get('SCOTOPERIOD_DATA') or CONFIG / 'scotoperiod')
STATE, NITS = FOLDER / 'state.json', FOLDER / 'nits.txt'
AUTOSTART = CONFIG / 'autostart' / 'scotoperiod.desktop'
ID = 'io.github.zarch1000.Scotoperiod'

if '--restore' in sys.argv:         # KDE only: undo the color a crash or power cut left behind
    try:
        screens.KdeScreen(FOLDER).close()
    except screens.Unsupported:
        pass
    sys.exit()

import gi  # noqa: E402
gi.require_version('Gtk', '3.0')
gi.require_version('Gdk', '3.0')
try:
    gi.require_version('WebKit2', '4.1')
except ValueError:
    gi.require_version('WebKit2', '4.0')
from gi.repository import Gdk, Gio, GLib, Gtk, WebKit2  # noqa: E402

try:
    gi.require_version('AyatanaAppIndicator3', '0.1')
    from gi.repository import AyatanaAppIndicator3 as Indicator
except (ValueError, ImportError):
    Indicator = None                # no tray library: the app menu does the same jobs

ORIGIN = 'scotoperiod://app/'
# The page may only load its own files, and only reach the city search.
POLICY = ("default-src 'self' scotoperiod:; style-src 'self' scotoperiod:; font-src 'self' scotoperiod:; "
          "img-src 'self' scotoperiod: data:; connect-src https://geocoding-api.open-meteo.com")


def write(path, text):
    """All of it or none of it, so a power cut can't leave half a file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fresh = path.with_name(path.name + '.new')
    fresh.write_text(text, encoding='utf-8')
    fresh.replace(path)


def read(path):
    try:
        return path.read_text(encoding='utf-8')
    except (OSError, UnicodeDecodeError):
        return None


def saved_nits():
    text = (read(NITS) or '').strip()
    return int(text) if text.isdigit() and 50 <= int(text) <= 10000 else None


class Tint:
    """Keeps the screen on the schedule. The same as Tint.cs."""
    FRAME = 40      # milliseconds between steps of a fade

    def __init__(self, changed):
        self.changed = changed
        self.schedule = None
        self.shown = None           # a color held while a point is being dragged
        self._paused = False
        self.current = self.target = screens.WHITE
        self.easing = None
        self.applied = 0
        try:
            self.screen, self.blocked = screens.open_screen(FOLDER), False
        except screens.Unsupported as e:
            self.screen, self.blocked = None, str(e)
        self.timer = GLib.timeout_add(1000, self.second)

    @property
    def paused(self):
        return self._paused

    @paused.setter
    def paused(self, on):
        self._paused = on
        self.aim()

    def preview(self, rgb):
        self.shown = tuple(rgb) if rgb else None
        self.aim()

    def run(self, start, step, rgb):
        if step > 0 and len(rgb) >= 6:
            self.schedule = (start, step, rgb)
            self.aim()

    def scheduled(self):
        if not self.schedule:
            return screens.WHITE
        start, step, rgb = self.schedule
        n = len(rgb) // 3
        x = (time.time() * 1000 - start) / step
        while x >= n - 1:
            x -= 864e5 / step       # past the end, repeat the last day
        x = max(x, 0)
        i = int(x)
        return tuple(rgb[3 * i + c] * (1 - x + i) + rgb[3 * i + 3 + c] * (x - i) for c in range(3))

    def second(self):
        self.aim()
        # Other parts of the desktop can put the ramps back, when it wakes up for example.
        if self.screen and self.screen.smooth and self.current != screens.WHITE and time.monotonic() - self.applied > 5:
            self.apply()
        return True

    def aim(self):
        self.target = screens.WHITE if self._paused else self.shown or self.scheduled()
        if not self.screen:
            return
        if not self.screen.smooth:
            settled = self.target == screens.WHITE != self.current
            if (self.distance() > 0.004 or settled) and time.monotonic() - self.applied > 0.9:
                self.current = self.target
                self.apply()
        elif self.blocked:
            if time.monotonic() - self.applied > 2:     # keep asking until the other app lets go
                self.apply()
        elif self.distance() > 0 and not self.easing:
            self.easing = GLib.timeout_add(self.FRAME, self.move)

    def distance(self):
        return max(abs(t - c) for t, c in zip(self.target, self.current))

    def move(self):
        close = self.distance() < 0.002
        k = 1 if close else 0.25 if self.shown is None else 0.6
        self.current = self.target if close else tuple(c + (t - c) * k for t, c in zip(self.target, self.current))
        self.apply()
        if close or self.blocked:
            self.easing = None
            return False
        return True

    def apply(self):
        self.applied = time.monotonic()
        blocked = not self.screen.apply(tuple(min(1.0, max(0.0, c)) for c in self.current))
        if blocked != self.blocked:
            self.blocked = blocked
            self.changed()
            self.aim()

    def close(self):
        GLib.source_remove(self.timer)
        if self.easing:
            GLib.source_remove(self.easing)
        if self.screen:
            self.screen.close()


class Hotkey:
    """Ctrl+Alt+L anywhere: a way back to full light when the screen is very dim.

    On X11 the app listens for it. Wayland doesn't let it, so there the desktop's own settings
    run `scotoperiod --pause` instead: setup adds that to GNOME, and KDE reads it from the menu entry."""
    NAME = 'Ctrl+Alt+L'
    KEYS = 'org.gnome.settings-daemon.plugins.media-keys'
    PATH = '/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/scotoperiod/'

    def __init__(self, pressed):
        self.works = self.in_gnome()
        if os.environ.get('WAYLAND_DISPLAY') and os.environ.get('XDG_SESSION_TYPE') != 'x11':
            return
        try:
            self.c = c = screens.XConnection()
        except (screens.Unsupported, OSError):
            return
        x = c.x
        x.XStringToKeysym.restype = ctypes.c_ulong
        x.XKeysymToKeycode.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
        x.XKeysymToKeycode.restype = ctypes.c_ubyte
        x.XGrabKey.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_uint, ctypes.c_ulong, ctypes.c_int, ctypes.c_int, ctypes.c_int]
        x.XNextEvent.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
        code = x.XKeysymToKeycode(c.display, x.XStringToKeysym(b'l'))
        c.sync()
        for locks in (0, 2, 16, 18):        # with or without Caps Lock and Num Lock
            x.XGrabKey(c.display, code, 4 | 8 | locks, c.root, 0, 1, 1)
        self.works = c.sync() or self.works     # refused when the desktop uses it, to lock the screen for example

        def heard(*_):
            event = (ctypes.c_long * 24)()
            while x.XPending(c.display):
                x.XNextEvent(c.display, event)
                if ctypes.cast(event, ctypes.POINTER(ctypes.c_int))[0] == 2:    # KeyPress
                    pressed()
            return True
        GLib.io_add_watch(x.XConnectionNumber(c.display), GLib.IO_IN, heard)

    @classmethod
    def in_gnome(cls):
        source = Gio.SettingsSchemaSource.get_default()
        return bool(source and source.lookup(cls.KEYS, True)
                    and cls.PATH in Gio.Settings.new(cls.KEYS).get_strv('custom-keybindings'))

    @classmethod
    def set_in_gnome(cls, on):
        """For setup and its removal."""
        source = Gio.SettingsSchemaSource.get_default()
        if not (source and source.lookup(cls.KEYS, True) and source.lookup(cls.KEYS + '.custom-keybinding', True)):
            return
        keys = Gio.Settings.new(cls.KEYS)
        others = [p for p in keys.get_strv('custom-keybindings') if p != cls.PATH]
        mine = Gio.Settings.new_with_path(cls.KEYS + '.custom-keybinding', cls.PATH)
        if on:
            mine.set_string('name', 'Pause Scotoperiod')
            mine.set_string('command', f"'{HERE / 'scotoperiod'}' --pause")
            mine.set_string('binding', '<Control><Alt>l')
        else:
            for key in ('name', 'command', 'binding'):
                mine.reset(key)
        keys.set_strv('custom-keybindings', others + [cls.PATH] * on)
        Gio.Settings.sync()


class App(Gtk.Application):
    def __init__(self):
        super().__init__(application_id=os.environ.get('SCOTOPERIOD_ID') or ID, flags=Gio.ApplicationFlags.HANDLES_COMMAND_LINE)
        self.window = None
        self.checking = False

    # A second copy hands its words to the first one here, then ends.
    def do_command_line(self, line):
        words = line.get_arguments()[1:]
        if self.window is None:
            if '--pause' in words or '--quit' in words:
                return 1            # nothing is running
            self.checking = '--check' in words
            self.start()
            if '--tray' not in words and not self.checking:
                self.open()
        elif '--pause' in words:
            self.toggle_pause()
        elif '--quit' in words:
            self.quit_app()
        elif '--tray' not in words:
            self.open()
        return 0

    def start(self):
        self.hold()                 # lives on without a window
        FOLDER.mkdir(parents=True, exist_ok=True)
        self.panel = screens.Panel()
        self.backlight = self.panel.backlight()
        self.tint = Tint(lambda: self.send(type='blocked', on=self.tint.blocked))
        self.hotkey = Hotkey(self.toggle_pause)
        self.make_window()
        self.make_tray()
        GLib.timeout_add_seconds(60, self.tick)
        GLib.timeout_add_seconds(5, self.watch_backlight)
        for name in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
            GLib.unix_signal_add(GLib.PRIORITY_HIGH, name, self.quit_app)
        if AUTOSTART.exists():
            self.start_at_login(True)       # in case the app has moved
        if self.checking:
            GLib.timeout_add_seconds(40, self.report)

    def make_window(self):
        context = WebKit2.WebContext.new_ephemeral()
        context.register_uri_scheme('scotoperiod', self.serve)
        security = context.get_security_manager()
        security.register_uri_scheme_as_secure('scotoperiod')
        security.register_uri_scheme_as_cors_enabled('scotoperiod')

        self.web = web = WebKit2.WebView(web_context=context)
        settings = web.get_settings()
        # A page this simple doesn't need the graphics card, and some drivers show it blank.
        settings.set_hardware_acceleration_policy(WebKit2.HardwareAccelerationPolicy.NEVER)
        settings.set_enable_page_cache(False)
        manager = web.get_user_content_manager()
        manager.connect('script-message-received::scotoperiod', lambda _, m: self.receive(m.get_js_value().to_string()))
        manager.register_script_message_handler('scotoperiod')
        web.connect('context-menu', lambda *_: True)
        web.connect('create', lambda *_: None)
        web.connect('decide-policy', self.decide)
        web.connect('web-process-terminated', lambda *_: web.reload())
        dark = Gdk.RGBA()
        dark.parse('#0b0e14')
        web.set_background_color(dark)
        Gtk.Settings.get_default().set_property('gtk-application-prefer-dark-theme', True)

        self.window = window = Gtk.ApplicationWindow(application=self, title='Scotoperiod')
        window.set_icon_from_file(str(HERE / 'scotoperiod.png'))
        display = Gdk.Display.get_default()
        monitor = display.get_primary_monitor() or display.get_monitor(0)
        area = monitor.get_workarea() if monitor else None
        window.set_default_size(min(1340, area.width * 94 // 100) if area else 1340, min(830, area.height * 92 // 100) if area else 830)
        window.set_position(Gtk.WindowPosition.CENTER)
        window.connect('delete-event', lambda *_: window.hide() or True)
        window.add(web)
        web.show()                  # the page works out the schedule, so it loads even when hidden
        web.load_uri(ORIGIN + 'index.html')

    def make_tray(self):
        self.menu = menu = Gtk.Menu()
        self.pause_item = Gtk.CheckMenuItem(label=f'Pause  ({Hotkey.NAME})' if self.hotkey.works else 'Pause')
        self.pause_signal = self.pause_item.connect('toggled', lambda _: self.toggle_pause())
        for item, action in ((Gtk.MenuItem(label='Open'), self.open), (self.pause_item, None),
                             (Gtk.MenuItem(label='Screen brightness…'), self.ask_nits), (Gtk.MenuItem(label='Quit'), self.quit_app)):
            if action:
                item.connect('activate', lambda _, do=action: do())
            menu.append(item)
        menu.show_all()
        if Indicator:
            self.tray = Indicator.Indicator.new('scotoperiod', str(HERE / 'scotoperiod.png'), Indicator.IndicatorCategory.APPLICATION_STATUS)
            self.tray.set_title('Scotoperiod')
            self.tray.set_status(Indicator.IndicatorStatus.ACTIVE)
            self.tray.set_menu(menu)

    # ---------- the page ----------

    def serve(self, request):
        root = HERE / 'page'
        file = (root / request.get_path().lstrip('/')).resolve()
        if root not in file.parents or not file.is_file():
            request.finish_error(GLib.Error('Not found', 'scotoperiod', 404))
            return
        data = GLib.Bytes.new(file.read_bytes())
        kind = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2'}.get(file.suffix) \
            or mimetypes.guess_type(file.name)[0] or 'application/octet-stream'
        response = WebKit2.URISchemeResponse.new(Gio.MemoryInputStream.new_from_bytes(data), data.get_size())
        response.set_content_type(kind)
        gi.require_version('Soup', '3.0' if WebKit2._version == '4.1' else '2.4')
        from gi.repository import Soup
        headers = Soup.MessageHeaders.new(Soup.MessageHeadersType.RESPONSE)
        headers.append('Content-Security-Policy', POLICY)
        headers.append('Access-Control-Allow-Origin', '*')
        response.set_http_headers(headers)
        request.finish_with_response(response)

    def decide(self, _, decision, kind):
        if kind != WebKit2.PolicyDecisionType.RESPONSE and \
                not decision.get_navigation_action().get_request().get_uri().startswith(ORIGIN):
            decision.ignore()
            return True
        return False

    def send(self, **message):
        script = f'window.scotoperiod&&window.scotoperiod({json.dumps(message)})'
        if hasattr(self.web, 'evaluate_javascript'):
            self.web.evaluate_javascript(script, -1, None, None, None, None, None)
        else:
            self.web.run_javascript(script, None, None, None)

    def receive(self, text):
        m = json.loads(text)
        kind = m['type']
        if kind == 'ready':
            self.send(type='init', state=read(STATE), nits=self.panel.nits or saved_nits(), inches=self.panel.inches,
                      backlight=self.backlight, blocked=self.tint.blocked, startup=AUTOSTART.exists(),
                      hotkey=Hotkey.NAME if self.hotkey.works else None)
        elif kind == 'schedule':
            self.tint.run(m['t0'], m['step'], m['rgb'])
            if self.checking:
                self.tint.preview((1, 0.6, 0.2))
                GLib.timeout_add(3000, self.report)
        elif kind == 'preview':
            self.tint.preview(m['rgb'])
        elif kind == 'pause':
            self.set_pause(m['on'])
        elif kind == 'state':
            write(STATE, m['json'])
        elif kind == 'startup':
            self.start_at_login(m['on'])

    def report(self):
        """For --check: whether the page came up and the screen took a color."""
        ok = self.tint.schedule is not None
        print(json.dumps({'page': ok, 'screen': type(self.tint.screen).__name__, 'color': self.tint.current,
                          'blocked': self.tint.blocked, 'hotkey': self.hotkey.works, 'nits': self.panel.nits}), flush=True)
        self.quit_app()
        if not ok:
            os._exit(1)
        return False

    # ---------- what people can do ----------

    def open(self):
        self.window.show()
        self.window.present()
        self.send(type='shown')
        if not (self.panel.nits or NITS.exists()):
            self.ask_nits()

    def set_pause(self, on):
        self.tint.paused = on
        with self.pause_item.handler_block(self.pause_signal):
            self.pause_item.set_active(on)

    # Acts at once, even if the page is still loading, then lets the page know.
    def toggle_pause(self):
        self.set_pause(not self.tint.paused)
        self.send(type='pause', on=self.tint.paused)

    def ask_nits(self):
        box = Gtk.MessageDialog(transient_for=self.window if self.window.get_visible() else None, modal=True, buttons=Gtk.ButtonsType.OK,
                                text="How bright does your screen get?")
        look = f'Look up “{self.panel.model} nits”.' if self.panel.model else "Look up your screen's model plus “nits”."
        box.set_title('Scotoperiod')
        box.format_secondary_text(f'Type its peak brightness in nits. {look} Not sure? Leave it as it is.' if not self.panel.nits
                                  else f'Your screen reports {self.panel.nits} nits, so that is used.')
        number = Gtk.SpinButton.new_with_range(50, 10000, 10)
        number.set_value(self.panel.nits or saved_nits() or 300)
        number.set_sensitive(not self.panel.nits)
        number.set_activates_default(True)
        number.set_halign(Gtk.Align.CENTER)
        box.set_default_response(Gtk.ResponseType.OK)
        box.get_message_area().add(number)
        number.show()

        def done(_, answer):
            if not self.panel.nits:
                # Closing it the first time settles on the usual number, so it isn't asked again.
                if answer == Gtk.ResponseType.OK or not NITS.exists():
                    write(NITS, str(number.get_value_as_int()))
                self.web.reload()       # it asks for everything again
            box.destroy()
        box.connect('response', done)
        box.show()

    def start_at_login(self, on):
        if on:
            write(AUTOSTART, '[Desktop Entry]\nType=Application\nName=Scotoperiod\nIcon=scotoperiod\n'
                             f'Exec="{HERE / "scotoperiod"}" --tray\nX-GNOME-Autostart-enabled=true\n')
        else:
            AUTOSTART.unlink(missing_ok=True)

    def tick(self):
        self.send(type='tick')
        return True

    def watch_backlight(self):
        now = self.panel.backlight()
        if now != self.backlight:
            self.backlight = now
            self.send(type='backlight', value=now)
        return True

    def quit_app(self):
        self.tint.close()
        self.quit()
        return False


if __name__ == '__main__':
    if '--shortcut' in sys.argv:        # from setup
        Hotkey.set_in_gnome(sys.argv[-1] == 'on')
        sys.exit()
    if '--uninstall' in sys.argv:
        os.execv('/bin/sh', ['sh', str(HERE / 'uninstall.sh')])
    GLib.set_prgname(ID)                # so the desktop matches the window to its menu entry
    GLib.set_application_name('Scotoperiod')
    sys.exit(App().run(sys.argv))
