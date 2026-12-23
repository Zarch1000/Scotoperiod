using System.Management;

namespace Scotoperiod;

/// What the main screen says about itself in the data every monitor carries (EDID).
sealed class Display
{
    public double? Nits { get; private set; }     // peak brightness; most ordinary screens don't say
    public string? Model { get; private set; }

    const string Scope = @"root\wmi";

    public static Display Read()
    {
        try
        {
            using var active = new ManagementObjectSearcher(Scope, "SELECT InstanceName FROM WmiMonitorBasicDisplayParams WHERE Active = TRUE");
            string? id = active.Get().Cast<ManagementBaseObject>().Select(m => (string)m["InstanceName"]).FirstOrDefault();
            using var all = new ManagementObjectSearcher(Scope, "SELECT * FROM WmiMonitorDescriptorMethods");
            foreach (var monitor in all.Get().Cast<ManagementObject>().Where(m => (string)m["InstanceName"] == id))
                return Parse(Blocks(monitor));
        }
        catch (ManagementException) { }
        return new Display();
    }

    static List<byte[]> Blocks(ManagementObject monitor)
    {
        var blocks = new List<byte[]>();
        for (int i = 0; blocks.Count == 0 || i <= blocks[0][126]; i++)      // byte 126 counts the extra blocks
        {
            try
            {
                using var ask = monitor.GetMethodParameters("WmiGetMonitorRawEEdidV1Block");
                ask["BlockId"] = (byte)i;
                using var got = monitor.InvokeMethod("WmiGetMonitorRawEEdidV1Block", ask, null);
                if (got["BlockContent"] is not byte[] { Length: 128 } block) break;
                blocks.Add(block);
            }
            catch (ManagementException) { break; }
        }
        return blocks;
    }

    public static Display Parse(IReadOnlyList<byte[]> blocks)
    {
        var found = new Display();
        if (blocks.Count == 0) return found;

        // Four descriptors in the first block. FC holds the name; laptop panels use FE instead.
        foreach (byte kind in new byte[] { 0xFE, 0xFC })
            for (int i = 54; i <= 108; i += 18)
                if (blocks[0][i] == 0 && blocks[0][i + 1] == 0 && blocks[0][i + 3] == kind)
                {
                    string text = new(blocks[0].Skip(i + 5).Take(13).TakeWhile(b => b != 10).Select(b => b is >= 32 and < 127 ? (char)b : ' ').ToArray());
                    if (text.Trim() != "") found.Model = text.Trim();
                }

        foreach (var block in blocks.Skip(1))
        {
            double nits = block[0] switch { 0x02 => FromHdr(block), 0x70 => FromDisplayId(block), _ => 0 };
            if (nits is >= 50 and <= 10000) found.Nits = Math.Round(nits);
        }
        return found;
    }

    // CTA-861 HDR block: the brightest full white page if given, else the brightest spot.
    static double FromHdr(byte[] b)
    {
        for (int i = 4; i < Math.Min((int)b[2], 127); i += 1 + (b[i] & 31))
        {
            int length = b[i] & 31;
            if (b[i] >> 5 != 7 || i + length > 126 || length < 4 || b[i + 1] != 6) continue;
            int code = length >= 5 && b[i + 5] != 0 ? b[i + 5] : b[i + 4];
            return code == 0 ? 0 : 50 * Math.Pow(2, code / 32.0);
        }
        return 0;
    }

    // DisplayID 2 parameters block: brightness of a full white page, as a half-precision number.
    static double FromDisplayId(byte[] b)
    {
        for (int i = 5; i + 2 < Math.Min(5 + b[2], 126) && (b[i] != 0 || b[i + 2] != 0); i += 3 + b[i + 2])
        {
            if (b[i] != 0x21 || b[i + 2] < 23 || i + 25 > 126) continue;
            int half = b[i + 24] | b[i + 25] << 8, exponent = half >> 10 & 31;
            return half >> 15 != 0 || exponent is 0 or 31 ? 0 : Math.Pow(2, exponent - 15) * (1 + (half & 1023) / 1024.0);
        }
        return 0;
    }

    /* ---------- the number typed into setup, for screens that don't say ---------- */

    static readonly string Folder = Environment.GetEnvironmentVariable("SCOTOPERIOD_DATA")
        ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Scotoperiod");
    static readonly string NitsFile = Path.Combine(Folder, "nits.txt");

    public static int? SavedNits => File.Exists(NitsFile) && int.TryParse(File.ReadAllText(NitsFile), out int n) && n is >= 50 and <= 10000 ? n : null;

    public static void SaveNits(int nits)
    {
        Directory.CreateDirectory(Folder);
        File.WriteAllText(NitsFile, nits.ToString());
    }
}
