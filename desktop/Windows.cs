// Per-user Windows setup and launcher. Built with the .NET Framework compiler.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Bubblewright")]
[assembly: AssemblyProduct("Bubblewright")]
[assembly: AssemblyVersion("0.1.0.0")]

class Bubblewright : Form
{
    const string RegistryPath = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Bubblewright";
    const string Download = "https://files.pythonhosted.org/packages/af/14/0f07d0b2e561548b4e3006208480a5fce8cdaae5247d85efbfb56e8e596b/uv-0.9.5-py3-none-win_amd64.whl";
    const string Checksum = "48a12390421f91af8a8993cf15c38297c0bb121936046286e287975b2fbf1789";
    static readonly string Local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
    static readonly string Root = Path.Combine(Local, "Programs", "Bubblewright");
    static readonly string Data = Path.Combine(Local, "Bubblewright");
    static readonly string Exe = Path.Combine(Root, "Bubblewright.exe");
    static readonly string Shortcut = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Bubblewright.lnk");
    static readonly string Log = Path.Combine(Data, "logs", "setup.log");
    static readonly string Python = Path.Combine(Root, @"env\Scripts\python.exe");
    static readonly bool Installed = String.Equals(Application.ExecutablePath, Exe, StringComparison.OrdinalIgnoreCase);
    readonly Label title = new Label { AutoSize = false, Font = new Font("Segoe UI", 18, FontStyle.Bold) };
    readonly Label note = new Label();
    readonly Button action = new Button { FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(82, 63, 191), ForeColor = Color.White };
    readonly Button other = new Button { FlatStyle = FlatStyle.Flat };
    readonly ProgressBar progress = new ProgressBar { Style = ProgressBarStyle.Marquee, Visible = false };
    Process server;
    string url;
    bool busy, closing;

