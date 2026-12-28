using System;
using System.Collections.Generic;
using System.Linq;
using Windows.Foundation;
using Windows.Storage.Streams;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Windows.Devices.Bluetooth;
using Windows.Devices.Bluetooth.Advertisement;
using Windows.Devices.Bluetooth.GenericAttributeProfile;

static class BleErrors
{
    public static void Guard(Action work)
    {
        try { work(); }
        catch(Exception ex) { System.Diagnostics.Trace.WriteLine(ex); }
    }
}

// Use the split WinMetadata included in Windows, without needing a Windows SDK.
static class WinRT
{
    public static System.Runtime.CompilerServices.TaskAwaiter<T> GetAwaiter<T>(this IAsyncOperation<T> operation)
    {
        var source = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        operation.Completed = (op, status) => {
            try { source.TrySetResult(op.GetResults()); }
            catch (Exception e) { source.TrySetException(e); }
        };
        return source.Task.GetAwaiter();
    }
}

// Only advertise results for the supported products. An active scan also
// receives local names that appear in scan responses instead of the first ad.
sealed class Discovery : IDisposable
{
    BluetoothLEAdvertisementWatcher watcher;
    public Action<string, string, int> Found;
    public Action<string,byte[]> Personality;
    public Action<string> Ended;
    async Task Begin()
    {
        var adapter = await BluetoothAdapter.GetDefaultAsync();
        if (adapter == null || !adapter.IsLowEnergySupported || !adapter.IsCentralRoleSupported)
            throw new Exception("Windows cannot find a Bluetooth LE adapter. Check your radio and drivers.");
        if(disposed) return;
        watcher = new BluetoothLEAdvertisementWatcher();
        watcher.ScanningMode = BluetoothLEScanningMode.Active;
        watcher.Received += (w, e) => BleErrors.Guard(()=> {
            if(disposed) return;
            var name = e.Advertisement.LocalName ?? "";
            // Some Depot firmware advertises only Disney manufacturer data.
            // Always confirm the vendor-specific GATT service before writing.
            var disney=e.Advertisement.ManufacturerData.FirstOrDefault(m=>m.CompanyId==0x0183 && m.Data.Length==6);
            byte[] data=null;
            if(disney!=null) {
                data=new byte[6];
                using(var reader=DataReader.FromBuffer(disney.Data)) reader.ReadBytes(data);
                if(data[0]!=3 || data[1]!=4) return; // Exclude park locations.
            }
            if (name.Equals("DROID",StringComparison.OrdinalIgnoreCase) ||
                e.Advertisement.ServiceUuids.Contains(new Guid("09b600a0-3e42-41fc-b474-e9c0c8f0c801")) ||
                (data!=null && String.IsNullOrEmpty(name))) {
                Found(e.BluetoothAddress.ToString("X12"),"DD-"+(e.BluetoothAddress & 65535).ToString("X4"),e.RawSignalStrengthInDBm);
                if(data!=null && Personality!=null) Personality(e.BluetoothAddress.ToString("X12"),data);
                return;
            }
            if (Regex.IsMatch(name, @"^(D2|Q5|BB|GB)-[a-zA-Z0-9_-]{1,24}$", RegexOptions.IgnoreCase))
                Found(e.BluetoothAddress.ToString("X12"), name, e.RawSignalStrengthInDBm);
        });
        watcher.Stopped += (w, e) => BleErrors.Guard(()=> {
            Ended(e.Error == BluetoothError.Success ? null : "Bluetooth scan stopped (" + e.Error + "). Check Windows Bluetooth settings.");
        });
        if (!disposed) watcher.Start();
    }
    Task startup=Task.CompletedTask;
    public Task Start()
    {
        return startup=Task.Run(()=>Begin());
    }
    volatile bool disposed;
    public void Dispose()
    {
        if(disposed) return;
        disposed = true;
        startup.ContinueWith(t=>BleErrors.Guard(()=>{
            if(t.IsFaulted) System.Diagnostics.Trace.WriteLine(t.Exception);
            if(watcher!=null) watcher.Stop();
        }),TaskScheduler.Default);
    }
}

sealed class Link : IDisposable
{
    static Guid UUID(string prefix) {
        if(prefix.StartsWith("09b6")) return Guid.Parse(prefix+"-3e42-41fc-b474-e9c0c8f0c801");
        return Guid.Parse(prefix.Length==4 ? "22bb746f-"+prefix+"-7554-2d6f-726568705327" : prefix + "-574f-4f20-5370-6865726f2121");
    }
    BluetoothLEDevice device;
    readonly List<GattDeviceService> services = new List<GattDeviceService>();
    GattCharacteristic api, notifications;
    volatile bool connected, disposed;
    readonly SemaphoreSlim gate = new SemaphoreSlim(1, 1);
    public Action<byte[]> Incoming;
    public Action<string> Lost;
    public bool Ready { get { return connected && !disposed; } }

