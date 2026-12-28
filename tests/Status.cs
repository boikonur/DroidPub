using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using System.Windows.Forms;
class Status
{
    static int result;
    [STAThread] static int Main()
    {
        Application.EnableVisualStyles();
        var context = new ApplicationContext();
        var tick = new Timer { Interval=10 };
        tick.Tick += async (s,e) => {
            tick.Stop();
            try { await Check(); }
            catch(Exception ex) { Console.WriteLine(ex); result = 1; }
            finally { context.ExitThread(); }
        };
        tick.Start();
        Application.Run(context);
        return result;
    }
    static async Task Check()
    {
        var devices = new Dictionary<string,string>();
        using(var scan = new Discovery()) {
            scan.Found = (id,name,strength) => {
                if (name=="Q5-E707" || name.StartsWith("D2-")) lock(devices) devices[id]=name;
            };
            scan.Ended = reason=>Console.WriteLine(reason);
            await scan.Start();
            await Task.Delay(7500);
        }
        KeyValuePair<string,string>[] list;
        lock(devices) list = new List<KeyValuePair<string,string>>(devices).ToArray();
        Console.WriteLine(list.Length + " supported device(s)");
        foreach(var pair in list) {
            Console.WriteLine(pair.Value);
            using(var link = new Link()) {
                link.Incoming = data => Console.WriteLine("RX " + BitConverter.ToString(data));
                link.Lost = reason => Console.WriteLine(reason);
                var open = link.Open(pair.Key);
                if (await Task.WhenAny(open, Task.Delay(20000))!=open) throw new Exception("Connection timed out.");
                await open;
                Console.WriteLine("GATT connected");
                foreach(var op in new byte[][] {
                    new byte[]{19,13}, new byte[]{19,4}, new byte[]{19,3}, new byte[]{26,9},
                    new byte[]{23,37}, new byte[]{23,20}
                }) {
                    byte seq=(byte)(op[0]+op[1]);
                    byte[] packet = {0x8d,10,op[0],op[1],seq,(byte)(255-10-op[0]-op[1]-seq),0xd8};
                    Console.WriteLine("TX " + BitConverter.ToString(packet));
                    await link.Send(packet,null,false);
                    await Task.Delay(420);
                }
                await Task.Delay(600);
            }
        }
    }
}
