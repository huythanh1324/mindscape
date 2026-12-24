// Redraws an image as shapes of color, as a backdrop may hold no picture. Small
// cells, blurred together, give its smooth colors; over them go the patches where
// those are furthest from the image, for as long as there is room.
//
// Compiled by the PowerShell that comes with Windows, so it keeps to C# 5. It
// runs outside the mod, whose own code would take many times as long and hold
// up everything it draws meanwhile.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;

public static class Redraw
{
    /// <summary>The image as JSON: whole, and small for the panel's list.</summary>
    public static string Run(Image image)
    {
        double scale = Math.Min(1, 960.0 / Math.Max(image.Width, image.Height));
        int w = Math.Max(1, (int)Math.Round(image.Width * scale)), h = Math.Max(1, (int)Math.Round(image.Height * scale));
        Tracer large = new Tracer(Pixels(image, w, h), w, h, 26);
        string parts = new Parts(large.Lab, large.Soft, w, h).Find();
        // As much as the app draws; picture.ts leaves out the last of it where stars or rain need the room.
        string full = new Painter(Pixels(image, w * 2, h * 2), w * 2, h * 2).Paint(124000);
        double less = Math.Min(1, 360.0 / Math.Max(w, h));
        int tw = Math.Max(1, (int)Math.Round(w * less)), th = Math.Max(1, (int)Math.Round(h * less));
        string thumb = new Tracer(Pixels(image, tw, th), tw, th, 16).Trace(14000,
            new double[] { 6, 0.8, 10, 1, 16, 1.2, 28, 1.6, 60, 2.4, 160, 4, 600, 8, 4000, 16 });
        return "{\"full\":" + full + ",\"thumb\":" + thumb + parts + ",\"look\":\"" + Look(image) + "\"}";
    }

    /// <summary>The image itself, small, as a JPEG in base64: Claude looks at it when it helps to choose.</summary>
    static string Look(Image image)
    {
        double scale = Math.Min(1, 640.0 / Math.Max(image.Width, image.Height));
        int w = Math.Max(1, (int)Math.Round(image.Width * scale)), h = Math.Max(1, (int)Math.Round(image.Height * scale));
        using (Bitmap small = new Bitmap(w, h, PixelFormat.Format24bppRgb))
        using (Graphics canvas = Graphics.FromImage(small))
        using (MemoryStream file = new MemoryStream())
        {
            canvas.Clear(Color.White);
            canvas.InterpolationMode = InterpolationMode.HighQualityBicubic;
            canvas.DrawImage(image, 0, 0, w, h);
            small.Save(file, ImageFormat.Jpeg);
            return Convert.ToBase64String(file.ToArray());
        }
    }

    /// <summary>Red, green and blue, a byte each, row by row, over white where the image is clear.</summary>
    static byte[] Pixels(Image image, int w, int h)
    {
        using (Bitmap small = new Bitmap(w, h, PixelFormat.Format24bppRgb))
        {
            using (Graphics canvas = Graphics.FromImage(small))
            using (ImageAttributes edges = new ImageAttributes())
            {
                canvas.Clear(Color.White);
                canvas.InterpolationMode = InterpolationMode.HighQualityBicubic;
                canvas.PixelOffsetMode = PixelOffsetMode.HighQuality;
                edges.SetWrapMode(WrapMode.TileFlipXY);
                canvas.DrawImage(image, new Rectangle(0, 0, w, h), 0, 0, image.Width, image.Height, GraphicsUnit.Pixel, edges);
            }
            BitmapData data = small.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
            byte[] rows = new byte[data.Stride * h];
            Marshal.Copy(data.Scan0, rows, 0, rows.Length);
            small.UnlockBits(data);
            byte[] rgb = new byte[w * h * 3];
            for (int y = 0; y < h; y++)
                for (int x = 0; x < w; x++)
                    for (int c = 0; c < 3; c++) rgb[(y * w + x) * 3 + c] = rows[y * data.Stride + x * 3 + 2 - c];
            return rgb;
        }
    }

    sealed class Tracer
    {
        readonly int w, h, colors;
        readonly float[] soft, lab, centers;
        readonly byte[] labels;

        public Tracer(byte[] rgb, int width, int height, int count)
        {
            w = width;
            h = height;
            colors = count;
            soft = Smooth(rgb, w, h, Math.Max(w, h) > 400 ? 3 : 1);
            lab = ToLab(soft);
            centers = MainColors();
            labels = new byte[w * h];
        }

        /// <summary>Over patches told apart already, `count` kinds of them.</summary>
        public Tracer(byte[] kinds, int width, int height, int count, bool isDone)
        {
            w = width;
            h = height;
            colors = count;
            labels = kinds;
        }

        public float[] Lab { get { return lab; } }
        public float[] Soft { get { return soft; } }

        /// <summary>One path for each kind, as finely as fits `budget` characters.</summary>
        public string[] Edges(int least, int budget)
        {
            FoldSpecks(least);
            string[] paths = null;
            for (double slack = 0.8; slack < 30; slack *= 1.5)
            {
                paths = Outline(slack);
                int total = 0;
                for (int k = 1; k < colors; k++) total += paths[k].Length;
                if (total <= budget) break;
            }
            return paths;
        }

