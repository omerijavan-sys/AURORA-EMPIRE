package ke.co.primegramx.launcher;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;

import java.util.ArrayList;

/**
 * The shared scene behind every glass panel. It paints the moving aurora into a small bitmap,
 * keeps a blurred copy for the glass to refract, and remembers where the light is coming from.
 */
final class Glass {
    Bitmap sharp, soft;
    int width, height;
    Palette palette = Palette.ALL[0];
    /** Light direction from -1 to 1, driven by how the phone is tilted. */
    float lightX = -0.4f, lightY = -0.7f;
    final ArrayList<GlassLayout> panels = new ArrayList<GlassLayout>();

    private Canvas sharpCanvas, softCanvas;
    private int[] pixels, scratch;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final Path ribbon = new Path();
    private final RectF target = new RectF();

    void resize(int w, int h) {
        if (w <= 0 || h <= 0 || (w == width && h == height)) return;
        width = w;
        height = h;
        sharp = Bitmap.createBitmap(Math.max(1, w / 4), Math.max(1, h / 4), Bitmap.Config.ARGB_8888);
        soft = Bitmap.createBitmap(Math.max(1, w / 16), Math.max(1, h / 16), Bitmap.Config.ARGB_8888);
        sharpCanvas = new Canvas(sharp);
        softCanvas = new Canvas(soft);
        pixels = new int[soft.getWidth() * soft.getHeight()];
        scratch = new int[pixels.length];
    }

    static int alpha(int color, int a) {
        return (color & 0x00FFFFFF) | (a << 24);
    }

    void render(float t) {
        if (sharp == null) return;
        float w = sharp.getWidth(), h = sharp.getHeight();
        Canvas c = sharpCanvas;
        c.drawColor(palette.base);

        glow(c, w * (0.18f + 0.16f * sin(t * 0.21f)), h * (0.20f + 0.06f * sin(t * 0.17f)), w * 0.95f, palette.first, 150);
        glow(c, w * (0.86f + 0.12f * sin(t * 0.15f + 2f)), h * (0.52f + 0.10f * sin(t * 0.19f + 1f)), w * 0.90f, palette.second, 140);
        glow(c, w * (0.28f + 0.20f * sin(t * 0.13f + 4f)), h * (0.88f + 0.05f * sin(t * 0.23f)), w * 0.85f, palette.third, 120);

        // Two flowing ribbons give the glass something with edges to bend.
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeCap(Paint.Cap.ROUND);
        for (int i = 0; i < 2; i++) {
            float y = h * (i == 0 ? 0.34f : 0.70f);
            float swing = h * 0.10f * sin(t * 0.25f + i * 2.4f);
            ribbon.reset();
            ribbon.moveTo(-w * 0.2f, y + swing);
            ribbon.cubicTo(w * 0.25f, y - h * 0.16f - swing, w * 0.70f, y + h * 0.18f + swing, w * 1.2f, y - swing);
            int color = i == 0 ? palette.first : palette.second;
            paint.setShader(new LinearGradient(0, 0, w, 0,
                    new int[] {alpha(color, 0), alpha(color, 190), alpha(color, 0)}, null, Shader.TileMode.CLAMP));
            paint.setStrokeWidth(w * 0.055f);
            c.drawPath(ribbon, paint);
            paint.setStrokeWidth(w * 0.008f);
            c.drawPath(ribbon, paint);
        }
        paint.setShader(null);
        paint.setStyle(Paint.Style.FILL);

        orb(c, w * 0.82f, h * (0.17f + 0.025f * sin(t * 0.4f)), w * 0.17f, palette.first);
        orb(c, w * 0.12f, h * (0.60f + 0.030f * sin(t * 0.33f + 1.7f)), w * 0.12f, palette.second);

        target.set(0, 0, soft.getWidth(), soft.getHeight());
        softCanvas.drawBitmap(sharp, null, target, paint);
        blur(2);
        blur(2);
    }

    private static float sin(float v) {
        return (float) Math.sin(v);
    }

    private void glow(Canvas c, float x, float y, float radius, int color, int strength) {
        paint.setShader(new RadialGradient(x, y, radius, alpha(color, strength), alpha(color, 0), Shader.TileMode.CLAMP));
        c.drawCircle(x, y, radius, paint);
        paint.setShader(null);
    }

    private void orb(Canvas c, float x, float y, float r, int color) {
        paint.setShader(new RadialGradient(x - r * 0.35f, y - r * 0.4f, r * 1.5f,
                new int[] {0xCCFFFFFF, alpha(color, 170), alpha(palette.base, 60)},
                new float[] {0f, 0.35f, 1f}, Shader.TileMode.CLAMP));
        c.drawCircle(x, y, r, paint);
        paint.setShader(null);
    }

    /** A box blur, run across then down, on the small copy. */
    private void blur(int radius) {
        int w = soft.getWidth(), h = soft.getHeight();
        soft.getPixels(pixels, 0, w, 0, 0, w, h);
        pass(pixels, scratch, w, h, 1, w, radius);
        pass(scratch, pixels, h, w, w, 1, radius);
        soft.setPixels(pixels, 0, w, 0, 0, w, h);
    }

    private static void pass(int[] in, int[] out, int length, int lines, int step, int lineStep, int radius) {
        int size = radius * 2 + 1;
        for (int line = 0; line < lines; line++) {
            int start = line * lineStep;
            int r = 0, g = 0, b = 0;
            for (int i = -radius; i <= radius; i++) {
                int p = in[start + clamp(i, length) * step];
                r += (p >> 16) & 255;
                g += (p >> 8) & 255;
                b += p & 255;
            }
            for (int i = 0; i < length; i++) {
                out[start + i * step] = 0xFF000000 | ((r / size) << 16) | ((g / size) << 8) | (b / size);
                int add = in[start + clamp(i + radius + 1, length) * step];
                int drop = in[start + clamp(i - radius, length) * step];
                r += ((add >> 16) & 255) - ((drop >> 16) & 255);
                g += ((add >> 8) & 255) - ((drop >> 8) & 255);
                b += (add & 255) - (drop & 255);
            }
        }
    }

    private static int clamp(int i, int length) {
        return i < 0 ? 0 : (i >= length ? length - 1 : i);
    }

    void invalidatePanels() {
        for (int i = 0; i < panels.size(); i++) panels.get(i).invalidate();
    }
}
