using System.Runtime.InteropServices;

namespace Scotoperiod;

/// The look the app and its setup share.
static class Frame
{
    public static readonly Color Back = Color.FromArgb(11, 14, 20);

    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

    public static void Darken(IntPtr handle)
    {
        int on = 1, color = ColorTranslator.ToWin32(Back);
        DwmSetWindowAttribute(handle, 20, ref on, 4);       // dark title bar
        DwmSetWindowAttribute(handle, 35, ref color, 4);    // in the page's color
    }
}
