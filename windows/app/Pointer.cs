using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace Scotoperiod;

/// The graphics card normally draws the mouse pointer on top of the finished picture, after
/// the tint. Asking for pointer trails of length -1 shows no trail, but makes Windows draw the
/// pointer into the picture instead, where the tint reaches it. Never saved, so signing out
/// undoes it whatever happens.
static class Pointer
{
    [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint action, uint value, ref int result, uint save);
    const uint GetTrails = 0x5E, SetTrails = 0x5D;

    static int Trails
    {
        get { int now = 0; SystemParametersInfo(GetTrails, 0, ref now, 0); return now; }
        set { int unused = 0; SystemParametersInfo(SetTrails, unchecked((uint)value), ref unused, 0); }
    }

    // What the user chose in Windows' mouse settings.
    static int Chosen
    {
        get
        {
            using var mouse = Registry.CurrentUser.OpenSubKey(@"Control Panel\Mouse");
            return int.TryParse(mouse?.GetValue("MouseTrails") as string, out int n) ? n : 0;
        }
    }

    public static bool Tinted
    {
        set
        {
            int now = Trails;
            if (value && now is (0 or 1)) Trails = -1;            // real trails already work
            else if (!value && now == -1) Trails = Chosen;
        }
    }
}
