using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;

// Find an already running workbook by its full path. Binding a file moniker
// directly can open/reload the document, so only consult the running table.
public static class LokalRunningWorkbook
{
    [DllImport("ole32.dll")]
    private static extern int GetRunningObjectTable(int reserved, out IRunningObjectTable table);

    [DllImport("ole32.dll")]
    private static extern int CreateBindCtx(int reserved, out IBindCtx context);

    public static object Find(string path)
    {
        IRunningObjectTable table = null;
        IEnumMoniker entries = null;
        IBindCtx context = null;
        try
        {
            Marshal.ThrowExceptionForHR(GetRunningObjectTable(0, out table));
            Marshal.ThrowExceptionForHR(CreateBindCtx(0, out context));
            table.EnumRunning(out entries);
            var next = new IMoniker[1];
            while (entries.Next(1, next, IntPtr.Zero) == 0)
            {
                try
                {
                    string displayName;
                    next[0].GetDisplayName(context, null, out displayName);
                    if (!String.Equals(displayName, path, StringComparison.OrdinalIgnoreCase)) continue;
                    object workbook;
                    table.GetObject(next[0], out workbook);
                    return workbook;
                }
                catch (COMException) { }
                finally { if (next[0] != null) Marshal.ReleaseComObject(next[0]); }
            }
            return null;
        }
        finally
        {
            if (entries != null) Marshal.ReleaseComObject(entries);
            if (context != null) Marshal.ReleaseComObject(context);
            if (table != null) Marshal.ReleaseComObject(table);
        }
    }
}
