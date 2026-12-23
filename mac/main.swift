// Scotoperiod for Mac: a window around the page, a menu bar icon, and a screen that follows it.
//
//   --tray    start without a window (used when it opens at login)
//   --check   start, see that the page and the screen work, print what happened, and quit
import Carbon.HIToolbox
import Cocoa
import WebKit

let bundleID = "io.github.zarch1000.Scotoperiod"
let origin = "scotoperiod://app/"
// The page may only load its own files, and only reach the city search.
let policy = "default-src 'self' scotoperiod:; style-src 'self' scotoperiod:; font-src 'self' scotoperiod:; "
    + "img-src 'self' scotoperiod: data:; connect-src https://geocoding-api.open-meteo.com"
let checking = CommandLine.arguments.contains("--check")

/// Multiplies what every screen shows, the mouse pointer included, by a color. It scales the tables
/// the graphics card sends each display through. macOS puts them back when the app ends, even after a crash.
final class Tint: NSObject {
    typealias Table = (red: [CGGammaValue], green: [CGGammaValue], blue: [CGGammaValue])
    static let white = [1.0, 1.0, 1.0]

    private(set) var current = Tint.white
    private var target = Tint.white
    private var preview: [Double]?
    private var start = 0.0, step = 0.0
    private(set) var schedule: [Double] = []
    private var tables: [CGDirectDisplayID: Table] = [:]      // each display's own calibration
    private var ease: Timer?
    private var seconds = 0

    var paused = false { didSet { aim() } }

    override init() {
        super.init()
        learn()
        let timer = Timer(timeInterval: 1, target: self, selector: #selector(second), userInfo: nil, repeats: true)
        RunLoop.main.add(timer, forMode: .common)
        NotificationCenter.default.addObserver(self, selector: #selector(screensChanged),
                                               name: NSApplication.didChangeScreenParametersNotification, object: nil)
        for name in [NSWorkspace.didWakeNotification, NSWorkspace.screensDidWakeNotification, NSWorkspace.sessionDidBecomeActiveNotification] {
            NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(reapply), name: name, object: nil)
        }
    }

    func show(preview rgb: [Double]?) {
        preview = rgb?.count == 3 ? rgb : nil
        aim()
    }

    func run(start: Double, step: Double, rgb: [Double]) {
        guard step > 0, rgb.count >= 6 else { return }
        (self.start, self.step, schedule) = (start, step, rgb)
        aim()
    }

    private func scheduled() -> [Double] {
        let n = schedule.count / 3
        guard n >= 2 else { return Tint.white }
        var x = (Date().timeIntervalSince1970 * 1000 - start) / step
        while x >= Double(n - 1) { x -= 864e5 / step }     // past the end, repeat the last day
        x = max(x, 0)
        let i = Int(x), f = x - Double(i)
        return (0..<3).map { schedule[3 * i + $0] * (1 - f) + schedule[3 * i + 3 + $0] * f }
    }

    private func aim() {
        target = paused ? Tint.white : preview ?? scheduled()
        guard distance() > 0, ease == nil else { return }
        let timer = Timer(timeInterval: 1.0 / 60, target: self, selector: #selector(move), userInfo: nil, repeats: true)
        RunLoop.main.add(timer, forMode: .common)
        ease = timer
    }

    private func distance() -> Double { zip(target, current).map { abs($0 - $1) }.max() ?? 0 }

    @objc private func move() {
        let close = distance() < 0.002
        let k = preview == nil ? 0.1 : 0.35
        current = close ? target : zip(target, current).map { $1 + ($0 - $1) * k }
        apply()
        if close {
            ease?.invalidate()
            ease = nil
        }
    }

    @objc private func second() {
        aim()
        seconds += 1
        if seconds % 5 == 0 { reapply() }       // other parts of macOS can put the tables back
    }

    @objc private func reapply() { if current != Tint.white { apply() } }

    @objc private func screensChanged() {
        learn()
        reapply()
    }

    private func learn() {
        CGDisplayRestoreColorSyncSettings()
        tables = [:]
        var ids = [CGDirectDisplayID](repeating: 0, count: 16)
        var count: UInt32 = 0
        guard CGGetActiveDisplayList(16, &ids, &count) == .success else { return }
        for id in ids.prefix(Int(count)) {
            let size = Int(CGDisplayGammaTableCapacity(id))
            guard size > 1 else { continue }
            var r = [CGGammaValue](repeating: 0, count: size), g = r, b = r
            var got: UInt32 = 0
            let read = CGGetDisplayTransferByTable(id, UInt32(size), &r, &g, &b, &got)
            if read == .success, got > 1 {
                let n = Int(got)
                tables[id] = (Array(r[0..<n]), Array(g[0..<n]), Array(b[0..<n]))
            } else {
                let line = (0..<256).map { CGGammaValue($0) / 255 }
                tables[id] = (line, line, line)
            }
        }
    }

    private func apply() {
        if current == Tint.white {
            CGDisplayRestoreColorSyncSettings()
            return
        }
        let k = current.map { CGGammaValue(min(1, max(0, $0))) }
        for (id, table) in tables {
            let r = table.red.map { $0 * k[0] }, g = table.green.map { $0 * k[1] }, b = table.blue.map { $0 * k[2] }
            _ = CGSetDisplayTransferByTable(id, UInt32(r.count), r, g, b)
        }
    }

    func restore() { CGDisplayRestoreColorSyncSettings() }
}

/// The main display's size and backlight level, and the peak brightness someone typed in. Macs don't report that.
enum Panel {
    static var nitsFile: URL { folder.appendingPathComponent("nits.txt") }

