using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace Scotoperiod;

/// Multiplies every pixel on every monitor, and the mouse pointer, by a color. Windows drops the effect
/// on its own when the process ends.
sealed class Tint : IDisposable
{
    [DllImport("Magnification.dll")] static extern bool MagInitialize();
    [DllImport("Magnification.dll")] static extern bool MagUninitialize();
    [DllImport("Magnification.dll")] static extern bool MagSetFullscreenColorEffect(float[] matrix);

    static readonly double[] White = { 1, 1, 1 };

    readonly System.Windows.Forms.Timer minute = new() { Interval = 1000 };
    readonly System.Windows.Forms.Timer ease = new() { Interval = 15 };
    readonly double[] current = { 1, 1, 1 };
    double[] target = White;

    double start, step;
    double[] schedule = [];
    double[]? preview;
    bool paused;

    /// Windows lets one app at a time color the screen. True while another one has it.
    public bool Blocked { get; private set; }
    public event Action? BlockedChanged;

    public Tint()
    {
        if (!MagInitialize()) throw new InvalidOperationException("Windows refused screen color control.");
        minute.Tick += (_, _) => { Aim(); TintPointer(); };     // Windows can reset the pointer by itself
        ease.Tick += (_, _) => Move();
        minute.Start();
        SystemEvents.DisplaySettingsChanged += Reapply;
        SystemEvents.SessionSwitch += Reapply;
        SystemEvents.PowerModeChanged += Reapply;
    }

    public bool Paused { get => paused; set { paused = value; Aim(); } }

    public void Preview(double[]? rgb) { preview = rgb; Aim(); }

    public void Run(double startMs, double stepMs, double[] rgb)
    {
        if (stepMs <= 0 || rgb.Length < 6) return;
        (start, step, schedule) = (startMs, stepMs, rgb);
        Aim();
    }

    double[] Scheduled()
    {
        int n = schedule.Length / 3;
        if (n < 2) return White;
        double day = 864e5 / step;
        double x = (DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - start) / step;
        while (x >= n - 1) x -= day;      // past the end, repeat the last day
        if (x < 0) x = 0;
        int i = (int)x;
        double f = x - i;
        return [.. Enumerable.Range(0, 3).Select(c => schedule[3 * i + c] * (1 - f) + schedule[3 * i + 3 + c] * f)];
    }

    void Aim()
    {
        target = paused ? White : preview ?? Scheduled();
        if (Distance() > 0 || Blocked) ease.Start();     // keep asking until the other app lets go
    }

    double Distance() => Enumerable.Range(0, 3).Max(c => Math.Abs(target[c] - current[c]));

    void Move()
    {
        bool close = Distance() < 0.002;
        double k = close ? 1 : preview is null ? 0.1 : 0.35;
        for (int c = 0; c < 3; c++) current[c] += (target[c] - current[c]) * k;
        Apply();
        if (close) ease.Stop();
    }

    void Apply()
    {
        var m = new float[25];
        for (int c = 0; c < 3; c++) m[6 * c] = (float)Math.Min(1, Math.Max(0, current[c]));
        m[18] = m[24] = 1;
        bool blocked = !MagSetFullscreenColorEffect(m), changed = blocked != Blocked;
        Blocked = blocked;
        TintPointer();
        if (!changed) return;
        BlockedChanged?.Invoke();
    }

    void TintPointer() => Pointer.Tinted = !Blocked && current.Any(c => c < 1);

    void Reapply(object? sender, EventArgs e) => Apply();

    public void Dispose()
    {
        SystemEvents.DisplaySettingsChanged -= Reapply;
        SystemEvents.SessionSwitch -= Reapply;
        SystemEvents.PowerModeChanged -= Reapply;
        minute.Dispose();
        ease.Dispose();
        White.CopyTo(current, 0);
        Apply();
        MagUninitialize();
    }
}
