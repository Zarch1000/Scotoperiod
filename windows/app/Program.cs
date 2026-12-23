using System.Reflection;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

namespace Scotoperiod;

static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        using var wake = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Scotoperiod.Open", out bool first);
        if (!first) { wake.Set(); return; }     // already running: bring that one forward
        using var quit = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Scotoperiod.Quit");

        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try { Application.Run(new App(wake, quit, hidden: args.Contains("--tray"))); }
        catch (InvalidOperationException e)
        {
            MessageBox.Show(e.Message, "Scotoperiod", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}

sealed class App : ApplicationContext
{
    const string Origin = "https://scotoperiod.example/";
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    // The page may only load its own files, and only reach the city search.
    const string Policy = "default-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; "
        + "connect-src https://geocoding-api.open-meteo.com";

    readonly string folder = Environment.GetEnvironmentVariable("SCOTOPERIOD_DATA")
        ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Scotoperiod");
    string StateFile => Path.Combine(folder, "state.json");

    readonly JavaScriptSerializer json = new() { MaxJsonLength = int.MaxValue };
    readonly Tint tint = new();
    readonly Panel panel = new();
    readonly Form window;
    readonly WebView2 web;
    readonly NotifyIcon tray;
    readonly ToolStripMenuItem pause;
    readonly Hotkey hotkey;
    readonly System.Windows.Forms.Timer tick = new() { Interval = 60_000 };

    public App(EventWaitHandle wake, EventWaitHandle quit, bool hidden)
    {
        Directory.CreateDirectory(folder);
        using var iconData = Resource("scotoperiod.ico")!;
        var icon = new Icon(iconData);

        web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Frame.Back };
        window = new Form { Text = "Scotoperiod", Icon = icon, BackColor = Frame.Back, StartPosition = FormStartPosition.CenterScreen };
        window.Controls.Add(web);
        window.HandleCreated += (_, _) => Frame.Darken(window.Handle);
        window.FormClosing += (_, e) =>
        {
            if (e.CloseReason != CloseReason.UserClosing) return;
            e.Cancel = true;
            window.Hide();
        };
        window.VisibleChanged += (_, _) =>
        {
            if (web.CoreWebView2 is null) return;
            web.CoreWebView2.MemoryUsageTargetLevel = window.Visible
                ? CoreWebView2MemoryUsageTargetLevel.Normal : CoreWebView2MemoryUsageTargetLevel.Low;
            if (window.Visible) Send(new { type = "shown" });
        };

        double scale = window.DeviceDpi / 96.0;
        var area = Screen.PrimaryScreen.WorkingArea;
        window.MinimumSize = new Size((int)(760 * scale), (int)(560 * scale));
        window.ClientSize = new Size(
            Math.Min((int)(1340 * scale), area.Width * 94 / 100), Math.Min((int)(830 * scale), area.Height * 92 / 100));

        pause = new ToolStripMenuItem("Pause", null, (_, _) => TogglePause()) { ShortcutKeyDisplayString = Hotkey.Name };
        var menu = new ContextMenuStrip();
        menu.Items.Add("Open", null, (_, _) => Open());
        menu.Items.Add(pause);
        menu.Items.Add("Quit", null, (_, _) => Quit());
        tray = new NotifyIcon { Icon = icon, Text = "Scotoperiod", ContextMenuStrip = menu, Visible = true };
        tray.MouseClick += (_, e) => { if (e.Button == MouseButtons.Left) Open(); };
        hotkey = new Hotkey(TogglePause);

        _ = window.Handle;      // the page works out the schedule, so it loads even when hidden
        _ = web.Handle;
        var ui = SynchronizationContext.Current!;
        ThreadPool.RegisterWaitForSingleObject(wake, (_, _) => ui.Post(_ => Open(), null), null, Timeout.Infinite, false);
        ThreadPool.RegisterWaitForSingleObject(quit, (_, _) => ui.Post(_ => Quit(), null), null, Timeout.Infinite, true);   // from setup
        panel.Changed += () => ui.Post(_ => Send(new { type = "backlight", value = panel.Backlight }), null);
        tint.BlockedChanged += () => Send(new { type = "blocked", on = tint.Blocked });
        tick.Tick += (_, _) => Send(new { type = "tick" });
        tick.Start();
        if (!hidden) window.Show();
        Load();
    }

    async void Load()
    {
        try
        {
            var reading = Task.Run(panel.Read);
            var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(folder, "WebView2"));
            await web.EnsureCoreWebView2Async(environment);
            await reading;

            var core = web.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.AddWebResourceRequestedFilter(Origin + "*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (_, e) =>
            {
                string name = new Uri(e.Request.Uri).AbsolutePath.TrimStart('/');
                var body = Resource("page/" + name);
                string type = Path.GetExtension(name) switch
                {
                    ".html" => "text/html; charset=utf-8", ".css" => "text/css; charset=utf-8",
                    ".js" => "text/javascript; charset=utf-8", ".woff2" => "font/woff2", _ => "application/octet-stream",
                };
                e.Response = body is null
                    ? environment.CreateWebResourceResponse(null, 404, "Not Found", "")
                    : environment.CreateWebResourceResponse(body, 200, "OK", $"Content-Type: {type}\r\nContent-Security-Policy: {Policy}");
            };
            core.NavigationStarting += (_, e) => e.Cancel = !e.Uri.StartsWith(Origin);
            core.NewWindowRequested += (_, e) => e.Handled = true;
            core.ProcessFailed += (_, e) =>
            {
                if (e.ProcessFailedKind is CoreWebView2ProcessFailedKind.RenderProcessExited) core.Reload();
            };
            core.WebMessageReceived += (_, e) => { if (e.Source.StartsWith(Origin)) Receive(e.WebMessageAsJson); };
            core.Navigate(Origin + "index.html");
        }
        catch (Exception e)
        {
            MessageBox.Show(e.Message, "Scotoperiod", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Quit();
        }
    }

    void Receive(string message)
    {
        var m = (Dictionary<string, object?>)json.DeserializeObject(message);
        double[]? Rgb() => (m["rgb"] as object[])?.Select(Convert.ToDouble).ToArray();
        switch (m["type"])
        {
            case "ready":
                using (var run = Registry.CurrentUser.OpenSubKey(RunKey))
                    Send(new
                    {
                        type = "init",
                        state = File.Exists(StateFile) ? File.ReadAllText(StateFile) : null,
                        nits = panel.Nits,
                        inches = panel.Inches,
                        backlight = panel.Backlight,
                        blocked = tint.Blocked,
                        startup = run?.GetValue("Scotoperiod") is not null,
                    });
                break;
            case "schedule":
                tint.Run(Convert.ToDouble(m["t0"]), Convert.ToDouble(m["step"]), Rgb()!);
                break;
            case "preview":
                tint.Preview(Rgb());
                break;
            case "pause":
                tint.Paused = pause.Checked = (bool)m["on"]!;
                break;
            case "state":
                string fresh = StateFile + ".new";
                File.WriteAllText(fresh, (string)m["json"]!);
                if (File.Exists(StateFile)) File.Replace(fresh, StateFile, null);
                else File.Move(fresh, StateFile);
                break;
            case "startup":
                using (var run = Registry.CurrentUser.CreateSubKey(RunKey))
                    if ((bool)m["on"]!) run.SetValue("Scotoperiod", $"\"{Application.ExecutablePath}\" --tray");
                    else run.DeleteValue("Scotoperiod", throwOnMissingValue: false);
                break;
        }
    }

    void Send(object message) => web.CoreWebView2?.PostWebMessageAsJson(json.Serialize(message));

    // Acts at once, even if the page is still loading, then lets the page know.
    void TogglePause()
    {
        tint.Paused = pause.Checked = !tint.Paused;
        Send(new { type = "pause", on = tint.Paused });
    }

    void Open()
    {
        window.Show();
        if (window.WindowState == FormWindowState.Minimized) window.WindowState = FormWindowState.Normal;
        window.Activate();
    }

    void Quit()
    {
        tray.Visible = false;
        hotkey.Dispose();
        tint.Dispose();
        panel.Dispose();
        ExitThread();
    }

    static Stream? Resource(string name) => Assembly.GetExecutingAssembly().GetManifestResourceStream(name);
}

/// Ctrl+Alt+L anywhere in Windows: a way back to full light when the screen is very dim.
sealed class Hotkey : NativeWindow, IDisposable
{
    public const string Name = "Ctrl+Alt+L";
    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr window, int id, uint modifiers, uint key);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr window, int id);

    readonly Action pressed;

    public Hotkey(Action pressed)
    {
        this.pressed = pressed;
        CreateHandle(new CreateParams());
        RegisterHotKey(Handle, 1, 0x1 | 0x2 | 0x4000, (uint)Keys.L);    // alt, ctrl, no repeat
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == 0x0312) pressed();
        base.WndProc(ref m);
    }

    public void Dispose() { UnregisterHotKey(Handle, 1); DestroyHandle(); }
}