        /// <summary>The outlines, as finely as fits `budget` characters. `steps` runs from fine to coarse, in
        /// pairs: the smallest patch kept, in pixels, and how far an edge may be straightened.</summary>
        public string Trace(int budget, double[] steps)
        {
            double[] sums = new double[colors * 4];
            for (int i = 0; i < labels.Length; i++)
            {
                int k = Nearest(i * 3);
                labels[i] = (byte)k;
                for (int c = 0; c < 3; c++) sums[k * 4 + c] += soft[i * 3 + c];
                sums[k * 4 + 3]++;
            }
            string[] paths = null;
            for (int s = 0; s < steps.Length; s += 2)
            {
                FoldSpecks((int)steps[s]);
                paths = Outline(steps[s + 1]);
                int total = 0;
                foreach (string path in paths) total += path.Length;
                if (total <= budget) break;
            }
            // The widest color first: it is what lies under the rest.
            int[] area = new int[colors], order = new int[colors];
            foreach (byte label in labels) area[label]++;
            for (int k = 0; k < colors; k++) order[k] = k;
            Array.Sort(order, delegate(int a, int b) { return area[a] == area[b] ? a - b : area[b] - area[a]; });
            StringBuilder json = new StringBuilder();
            json.Append("{\"width\":").Append(w * 2).Append(",\"height\":").Append(h * 2).Append(",\"shapes\":[");
            bool isFirst = true;
            foreach (int k in order)
            {
                if (paths[k].Length == 0) continue;
                double n = Math.Max(1, sums[k * 4 + 3]);
                json.Append(isFirst ? "" : ",").Append("[\"#");
                for (int c = 0; c < 3; c++) json.Append(((int)Math.Min(255, Math.Max(0, Math.Round(sums[k * 4 + c] / n)))).ToString("x2"));
                json.Append("\",\"").Append(paths[k]).Append("\"]");
                isFirst = false;
            }
            return json.Append("]}").ToString();
        }

        /// <summary>A Kuwahara filter: each pixel takes the average of the calmest square beside it, so edges stay crisp.</summary>
        public static float[] Smooth(byte[] rgb, int w, int h, int radius)
        {
            int stride = w + 1;
            double[][] sums = new double[4][];
            for (int c = 0; c < 4; c++) sums[c] = new double[stride * (h + 1)];
            for (int y = 0; y < h; y++)
            {
                double[] run = new double[4];
                for (int x = 0; x < w; x++)
                {
                    int i = (y * w + x) * 3, at = (y + 1) * stride + x + 1;
                    for (int c = 0; c < 3; c++)
                    {
                        run[c] += rgb[i + c];
                        run[3] += rgb[i + c] * rgb[i + c];
                    }
                    for (int c = 0; c < 4; c++) sums[c][at] = sums[c][at - stride] + run[c];
                }
            }
            float[] result = new float[w * h * 3];
            double[] mean = new double[4];
            for (int y = 0; y < h; y++)
                for (int x = 0; x < w; x++)
                {
                    double least = double.MaxValue;
                    for (int q = 0; q < 4; q++)
                    {
                        int x0 = Math.Max(0, (q & 1) != 0 ? x : x - radius), x1 = Math.Min(w, ((q & 1) != 0 ? x + radius : x) + 1);
                        int y0 = Math.Max(0, (q & 2) != 0 ? y : y - radius), y1 = Math.Min(h, ((q & 2) != 0 ? y + radius : y) + 1);
                        double n = (x1 - x0) * (y1 - y0);
                        for (int c = 0; c < 4; c++)
                            mean[c] = (sums[c][y1 * stride + x1] - sums[c][y0 * stride + x1] - sums[c][y1 * stride + x0] + sums[c][y0 * stride + x0]) / n;
                        double spread = mean[3] - mean[0] * mean[0] - mean[1] * mean[1] - mean[2] * mean[2];
                        if (spread >= least) continue;
                        least = spread;
                        for (int c = 0; c < 3; c++) result[(y * w + x) * 3 + c] = (float)mean[c];
                    }
                }
            return result;
        }

        /// <summary>To Oklab, where equal distances look equally different.</summary>
        static float[] ToLab(float[] rgb)
        {
            double[] linear = new double[256];
            for (int i = 0; i < 256; i++) linear[i] = i / 255.0 <= 0.04045 ? i / 255.0 / 12.92 : Math.Pow((i / 255.0 + 0.055) / 1.055, 2.4);
            float[] result = new float[rgb.Length];
            for (int i = 0; i < rgb.Length; i += 3)
            {
                double r = linear[Byte(rgb[i])], g = linear[Byte(rgb[i + 1])], b = linear[Byte(rgb[i + 2])];
                double l = Math.Pow(0.4122 * r + 0.5363 * g + 0.0515 * b, 1 / 3.0);
                double m = Math.Pow(0.2119 * r + 0.6807 * g + 0.1074 * b, 1 / 3.0);
                double s = Math.Pow(0.0883 * r + 0.2817 * g + 0.63 * b, 1 / 3.0);
                result[i] = (float)(0.2105 * l + 0.7936 * m - 0.0041 * s);
                // Hue counts for more than its size, or a small red roof turns the grey of its wall.
                result[i + 1] = (float)(1.5 * (1.978 * l - 2.4286 * m + 0.4506 * s));
                result[i + 2] = (float)(1.5 * (0.0259 * l + 0.7828 * m - 0.8087 * s));
            }
            return result;
        }

        static int Byte(float value) { return Math.Min(255, Math.Max(0, (int)Math.Round(value))); }

        double Distance(int i, float[] to, int k)
        {
            double a = lab[i] - to[k], b = lab[i + 1] - to[k + 1], c = lab[i + 2] - to[k + 2];
            return a * a + b * b + c * c;
        }

        int Nearest(int i)
        {
            int best = 0;
            double least = double.MaxValue;
            for (int k = 0; k < colors; k++)
            {
                double d = Distance(i, centers, k * 3);
                if (d >= least) continue;
                least = d;
                best = k;
            }
            return best;
        }

