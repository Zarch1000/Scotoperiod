using System.Management;

namespace Scotoperiod;

/// The main display's size, peak brightness and backlight level, where they are known.
sealed class Panel : IDisposable
{
    const string Scope = @"root\wmi";
    ManagementEventWatcher? watcher;

    public double? Nits { get; private set; }
    public double? Inches { get; private set; }
    public double? Backlight { get; private set; }
    public event Action? Changed;

    public void Read()
    {
        Nits = Display.Read().Nits ?? Display.SavedNits;
        try
        {
            foreach (var m in Query("SELECT * FROM WmiMonitorBasicDisplayParams WHERE Active = TRUE"))
            {
                double w = (byte)m["MaxHorizontalImageSize"], h = (byte)m["MaxVerticalImageSize"];
                if (w > 0 && h > 0) { Inches = Math.Sqrt(w * w + h * h) / 2.54; break; }
            }
        }
        catch (ManagementException) { }

        try
        {
            foreach (var m in Query("SELECT * FROM WmiMonitorBrightness WHERE Active = TRUE"))
            {
                Backlight = (byte)m["CurrentBrightness"] / 100.0;
                break;
            }
            if (Backlight is null) return;
            watcher = new ManagementEventWatcher(Scope, "SELECT * FROM WmiMonitorBrightnessEvent");
            watcher.EventArrived += (_, e) =>
            {
                Backlight = (byte)e.NewEvent["Brightness"] / 100.0;
                Changed?.Invoke();
            };
            watcher.Start();
        }
        catch (ManagementException) { }     // desktop monitors have no backlight reading
    }

    static IEnumerable<ManagementBaseObject> Query(string wql)
    {
        using var search = new ManagementObjectSearcher(Scope, wql);
        return [.. search.Get().Cast<ManagementBaseObject>()];
    }

    public void Dispose()
    {
        try { watcher?.Stop(); } catch (ManagementException) { }
        watcher?.Dispose();
    }
}
