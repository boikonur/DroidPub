using System;
using System.Collections.Generic;
using System.Drawing;
using Windows.Devices.Bluetooth.Advertisement;
using Windows.Storage.Streams;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Security.Cryptography;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

sealed class Request
{
    public int n {get;set;}
    public string op {get;set;}
    public string id {get;set;}
    public byte[] packet {get;set;}
    public byte[][] fallback {get;set;}
    public bool clear {get;set;}
    public int duration {get;set;}
}

sealed class Release
{
    public string Original {get;set;}
    public string File {get;set;}
    public string SHA256 {get;set;}
    public int Bytes {get;set;}
}
sealed class Desktop : Form
{
    const string home = "https://droiddeck.local/index.html";
    readonly StartupChart chart = new StartupChart();
    readonly WebView2 web = new WebView2 { Dock=DockStyle.Fill };
    readonly JavaScriptSerializer json = new JavaScriptSerializer();
    readonly Dictionary<string,Link> links = new Dictionary<string,Link>();
    readonly Dictionary<string,string> discovered = new Dictionary<string,string>();
    readonly Timer watchdog = new Timer { Interval=125 };
    Discovery scanner;
    bool exiting, closed;
    CoreWebView2 core;
    readonly string folder = AppDomain.CurrentDomain.BaseDirectory;