        /// <summary>The main colors, by k-means over an even sample; the same image always gives the same ones.</summary>
        float[] MainColors()
        {
            int pixels = lab.Length / 3, step = Math.Max(1, pixels / 9000) * 3, pick = pixels / 2 * 3;
            float[] means = new float[colors * 3];
            double[] far = new double[lab.Length / step + 1];
            for (int n = 0; n < far.Length; n++) far[n] = double.MaxValue;
            // Each start is a color far from those so far, leaning to common ones: the
            // sample is walked with a fixed stride instead of a random draw.
            for (int k = 0; k < colors; k++)
            {
                Array.Copy(lab, pick, means, k * 3, 3);
                double total = 0;
                for (int i = 0, n = 0; i < lab.Length; i += step, n++)
                {
                    far[n] = Math.Min(far[n], Distance(i, means, k * 3));
                    total += far[n];
                }
                double left = total * ((k * 0.618034 + 0.35) % 1);
                for (int i = 0, n = 0; i < lab.Length; i += step, n++)
                {
                    left -= far[n];
                    if (left > 0) continue;
                    pick = i;
                    break;
                }
            }
            for (int round = 0; round < 12; round++)
            {
                double[] sum = new double[colors * 4];
                for (int i = 0; i < lab.Length; i += step)
                {
                    int best = 0;
                    double least = double.MaxValue;
                    for (int k = 0; k < colors; k++)
                    {
                        double d = Distance(i, means, k * 3);
                        if (d < least) { least = d; best = k; }
                    }
                    for (int c = 0; c < 3; c++) sum[best * 4 + c] += lab[i + c];
                    sum[best * 4 + 3]++;
                }
                for (int k = 0; k < colors; k++)
                    for (int c = 0; sum[k * 4 + 3] > 0 && c < 3; c++) means[k * 3 + c] = (float)(sum[k * 4 + c] / sum[k * 4 + 3]);
            }
            return means;
        }

        /// <summary>Numbers each patch of one color, and measures it.</summary>
        int[] Patches(List<int> areas)
        {
            int[] ids = new int[labels.Length], stack = new int[labels.Length];
            for (int i = 0; i < ids.Length; i++) ids[i] = -1;
            for (int start = 0; start < labels.Length; start++)
            {
                if (ids[start] != -1) continue;
                int id = areas.Count, top = 1, area = 0;
                byte label = labels[start];
                stack[0] = start;
                ids[start] = id;
                while (top > 0)
                {
                    int i = stack[--top], x = i % w;
                    area++;
                    if (x > 0 && ids[i - 1] == -1 && labels[i - 1] == label) { ids[i - 1] = id; stack[top++] = i - 1; }
                    if (x < w - 1 && ids[i + 1] == -1 && labels[i + 1] == label) { ids[i + 1] = id; stack[top++] = i + 1; }
                    if (i >= w && ids[i - w] == -1 && labels[i - w] == label) { ids[i - w] = id; stack[top++] = i - w; }
                    if (i < w * (h - 1) && ids[i + w] == -1 && labels[i + w] == label) { ids[i + w] = id; stack[top++] = i + w; }
                }
                areas.Add(area);
            }
            return ids;
        }

        /// <summary>Gives each patch under `least` pixels the color it borders most.</summary>
        void FoldSpecks(int least)
        {
            for (int round = 0; round < 6; round++)
            {
                List<int> areas = new List<int>();
                int[] ids = Patches(areas), slots = new int[areas.Count];
                int small = 0;
                for (int id = 0; id < slots.Length; id++) slots[id] = areas[id] < least ? small++ : -1;
                if (small == 0 || areas.Count == 1) return;
                int[] borders = new int[small * colors];
                for (int i = 0; i < labels.Length; i++)
                {
                    if (i % w < w - 1) Meet(ids, slots, borders, i, i + 1);
                    if (i < w * (h - 1)) Meet(ids, slots, borders, i, i + w);
                }
                byte[] into = new byte[small];
                for (int s = 0; s < small; s++)
                {
                    int most = -1;
                    for (int k = 0; k < colors; k++)
                        if (borders[s * colors + k] > most) { most = borders[s * colors + k]; into[s] = (byte)k; }
                }
                for (int i = 0; i < labels.Length; i++)
                    if (slots[ids[i]] >= 0) labels[i] = into[slots[ids[i]]];
            }
        }

        // A big neighbor counts for more, so specks don't trade colors among themselves.
        void Meet(int[] ids, int[] slots, int[] borders, int a, int b)
        {
            if (ids[a] == ids[b]) return;
            int s = slots[ids[a]], t = slots[ids[b]];
            if (s >= 0) borders[s * colors + labels[b]] += t < 0 ? 8 : 1;
            if (t >= 0) borders[t * colors + labels[a]] += s < 0 ? 8 : 1;
        }

        public static readonly int[] DX = { 1, 0, -1, 0 }, DY = { 0, 1, 0, -1 };

