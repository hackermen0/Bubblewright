// The window of the installed app. It runs the local server for as long as it is open.
// The build adds the name, version and icon, and compiles it with the .NET Framework.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

class Launcher : Form
{
    static readonly string App = Application.ProductName;
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Data = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), App);
    static readonly string Log = Path.Combine(Data, "logs", "editor.log");
    // The port is kept, because the browser stores the editor's preferences for each address.
    static readonly string PortFile = Path.Combine(Data, "port.txt");
    const int StartSeconds = 120;
    const int StopSeconds = 10; // the server ends itself after 5, see desktop.py

    readonly Label title = new Label { Font = new Font("Segoe UI", 18, FontStyle.Bold) };
    readonly Label note = new Label();
    readonly Button open = new Button { FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(82, 63, 191), ForeColor = Color.White };
    readonly Button quit = new Button { FlatStyle = FlatStyle.Flat, Text = "Quit" };
    readonly LinkLabel showLog = new LinkLabel { Text = "Show the log", AutoSize = true, Visible = false };
    readonly ProgressBar progress = new ProgressBar { Style = ProgressBarStyle.Marquee };
    readonly bool opensBrowser;
    Process server;
    int port;
    bool closing;

    [STAThread]
    static void Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        // The installer looks for this too, and asks to close the app first.
        using (var mutex = new Mutex(false, App + ".Running"))
        {
            bool isFirst;
            try { isFirst = mutex.WaitOne(0); }
            catch (AbandonedMutexException) { isFirst = true; }
            if (isFirst) Application.Run(new Launcher(!args.Contains("--no-browser")));
            else if (SavedPort() != 0) Browse(SavedPort());
        }
    }

    Launcher(bool opensBrowser)
    {
        this.opensBrowser = opensBrowser;
        Text = App;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        AutoScaleDimensions = new SizeF(96, 96);
        AutoScaleMode = AutoScaleMode.Dpi;
        Font = new Font("Segoe UI", 10);
        BackColor = Color.White;
        ForeColor = Color.FromArgb(36, 34, 57);
        ClientSize = new Size(470, 220);
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        title.SetBounds(24, 20, 420, 42);
        note.SetBounds(28, 68, 414, 66);
        progress.SetBounds(28, 140, 414, 6);
        showLog.SetBounds(25, 170, 120, 24);
        quit.SetBounds(196, 160, 110, 38);
        open.SetBounds(318, 160, 124, 38);
        open.FlatAppearance.BorderSize = 0;
        Controls.AddRange(new Control[] { title, note, progress, showLog, quit, open });
        open.Click += delegate { if (port == 0) Begin(); else OpenEditor(); };
        quit.Click += delegate { Close(); };
        showLog.LinkClicked += delegate { Process.Start("notepad.exe", Quote(Log)); };
        Shown += delegate { Begin(); };
        FormClosing += delegate { Stop(); };
    }

    static string Quote(string value) { return "\"" + value + "\""; }

    static int SavedPort()
    {
        int saved;
        bool isUsable = File.Exists(PortFile) && int.TryParse(File.ReadAllText(PortFile), out saved)
            && saved >= 1024 && saved <= 65535;
        return isUsable ? int.Parse(File.ReadAllText(PortFile)) : 0;
    }

    static void Browse(int port)
    {
        Process.Start(new ProcessStartInfo("http://127.0.0.1:" + port + "/") { UseShellExecute = true });
    }

    void OpenEditor()
    {
        try { Browse(port); }
        catch { note.Text = "Open this address in your browser, and keep this window open: http://127.0.0.1:" + port + "/"; }
    }

    async void Begin()
    {
        title.Text = "Starting " + App;
        note.Text = "The editor opens in your browser.";
        open.Text = "Open editor";
        open.Enabled = showLog.Visible = false;
        progress.Visible = true;
        string problem = null;
        try { port = await StartServer(); }
        catch (Exception e) { problem = e.Message; }
        if (closing) return;
        progress.Visible = false;
        open.Enabled = true;
        if (port == 0) { Failed(problem ?? "The editor could not start."); return; }
        title.Text = App + " is running";
        note.Text = "Keep this window open while you work. You can minimise it. When you are done, close the editor's tab and quit here.";
        File.WriteAllText(PortFile, port.ToString());
        if (opensBrowser) OpenEditor();
    }

    void Failed(string reason)
    {
        port = 0;
        title.Text = App + " has stopped";
        note.Text = reason + " Your saved pages are safe.";
        open.Text = "Try again";
        showLog.Visible = true;
    }

    /** Returns the server's port, or 0 if it ended or took too long. */
    async Task<int> StartServer()
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Log));
        File.WriteAllText(Log, "");
        var info = new ProcessStartInfo(Path.Combine(Root, "python", "python.exe"),
            "desktop.py --port " + SavedPort() + " --editor " + Quote(Path.Combine(Root, "editor")))
        {
            WorkingDirectory = Path.Combine(Root, "Backend", "Server"),
            UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardError = true, RedirectStandardOutput = true, RedirectStandardInput = true
        };
        // Another Python or an API key on this computer must not change how the app works.
        var environment = info.EnvironmentVariables;
        string[] foreign = { "PYTHON", "VIRTUAL_ENV", "CONDA", "GEMINI_API_KEY", "GOOGLE_API_KEY", "BUBBLEWRIGHT_" };
        foreach (string key in environment.Keys.Cast<string>().ToArray())
            if (foreign.Any(start => key.StartsWith(start, StringComparison.OrdinalIgnoreCase))) environment.Remove(key);
        environment["PYTHONNOUSERSITE"] = "1";
        environment["PYTHONUTF8"] = "1";
        environment["BUBBLEWRIGHT_DATA_DIR"] = Data;
        environment["BUBBLEWRIGHT_CONFIG_DIR"] = Path.Combine(Data, "settings");

        var ready = new TaskCompletionSource<int>();
        var child = new Process { StartInfo = info, EnableRaisingEvents = true };
        child.ErrorDataReceived += (s, e) => Record(e.Data);
        child.OutputDataReceived += (s, e) => {
            int number;
            if (e.Data != null && e.Data.StartsWith("READY ") && int.TryParse(e.Data.Substring(6), out number)) ready.TrySetResult(number);
        };
        child.Exited += (s, e) => {
            if (ready.TrySetResult(0) || closing || !IsHandleCreated) return;
            BeginInvoke(new Action(() => { if (server == child && !closing) Failed("The editor stopped unexpectedly."); }));
        };
        child.Start();
        server = child;
        child.BeginErrorReadLine();
        child.BeginOutputReadLine();
        if (await Task.WhenAny(ready.Task, Task.Delay(StartSeconds * 1000)) == ready.Task) return ready.Task.Result;
        child.StandardInput.Close();
        return 0;
    }

    static readonly object writing = new object();
    static void Record(string line)
    {
        if (line == null) return;
        lock (writing)
            try { File.AppendAllText(Log, DateTime.Now.ToString("s") + "  " + line + Environment.NewLine); }
            catch (IOException) { }
    }

    /** Waits for the server, so that nothing is in use when the app is updated or removed next. */
    void Stop()
    {
        closing = true;
        Hide();
        if (server == null || server.HasExited) return;
        try { server.StandardInput.Close(); } catch (IOException) { }
        server.WaitForExit(StopSeconds * 1000);
    }
}