    static var nits: Int? {
        guard let text = try? String(contentsOf: nitsFile, encoding: .utf8),
              let n = Int(text.trimmingCharacters(in: .whitespacesAndNewlines)), (50...10000).contains(n) else { return nil }
        return n
    }

    static var inches: Double? {
        let mm = CGDisplayScreenSize(CGMainDisplayID())
        let size = (mm.width * mm.width + mm.height * mm.height).squareRoot() / 25.4
        return size > 5 ? Double(size) : nil
    }

    private typealias GetBrightness = @convention(c) (CGDirectDisplayID, UnsafeMutablePointer<Float>) -> Int32
    private static let getBrightness: GetBrightness? = {
        guard let library = dlopen("/System/Library/PrivateFrameworks/DisplayServices.framework/DisplayServices", RTLD_LAZY),
              let symbol = dlsym(library, "DisplayServicesGetBrightness") else { return nil }
        return unsafeBitCast(symbol, to: GetBrightness.self)
    }()

    static var backlight: Double? {
        var level: Float = -1
        guard let get = getBrightness, get(CGMainDisplayID(), &level) == 0, level >= 0 else { return nil }
        return Double((level * 1000).rounded() / 1000)
    }
}

let folder: URL = {
    if let path = ProcessInfo.processInfo.environment["SCOTOPERIOD_DATA"] { return URL(fileURLWithPath: path, isDirectory: true) }
    let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    return support.appendingPathComponent("Scotoperiod", isDirectory: true)
}()

final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKScriptMessageHandler, WKURLSchemeHandler {
    let tint = Tint()
    var window: NSWindow!
    var web: WKWebView!
    var tray: NSStatusItem!
    var pause: NSMenuItem!
    var backlight: Double?
    var activity: NSObjectProtocol?
    var hotkeyWorks = false

    var stateFile: URL { folder.appendingPathComponent("state.json") }
    var loginFile: URL {
        FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/LaunchAgents/\(bundleID).plist")
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let path = Bundle.main.bundlePath
        if !checking, path.hasPrefix("/Volumes/") || path.contains("/AppTranslocation/") {
            tell("Drag Scotoperiod into Applications first", "Then open it from there.")
            NSApp.terminate(nil)
            return
        }
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        backlight = Panel.backlight
        // Without this, macOS slows the timers of an app that has no window open.
        activity = ProcessInfo.processInfo.beginActivity(options: .userInitiatedAllowingIdleSystemSleep, reason: "Keeping the screen on schedule")
        addHotkey()
        makeMenus()
        makeWindow()
        every(60, #selector(tick))
        every(5, #selector(watchBacklight))
        if FileManager.default.fileExists(atPath: loginFile.path) { startAtLogin(true) }      // in case the app has moved
        if checking { perform(#selector(report), with: nil, afterDelay: 40) }
        else if !CommandLine.arguments.contains("--tray") { open() }
    }

    func every(_ seconds: TimeInterval, _ action: Selector) {
        RunLoop.main.add(Timer(timeInterval: seconds, target: self, selector: action, userInfo: nil, repeats: true), forMode: .common)
    }

    func makeWindow() {
        let settings = WKWebViewConfiguration()
        settings.websiteDataStore = .nonPersistent()
        settings.setURLSchemeHandler(self, forURLScheme: "scotoperiod")
        settings.userContentController.add(self, name: "scotoperiod")
        // The page works out each new day's schedule, so it can't sleep while the window is closed.
        if #available(macOS 14.0, *) { settings.preferences.inactiveSchedulingPolicy = .none }
        web = WKWebView(frame: .zero, configuration: settings)
        web.navigationDelegate = self
        web.allowsMagnification = false
        web.setValue(false, forKey: "drawsBackground")      // dark from the first moment

        let area = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1440, height: 900)
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: min(1340, area.width * 0.94), height: min(830, area.height * 0.92)),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Scotoperiod"
        window.appearance = NSAppearance(named: .darkAqua)
        window.backgroundColor = NSColor(srgbRed: 11 / 255, green: 14 / 255, blue: 20 / 255, alpha: 1)
        window.titlebarAppearsTransparent = true
        window.contentMinSize = NSSize(width: 760, height: 560)
        window.isReleasedWhenClosed = false
        window.delegate = self
        window.contentView = web
        window.center()
        web.load(URLRequest(url: URL(string: origin + "index.html")!))
    }

    func makeMenus() {
        func item(_ title: String, _ action: Selector, _ key: String = "", to target: AnyObject? = nil) -> NSMenuItem {
            let made = NSMenuItem(title: title, action: action, keyEquivalent: key)
            made.target = target
            return made
        }
        pause = item("Pause", #selector(togglePause), hotkeyWorks ? "l" : "", to: self)
        pause.keyEquivalentModifierMask = [.control, .option]
        let menu = NSMenu()
        menu.addItem(item("Open", #selector(open), to: self))
        menu.addItem(pause)
        menu.addItem(item("Screen Brightness…", #selector(askNits), to: self))
        menu.addItem(.separator())
        menu.addItem(item("Quit", #selector(NSApplication.terminate(_:))))
        tray = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        tray.button?.image = NSImage(systemSymbolName: "moon.fill", accessibilityDescription: "Scotoperiod")
        tray.menu = menu

        let app = NSMenu()
        app.addItem(item("About Scotoperiod", #selector(NSApplication.orderFrontStandardAboutPanel(_:))))
        app.addItem(item("Screen Brightness…", #selector(askNits), to: self))
        app.addItem(.separator())
        app.addItem(item("Hide Scotoperiod", #selector(NSApplication.hide(_:)), "h"))
        app.addItem(item("Quit Scotoperiod", #selector(NSApplication.terminate(_:)), "q"))
        // No Undo here: the page has its own, and a menu item would take the keys away from it.
        let edit = NSMenu(title: "Edit")
        edit.addItem(item("Cut", #selector(NSText.cut(_:)), "x"))
        edit.addItem(item("Copy", #selector(NSText.copy(_:)), "c"))
        edit.addItem(item("Paste", #selector(NSText.paste(_:)), "v"))
        edit.addItem(item("Select All", #selector(NSText.selectAll(_:)), "a"))
        let view = NSMenu(title: "Window")
        view.addItem(item("Close", #selector(NSWindow.performClose(_:)), "w"))
        view.addItem(item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"))
        let bar = NSMenu()
        for part in [app, edit, view] {
            let holder = NSMenuItem()
            holder.submenu = part
            bar.addItem(holder)
        }
        NSApp.mainMenu = bar
    }

    /// Control-Option-L anywhere: a way back to full light when the screen is very dim.
    func addHotkey() {
        var kind = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, _, _ in
            DispatchQueue.main.async { delegate.togglePause() }
            return noErr
        }, 1, &kind, nil, nil)
        var made: EventHotKeyRef?
        let id = EventHotKeyID(signature: OSType(0x5343_4F54), id: 1)
        hotkeyWorks = RegisterEventHotKey(UInt32(kVK_ANSI_L), UInt32(controlKey | optionKey), id, GetApplicationEventTarget(), 0, &made) == noErr
    }

    // ---------- the page ----------

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, let root = Bundle.main.resourceURL?.appendingPathComponent("page").standardizedFileURL else { return }
        let file = root.appendingPathComponent(url.path).standardizedFileURL
        let body = file.path.hasPrefix(root.path + "/") ? try? Data(contentsOf: file) : nil
        let types = ["html": "text/html; charset=utf-8", "css": "text/css; charset=utf-8", "js": "text/javascript; charset=utf-8", "woff2": "font/woff2"]
        let headers = ["Content-Type": types[file.pathExtension] ?? "application/octet-stream",
                       "Content-Length": String(body?.count ?? 0), "Content-Security-Policy": policy, "Access-Control-Allow-Origin": "*"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: body == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
        task.didReceive(body ?? Data())
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url?.absoluteString.hasPrefix(origin) == true ? .allow : .cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    func send(_ message: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: message), let json = String(data: data, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.scotoperiod&&window.scotoperiod(\(json));0")
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let text = message.body as? String,
              let m = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any] else { return }
        func numbers(_ key: String) -> [Double]? { (m[key] as? [NSNumber])?.map { $0.doubleValue } }
        func number(_ key: String) -> Double { (m[key] as? NSNumber)?.doubleValue ?? 0 }
        let on = m["on"] as? Bool ?? false
        switch m["type"] as? String {
        case "ready":
            let state = try? String(contentsOf: stateFile, encoding: .utf8)
            send(["type": "init", "state": state ?? NSNull(), "nits": Panel.nits ?? NSNull(), "inches": Panel.inches ?? NSNull(),
                  "backlight": backlight ?? NSNull(), "blocked": false,
                  "startup": FileManager.default.fileExists(atPath: loginFile.path), "hotkey": hotkeyWorks ? "⌃⌥L" : NSNull()] as [String: Any])
        case "schedule":
            tint.run(start: number("t0"), step: number("step"), rgb: numbers("rgb") ?? [])
            if checking {
                tint.show(preview: [1, 0.6, 0.2])
                perform(#selector(report), with: nil, afterDelay: 3)
            }
        case "preview":
            tint.show(preview: numbers("rgb"))
        case "pause":
            setPause(on)
        case "state":
            if let json = m["json"] as? String { try? json.write(to: stateFile, atomically: true, encoding: .utf8) }
        case "startup":
            startAtLogin(on)
        default:
            break
        }
    }

    /// For --check: whether the page came up and the screen took a color.
    @objc func report() {
        var r = [CGGammaValue](repeating: 0, count: 256), g = r, b = r
        var count: UInt32 = 0
        _ = CGGetDisplayTransferByTable(CGMainDisplayID(), 256, &r, &g, &b, &count)
        let top = count > 0 ? [r, g, b].map { $0[Int(count) - 1] } : []
        let ok = !tint.schedule.isEmpty
        print("page: \(ok), color asked for: \(tint.current), top of the display's tables: \(top), hotkey: \(hotkeyWorks), "
            + "inches: \(String(describing: Panel.inches)), backlight: \(String(describing: backlight))")
        fflush(stdout)
        tint.restore()
        exit(ok ? 0 : 1)
    }

    // ---------- what people can do ----------

    @objc func open() {
        NSApp.setActivationPolicy(.regular)
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        send(["type": "shown"])
        if Panel.nits == nil { DispatchQueue.main.async { self.askNits() } }
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        window.orderOut(nil)
        NSApp.setActivationPolicy(.accessory)       // leaves the Dock, stays in the menu bar
        return false
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        open()
        return false
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    func applicationWillTerminate(_ notification: Notification) { tint.restore() }

    func setPause(_ on: Bool) {
        tint.paused = on
        pause.state = on ? .on : .off
    }

    // Acts at once, even if the page is still loading, then lets the page know.
    @objc func togglePause() {
        setPause(!tint.paused)
        send(["type": "pause", "on": tint.paused])
    }

    @objc func askNits() {
        let box = NSAlert()
        box.messageText = "How bright does your screen get?"
        box.informativeText = "Type its peak brightness in nits. Look up your Mac or monitor's model plus “nits” to find it. Not sure? Leave it as it is."
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 90, height: 24))
        field.alignment = .right
        field.stringValue = String(Panel.nits ?? (CGDisplayIsBuiltin(CGMainDisplayID()) != 0 ? 500 : 300))
        box.accessoryView = field
        box.addButton(withTitle: "OK")
        box.window.initialFirstResponder = field
        NSApp.activate(ignoringOtherApps: true)
        box.runModal()
        guard let nits = Int(field.stringValue.trimmingCharacters(in: .whitespaces)), (50...10000).contains(nits) else {
            tell("That isn't a brightness from 50 to 10000 nits", "Choose Screen Brightness… to try again.")
            return
        }
        try? String(nits).write(to: Panel.nitsFile, atomically: true, encoding: .utf8)
        web.reload()        // it asks for everything again
    }

    func tell(_ title: String, _ text: String) {
        let box = NSAlert()
        box.messageText = title
        box.informativeText = text
        NSApp.activate(ignoringOtherApps: true)
        box.runModal()
    }

    func startAtLogin(_ on: Bool) {
        guard on else {
            try? FileManager.default.removeItem(at: loginFile)
            return
        }
        let job: [String: Any] = ["Label": bundleID, "ProgramArguments": [Bundle.main.executablePath ?? "", "--tray"],
                                  "RunAtLoad": true, "ProcessType": "Interactive", "AssociatedBundleIdentifiers": bundleID]
        try? FileManager.default.createDirectory(at: loginFile.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? PropertyListSerialization.data(fromPropertyList: job, format: .xml, options: 0).write(to: loginFile, options: .atomic)
    }

    @objc func tick() { send(["type": "tick"]) }

    @objc func watchBacklight() {
        let now = Panel.backlight
        guard now != backlight else { return }
        backlight = now
        send(["type": "backlight", "value": now ?? NSNull()])
    }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
