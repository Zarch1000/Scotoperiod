using System.Drawing.Drawing2D;

namespace Scotoperiod.Setup;

static class Program
{
    // ScotoperiodSetup.exe [--uninstall] [--quiet]
    [STAThread]
    static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try
        {
            if (args.Contains("--uninstall")) Installer.Remove();
            else if (args.Contains("--quiet")) Installer.Install();
            else Application.Run(new SetupWindow());
            return 0;
        }
        catch (Exception e)
        {
            if (!args.Contains("--quiet")) SetupWindow.Tell(e);
            return 1;
        }
    }
}

sealed class SetupWindow : Form
{
    static readonly Color Ink = Color.FromArgb(230, 236, 245), Dim = Color.FromArgb(148, 163, 184), Rule = Color.FromArgb(30, 39, 56);
    static readonly Color Sun = Color.FromArgb(229, 169, 60), Sleep = Color.FromArgb(91, 124, 250);

    public static void Tell(Exception e) => MessageBox.Show(e.Message, "Scotoperiod", MessageBoxButtons.OK, MessageBoxIcon.Error);

    public SetupWindow()
    {
        Text = "Scotoperiod";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Frame.Back;
        ForeColor = Ink;
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = MinimizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        DoubleBuffered = true;

        // Most screens don't say how bright they get, so this asks. The app reads the ones that do.
        var screen = Display.Read();
        bool ask = screen.Nits is null;
        int extra = ask ? 92 : 30;
        ClientSize = LogicalToDeviceUnits(new Size(320, 340 + extra));
        Rectangle Place(int x, int y, int w, int h) => new(LogicalToDeviceUnits(x), LogicalToDeviceUnits(y), LogicalToDeviceUnits(w), LogicalToDeviceUnits(h));
        Label Note(string text, Color color, Rectangle bounds, ContentAlignment align) =>
            new() { Text = text, ForeColor = color, Bounds = bounds, TextAlign = align, Font = new Font("Segoe UI", 9), UseMnemonic = false };

        var nits = new TextBox
        {
            Text = (Display.SavedNits ?? 300).ToString(), MaxLength = 5, TextAlign = HorizontalAlignment.Right, AccessibleName = "Screen's peak brightness in nits",
            BackColor = Color.FromArgb(12, 16, 24), ForeColor = Ink, BorderStyle = BorderStyle.FixedSingle,
            Font = new Font("Segoe UI", 9.5f), Bounds = Place(208, 262, 52, 24),
        };
        nits.KeyPress += (_, e) => e.Handled = !char.IsDigit(e.KeyChar) && !char.IsControl(e.KeyChar);
        if (ask)
        {
            Controls.Add(Note("Screen's peak brightness", Ink, Place(24, 262, 180, 24), ContentAlignment.MiddleLeft));
            Controls.Add(nits);
            Controls.Add(Note("nits", Dim, Place(264, 262, 40, 24), ContentAlignment.MiddleLeft));
            string search = screen.Model is null ? "Look up your screen's model plus \u201cnits\u201d." : $"Look up \u201c{screen.Model} nits\u201d.";
            Controls.Add(Note($"Your screen doesn't report it. {search}\nNot sure? Leave it at 300.", Dim, Place(24, 292, 280, 50), ContentAlignment.TopLeft));
        }
        else Controls.Add(Note($"Screen found: {screen.Nits:0} nits at its brightest", Dim, Place(0, 254, 320, 24), ContentAlignment.MiddleCenter));

        var button = new Button
        {
            Text = Installer.Installed ? "Update" : "Install",
            Font = new Font("Segoe UI Semibold", 9.5f), BackColor = Ink, ForeColor = Frame.Back,
            FlatStyle = FlatStyle.Flat, UseVisualStyleBackColor = false,
            Bounds = Place(90, 268 + extra, 140, 36),
        };
        button.FlatAppearance.BorderSize = 0;
        button.FlatAppearance.MouseOverBackColor = Color.White;
        bool busy = false, done = false;
        button.Click += async (_, _) =>
        {
            if (busy) return;
            if (done) { Installer.Open(); Close(); return; }
            if (ask && !(int.TryParse(nits.Text, out int typed) && typed is >= 50 and <= 10000))
            {
                Tell(new Exception("Type a peak brightness from 50 to 10000 nits."));
                nits.Focus();
                return;
            }
            string was = button.Text;
            busy = true;
            button.Text = "Installing";
            try
            {
                if (ask) Display.SaveNits(int.Parse(nits.Text));     // first, since an update reopens the app
                await Task.Run(Installer.Install);
                done = true;
                nits.Enabled = false;
                button.Text = "Open";
            }
            catch (Exception e)
            {
                button.Text = was;
                Tell(e);
            }
            busy = false;
        };
        Controls.Add(button);
        AcceptButton = button;
    }

    protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); Frame.Darken(Handle); }

    // The sleep dial: daylight below, two sleeps above.
    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        float s = DeviceDpi / 96f;
        RectangleF Ring(float r) => new((160 - r) * s, (112 - r) * s, 2 * r * s, 2 * r * s);
        void Arc(Color color, float r, float width, float from, float sweep)
        {
            using var pen = new Pen(color, width * s);
            g.DrawArc(pen, Ring(r), from, sweep);
        }
        Arc(Rule, 72, 1, 0, 360);
        Arc(Color.FromArgb(19, 26, 41), 60, 9, 0, 360);
        Arc(Sun, 60, 9, 23, 134);
        Arc(Sleep, 44, 12, 225, 62);
        Arc(Color.FromArgb(79, 209, 197), 44, 4, 290, 14);
        Arc(Color.FromArgb(129, 155, 255), 44, 12, 307, 55);

        using var font = new Font("Georgia", 20);
        TextRenderer.DrawText(g, "Scotoperiod", font, new Rectangle(0, (int)(200 * s), ClientSize.Width, (int)(48 * s)), Ink,
            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
    }
}