    [STAThread]
    static void Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var mutex = new Mutex(false, @"Local\Bubblewright.SetupAndEditor"))
        {
            try
            {
                try {
                    if (!mutex.WaitOne(0)) {
                        MessageBox.Show("Bubblewright is already running. Close its launcher before installing again.", "Bubblewright");
                        return;
                    }
                } catch (AbandonedMutexException) { }
                if (Installed && args.Contains("--uninstall")) Uninstall();
                else Application.Run(new Bubblewright());
            }
            catch (Exception e) { MessageBox.Show(e.Message, "Bubblewright"); }
        }
    }

    Bubblewright()
    {
        Text = "Bubblewright";
        Font = new Font("Segoe UI", 10);
        BackColor = Color.White;
        ForeColor = Color.FromArgb(36, 34, 57);
        ClientSize = new Size(510, 270);
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        title.SetBounds(26, 22, 460, 46);
        note.SetBounds(30, 79, 450, 92);
        progress.SetBounds(30, 175, 450, 6);
        other.SetBounds(30, 205, 152, 39);
        action.SetBounds(295, 205, 185, 39);
        action.FlatAppearance.BorderSize = 0;
        Controls.AddRange(new Control[] { title, note, action, other, progress });
        title.Text = Installed ? "Opening Bubblewright" : "Install Bubblewright";
        note.Text = "Install for this Windows account. Allow 5 GB of free space and an internet connection for Python, tools and models. The editor opens in your browser and saves your work on this PC.";
        action.Text = "Install and open";
        other.Text = "Cancel";
        action.Click += delegate { if (url == null) Begin(); else OpenEditor(); };
        other.Click += delegate {
            if (other.Text == "View setup log") Process.Start("notepad.exe", Quote(Log));
            else Close();
        };
        Shown += delegate { if (Installed) Begin(); };
        FormClosing += delegate(object sender, FormClosingEventArgs e) {
            if (busy) { e.Cancel = true; return; }
            closing = true;
            if (server != null && !server.HasExited) server.StandardInput.Close();
        };
    }

    static string Quote(string value) { return "\"" + value + "\""; }
    static void Record(string line)
    {
        try {
            Directory.CreateDirectory(Path.GetDirectoryName(Log));
            File.AppendAllText(Log, DateTime.Now.ToString("s") + "  " + line + Environment.NewLine);
        } catch (IOException) { }
    }

    void Step(string message)
    {
        Invoke(new Action(() => note.Text = message));
        Record(message);
    }

    async void Begin()
    {
        if (busy) return;
        busy = true;
        action.Enabled = other.Enabled = false;
        progress.Visible = true;
        title.Text = Installed ? "Starting Bubblewright" : "Setting up Bubblewright";
        try
        {
            if (!Installed) await Task.Run((Action)Install);
            note.Text = "Starting the local editor...";
            url = await StartServer();
            title.Text = "Bubblewright is running";
            note.Text = "Keep this window open while editing. You can minimise it. When you finish, close the editor tab and quit here.";
            action.Text = "Open editor";
            other.Text = "Quit";
            OpenEditor();
        }
        catch (Exception e)
        {
            if (server != null && !server.HasExited) server.StandardInput.Close();
            url = null;
            Failed(e.Message);
        }
        finally {
            busy = false;
            action.Enabled = other.Enabled = true;
            progress.Visible = false;
        }
    }

    void Failed(string reason)
    {
        Record(reason);
        title.Text = "Could not open Bubblewright";
        note.Text = reason;
        action.Text = "Try again";
        other.Text = "View setup log";
    }

    void OpenEditor()
    {
        try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
        catch { note.Text = "Open this address in your browser and keep this window open: " + url; }
    }

    static void FetchUv()
    {
        string file = Path.Combine(Root, "uv.whl");
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        using (var client = new WebClient()) client.DownloadFile(Download, file);
        using (var hash = SHA256.Create())
        using (var input = File.OpenRead(file))
        {
            string actual = BitConverter.ToString(hash.ComputeHash(input)).Replace("-", "").ToLowerInvariant();
            if (actual != Checksum) throw new InvalidDataException("The Python installer did not match its checksum. Please retry.");
        }
        using (var zip = ZipFile.OpenRead(file))
            zip.Entries.Single(item => item.Name == "uv.exe").ExtractToFile(Path.Combine(Root, "uv.exe"), true);
        File.Delete(file);
    }

    static ProcessStartInfo Command(string file, string arguments)
    {
        var info = new ProcessStartInfo(file, arguments) {
            WorkingDirectory = Root, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardError = true, RedirectStandardOutput = true, RedirectStandardInput = true
        };
        var env = info.EnvironmentVariables;
        foreach (string key in env.Keys.Cast<string>().ToArray())
            if (new[] {"PYTHON", "UV_", "PIP_", "VIRTUAL_ENV", "CONDA", "GEMINI_API_KEY", "GOOGLE_API_KEY", "BUBBLEWRIGHT_"}.Any(prefix => key.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)))
                env.Remove(key);
        env["UV_PYTHON_INSTALL_DIR"] = Path.Combine(Root, "python");
        env["UV_CACHE_DIR"] = Path.Combine(Root, "cache");
        env["UV_MANAGED_PYTHON"] = "1";
        env["UV_NO_CONFIG"] = "1";
        env["PYTHONNOUSERSITE"] = "1";
        env["PYTHONUTF8"] = "1";
        env["BUBBLEWRIGHT_DATA_DIR"] = Data;
        env["BUBBLEWRIGHT_CONFIG_DIR"] = Path.Combine(Data, "settings");
        return info;
    }

    static void RunUv(string arguments)
    {
        using (var p = Process.Start(Command(Path.Combine(Root, "uv.exe"), arguments)))
        {
            p.StandardInput.Close();
            p.ErrorDataReceived += (s, e) => { if (e.Data != null) Record(e.Data); };
            p.BeginErrorReadLine();
            p.StandardOutput.ReadToEnd();
            p.WaitForExit();
            if (p.ExitCode != 0) throw new IOException("A download or installation failed. Check the internet connection and free disk space. See the setup log for details.");
        }
    }

    void Install()
    {
        Directory.CreateDirectory(Root);
        string marker = Path.Combine(Root, "Bubblewright.install");
        if (!File.Exists(marker) && Directory.EnumerateFileSystemEntries(Root).Any())
            throw new IOException("The installation folder already contains other files. Please check " + Root);
        if (!File.Exists(Python) && new DriveInfo(Path.GetPathRoot(Root)).AvailableFreeSpace < 5000000000L)
            throw new IOException("Please free up 5 GB on the installation drive and retry.");
        File.WriteAllText(marker, "Bubblewright");
        Step("1 of 4   Downloading the Python setup tool...");
        FetchUv();
        Step("2 of 4   Preparing a private copy of Python 3.12...");
        if (!File.Exists(Python)) RunUv("venv --python 3.12 env");
        Step("3 of 4   Downloading and checking the editing tools. This may take several minutes.");
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Bubblewright.zip"))
        using (var zip = new ZipArchive(stream))
        {
            zip.GetEntry("requirements.lock").ExtractToFile(Path.Combine(Root, "requirements.lock"), true);
            RunUv("pip sync --require-hashes --only-binary :all: --python env\\Scripts\\python.exe requirements.lock");
            Step("4 of 4   Installing the editor and Start menu shortcut...");
            foreach (var entry in zip.Entries)
            {
                var target = Path.Combine(Root, entry.FullName);
                Directory.CreateDirectory(Path.GetDirectoryName(target));
                entry.ExtractToFile(target, true);
            }
        }
        File.Copy(Application.ExecutablePath, Exe, true);
        Directory.CreateDirectory(Path.GetDirectoryName(Shortcut));
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic link = shell.CreateShortcut(Shortcut);
        link.TargetPath = Exe;
        link.WorkingDirectory = Root;
        link.Save();
        using (var key = Registry.CurrentUser.CreateSubKey(RegistryPath))
        {
            key.SetValue("DisplayName", "Bubblewright");
            key.SetValue("DisplayIcon", Exe);
            key.SetValue("DisplayVersion", "0.1.0");
            key.SetValue("InstallLocation", Root);
            key.SetValue("UninstallString", Quote(Exe) + " --uninstall");
        }
    }

    async Task<string> StartServer()
    {
        int port;
        string saved = Path.Combine(Root, "port.txt");
        if (!File.Exists(saved) || !int.TryParse(File.ReadAllText(saved), out port) || port < 1024 || port > 65535 || port == 8000 || port == 5173) port = 0;
        var info = Command(Python, "desktop.py --port " + port + " --editor " + Quote(Path.Combine(Root, "editor")));
        info.WorkingDirectory = Path.Combine(Root, @"Backend\Server");
        var ready = new TaskCompletionSource<int>();
        var child = new Process { StartInfo = info, EnableRaisingEvents = true };
        child.ErrorDataReceived += (s, e) => { if (e.Data != null) Record(e.Data); };
        child.OutputDataReceived += (s, e) => {
            int number;
            if (e.Data != null && e.Data.StartsWith("READY ") && int.TryParse(e.Data.Substring(6), out number))
                ready.TrySetResult(number);
        };
        child.Exited += (s, e) => {
            ready.TrySetResult(0);
            if (!closing && IsHandleCreated) BeginInvoke(new Action(() => {
                if (server != child || closing || busy) return;
                url = null;
                Failed("The local editor stopped. Your saved pages are still on this PC.");
            }));
        };
        child.Start();
        server = child;
        child.BeginErrorReadLine();
        child.BeginOutputReadLine();
        if (await Task.WhenAny(ready.Task, Task.Delay(120000)) != ready.Task || ready.Task.Result == 0 || child.HasExited)
            throw new IOException("The editor could not start. Check the setup log, then try again.");
        File.WriteAllText(saved, ready.Task.Result.ToString());
        return "http://127.0.0.1:" + ready.Task.Result + "/";
    }

    static void Uninstall()
    {
        if (MessageBox.Show("Remove Bubblewright and its Python tools? Projects, settings and downloaded models will stay in " + Data + ".", "Uninstall Bubblewright", MessageBoxButtons.YesNo) != DialogResult.Yes) return;
        if (!File.Exists(Path.Combine(Root, "Bubblewright.install"))) return;
        foreach (string dir in new[] { "env", "cache", "python", "Backend", "editor" })
        {
            string path = Path.Combine(Root, dir);
            if (Directory.Exists(path)) Directory.Delete(path, true);
        }
        foreach (string file in new[] { "requirements.lock", "LICENSE", "THIRD_PARTY_NOTICES.md", "port.txt", "uv.exe", "uv.whl" })
            File.Delete(Path.Combine(Root, file));
        File.Delete(Shortcut);
        Registry.CurrentUser.DeleteSubKeyTree(RegistryPath, false);
        File.Delete(Path.Combine(Root, "Bubblewright.install"));
        // Windows will not delete a running executable. Move it to the user's temp folder.
        File.Move(Exe, Path.Combine(Local, "Temp", "Bubblewright-" + Guid.NewGuid() + ".exe"));
        if (!Directory.EnumerateFileSystemEntries(Root).Any()) Directory.Delete(Root);
    }
}
