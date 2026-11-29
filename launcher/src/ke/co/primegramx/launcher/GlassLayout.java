package ke.co.primegramx.launcher;

import android.content.Context;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.widget.FrameLayout;

/** A panel of liquid glass: frosted centre, bending edge, and a rim that catches the light. */
final class GlassLayout extends FrameLayout {
    private final Glass glass;
    private final float radius, bevel, line;
    private final Paint frost = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final Paint lens = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final Paint tint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint sheen = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint rim = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Matrix matrix = new Matrix();
    private final Matrix light = new Matrix();
    private final RectF box = new RectF();
    private final RectF inner = new RectF();
    private final int[] location = new int[2];
    private BitmapShader softShader, sharpShader;
    private Object shaderSource;
    private LinearGradient rimShader;
    private RadialGradient sheenShader;

    GlassLayout(Context context, Glass glass, float radiusDp) {
        super(context);
        this.glass = glass;
        float density = context.getResources().getDisplayMetrics().density;
        radius = radiusDp * density;
        bevel = Math.min(12f, radiusDp * 0.45f) * density;
        line = 1.3f * density;
        lens.setStyle(Paint.Style.STROKE);
        lens.setStrokeWidth(bevel);
        lens.setAlpha(170);
        rim.setStyle(Paint.Style.STROKE);
        rim.setStrokeWidth(line);
        setWillNotDraw(false);
    }

    @Override
    protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        glass.panels.add(this);
    }

    @Override
    protected void onDetachedFromWindow() {
        glass.panels.remove(this);
        super.onDetachedFromWindow();
    }

    @Override
    protected void onSizeChanged(int w, int h, int oldW, int oldH) {
        box.set(line / 2, line / 2, w - line / 2, h - line / 2);
        inner.set(bevel / 2, bevel / 2, w - bevel / 2, h - bevel / 2);
        tint.setShader(new LinearGradient(0, 0, 0, h, new int[] {0x33FFFFFF, 0x0DFFFFFF, 0x1AFFFFFF},
                new float[] {0f, 0.45f, 1f}, Shader.TileMode.CLAMP));
        rimShader = new LinearGradient(-w / 2f, -h / 2f, w / 2f, h / 2f,
                new int[] {0xE6FFFFFF, 0x26FFFFFF, 0x0DFFFFFF, 0x80FFFFFF},
                new float[] {0f, 0.35f, 0.65f, 1f}, Shader.TileMode.CLAMP);
        sheenShader = new RadialGradient(0, 0, Math.max(1, Math.max(w, h) * 0.65f), 0x38FFFFFF, 0x00FFFFFF,
                Shader.TileMode.CLAMP);
    }

    private void place(BitmapShader shader, int bitmapWidth, int bitmapHeight, float zoom) {
        matrix.setScale(glass.width / (float) bitmapWidth, glass.height / (float) bitmapHeight);
        matrix.postTranslate(-location[0], -location[1]);
        matrix.postScale(zoom, zoom, getWidth() / 2f, getHeight() / 2f);
        shader.setLocalMatrix(matrix);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        int w = getWidth(), h = getHeight();
        if (w == 0 || h == 0 || rimShader == null) return;
        if (glass.sharp != null) {
            if (shaderSource != glass.sharp) {
                shaderSource = glass.sharp;
                softShader = new BitmapShader(glass.soft, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
                sharpShader = new BitmapShader(glass.sharp, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
            }
            getLocationInWindow(location);
            place(softShader, glass.soft.getWidth(), glass.soft.getHeight(), 1.08f);
            frost.setShader(softShader);
            canvas.drawRoundRect(box, radius, radius, frost);
            // The edge shows the sharper scene, shrunk toward the middle, like light bending in a lens.
            place(sharpShader, glass.sharp.getWidth(), glass.sharp.getHeight(), 0.78f);
            lens.setShader(sharpShader);
            float r = Math.max(0, radius - bevel / 2);
            canvas.drawRoundRect(inner, r, r, lens);
        }
        canvas.drawRoundRect(box, radius, radius, tint);
        light.setTranslate(w / 2f + glass.lightX * w * 0.5f, h / 2f + glass.lightY * h * 0.5f);
        sheenShader.setLocalMatrix(light);
        sheen.setShader(sheenShader);
        canvas.drawRoundRect(box, radius, radius, sheen);
        float angle = (float) Math.toDegrees(Math.atan2(glass.lightY, glass.lightX)) + 135f;
        light.setRotate(angle);
        light.postTranslate(w / 2f, h / 2f);
        rimShader.setLocalMatrix(light);
        rim.setShader(rimShader);
        canvas.drawRoundRect(box, radius, radius, rim);
    }
}