        /// <summary>Follows every edge of every patch, patch on the right, and returns one path for each color.</summary>
        string[] Outline(double slack)
        {
            int[] ids = Patches(new List<int>());
            bool[] seen = new bool[labels.Length];
            StringBuilder[] paths = new StringBuilder[colors];
            for (int k = 0; k < colors; k++) paths[k] = new StringBuilder();
            for (int i = 0; i < labels.Length; i++)
            {
                int id = ids[i];
                if (seen[i] || (i >= w && ids[i - w] == id)) continue;
                int sx = i % w, sy = i / w, x = sx, y = sy, way = 0;
                List<int> points = new List<int>();
                do
                {
                    if (way == 0) seen[y * w + x] = true;
                    x += DX[way];
                    y += DY[way];
                    // The two pixels ahead of this corner, to the right and left of the way.
                    bool right = Inside(ids, way == 0 || way == 3 ? x : x - 1, way < 2 ? y : y - 1, id);
                    bool left = Inside(ids, way < 2 ? x : x - 1, way == 1 || way == 2 ? y : y - 1, id);
                    int next = !right ? (way + 1) % 4 : left ? (way + 3) % 4 : way;
                    if (next != way) { points.Add(x); points.Add(y); }
                    way = next;
                } while (x != sx || y != sy || way != 0);
                List<int> kept = Straighten(Soften(points), slack * 2);
                if (kept.Count >= 6) Write(paths[labels[i]], kept);
            }
            string[] text = new string[colors];
            for (int k = 0; k < colors; k++) text[k] = paths[k].ToString();
            return text;
        }

        bool Inside(int[] ids, int x, int y, int id) { return x >= 0 && y >= 0 && x < w && y < h && ids[y * w + x] == id; }

        /// <summary>Cuts the corners of a stair, so a slanted edge reads as a line, and doubles the scale to keep the halves.</summary>
        static List<int> Soften(List<int> points)
        {
            List<int> result = new List<int>();
            int n = points.Count;
            for (int i = 0; i < n; i += 2)
            {
                int ax = points[i], ay = points[i + 1], bx = points[(i + 2) % n], by = points[(i + 3) % n];
                int ux = 2 * Math.Sign(bx - ax), uy = 2 * Math.Sign(by - ay);
                if (Math.Abs(ax - bx) + Math.Abs(ay - by) <= 4) result.AddRange(new int[] { ax + bx, ay + by });
                else result.AddRange(new int[] { ax * 2 + ux, ay * 2 + uy, bx * 2 - ux, by * 2 - uy });
            }
            return result;
        }

        /// <summary>Keeps only the corners an edge needs to stay within `slack` of itself (Ramer, Douglas and Peucker).</summary>
        public static List<int> Straighten(List<int> points, double slack)
        {
            int n = points.Count / 2, far = 0;
            double most = -1;
            for (int i = 1; i < n; i++)
            {
                double dx = points[i * 2] - points[0], dy = points[i * 2 + 1] - points[1];
                if (dx * dx + dy * dy > most) { most = dx * dx + dy * dy; far = i; }
            }
            bool[] keep = new bool[n + 1];
            keep[0] = keep[far] = true;
            Stack<int> spans = new Stack<int>(new int[] { 0, far, far, n });
            while (spans.Count > 0)
            {
                int b = spans.Pop(), a = spans.Pop(), at = -1;
                double ax = points[a * 2], ay = points[a * 2 + 1], dx = points[b % n * 2] - ax, dy = points[b % n * 2 + 1] - ay;
                double length = Math.Sqrt(dx * dx + dy * dy), worst = slack;
                for (int i = a + 1; i < b; i++)
                {
                    double px = points[i * 2] - ax, py = points[i * 2 + 1] - ay;
                    double d = length == 0 ? Math.Sqrt(px * px + py * py) : Math.Abs(dx * py - dy * px) / length;
                    if (d > worst) { worst = d; at = i; }
                }
                if (at < 0) continue;
                keep[at] = true;
                spans.Push(a);
                spans.Push(at);
                spans.Push(at);
                spans.Push(b);
            }
            List<int> result = new List<int>();
            for (int i = 0; i < n; i++)
                if (keep[i]) { result.Add(points[i * 2]); result.Add(points[i * 2 + 1]); }
            return result;
        }

        public static void Write(StringBuilder path, List<int> points)
        {
            path.Append('M').Append(Text(points[0])).Append(' ').Append(Text(points[1])).Append('l');
            for (int i = 2; i < points.Count; i += 2)
            {
                int dx = points[i] - points[i - 2], dy = points[i + 1] - points[i - 1];
                path.Append(i > 2 && dx >= 0 ? " " : "").Append(Text(dx)).Append(dy >= 0 ? " " : "").Append(Text(dy));
            }
            path.Append('z');
        }

        static string Text(int value) { return value.ToString(CultureInfo.InvariantCulture); }
    }

    /// <summary>Smooth colors below, crisp patches above.</summary>
    sealed class Painter
    {
        const int CELL = 48;
        const double BLUR = 0.55;
        readonly int w, h;
        readonly byte[] image;
        readonly float[] now;

        public Painter(byte[] rgb, int width, int height)
        {
            image = rgb;
            w = width;
            h = height;
            now = new float[rgb.Length];
        }

        sealed class Patch { public double Worth; public int Color, Id; public string Path; }

        public string Paint(int budget)
        {
            int used;
            string busy = Paint(budget, false, out used);
            // Room to spare means a plain picture, which can have every edge drawn closely.
            return used > budget * 0.65 ? busy : Paint(budget, true, out used);
        }

