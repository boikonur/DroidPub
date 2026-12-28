using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.Windows.Forms;

// Native so the chart is visible even before the WebView runtime starts.
sealed class StartupChart : Control
{
    const float MotionSpeed = .5f;
    const int OuterTick = 210;
    readonly Timer timer = new Timer { Interval=15 };
    readonly System.Diagnostics.Stopwatch clock = new System.Diagnostics.Stopwatch();
    readonly PrivateFontCollection fonts = new PrivateFontCollection();
    readonly bool animate = SystemInformation.IsMenuAnimationEnabled && !SystemInformation.HighContrast;
    readonly Font script;
    IntPtr memory;
    Bitmap sky;
    Rectangle chartBounds;
    double lastFrame, motionTime;
    readonly Bitmap logo;
    public long Elapsed { get { return clock.ElapsedMilliseconds; } }

    public StartupChart()
    {
        using(var file=typeof(StartupChart).Assembly.GetManifestResourceStream("DroidLogo"))
        using(var image=Image.FromStream(file))logo=new Bitmap(image);
        Dock=DockStyle.Fill;
        DoubleBuffered=true;
        SetStyle(ControlStyles.Opaque,true);
        ResizeRedraw=true;
        BackColor=Color.FromArgb(4,10,23);
        AccessibleName="Loading Droid Pub";
        using(var reader=new StreamReader(typeof(StartupChart).Assembly.GetManifestResourceStream("Aurebesh"))) {
            var bytes=Convert.FromBase64String(reader.ReadToEnd());
            memory=System.Runtime.InteropServices.Marshal.AllocHGlobal(bytes.Length);
            System.Runtime.InteropServices.Marshal.Copy(bytes,0,memory,bytes.Length);
            fonts.AddMemoryFont(memory,bytes.Length);
        }
        var families=fonts.Families;
        script=new Font(families[0],21,FontStyle.Regular,GraphicsUnit.Pixel);
        foreach(var family in families)family.Dispose();
        timer.Tick+=(s,e)=>Invalidate(chartBounds);
    }
    public void Start()
    {
        clock.Start();
        if(animate)timer.Start();
        Refresh();
    }
    protected override void Dispose(bool disposing)
    {
        if(disposing){
            timer.Dispose();
            logo.Dispose();
            if(sky!=null)sky.Dispose();
            script.Dispose();
            fonts.Dispose();
            if(memory!=IntPtr.Zero)System.Runtime.InteropServices.Marshal.FreeHGlobal(memory);
            memory=IntPtr.Zero;
        }
        base.Dispose(disposing);
    }
    float MotionSeconds()
    {
        if(!animate)return 0;
        // Avoid jumping ahead after WebView startup stalls the UI thread.
        double now=clock.Elapsed.TotalSeconds;
        motionTime+=Math.Min(now-lastFrame,1.0/30)*MotionSpeed;
        lastFrame=now;
        return (float)motionTime;
    }
    float ChartScale { get { return Math.Min(Width/490f,Height/736f); } }
    void PositionChart(Graphics g)
    {
        g.TranslateTransform(Width/2f,Height*.43f);
        g.ScaleTransform(ChartScale,ChartScale);
        g.SmoothingMode=SmoothingMode.AntiAlias;
    }
    void Background()
    {
        if(sky!=null)sky.Dispose();
        sky=new Bitmap(Width,Height,System.Drawing.Imaging.PixelFormat.Format32bppPArgb);
        using(var g=Graphics.FromImage(sky))
        using(var path=new GraphicsPath()){
            g.Clear(BackColor);
            float r=Math.Min(Width,Height)*.69f;
            path.AddEllipse(Width/2f-r,Height*.43f-r,2*r,2*r);
            using(var glow=new PathGradientBrush(path)){
                glow.CenterColor=Color.FromArgb(13,49,97);
                glow.SurroundColors=new[]{BackColor};
                g.FillPath(glow,path);
            }
            var random=new Random(71);
            using(var star=new SolidBrush(Color.White)){
                for(int i=0;i<Width*Height/1450;i++){
                    star.Color=Color.FromArgb(random.Next(18,115),168,211,255);
                    int size=i%17==0?2:1;
                    g.FillRectangle(star,random.Next(Width),random.Next(Height),size,size);
                }
            }
            // Only the chart moves. Keep the title and logo in the cached background.
            PositionChart(g);
            using(var center=new StringFormat { Alignment=StringAlignment.Center })
            using(var title=new Font("Segoe UI",22,FontStyle.Bold,GraphicsUnit.Pixel))
            using(var blue=new SolidBrush(Color.FromArgb(130,204,255))){
                g.TextRenderingHint=TextRenderingHint.AntiAliasGridFit;
                g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                g.DrawImage(logo,-129,225,68,68);
                g.DrawString("D R O I D   P U B",title,Brushes.White,30,233,center);
                g.DrawString("DROID PUB",script,blue,30,269,center);
            }
        }
        float radius=OuterTick*ChartScale+2;
        chartBounds=Rectangle.Ceiling(new RectangleF(Width/2f-radius,Height*.43f-radius,2*radius,2*radius));
    }
    static void Ring(Graphics g,Pen p,float r,float a=0,float arc=360)
    {
        g.DrawArc(p,-r,-r,2*r,2*r,a,arc);
    }
    static void Orbit(Graphics g,Pen p,float r,float angle,float moon,float sweep)
    {
        var state=g.Save();
        g.RotateTransform(angle);
        Ring(g,p,r,5,sweep);
        Ring(g,p,r,sweep+16,336-sweep);
        g.DrawLine(p,0,0,r,0);
        g.TranslateTransform(r,0);
        Ring(g,p,moon);
        Ring(g,p,moon*.73f,28,149);
        using(var brush=p.Brush)g.FillEllipse(brush,-3,-3,6,6);
        g.Restore(state);
    }
    static void Chart(Graphics g,Pen p,float t)
    {
        Orbit(g,p,159,-16+t*39,24,128);
        Orbit(g,p,125,196-t*55,30,218);
        Orbit(g,p,91,137+t*73,19,84);
        Orbit(g,p,59,336-t*91,11,245);
        Ring(g,p,35);
        Ring(g,p,184,22+t*34,116);
        Ring(g,p,184,148+t*34,215);
        Ring(g,p,190);
        using(var brush=p.Brush)g.FillEllipse(brush,-4,-4,8,8);
    }
    protected override void OnPaint(PaintEventArgs e)
    {
        if(Width<1||Height<1)return;
        if(sky==null||sky.Size!=ClientSize)Background();
        var g=e.Graphics;
        g.DrawImage(sky,e.ClipRectangle,e.ClipRectangle,GraphicsUnit.Pixel);
        float t=MotionSeconds();
        PositionChart(g);
        using(var grid=new Pen(Color.FromArgb(96,90,173,244),.8f)){
            var state=g.Save();
            g.RotateTransform(-t*15);
            for(int i=0;i<144;i++){
                g.DrawLine(grid,195,0,i%12==0?OuterTick:i%3==0?203:198,0);
                g.RotateTransform(2.5f);
            }
            for(int i=0;i<6;i++){g.DrawLine(grid,0,0,190,0);g.RotateTransform(60);}
            Ring(g,grid,151);
            Ring(g,grid,117);
            Ring(g,grid,43);
            g.Restore(state);
        }
        using(var halo=new Pen(Color.FromArgb(21,12,104,255),13))
        using(var glow=new Pen(Color.FromArgb(54,25,141,255),5))
        using(var light=new Pen(Color.FromArgb(183,232,255),1.45f)){
            Chart(g,halo,t);
            Chart(g,glow,t);
            Chart(g,light,t);
        }
    }
}
