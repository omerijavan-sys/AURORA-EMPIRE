package ke.co.primegramx.launcher;

import android.content.ComponentName;
import android.graphics.drawable.Drawable;

/** One app that can be opened. */
final class AppEntry {
    final String label;
    final ComponentName component;
    final Drawable icon;

    AppEntry(String label, ComponentName component, Drawable icon) {
        this.label = label;
        this.component = component;
        this.icon = icon;
    }

    String key() {
        return component.flattenToString();
    }
}