        string Paint(int budget, bool isPlain, out int used)
        {
            StringBuilder json = new StringBuilder();
            json.Append("{\"width\":").Append(w).Append(",\"height\":").Append(h).Append(",\"cell\":").Append(CELL).Append(",\"soft\":[");
            used = Ground(json);
            json.Append("],\"shapes\":[");
            bool isFirst = true;
            int left = budget - used;
            if (isPlain)
            {
                float[] calm = Tracer.Smooth(image, w, h, 1);
                used = Cover(json, calm, 48, 10, 0.7, 16, used, used + (int)(left * 0.7), ref isFirst);
                used = Cover(json, calm, 110, 6, 0.7, 40, used, budget, ref isFirst);
                return json.Append("]}").ToString();
            }
            // Large plain patches first, so nothing big is left soft, then ever finer ones.
            used = Cover(json, Tracer.Smooth(image, w, h, 9), 24, 400, 4, 90, used, used + (int)(left * 0.3), ref isFirst);
            used = Cover(json, Tracer.Smooth(image, w, h, 4), 40, 80, 2.2, 90, used, budget - (int)(left * 0.35), ref isFirst);
            used = Cover(json, Tracer.Smooth(image, w, h, 1), 110, 10, 1, 90, used, budget, ref isFirst);
            return json.Append("]}").ToString();
        }

        static string Hex(float[] colors, int k)
        {
            string text = "#";
            for (int c = 0; c < 3; c++) text += ((int)Math.Min(255, Math.Max(0, Math.Round(colors[k * 3 + c])))).ToString("x2");
            return text;
        }

        /// <summary>The image in cells, with two more all round so that its edges don't fade, and what they come to once blurred.</summary>
        int Ground(StringBuilder json)
        {
            int across = (w + CELL - 1) / CELL + 4, down = (h + CELL - 1) / CELL + 4;
            float[] cells = new float[across * down * 3];
            for (int cy = 0; cy < down; cy++)
                for (int cx = 0; cx < across; cx++)
                {
                    int x0 = Math.Min(w - 4, Math.Max(0, (cx - 2) * CELL)), y0 = Math.Min(h - 4, Math.Max(0, (cy - 2) * CELL));
                    int x1 = Math.Min(w, Math.Max(x0 + 4, (cx - 1) * CELL)), y1 = Math.Min(h, Math.Max(y0 + 4, (cy - 1) * CELL));
                    x0 = Math.Max(0, x0);
                    y0 = Math.Max(0, y0);
                    double[] sum = new double[3];
                    for (int y = y0; y < y1; y++)
                        for (int x = x0; x < x1; x++)
                            for (int c = 0; c < 3; c++) sum[c] += image[(y * w + x) * 3 + c];
                    for (int c = 0; c < 3; c++) cells[(cy * across + cx) * 3 + c] = (float)(sum[c] / ((x1 - x0) * (y1 - y0)));
                }
            int count = 110;
            float[] colors = MainColors(cells, null, count);
            int[] labels = new int[across * down], sizes = new int[count], order = new int[count];
            for (int i = 0; i < labels.Length; i++)
            {
                labels[i] = Nearest(cells, i * 3, colors, count);
                sizes[labels[i]]++;
            }
            for (int k = 0; k < count; k++) order[k] = k;
            // The widest color first: how bright a picture is, is read from it.
            Array.Sort(order, delegate(int a, int b) { return sizes[a] == sizes[b] ? a - b : sizes[b] - sizes[a]; });
            int used = 400;
            bool isFirst = true;
            foreach (int k in order)
            {
                if (sizes[k] == 0) continue;
                StringBuilder path = new StringBuilder();
                for (int y = 0; y < down; y++)
                    for (int x = 0; x < across; x++)
                    {
                        if (labels[y * across + x] != k) continue;
                        int n = 1;
                        while (x + n < across && labels[y * across + x + n] == k) n++;
                        path.Append('M').Append(x).Append(' ').Append(y).Append('h').Append(n).Append("v1h-").Append(n).Append('z');
                        x += n - 1;
                    }
                json.Append(isFirst ? "" : ",").Append("[\"").Append(Hex(colors, k)).Append("\",\"").Append(path).Append("\"]");
                isFirst = false;
                used += path.Length + 28;
            }
            // Each pixel is a sum of the cells around it, by how much of the blur falls on each.
            double[][] wx = Shares(w), wy = Shares(h);
            Parallel.For(0, h, delegate(int y)
            {
                int top = y / CELL - 1;
                float[] row = new float[across * 3];
                for (int cx = 0; cx < across * 3; cx++)
                    for (int n = 0; n < 7; n++)
                    {
                        int cy = Math.Min(down - 1, Math.Max(0, top + n));
                        row[cx] += (float)(wy[y][n] * colors[labels[cy * across + cx / 3] * 3 + cx % 3]);
                    }
                for (int x = 0; x < w; x++)
                    for (int c = 0; c < 3; c++)
                    {
                        double value = 0;
                        for (int n = 0; n < 7; n++) value += wx[x][n] * row[Math.Min(across - 1, Math.Max(0, x / CELL - 1 + n)) * 3 + c];
                        now[(y * w + x) * 3 + c] = (float)value;
                    }
            });
            return used;
        }

        static double[][] Shares(int length)
        {
            double[][] shares = new double[length][];
            for (int i = 0; i < length; i++)
            {
                // The cell it is in is the fourth of seven.
                double at = (i % CELL + 0.5) / CELL;
                shares[i] = new double[7];
                for (int n = 0; n < 7; n++) shares[i][n] = Under((n - 2 - at) / BLUR) - Under((n - 3 - at) / BLUR);
            }
            return shares;
        }

        /// <summary>How much of a bell curve lies below z.</summary>
        static double Under(double z)
        {
            double t = 1 / (1 + 0.2316419 * Math.Abs(z));
            double tail = 0.3989423 * Math.Exp(-z * z / 2) * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
            return z > 0 ? 1 - tail : tail;
        }