    [STAThread] static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Desktop());
    }
    Desktop()
    {
        Text = "Droid Pub " + System.Windows.Forms.Application.ProductVersion;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = web.DefaultBackgroundColor = chart.BackColor;
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoScaleDimensions = new SizeF(96,96);
        MinimumSize = new Size(420,520);
        ClientSize = new Size(1250,805);
        Controls.Add(web);
        Controls.Add(chart);
        chart.BringToFront();
        web.Enabled=false;
        Shown += LoadView;
        Deactivate += (s,e) => Pause();
        FormClosing += Shutdown;
        watchdog.Tick += (s,e) => {
            foreach(var pair in links.ToArray()) if (pair.Value.Expired) {
                Post(new { kind="timeout",id=pair.Key });
                Backup(pair.Value);
            }
        };
        watchdog.Start();
    }
    async void LoadView(object sender, EventArgs args)
    {
        try {
            var area = Screen.FromControl(this).WorkingArea;
            float scale;
            using (var graphics = CreateGraphics()) scale=graphics.DpiX/96f;
            ClientSize=new Size((int)(1250*scale),(int)(805*scale));
            if (Width>area.Width || Height>area.Height) WindowState=FormWindowState.Maximized;
            else CenterToScreen();
            chart.Start();
#if UITEST
            CaptureChart("start");
#endif
            var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"DroidDeck","WebView");
#if UITEST
            profile = Path.Combine(folder,"test-profile");
#endif
            var env = await CoreWebView2Environment.CreateAsync(null,profile);
            await web.EnsureCoreWebView2Async(env);
            core = web.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.SetVirtualHostNameToFolderMapping("droiddeck.local", Path.Combine(folder,"app"),CoreWebView2HostResourceAccessKind.Deny);
            core.NavigationStarting += (s,e) => { if (e.Uri != home) e.Cancel=true; };
            core.NewWindowRequested += (s,e) => e.Handled=true;
            core.WebMessageReceived += Message;
            core.ProcessFailed += (s,e) => { Pause(); if(e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited) Reset(); };
#if UITEST
            var mock=Path.Combine(folder,"mock.js");
            if(File.Exists(mock)) await core.AddScriptToExecuteOnDocumentCreatedAsync(File.ReadAllText(mock));
#endif
            core.NavigationCompleted += Reveal;

            core.Navigate(home);
        } catch(Exception e) {
#if UITEST
            File.WriteAllText(Path.Combine(folder,"error.txt"),e.ToString());
#else
            MessageBox.Show("Droid Pub needs the Microsoft Edge WebView2 Runtime. Keep all app files together.\n\n"+e.Message,Text);
#endif
            Close();
        }
    }

    async void Reveal(object sender, CoreWebView2NavigationCompletedEventArgs args)
    {
        core.NavigationCompleted-=Reveal;
        if(exiting)return;
        if(!args.IsSuccess){
            MessageBox.Show(this,"Could not open Droid Pub. Keep the app folder beside the executable.",Text);
            Close();
            return;
        }
        // Keep the first frame legible on a warm start. Slow starts need no extra delay.
        int remaining=1350-(int)chart.Elapsed;
        if(remaining>0 && SystemInformation.IsMenuAnimationEnabled)await Task.Delay(remaining);
        if(exiting)return;
#if UITEST
        CaptureChart("ready");
#endif
        chart.Dispose();
        web.Enabled=true;
        web.Focus();
#if UITEST
        TestView(sender,args);
#endif
    }

    void Post(object message)
    {
        if (closed || core==null || web.IsDisposed) return;
        try { core.PostWebMessageAsJson(json.Serialize(message)); }
        catch (InvalidOperationException) {}
        catch (System.Runtime.InteropServices.COMException) {}
    }
    void UI(Action action)
    {
        if (closed || !IsHandleCreated) return;
        try { BeginInvoke(new Action(()=>{ if(!closed) action(); })); }
        catch(InvalidOperationException) {}
    }
    async Task Scan()
    {
        StopScan();
        discovered.Clear();
        var current = scanner = new Discovery();
        current.Found = (id,name,rssi) => UI(()=>{
            if (scanner != current) return;
            discovered[id]=name;
            Post(new {kind="found",id,name,rssi});
        });
        current.Personality = (id,data)=>UI(()=>{
            if(scanner==current) Post(new {kind="personality",id,data});
        });
        current.Ended = reason=>UI(()=>{
            if (scanner!=current) return;
            StopScan();
            Post(new {kind="scanEnd",reason});
        });
        try {
            var start=current.Start();
            if(await Task.WhenAny(start,Task.Delay(4000))!=start)
                throw new Exception("Bluetooth scan timed out. Check Windows Bluetooth and try again.");
            await start;
        }
        catch { if(scanner==current) StopScan(); throw; }
        ExpireScan(current);
    }
    async void ExpireScan(Discovery current)
    {
        await Task.Delay(12000);
        if(scanner==current) {
            StopScan();
            Post(new {kind="scanEnd"});
        }
    }
    void StopScan()
    {
        var old=scanner;
        scanner=null;
        if(old!=null) old.Dispose();
    }
    bool Active(string id,Link link)
    {
        Link test;
        return links.TryGetValue(id,out test) && test==link;
    }
    readonly HashSet<string> modeReads = new HashSet<string>();
    async Task<byte[]> InspectMode(string id)
    {
        string name;
        if(!discovered.TryGetValue(id,out name) ||
            !(name.StartsWith("D2-") || name.StartsWith("Q5-") || name.StartsWith("GB-")))
            throw new Exception("Select a scanned R2 or BB-9E.");
        if(links.ContainsKey(id) || !modeReads.Add(id)) throw new Exception("Connection busy.");
        try { return await Link.InspectMode(id); }
        finally { modeReads.Remove(id); }
    }
    async Task Connect(string id)
    {
        if(!discovered.ContainsKey(id)) throw new Exception("Scan for the droid first.");
        if(links.ContainsKey(id) || modeReads.Contains(id)) throw new Exception("Already connected or connecting.");
        var link = links[id] = new Link();
        link.Incoming = data=>UI(()=>{
            if(Active(id,link)) Post(new {kind="rx",id,data});
        });
        link.Lost = reason=>UI(()=>{
            if(!Active(id,link)) return;
            links.Remove(id);
            link.Dispose();
            Post(new {kind="lost",id,reason});
        });
        try {
            var op=link.Open(id,discovered[id].StartsWith("BB-",StringComparison.OrdinalIgnoreCase),discovered[id].StartsWith("DD-"));
            if(await Task.WhenAny(op,Task.Delay(20000))!=op)
                throw new Exception("Connection timed out. Move closer and scan again.");
            await op;
            if(!Active(id,link)) throw new Exception("Connection closed.");
        } catch {
            if(Active(id,link)) links.Remove(id);
            link.Dispose();
            throw;
        }
    }
    async Task Disconnect(string id)
    {
        Link link;
        if(!links.TryGetValue(id,out link)) return;
        links.Remove(id);
        try { await Task.WhenAny(link.Brake(),Task.Delay(550)); }
        finally { link.Dispose(); }
    }

    // The WebView can select a file name only. The URL and digest are compiled in.
    static async Task<string> SaveFirmware(string name)
    {
        Release item;
        using(var reader=new StreamReader(typeof(Desktop).Assembly.GetManifestResourceStream("Releases"))) {
            string js=reader.ReadToEnd();
            item=new JavaScriptSerializer().Deserialize<Release[]>(js.Substring(js.IndexOf('['))).Single(r=>r.File==name);
        }
        string dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"DroidDeck","Firmware");
        Directory.CreateDirectory(dir);
        var path=Path.Combine(dir,item.File);
        using(var sha=SHA256.Create()) {
            Func<byte[],bool> valid=b=>b.Length==item.Bytes && BitConverter.ToString(sha.ComputeHash(b)).Replace("-","")==item.SHA256;
            if(File.Exists(path)) {
                var cached=new FileInfo(path).Length==item.Bytes ? File.ReadAllBytes(path) : new byte[0];
                if(valid(cached)) return Convert.ToBase64String(cached);
                throw new IOException("Cached file differs from the archive. Move it out of the Firmware folder first.");
            }
            using(var client=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false})) {
                client.Timeout=TimeSpan.FromSeconds(22);
                client.MaxResponseContentBufferSize=item.Bytes;
                var bytes=await client.GetByteArrayAsync(item.Original);
                if(!valid(bytes)) throw new IOException("Firmware checksum mismatch. Nothing saved.");
                var temp=path+"."+Guid.NewGuid()+".tmp";
                try { File.WriteAllBytes(temp,bytes); File.Move(temp,path); }
                finally { if(File.Exists(temp))File.Delete(temp); }
                return Convert.ToBase64String(bytes);
            }
        }
    }
    // One finite advertisement at a time. Only accept the supported Depot formats.
    BluetoothLEAdvertisementPublisher publisher;
    System.Threading.Timer expiry;
    void StopBeacon()
    {
        var old=publisher;
        publisher=null;
        if(expiry!=null) { expiry.Dispose(); expiry=null; }
        if(old!=null) BleErrors.Guard(()=>old.Stop());
    }
    void StartBeacon(Request req)
    {
        var b=req.packet;
        if (b==null || b.Length!=6 || b[1]!=4 ||
            !(b[0]==10 && b[2]>=1 && b[2]<=7 && b[2]!=4 && b[3]==12 && b[4]==166 && b[5]==1 ||
              b[0]==3 && b[2]==68 && b[3]==129 && (b[4]==130 || b[4]==138 || b[4]==146) && b[5]>=1 && b[5]<=16))
            throw new Exception("Invalid Depot beacon.");
        if(!ContainsFocus && Form.ActiveForm!=this) throw new Exception("Focus Droid Pub before broadcasting.");
        StopBeacon();
        var p=new BluetoothLEAdvertisementPublisher();
        using(var writer=new DataWriter()){
            writer.WriteBytes(b);
            p.Advertisement.ManufacturerData.Add(new BluetoothLEManufacturerData(0x0183,writer.DetachBuffer()));
        }
        p.StatusChanged += (sender,args)=>UI(()=>{
            if(publisher!=p)return;
            var state=args.Status;
            if(state==BluetoothLEAdvertisementPublisherStatus.Aborted || state==BluetoothLEAdvertisementPublisherStatus.Stopped)
                StopBeacon();
            Post(new {kind="beacon",id=req.id,status=state.ToString(),reason=args.Error.ToString()});
        });
        publisher=p;
        try {
            p.Start();
            expiry=new System.Threading.Timer(_=>UI(()=>{
                if(publisher!=p)return;
                StopBeacon();
                Post(new {kind="beacon",id=req.id,status="Expired"});
            }),null,130000,System.Threading.Timeout.Infinite);
        } catch {StopBeacon();throw;}
    }
    async void Message(object sender, CoreWebView2WebMessageReceivedEventArgs evt)
    {
        if(evt.Source!=home || exiting) return;
        Request req=null;
        try {
            req=json.Deserialize<Request>(evt.WebMessageAsJson);
            switch(req.op) {
                case "inventory":
                    Link selected;
                    if(!links.TryGetValue(req.id,out selected) || !selected.Depot || !selected.Ready)
                        throw new Exception("Connect a Depot droid first.");
                    var inventory=await selected.Inventory();
                    Post(new {n=req.n,inventory=inventory});
                    return;
                case "inspectMode":
                    var state=await InspectMode(req.id);
                    Post(new {n=req.n,modeBytes=state});
                    return;
                case "firmwareFile":
                    var archive=await Task.Run(()=>SaveFirmware(req.id));
                    Post(new {n=req.n,archive=archive});
                    return;
                case "beacon": StartBeacon(req); break;
                case "endBeacon": StopBeacon(); break;
                case "scan": await Scan(); break;
                case "endScan": StopScan(); break;
                case "connect": await Connect(req.id); break;
                case "close": await Disconnect(req.id); break;
                case "write":
                    Link link;
                    if (!links.TryGetValue(req.id,out link)) throw new Exception("Connection closed.");
                    if (req.packet==null || req.packet.Length>64 || (link.Depot
                        ? (req.packet.Length<3 || req.packet[0]!=31+req.packet.Length)
                        : (req.packet.Length<7 || (req.packet[0]!=141 && req.packet[0]!=255))))
                        throw new Exception("Invalid command.");
                    if (req.fallback!=null && !ContainsFocus && Form.ActiveForm!=this) throw new Exception("Focus the remote before moving.");
                    await link.Send(req.packet,req.fallback,req.clear,req.duration);
                    break;
                default: throw new Exception("Unknown operation."); 
            }
            Post(new {n=req.n});
        } catch(Exception ex) {
            if(req!=null) Post(new {n=req.n,error=ex.Message});
        }
    }
    async void Backup(Link link) { await link.Brake(); }
    void Pause()
    {
        StopBeacon();
        Post(new {kind="blur"});
        foreach(var link in links.Values.ToArray()) Backup(link);
    }
    void Reset()
    {
        StopBeacon();
        StopScan();
        foreach(var link in links.Values) link.Dispose();
        links.Clear();
    }
    async void Shutdown(object sender,FormClosingEventArgs e)
    {
        if(closed) return;
        e.Cancel=true;
        if(exiting) return;
        exiting=true;
        StopBeacon();
        watchdog.Stop();
        await Task.Yield();
        await Task.WhenAny(Task.WhenAll(links.Values.Select(l=>l.Brake())),Task.Delay(700));
        Reset();
        closed=true;
        Close();
    }