    static void Check(GattCommunicationStatus status, string action)
    {
        if (status != GattCommunicationStatus.Success)
            throw new Exception(action + " failed (" + status + "). Wake the droid and close other Bluetooth apps.");
    }
    void CheckOpen() { if (disposed) throw new Exception("Connection closed."); }

    async Task<GattCharacteristic> Characteristic(string svc, string id)
    {
        var service=services.FirstOrDefault(s=>s.Uuid==UUID(svc));
        if(service==null) {
            var result = await device.GetGattServicesForUuidAsync(UUID(svc), BluetoothCacheMode.Uncached);
            if (disposed) { foreach (var s in result.Services) s.Dispose(); CheckOpen(); }
            Check(result.Status, "Service discovery");
            services.AddRange(result.Services);
            service = result.Services.FirstOrDefault();
        }
        if (service == null) throw new Exception("Sphero service " + svc + " is missing.");
        var chars = await service.GetCharacteristicsForUuidAsync(UUID(id), BluetoothCacheMode.Uncached);
        CheckOpen();
        Check(chars.Status, "Characteristic discovery");
        var c = chars.Characteristics.FirstOrDefault();
        if (c == null) throw new Exception("Sphero characteristic " + id + " is missing.");
        return c;
    }

    public async Task<string> Inventory()
    {
        CheckOpen();
        var result=await device.GetGattServicesAsync(BluetoothCacheMode.Cached);
        Check(result.Status,"Service discovery");
        var lines=new StringBuilder();
        try {
            foreach(var service in result.Services) {
                CheckOpen();
                lines.AppendLine(service.Uuid.ToString());
                try {
                    var chars=await service.GetCharacteristicsAsync(BluetoothCacheMode.Cached);
                    if(chars.Status!=GattCommunicationStatus.Success)
                        lines.AppendLine("  "+chars.Status);
                    foreach(var c in chars.Characteristics)
                        lines.AppendLine("  "+c.Uuid+"  "+c.CharacteristicProperties);
                } catch(UnauthorizedAccessException) { lines.AppendLine("  Access denied"); }
            }
        } finally {
            foreach(var service in result.Services)
                if(!services.Any(s=>Object.ReferenceEquals(s,service))) BleErrors.Guard(service.Dispose);
        }
        return lines.ToString();
    }

    public bool Depot {get; private set;}
    Task opening=Task.CompletedTask;
    // A separate diagnostic connection. Never initialize the command channel,
    // subscribe to notifications, wake the robot or request a mode change.
    public static async Task<byte[]> InspectMode(string address)
    {
        using(var probe=new Link()) {
            var read=Task.Run(()=>probe.ReadMode(address));
            probe.opening=read;
            if(await Task.WhenAny(read,Task.Delay(12000))!=read)
                throw new TimeoutException("Application mode read timed out.");
            return await read;
        }
    }
    async Task<byte[]> ReadMode(string address)
    {
        var found=await BluetoothLEDevice.FromBluetoothAddressAsync(Convert.ToUInt64(address,16));
        if(found==null) throw new Exception("Droid unavailable.");
        device=found;
        CheckOpen();
        var c=await Characteristic("00020001","00020004");
        if(!c.CharacteristicProperties.HasFlag(GattCharacteristicProperties.Read))
            throw new Exception("Application mode is not readable.");
        var result=await c.ReadValueAsync(BluetoothCacheMode.Uncached);
        CheckOpen();
        Check(result.Status,"Application mode read");
        if(result.Value==null || result.Value.Length>32) throw new Exception("Unrecognized application status.");
        var data=new byte[result.Value.Length];
        using(var reader=DataReader.FromBuffer(result.Value)) reader.ReadBytes(data);
        return data;
    }

