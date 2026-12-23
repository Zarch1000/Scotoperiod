using System.Diagnostics;
using System.IO.Compression;
using System.Net.Http;
using System.Reflection;
using Microsoft.Win32;
using static System.Environment;

namespace Scotoperiod.Setup;

/// Installs for the current user only, so Windows never asks for an administrator.
static class Installer
{
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    const string AppsKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Scotoperiod";

    static readonly string Local = GetFolderPath(SpecialFolder.LocalApplicationData);
    static readonly string Folder = Path.Combine(Local, "Programs", "Scotoperiod");
    static readonly string App = Path.Combine(Folder, "Scotoperiod.exe");
    static readonly string Uninstaller = Path.Combine(Folder, "Uninstall.exe");
    static readonly string Shortcut = Path.Combine(GetFolderPath(SpecialFolder.Programs), "Scotoperiod.lnk");

    public static bool Installed => File.Exists(App);

    public static void Install()
    {
        AddWebView();
        RemoveHalflight();
        bool wasRunning = StopApp();
        Directory.CreateDirectory(Folder);

        using (var zip = Payload())
            foreach (var entry in zip.Entries.Where(e => e.Name != ""))
            {
                string target = Path.Combine(Folder, entry.FullName);
                Directory.CreateDirectory(Path.GetDirectoryName(target)!);
                Retry(() => entry.ExtractToFile(target, overwrite: true), giveUp: false);
            }
        if (!IsUninstaller) File.Copy(Application.ExecutablePath, Uninstaller, overwrite: true);

        // Windows search finds apps through their Start menu shortcuts.
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic link = shell.CreateShortcut(Shortcut);
        link.TargetPath = App;
        link.WorkingDirectory = Folder;
        link.Save();

        using (var key = Registry.CurrentUser.CreateSubKey(AppsKey))
        {
            key.SetValue("DisplayName", "Scotoperiod");
            key.SetValue("DisplayIcon", App);
            key.SetValue("DisplayVersion", FileVersionInfo.GetVersionInfo(App).FileVersion ?? "");
            key.SetValue("Publisher", "Scotoperiod");
            key.SetValue("InstallLocation", Folder);
            key.SetValue("UninstallString", $"\"{Uninstaller}\" --uninstall");
            key.SetValue("QuietUninstallString", $"\"{Uninstaller}\" --uninstall --quiet");
            key.SetValue("EstimatedSize", (int)(new DirectoryInfo(Folder).EnumerateFiles("*", SearchOption.AllDirectories).Sum(f => f.Length) / 1024));
            key.SetValue("NoModify", 1);
            key.SetValue("NoRepair", 1);
        }

        // If it already starts with Windows, start this copy from now on.
        using (var run = Registry.CurrentUser.OpenSubKey(RunKey, writable: true))
            if (run?.GetValue("Scotoperiod") is not null) run.SetValue("Scotoperiod", $"\"{App}\" --tray");

        if (wasRunning) Open();
    }

    public static void Open() => Process.Start(new ProcessStartInfo(App) { UseShellExecute = true });

    // Leaves state.json behind, so the home and lines survive a reinstall.
    public static void Remove()
    {
        StopApp();
        File.Delete(Shortcut);
        using (var run = Registry.CurrentUser.OpenSubKey(RunKey, writable: true))
            run?.DeleteValue("Scotoperiod", throwOnMissingValue: false);
        Registry.CurrentUser.DeleteSubKeyTree(AppsKey, throwOnMissingSubKey: false);

        // Only what setup put there, then folders that are left empty.
        using (var zip = Payload())
            foreach (var entry in zip.Entries.Where(e => e.Name != ""))
                Retry(() => File.Delete(Path.Combine(Folder, entry.FullName)));
        if (Directory.Exists(Folder))
            foreach (var dir in Directory.GetDirectories(Folder, "*", SearchOption.AllDirectories).OrderByDescending(d => d.Length))
                if (!Directory.EnumerateFileSystemEntries(dir).Any()) Directory.Delete(dir);
        Retry(() =>
        {
            string cache = Path.Combine(Local, "Scotoperiod", "WebView2");
            if (Directory.Exists(cache)) Directory.Delete(cache, recursive: true);
        });

        // A running program can't delete itself, so a short command finishes up.
        string finish = $"for /l %i in (1,1,10) do if exist \"{Uninstaller}\" (ping -n 2 127.0.0.1 >nul & del /q \"{Uninstaller}\")";
        Process.Start(new ProcessStartInfo("cmd.exe", $"/d /s /c \"{finish} & rd \"{Folder}\"\"")
        {
            CreateNoWindow = true, UseShellExecute = false, WorkingDirectory = Path.GetTempPath(),
        });
    }

    static ZipArchive Payload() => new(Assembly.GetExecutingAssembly().GetManifestResourceStream("app.zip")!);

    static bool IsUninstaller => string.Equals(Application.ExecutablePath, Uninstaller, StringComparison.OrdinalIgnoreCase);

    // The page is drawn by Microsoft's WebView2. Windows 11 has it; some older PCs don't.
    static bool HasWebView()
    {
        const string client = @"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
        return new[] { @"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\", @"HKEY_LOCAL_MACHINE\SOFTWARE\", @"HKEY_CURRENT_USER\Software\" }
            .Any(root => Registry.GetValue(root + client, "pv", null) is string v && v is not ("" or "0.0.0.0"));
    }

    static void AddWebView()
    {
        if (HasWebView()) return;
        string file = Path.Combine(Path.GetTempPath(), "MicrosoftEdgeWebview2Setup.exe");
        try
        {
            using (var http = new HttpClient())
                File.WriteAllBytes(file, http.GetByteArrayAsync("https://go.microsoft.com/fwlink/p/?LinkId=2124703").GetAwaiter().GetResult());
            using var setup = Process.Start(new ProcessStartInfo(file, "/silent /install") { UseShellExecute = false });
            setup.WaitForExit();
        }
        catch (HttpRequestException) { }
        finally { File.Delete(file); }
        if (!HasWebView())
            throw new InvalidOperationException("Microsoft WebView2 is missing and couldn't be downloaded. Check your internet connection and try again.");
    }

    // Halflight was this app's first version. Two of them would fight over the screen.
    static void RemoveHalflight()
    {
        string old = Path.Combine(Local, "Programs", "Halflight", "Uninstall.exe");
        if (!File.Exists(old)) return;
        using var p = Process.Start(new ProcessStartInfo(old, "--uninstall --quiet") { UseShellExecute = false });
        p.WaitForExit(20000);
    }

    // Asks a running copy to quit, and waits for it.
    static bool StopApp()
    {
        int session = Process.GetCurrentProcess().SessionId;
        var running = Process.GetProcessesByName("Scotoperiod").Where(p => p.SessionId == session).ToArray();
        if (running.Length == 0) return false;
        if (EventWaitHandle.TryOpenExisting(@"Local\Scotoperiod.Quit", out var quit))
            using (quit) quit.Set();
        foreach (var p in running)
        {
            if (p.WaitForExit(5000)) continue;
            if (!string.Equals(p.MainModule?.FileName, App, StringComparison.OrdinalIgnoreCase)) continue;
            p.Kill();
            p.WaitForExit(3000);
        }
        return true;
    }

    // Files can stay locked for a moment after the app closes.
    static void Retry(Action action, bool giveUp = true)
    {
        for (int i = 0; ; i++)
        {
            try { action(); return; }
            catch (DirectoryNotFoundException) when (giveUp) { return; }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                if (i < 15) Thread.Sleep(200);
                else if (giveUp) return;
                else throw;
            }
        }
    }
}