        double Off(int i, float[] colors, int k)
        {
            double sum = 0;
            for (int c = 0; c < 3; c++)
            {
                double d = image[i * 3 + c] - (k < 0 ? now[i * 3 + c] : colors[k * 3 + c]);
                sum += d * d;
            }
            return sum;
        }

        /// <summary>Lays patches of `count` colors over what is painted, where that is off by more than `near`, first those that mend most for their length.</summary>
        int Cover(StringBuilder json, float[] calm, int count, int least, double slack, double near, int used, int budget, ref bool isFirst)
        {
            int[] labels = new int[w * h];
            Parallel.For(0, h, delegate(int y)
            {
                for (int i = y * w; i < (y + 1) * w; i++) labels[i] = Off(i, null, -1) > near ? 0 : -1;
            });
            float[] colors = MainColors(calm, labels, count);
            if (colors == null) return used;
            Parallel.For(0, h, delegate(int y)
            {
                for (int i = y * w; i < (y + 1) * w; i++) if (labels[i] == 0) labels[i] = Nearest(calm, i * 3, colors, count);
            });
            int[] ids = new int[labels.Length], stack = new int[labels.Length], start = new int[labels.Length];
            List<double> gains = new List<double>();
            List<int> areas = new List<int>(), kinds = new List<int>();
            for (int i = 0; i < ids.Length; i++) ids[i] = -1;
            for (int s = 0; s < labels.Length; s++)
            {
                if (ids[s] != -1 || labels[s] < 0) continue;
                int id = areas.Count, top = 1, area = 0, k = labels[s];
                double gain = 0;
                stack[0] = s;
                ids[s] = id;
                while (top > 0)
                {
                    int i = stack[--top], x = i % w;
                    area++;
                    gain += Off(i, null, -1) - Off(i, colors, k);
                    if (x > 0 && ids[i - 1] == -1 && labels[i - 1] == k) { ids[i - 1] = id; stack[top++] = i - 1; }
                    if (x < w - 1 && ids[i + 1] == -1 && labels[i + 1] == k) { ids[i + 1] = id; stack[top++] = i + 1; }
                    if (i >= w && ids[i - w] == -1 && labels[i - w] == k) { ids[i - w] = id; stack[top++] = i - w; }
                    if (i < w * (h - 1) && ids[i + w] == -1 && labels[i + w] == k) { ids[i + w] = id; stack[top++] = i + w; }
                }
                areas.Add(area);
                gains.Add(gain);
                kinds.Add(k);
            }
            StringBuilder[] paths = Outline(ids, areas, gains, least, slack);
            List<Patch> patches = new List<Patch>();
            for (int id = 0; id < paths.Length; id++)
            {
                if (paths[id] == null || paths[id].Length == 0) continue;
                Patch patch = new Patch();
                patch.Path = paths[id].ToString();
                patch.Worth = gains[id] / (patch.Path.Length + 3);
                patch.Color = kinds[id];
                patch.Id = id;
                patches.Add(patch);
            }
            patches.Sort(delegate(Patch a, Patch b) { return a.Worth == b.Worth ? a.Id - b.Id : b.Worth.CompareTo(a.Worth); });
            StringBuilder[] kept = new StringBuilder[count];
            bool[] isKept = new bool[paths.Length];
            double[] worth = new double[count];
            int[] order = new int[count];
            foreach (Patch patch in patches)
            {
                int more = patch.Path.Length + (kept[patch.Color] == null ? 46 : 0);
                if (used + more > budget) continue;
                used += more;
                if (kept[patch.Color] == null) kept[patch.Color] = new StringBuilder();
                kept[patch.Color].Append(patch.Path);
                isKept[patch.Id] = true;
                worth[patch.Color] += gains[patch.Id];
            }
            for (int i = 0; i < ids.Length; i++)
                if (ids[i] >= 0 && isKept[ids[i]])
                    for (int c = 0; c < 3; c++) now[i * 3 + c] = colors[labels[i] * 3 + c];
            // They don't overlap, so the least of them can come last, to be left out first.
            for (int k = 0; k < count; k++)
            {
                order[k] = k;
                if (kept[k] != null) worth[k] /= kept[k].Length;
            }
            Array.Sort(order, delegate(int a, int b) { return worth[a] == worth[b] ? a - b : worth[b].CompareTo(worth[a]); });
            foreach (int k in order)
            {
                if (kept[k] == null) continue;
                json.Append(isFirst ? "" : ",").Append("[\"").Append(Hex(colors, k)).Append("\",\"").Append(kept[k]).Append("\"]");
                isFirst = false;
            }
            return used;
        }

        /// <summary>The edges of each patch worth drawing, as Tracer follows them, but a path for each.</summary>
        StringBuilder[] Outline(int[] ids, List<int> areas, List<double> gains, int least, double slack)
        {
            StringBuilder[] paths = new StringBuilder[areas.Count];
            bool[] seen = new bool[ids.Length];
            for (int i = 0; i < ids.Length; i++)
            {
                int id = ids[i];
                if (id < 0 || seen[i] || areas[id] < least || gains[id] <= 0 || (i >= w && ids[i - w] == id)) continue;
                int sx = i % w, sy = i / w, x = sx, y = sy, way = 0;
                List<int> points = new List<int>();
                do
                {
                    if (way == 0) seen[y * w + x] = true;
                    x += Tracer.DX[way];
                    y += Tracer.DY[way];
                    bool right = Inside(ids, way == 0 || way == 3 ? x : x - 1, way < 2 ? y : y - 1, id);
                    bool left = Inside(ids, way < 2 ? x : x - 1, way == 1 || way == 2 ? y : y - 1, id);
                    int next = !right ? (way + 1) % 4 : left ? (way + 3) % 4 : way;
                    if (next != way) { points.Add(x); points.Add(y); }
                    way = next;
                } while (x != sx || y != sy || way != 0);
                List<int> straight = Tracer.Straighten(points, slack);
                if (straight.Count < 6) continue;
                if (paths[id] == null) paths[id] = new StringBuilder();
                Tracer.Write(paths[id], straight);
            }
            return paths;
        }

