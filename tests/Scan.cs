using System;
using System.Threading;
class Scan
{
    static int Main()
    {
        try {
            using (var d = new Discovery()) {
                var done = new ManualResetEvent(false);
                d.Found = (id, name, strength) => Console.WriteLine(name + " " + strength + " dBm");
                d.Ended = reason => { Console.WriteLine(reason ?? "Scan completed."); done.Set(); };
                d.Start().GetAwaiter().GetResult();
                Console.WriteLine("Scanning for Sphero and Droid Depot devices for 12 seconds...");
                done.WaitOne(12000);
                d.Dispose();
                done.WaitOne(1500);
            }
            return 0;
        } catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
    }
}