#if UITEST
    void CaptureChart(string name)
    {
        using(var image=new Bitmap(chart.Width,chart.Height)){
            chart.DrawToBitmap(image,chart.ClientRectangle);
            image.Save(Path.Combine(folder,name+".png"),System.Drawing.Imaging.ImageFormat.Png);
        }
    }
    async void TestView(object sender, CoreWebView2NavigationCompletedEventArgs args)
    {
        try {
            await Task.Delay(500);
            foreach(string line in File.ReadAllLines(Path.Combine(folder,"steps.txt"))) {
                int space=line.IndexOf(' ');
                if(space<1) continue;
                string name=line.Substring(0,space);
                var script=line.Substring(space+1);
                if (name=="resize") {
                    WindowState=FormWindowState.Normal;
                    var size=script.Split('x');
                    ClientSize=new Size(Int32.Parse(size[0]),Int32.Parse(size[1]));
                } else if(name=="wait") {
                    await Task.Delay(Int32.Parse(script));
                } else {
                    string value=await core.ExecuteScriptAsync(script);
                    File.AppendAllText(Path.Combine(folder,"results.txt"),name+" "+value+"\n");
                    await Task.Delay(380);
                    using(var file=File.Create(Path.Combine(folder,name+".png")))
                        await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);
                }
            }
        } catch(Exception e) { File.WriteAllText(Path.Combine(folder,"error.txt"),e.ToString()); }
        Close();
    }
#endif
}