        bool Inside(int[] ids, int x, int y, int id) { return x >= 0 && y >= 0 && x < w && y < h && ids[y * w + x] == id; }

        static double Distance(float[] from, int i, float[] to, int k)
        {
            float a = from[i] - to[k], b = from[i + 1] - to[k + 1], c = from[i + 2] - to[k + 2];
            return a * a + b * b + c * c;
        }

        static int Nearest(float[] from, int i, float[] colors, int count)
        {
            int best = 0;
            double nearest = double.MaxValue;
            for (int k = 0; k < count; k++)
            {
                double d = Distance(from, i, colors, k * 3);
                if (d < nearest) { nearest = d; best = k; }
            }
            return best;
        }

        /// <summary>The main colors of an even sample, where `labels` isn't below 0; as Tracer finds them.</summary>
        static float[] MainColors(float[] from, int[] labels, int count)
        {
            List<int> all = new List<int>();
            for (int i = 0; i < from.Length / 3; i++) if (labels == null || labels[i] >= 0) all.Add(i * 3);
            if (all.Count == 0) return null;
            int size = Math.Min(all.Count, 16000);
            int[] sample = new int[size];
            for (int n = 0; n < size; n++) sample[n] = all[(int)((long)n * all.Count / size)];
            float[] means = new float[count * 3];
            double[] far = new double[size];
            for (int n = 0; n < size; n++) far[n] = double.MaxValue;
            int pick = sample[size / 2];
            for (int k = 0; k < count; k++)
            {
                Array.Copy(from, pick, means, k * 3, 3);
                double total = 0;
                for (int n = 0; n < size; n++)
                {
                    far[n] = Math.Min(far[n], Distance(from, sample[n], means, k * 3));
                    total += far[n];
                }
                double left = total * ((k * 0.618034 + 0.35) % 1);
                for (int n = 0; n < size; n++)
                {
                    left -= far[n];
                    if (left <= 0) { pick = sample[n]; break; }
                }
            }
            for (int round = 0; round < 14; round++)
            {
                double[] sum = new double[count * 4];
                foreach (int i in sample)
                {
                    int best = Nearest(from, i, means, count);
                    for (int c = 0; c < 3; c++) sum[best * 4 + c] += from[i + c];
                    sum[best * 4 + 3]++;
                }
                for (int k = 0; k < count; k++)
                    for (int c = 0; sum[k * 4 + 3] > 0 && c < 3; c++) means[k * 3 + c] = (float)(sum[k * 4 + c] / sum[k * 4 + 3]);
            }
            return means;
        }
    }

    /// <summary>Finds the open sky and the water of a picture, for own.ts to move.</summary>
    sealed class Parts
    {
        const byte LAND = 0, SKY = 1, WATER = 2;
        readonly int w, h;
        readonly float[] lab, soft;
        readonly byte[] kinds;

        public Parts(float[] colors, float[] rgb, int width, int height)
        {
            lab = colors;
            soft = rgb;
            w = width;
            h = height;
            kinds = new byte[w * h];
        }

        /// <summary>As JSON, to follow the rest: the outlines, the waterline from 0 at the top to 1, and the sky's color.</summary>
        public string Find()
        {
            FindSky();
            double line = FindWater();
            double[] sum = new double[4];
            for (int i = 0; i < kinds.Length; i++)
            {
                if (kinds[i] != SKY) continue;
                for (int c = 0; c < 3; c++) sum[c] += soft[i * 3 + c];
                sum[3]++;
            }
            string[] paths = new Tracer(kinds, w, h, 3, true).Edges(Math.Max(20, w * h / 4000), 12000);
            if (paths[SKY].Length == 0 && paths[WATER].Length == 0) return "";
            StringBuilder json = new StringBuilder(",\"parts\":{\"sky\":\"");
            json.Append(paths[SKY]).Append("\",\"water\":\"").Append(paths[WATER]).Append("\",\"line\":").Append(line.ToString("0.###", CultureInfo.InvariantCulture)).Append(",\"light\":\"#");
            for (int c = 0; c < 3; c++) json.Append((sum[3] == 0 ? 200 : (int)Math.Min(255, sum[c] / sum[3])).ToString("x2"));
            return json.Append("\"}").ToString();
        }

        double Apart(float[] near, int n, int i)
        {
            double a = near[n] - lab[i * 3], b = near[n + 1] - lab[i * 3 + 1], c = near[n + 2] - lab[i * 3 + 2];
            return Math.Sqrt(a * a + b * b + c * c);
        }

        /// <summary>Spreads from the pixels queued to those whose color goes on from theirs: a slow change passes, an edge doesn't.</summary>
        int Spread(int[] queue, int count, bool[] seen, float[] near, double most, double edge)
        {
            for (int head = 0; head < count; head++)
            {
                int i = queue[head], x = i % w, y = i / w;
                for (int way = 0; way < 4; way++)
                {
                    int nx = x + (way == 0 ? 1 : way == 1 ? -1 : 0), ny = y + (way == 2 ? 1 : way == 3 ? -1 : 0), n = ny * w + nx;
                    if (nx < 0 || nx >= w || ny < 0 || ny >= h || seen[n] || kinds[n] != LAND || Apart(near, i * 3, n) > most || Apart(lab, i * 3, n) > edge) continue;
                    seen[n] = true;
                    for (int c = 0; c < 3; c++) near[n * 3 + c] = near[i * 3 + c] * 0.92f + lab[n * 3 + c] * 0.08f;
                    queue[count++] = n;
                }
            }
            return count;
        }

