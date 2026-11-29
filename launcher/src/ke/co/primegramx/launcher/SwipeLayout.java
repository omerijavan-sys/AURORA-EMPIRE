package ke.co.primegramx.launcher;

import android.content.Context;
import android.view.MotionEvent;
import android.view.ViewConfiguration;
import android.widget.FrameLayout;

/** Notices vertical swipes anywhere on a screen, while still letting taps and long presses through. */
final class SwipeLayout extends FrameLayout {
    interface Listener {
        /** Return true if a swipe in this direction means something right now. */
        boolean wants(boolean up);

        void onSwipe(boolean up);
    }

    private final Listener listener;
    private final int slop;
    private float startX, startY;
    private boolean swiping;

    SwipeLayout(Context context, Listener listener) {
        super(context);
        this.listener = listener;
        slop = ViewConfiguration.get(context).getScaledTouchSlop() * 3;
    }

    /** A scrolling list may not block the swipe while this screen still has a use for a downward one. */
    @Override
    public void requestDisallowInterceptTouchEvent(boolean disallow) {
        if (disallow && listener.wants(false)) return;
        super.requestDisallowInterceptTouchEvent(disallow);
    }

    private boolean isSwipe(MotionEvent e) {
        float dx = e.getX() - startX, dy = e.getY() - startY;
        return Math.abs(dy) > slop && Math.abs(dy) > Math.abs(dx) * 1.5f && listener.wants(dy < 0);
    }

    @Override
    public boolean onInterceptTouchEvent(MotionEvent e) {
        if (e.getActionMasked() == MotionEvent.ACTION_DOWN) {
            startX = e.getX();
            startY = e.getY();
            swiping = false;
        } else if (e.getActionMasked() == MotionEvent.ACTION_MOVE && isSwipe(e)) {
            swiping = true;
        }
        return swiping;
    }

    @Override
    public boolean onTouchEvent(MotionEvent e) {
        int action = e.getActionMasked();
        if (action == MotionEvent.ACTION_MOVE && !swiping && isSwipe(e)) {
            swiping = true;
        }
        // A slow swipe must not also count as a long press.
        if (swiping) cancelLongPress();
        if (action == MotionEvent.ACTION_UP) {
            if (swiping) listener.onSwipe(e.getY() < startY);
            swiping = false;
        } else if (action == MotionEvent.ACTION_CANCEL) {
            swiping = false;
        }
        super.onTouchEvent(e);
        return true;
    }
}