    public Task Open(string address, bool legacy=false, bool depot=false)
    {
        return opening=Task.Run(()=>OpenWorker(address,legacy,depot));
    }
    async Task OpenWorker(string address, bool legacy, bool depot)
    {
        CheckOpen();
        var found = await BluetoothLEDevice.FromBluetoothAddressAsync(Convert.ToUInt64(address, 16));
        if (found == null) throw new Exception("Device unavailable. Wake the droid and scan again.");
        if (disposed) { found.Dispose(); CheckOpen(); }
        device = found;
        device.ConnectionStatusChanged += StatusChanged;
        Depot=depot;
        if(depot) {
            api=await Characteristic("09b600a0","09b600b1");
            notifications=await Characteristic("09b600a0","09b600b0");
        } else if (legacy) {
            await Write(await Characteristic("2bb0","2bbd"), Encoding.ASCII.GetBytes("011i3"));
            await Write(await Characteristic("2bb0","2bb2"), new byte[]{7});
            await Write(await Characteristic("2bb0","2bbf"), new byte[]{1});
            api=await Characteristic("2ba0","2ba1");
            notifications=await Characteristic("2ba0","2ba6");
        } else {
            var init = await Characteristic("00020001", "00020005");
            await Write(init, Encoding.ASCII.GetBytes("usetheforce...band"));
            CheckOpen();
            api = notifications = await Characteristic("00010001", "00010002");
        }
        CheckOpen();
        notifications.ValueChanged += Received;
        var mode = notifications.CharacteristicProperties.HasFlag(GattCharacteristicProperties.Notify)
            ? GattClientCharacteristicConfigurationDescriptorValue.Notify
            : GattClientCharacteristicConfigurationDescriptorValue.Indicate;
        Check(await notifications.WriteClientCharacteristicConfigurationDescriptorAsync(mode), "Subscribing to the droid");
        CheckOpen();
        connected = true;
        if (device.ConnectionStatus != BluetoothConnectionStatus.Connected)
            throw new Exception("The droid went out of range during setup.");
    }
    void StatusChanged(BluetoothLEDevice sender, object evt)
    {
        if(!Ready) return;
        try { if(sender.ConnectionStatus == BluetoothConnectionStatus.Connected) return; }
        catch(Exception) { if(disposed) return; }
        if(Ready) Lost("Bluetooth connection lost.");
    }
    void Received(GattCharacteristic sender, GattValueChangedEventArgs evt)
    {
        if (disposed) return;
        BleErrors.Guard(()=>{ using (var reader = DataReader.FromBuffer(evt.CharacteristicValue)) {
            var data = new byte[reader.UnconsumedBufferLength];
            reader.ReadBytes(data);
            if(!disposed) Incoming(data);
        }});
    }
    static async Task Write(GattCharacteristic c, byte[] bytes)
    {
        var options = c.CharacteristicProperties.HasFlag(GattCharacteristicProperties.Write)
            ? GattWriteOption.WriteWithResponse : GattWriteOption.WriteWithoutResponse;
        using (var writer = new DataWriter()) {
            writer.WriteBytes(bytes);
            Check(await c.WriteValueAsync(writer.DetachBuffer(), options), "Bluetooth write");
        }
    }

    // The JS driver supplies a fresh brake frame for the current heading.
    // Keep an independent deadline so a stalled renderer cannot keep driving.
    byte[][] brakes;
    long motionUntil;
    public async Task Send(byte[] packet, byte[][] fallback, bool clear, int duration=850)
    {
        if (!Ready) throw new Exception("Droid disconnected.");
        await gate.WaitAsync();
        try {
            CheckOpen();
            if (fallback != null) {
                brakes = fallback;
                motionUntil = DateTime.UtcNow.Ticks + TimeSpan.TicksPerMillisecond * Math.Min(20000, Math.Max(850,duration));
            }
            for (int i = 0; i < packet.Length; i += 20) {
                CheckOpen();
                var part=packet.Skip(i).Take(20).ToArray();
                await Task.Run(()=>{ CheckOpen(); return Write(api,part); });
            }
            if (clear) brakes = null;
        } finally { gate.Release(); }
    }
    public bool Expired { get { return brakes != null && DateTime.UtcNow.Ticks > motionUntil; } }
    Task braking=Task.CompletedTask;
    public Task Brake()
    {
        var packets = brakes;
        brakes = null;
        if (packets == null || !Ready) return braking;
        return braking=WriteBrakes(packets);
    }
    async Task WriteBrakes(byte[][] packets)
    {
        foreach (var packet in packets) {
            try { await Send(packet, null, false); } catch { break; }
        }
    }
    public void Dispose()
    {
        if (disposed) return;
        disposed = true;
        // Never block the window on a Bluetooth service RPC. Wait for discovery
        // to finish populating the service list, even after a connection timeout.
        opening.ContinueWith(t=>{
            if(t.IsFaulted) System.Diagnostics.Trace.WriteLine(t.Exception);
            if (notifications != null) BleErrors.Guard(()=>notifications.ValueChanged -= Received);
            if (device != null) BleErrors.Guard(()=>device.ConnectionStatusChanged -= StatusChanged);
            foreach (var s in services) BleErrors.Guard(s.Dispose);
            if (device != null) BleErrors.Guard(device.Dispose);
        },TaskScheduler.Default);
    }
}