        /// <summary>The sky: what goes on from the top edge.</summary>
        void FindSky()
        {
            int[] queue = new int[w * h];
            bool[] seen = new bool[w * h];
            float[] near = new float[lab.Length];
            int count = 0;
            for (int x = 0; x < w; x++)
            {
                Array.Copy(lab, x * 3, near, x * 3, 3);
                seen[x] = true;
                queue[count++] = x;
            }
            count = Spread(queue, count, seen, near, 0.05, 0.011);
            // Too little of it is only a gap between other things.
            if (count < w * h * 0.06) return;
            for (int n = 0; n < count; n++) kinds[queue[n]] = SKY;
            FillHoles(SKY, w * h / 25);
        }

        /// <summary>What may be water: calm areas in the lower part that aren't the color of grass or sand. Returns
        /// the waterline where one is plain to see, else 0. The person can move it, and only what is under it moves.</summary>
        double FindWater()
        {
            double skyWarm = 0, skies = 0;
            int[] rows = new int[h];
            for (int i = 0; i < kinds.Length; i++)
                if (kinds[i] == SKY) { skyWarm += lab[i * 3 + 2]; skies++; rows[i / w]++; }
            if (skies == 0) skies = 1;
            int top = 0;
            while (top < h && rows[top] > w * 0.4) top++;
            top = Math.Max(h / 4, Math.Min(top, h * 3 / 4));
            // It mirrors the sky, so under a warm one it may be warm too.
            double warmest = Math.Max(0.02, skyWarm / skies + 0.03);
            int[] queue = new int[w * h];
            bool[] seen = new bool[w * h];
            float[] near = new float[lab.Length];
            List<int[]> found = new List<int[]>();
            int[] best = new int[0];
            for (int y = h - 2; y > top; y -= 6)
                for (int x = 3; x < w; x += 6)
                {
                    int start = y * w + x;
                    if (seen[start] || kinds[start] != LAND) continue;
                    seen[start] = true;
                    Array.Copy(lab, start * 3, near, start * 3, 3);
                    queue[0] = start;
                    int count = Spread(queue, 1, seen, near, 0.05, 0.016);
                    if (count < w * h / 1500) continue;
                    double warm = 0, green = 0;
                    int high = h, left = w, right = 0;
                    for (int n = 0; n < count; n++)
                    {
                        int i = queue[n];
                        warm += lab[i * 3 + 2];
                        green += lab[i * 3 + 1];
                        high = Math.Min(high, i / w);
                        left = Math.Min(left, i % w);
                        right = Math.Max(right, i % w);
                    }
                    // What stands taller than it is wide is no water.
                    if (warm / count > warmest || (right - left) < (h - high) * 0.35 && count > w * h / 100) continue;
                    int[] patch = new int[count];
                    Array.Copy(queue, patch, count);
                    found.Add(patch);
                    if (count > best.Length && right - left > w * 0.6) best = patch;
                }
            foreach (int[] patch in found)
                foreach (int i in patch) if (i / w >= h / 4) kinds[i] = WATER;
            FillHoles(WATER, w * h / 60);
            return (double)LineOf(best) / h;
        }

        /// <summary>The row where a wide patch begins, level over most of its width as a shore is; 0 where it isn't.</summary>
        int LineOf(int[] patch)
        {
            if (patch.Length < w * h * 0.12) return 0;
            int[] wide = new int[h], first = new int[w];
            foreach (int i in patch)
            {
                wide[i / w]++;
                first[i % w] = Math.Max(first[i % w], h - i / w);
            }
            int line = 0, across = 0, level = 0;
            while (line < h - 1 && wide[line] < w * 0.12) line++;
            if (line < h * 0.3 || line > h * 0.92) return 0;
            for (int x = 0; x < w; x++)
            {
                if (first[x] == 0) continue;
                across++;
                if (Math.Abs(h - first[x] - line) < h * 0.045) level++;
            }
            return level < across * 0.35 ? 0 : line;
        }

        /// <summary>Takes in the patches of land up to `most` pixels that `kind` surrounds, as it does the sun.</summary>
        void FillHoles(byte kind, int most)
        {
            bool[] seen = new bool[w * h];
            int[] queue = new int[w * h];
            for (int start = 0; start < kinds.Length; start++)
            {
                if (seen[start] || kinds[start] != LAND) continue;
                int count = 1;
                bool isInside = true;
                queue[0] = start;
                seen[start] = true;
                for (int head = 0; head < count; head++)
                {
                    int i = queue[head], x = i % w, y = i / w;
                    for (int way = 0; way < 4; way++)
                    {
                        int nx = x + (way == 0 ? 1 : way == 1 ? -1 : 0), ny = y + (way == 2 ? 1 : way == 3 ? -1 : 0), n = ny * w + nx;
                        if (nx < 0 || nx >= w || ny < 0 || ny >= h) { isInside = false; continue; }
                        if (kinds[n] != LAND) { if (kinds[n] != kind) isInside = false; continue; }
                        if (seen[n]) continue;
                        seen[n] = true;
                        queue[count++] = n;
                    }
                }
                if (isInside && count <= most) for (int n = 0; n < count; n++) kinds[queue[n]] = kind;
            }
        }
    }
}
