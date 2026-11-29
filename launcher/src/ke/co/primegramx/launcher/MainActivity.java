package ke.co.primegramx.launcher;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.LauncherActivityInfo;
import android.content.pm.LauncherApps;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Process;
import android.os.SystemClock;
import android.os.UserHandle;
import android.provider.MediaStore;
import android.provider.Settings;
import android.text.Editable;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.AbsListView;
import android.widget.BaseAdapter;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.GridView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextClock;
import android.widget.TextView;
import android.widget.Toast;

import java.text.Collator;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;

public class MainActivity extends Activity implements SensorEventListener {
    private static final String PRIMEGRAM_PACKAGE = "com.primegram.app";
    private static final String PRIMEGRAM_WEB = "https://primegramx.co.ke/";
    private static final int DOCK_LIMIT = 5;
    private static final long FRAME_MS = 66;

    private final Glass glass = new Glass();
    private final Handler handler = new Handler();
    private final ArrayList<AppEntry> apps = new ArrayList<AppEntry>();
    private final HashMap<String, AppEntry> byKey = new HashMap<String, AppEntry>();
    private final ArrayList<AppEntry> shown = new ArrayList<AppEntry>();

    private SharedPreferences prefs;
    private LauncherApps launcherApps;
    private SensorManager sensors;
    private Typeface display;
    private float density;

    private View background;
    private SwipeLayout home, drawer;
    private LinearLayout homeColumn, drawerColumn, homeGrid, dockRow;
    private TextView battery, webSearch;
    private EditText search;
    private GridView grid;
    private AppAdapter adapter;
    private boolean drawerOpen, resumed;
    private long lastLightDraw;
    private int loadGeneration;

    private final Runnable frame = new Runnable() {
        @Override
        public void run() {
            if (!resumed) return;
            drawScene();
            if (prefs.getBoolean("motion", true)) handler.postDelayed(this, FRAME_MS);
        }
    };

    private final BroadcastReceiver batteryReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            showBattery(intent);
        }
    };

    private final LauncherApps.Callback packages = new LauncherApps.Callback() {
        @Override public void onPackageRemoved(String name, UserHandle user) { loadApps(); }
        @Override public void onPackageAdded(String name, UserHandle user) { loadApps(); }
        @Override public void onPackageChanged(String name, UserHandle user) { loadApps(); }
        @Override public void onPackagesAvailable(String[] names, UserHandle user, boolean replacing) { loadApps(); }
        @Override public void onPackagesUnavailable(String[] names, UserHandle user, boolean replacing) { loadApps(); }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("launcher", MODE_PRIVATE);
        launcherApps = (LauncherApps) getSystemService(LAUNCHER_APPS_SERVICE);
        sensors = (SensorManager) getSystemService(SENSOR_SERVICE);
        density = getResources().getDisplayMetrics().density;
        display = Typeface.createFromAsset(getAssets(), "space_grotesk.ttf");
        glass.palette = Palette.at(prefs.getInt("palette", 0));
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        buildScreen();
        launcherApps.registerCallback(packages, handler);
        loadApps();
    }

    @Override
    protected void onDestroy() {
        launcherApps.unregisterCallback(packages);
        super.onDestroy();
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        showBattery(registerReceiver(batteryReceiver, new IntentFilter(Intent.ACTION_BATTERY_CHANGED)));
        if (prefs.getBoolean("shine", true)) {
            Sensor gravity = sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
            if (gravity != null) sensors.registerListener(this, gravity, SensorManager.SENSOR_DELAY_UI);
        }
        handler.removeCallbacks(frame);
        handler.post(frame);
    }

    @Override
    protected void onPause() {
        resumed = false;
        handler.removeCallbacks(frame);
        sensors.unregisterListener(this);
        unregisterReceiver(batteryReceiver);
        super.onPause();
    }

    /** Pressing Home while already here returns to the first screen. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        closeDrawer();
    }

    @Override
    public void onBackPressed() {
        // A home screen has nowhere to go back to, so Back only closes the app list.
        closeDrawer();
    }

    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        grid.setNumColumns(columns());
        adapter.notifyDataSetChanged();
        refreshHome();
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        float x = Math.max(-1f, Math.min(1f, -event.values[0] / 5f));
        float y = Math.max(-1f, Math.min(1f, (6f - event.values[1]) / 5f));
        glass.lightX += (x - glass.lightX) * 0.15f;
        glass.lightY += (y - glass.lightY) * 0.15f;
        long now = SystemClock.uptimeMillis();
        if (!prefs.getBoolean("motion", true) && now - lastLightDraw > FRAME_MS) {
            lastLightDraw = now;
            glass.invalidatePanels();
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
    }

    private void drawScene() {
        if (glass.sharp == null) return;
        float time = prefs.getBoolean("motion", true) ? (SystemClock.uptimeMillis() % 3600000L) / 1000f : 4f;
        glass.render(time);
        background.invalidate();
        glass.invalidatePanels();
    }

    // ---- Screen building ----

    private int dp(float value) {
        return Math.round(value * density);
    }

    private TextView text(String value, float size, int color) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        view.setTypeface(display);
        view.setShadowLayer(dp(3), 0, dp(1), 0x80000000);
        return view;
    }

    private static LinearLayout.LayoutParams row(int width, int height, int top) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(width, height);
        params.topMargin = top;
        return params;
    }

    private void buildScreen() {
        final int match = ViewGroup.LayoutParams.MATCH_PARENT, wrap = ViewGroup.LayoutParams.WRAP_CONTENT;
        FrameLayout root = new FrameLayout(this);

        background = new View(this) {
            private final Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG);
            private final RectF full = new RectF();

            @Override
            protected void onSizeChanged(int w, int h, int oldW, int oldH) {
                glass.resize(w, h);
                full.set(0, 0, w, h);
                drawScene();
            }

            @Override
            protected void onDraw(Canvas canvas) {
                if (glass.sharp != null) canvas.drawBitmap(glass.sharp, null, full, paint);
                if (drawerOpen) canvas.drawColor(0x66000000);
            }
        };
        root.addView(background, new FrameLayout.LayoutParams(match, match));

        // Home screen
        home = new SwipeLayout(this, new SwipeLayout.Listener() {
            @Override public boolean wants(boolean up) { return true; }
            @Override public void onSwipe(boolean up) { openDrawer(!up); }
        });
        home.setOnLongClickListener(new View.OnLongClickListener() {
            @Override public boolean onLongClick(View v) { showSettings(); return true; }
        });
        homeColumn = new LinearLayout(this);
        homeColumn.setOrientation(LinearLayout.VERTICAL);
        home.addView(homeColumn, new FrameLayout.LayoutParams(match, match));

        GlassLayout clockPanel = new GlassLayout(this, glass, 32);
        LinearLayout clockText = new LinearLayout(this);
        clockText.setOrientation(LinearLayout.VERTICAL);
        clockText.setPadding(dp(24), dp(14), dp(24), dp(18));
        TextClock time = new TextClock(this);
        time.setFormat12Hour("h:mm");
        time.setFormat24Hour("HH:mm");
        time.setTextSize(64);
        time.setTextColor(0xFFFFFFFF);
        time.setTypeface(display);
        time.setIncludeFontPadding(false);
        clockText.addView(time);
        TextClock date = new TextClock(this);
        date.setFormat12Hour("EEEE, d MMMM");
        date.setFormat24Hour("EEEE, d MMMM");
        date.setTextSize(17);
        date.setTextColor(0xF2FFFFFF);
        date.setTypeface(display);
        clockText.addView(date);
        battery = text("", 13, 0xCCFFFFFF);
        clockText.addView(battery, row(wrap, wrap, dp(4)));
        clockPanel.addView(clockText, new FrameLayout.LayoutParams(match, wrap));
        TextView gear = text("⚙", 24, 0xFFFFFFFF);
        gear.setGravity(Gravity.CENTER);
        gear.setContentDescription("Launcher settings");
        gear.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { showSettings(); }
        });
        press(gear);
        clockPanel.addView(gear, new FrameLayout.LayoutParams(dp(56), dp(56), Gravity.TOP | Gravity.RIGHT));
        homeColumn.addView(clockPanel, row(match, wrap, dp(12)));

        GlassLayout searchPill = new GlassLayout(this, glass, 28);
        TextView searchLabel = text("Search apps", 16, 0xE6FFFFFF);
        searchLabel.setGravity(Gravity.CENTER_VERTICAL);
        searchLabel.setPadding(dp(22), 0, dp(22), 0);
        searchLabel.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { openDrawer(true); }
        });
        searchPill.addView(searchLabel, new FrameLayout.LayoutParams(match, match));
        press(searchLabel);
        homeColumn.addView(searchPill, row(match, dp(56), dp(12)));

        homeGrid = new LinearLayout(this);
        homeGrid.setOrientation(LinearLayout.VERTICAL);
        homeColumn.addView(homeGrid, row(match, wrap, dp(18)));
        homeColumn.addView(new View(this), new LinearLayout.LayoutParams(match, 0, 1f));

        TextView all = text("All apps", 14, 0xE6FFFFFF);
        all.setGravity(Gravity.CENTER);
        all.setPadding(dp(24), dp(10), dp(24), dp(10));
        all.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { openDrawer(false); }
        });
        press(all);
        LinearLayout.LayoutParams allParams = row(wrap, wrap, 0);
        allParams.gravity = Gravity.CENTER_HORIZONTAL;
        homeColumn.addView(all, allParams);

        GlassLayout dock = new GlassLayout(this, glass, 34);
        dockRow = new LinearLayout(this);
        dockRow.setPadding(dp(8), dp(12), dp(8), dp(12));
        dock.addView(dockRow, new FrameLayout.LayoutParams(match, wrap));
        LinearLayout.LayoutParams dockParams = row(match, wrap, dp(4));
        dockParams.bottomMargin = dp(10);
        homeColumn.addView(dock, dockParams);
        root.addView(home, new FrameLayout.LayoutParams(match, match));

        // App list
        drawer = new SwipeLayout(this, new SwipeLayout.Listener() {
            @Override public boolean wants(boolean up) { return !up && !grid.canScrollVertically(-1); }
            @Override public void onSwipe(boolean up) { closeDrawer(); }
        });
        drawerColumn = new LinearLayout(this);
        drawerColumn.setOrientation(LinearLayout.VERTICAL);
        drawer.addView(drawerColumn, new FrameLayout.LayoutParams(match, match));

        GlassLayout field = new GlassLayout(this, glass, 28);
        search = new EditText(this);
        search.setHint("Search apps");
        search.setHintTextColor(0xB3FFFFFF);
        search.setTextColor(0xFFFFFFFF);
        search.setTypeface(display);
        search.setTextSize(17);
        search.setSingleLine(true);
        search.setBackground(null);
        search.setPadding(dp(22), 0, dp(22), 0);
        search.setImeOptions(EditorInfo.IME_ACTION_GO | EditorInfo.IME_FLAG_NO_EXTRACT_UI);
        search.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) { }
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) { }
            @Override public void afterTextChanged(Editable s) { filter(); }
        });
        search.setOnEditorActionListener(new TextView.OnEditorActionListener() {
            @Override
            public boolean onEditorAction(TextView v, int action, KeyEvent event) {
                if (event != null && event.getAction() != KeyEvent.ACTION_DOWN) return true;
                if (!shown.isEmpty()) launch(shown.get(0), v);
                else searchWeb();
                return true;
            }
        });
        field.addView(search, new FrameLayout.LayoutParams(match, match));
        drawerColumn.addView(field, row(match, dp(56), dp(12)));

        webSearch = text("", 16, 0xFFFFFFFF);
        webSearch.setPadding(dp(12), dp(18), dp(12), dp(18));
        webSearch.setGravity(Gravity.CENTER);
        webSearch.setVisibility(View.GONE);
        webSearch.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { searchWeb(); }
        });
        drawerColumn.addView(webSearch, row(match, wrap, 0));

        grid = new GridView(this);
        grid.setStretchMode(GridView.STRETCH_COLUMN_WIDTH);
        grid.setVerticalSpacing(dp(18));
        grid.setSelector(android.R.color.transparent);
        grid.setVerticalScrollBarEnabled(false);
        grid.setClipToPadding(false);
        grid.setPadding(0, dp(18), 0, dp(24));
        grid.setNumColumns(columns());
        adapter = new AppAdapter();
        grid.setAdapter(adapter);
        grid.setOnScrollListener(new AbsListView.OnScrollListener() {
            @Override public void onScrollStateChanged(AbsListView view, int state) { }
            @Override public void onScroll(AbsListView view, int first, int visible, int total) {
                // With the background still, the glass has to be redrawn as it moves.
                if (!prefs.getBoolean("motion", true)) glass.invalidatePanels();
            }
        });
        drawerColumn.addView(grid, new LinearLayout.LayoutParams(match, 0, 1f));
        drawer.setVisibility(View.GONE);
        root.addView(drawer, new FrameLayout.LayoutParams(match, match));

        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                for (LinearLayout column : new LinearLayout[] {homeColumn, drawerColumn}) {
                    column.setPadding(dp(14) + insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                            dp(14) + insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
                }
                return insets;
            }
        });
        setContentView(root);
    }

    /** Buttons sink slightly into the glass while pressed. */
    private static void press(View view) {
        view.setOnTouchListener(new View.OnTouchListener() {
            @Override
            public boolean onTouch(View v, MotionEvent e) {
                int action = e.getActionMasked();
                if (action == MotionEvent.ACTION_DOWN) {
                    v.animate().scaleX(0.9f).scaleY(0.9f).setDuration(90).start();
                } else if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
                    v.animate().scaleX(1f).scaleY(1f).setDuration(180).start();
                }
                return false;
            }
        });
    }

    /** An icon on a glass tile, with its name underneath unless it sits in the dock. */
    private static final class Tile {
        LinearLayout view;
        ImageView icon;
        TextView label;
    }

    private Tile makeTile(boolean withLabel) {
        Tile tile = new Tile();
        tile.view = new LinearLayout(this);
        tile.view.setOrientation(LinearLayout.VERTICAL);
        tile.view.setGravity(Gravity.CENTER_HORIZONTAL);
        GlassLayout pad = new GlassLayout(this, glass, 20);
        tile.icon = new ImageView(this);
        pad.addView(tile.icon, new FrameLayout.LayoutParams(dp(42), dp(42), Gravity.CENTER));
        tile.view.addView(pad, new LinearLayout.LayoutParams(dp(58), dp(58)));
        if (withLabel) {
            tile.label = text("", 12, 0xFFFFFFFF);
            tile.label.setSingleLine(true);
            tile.label.setEllipsize(TextUtils.TruncateAt.END);
            tile.label.setGravity(Gravity.CENTER);
            tile.view.addView(tile.label, row(ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT, dp(6)));
        }
        press(tile.view);
        return tile;
    }

    private void bind(Tile tile, final AppEntry app) {
        // Each view gets its own copy, because one app can appear in several places.
        Drawable.ConstantState shared = app.icon.getConstantState();
        tile.icon.setImageDrawable(shared != null ? shared.newDrawable(getResources()) : app.icon);
        if (tile.label != null) tile.label.setText(app.label);
        tile.view.setContentDescription(app.label);
        tile.view.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { launch(app, v); }
        });
        tile.view.setOnLongClickListener(new View.OnLongClickListener() {
            @Override public boolean onLongClick(View v) { showAppMenu(app); return true; }
        });
    }

    private int columns() {
        int base = prefs.getInt("columns", 4);
        boolean wide = getResources().getConfiguration().screenWidthDp >= 600;
        return wide ? base + 2 : base;
    }

    /** Short screens get one row of home apps, so the dock always fits. */
    private int homeRows() {
        return getResources().getConfiguration().screenHeightDp < 640 ? 1 : 2;
    }

    // ---- Apps ----

    private void loadApps() {
        final int generation = ++loadGeneration;
        new Thread(new Runnable() {
            @Override
            public void run() {
                final ArrayList<AppEntry> found = new ArrayList<AppEntry>();
                List<LauncherActivityInfo> list = launcherApps.getActivityList(null, Process.myUserHandle());
                for (LauncherActivityInfo info : list) {
                    ComponentName name = info.getComponentName();
                    if (name.getPackageName().equals(getPackageName())) continue;
                    found.add(new AppEntry(String.valueOf(info.getLabel()), name, info.getBadgedIcon(0)));
                }
                final Collator collator = Collator.getInstance(Locale.getDefault());
                Collections.sort(found, new Comparator<AppEntry>() {
                    @Override public int compare(AppEntry a, AppEntry b) { return collator.compare(a.label, b.label); }
                });
                handler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (generation != loadGeneration || isDestroyed()) return;
                        apps.clear();
                        apps.addAll(found);
                        byKey.clear();
                        for (AppEntry app : apps) byKey.put(app.key(), app);
                        if (!prefs.contains("dock") && !apps.isEmpty()) fillFirstDock();
                        filter();
                        refreshHome();
                    }
                });
            }
        }).start();
    }

    /** The first dock holds the phone's own dialler, messages, browser and camera. */
    private void fillFirstDock() {
        Intent[] wanted = {
            new Intent(Intent.ACTION_DIAL),
            new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:")),
            new Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com")),
            new Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA),
        };
        ArrayList<String> keys = new ArrayList<String>();
        for (Intent intent : wanted) {
            ResolveInfo match = getPackageManager().resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY);
            AppEntry app = match == null ? null : findPackage(match.activityInfo.packageName);
            if (app == null) {
                for (ResolveInfo other : getPackageManager().queryIntentActivities(intent, 0)) {
                    app = findPackage(other.activityInfo.packageName);
                    if (app != null) break;
                }
            }
            if (app != null && !keys.contains(app.key())) keys.add(app.key());
        }
        save("dock", keys);
    }

    private AppEntry findPackage(String name) {
        for (AppEntry app : apps) {
            if (app.component.getPackageName().equals(name)) return app;
        }
        return null;
    }

    private ArrayList<String> saved(String list) {
        String value = prefs.getString(list, "");
        return value.length() == 0 ? new ArrayList<String>()
                : new ArrayList<String>(Arrays.asList(value.split("\n")));
    }

    private void save(String list, List<String> keys) {
        prefs.edit().putString(list, TextUtils.join("\n", keys)).apply();
    }

    private void refreshHome() {
        dockRow.removeAllViews();
        for (String key : saved("dock")) {
            AppEntry app = byKey.get(key);
            if (app == null) continue;
            Tile tile = makeTile(false);
            bind(tile, app);
            dockRow.addView(tile.view, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        }
        if (dockRow.getChildCount() == 0) {
            TextView hint = text("Hold an app in All apps to add it here", 13, 0xCCFFFFFF);
            hint.setGravity(Gravity.CENTER);
            hint.setPadding(0, dp(18), 0, dp(18));
            dockRow.addView(hint, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT));
        }

        ArrayList<View> tiles = new ArrayList<View>();
        tiles.add(primegramTile());
        int limit = columns() * homeRows();
        for (String key : saved("home")) {
            AppEntry app = byKey.get(key);
            if (app == null || tiles.size() >= limit) continue;
            Tile tile = makeTile(true);
            bind(tile, app);
            tiles.add(tile.view);
        }
        homeGrid.removeAllViews();
        LinearLayout line = null;
        for (int i = 0; i < tiles.size(); i++) {
            if (i % columns() == 0) {
                line = new LinearLayout(this);
                homeGrid.addView(line, row(ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT, i == 0 ? 0 : dp(16)));
                line.setWeightSum(columns());
            }
            line.addView(tiles.get(i), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        }
    }

    /** Opens the Primegram app when it is installed, and the website when it is not. */
    private View primegramTile() {
        Tile tile = makeTile(true);
        Drawable logo = getResources().getDrawable(R.drawable.primegram, getTheme());
        tile.icon.setImageDrawable(logo);
        tile.label.setText("Primegram X");
        tile.view.setContentDescription("Primegram X");
        tile.view.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                Intent app = getPackageManager().getLaunchIntentForPackage(PRIMEGRAM_PACKAGE);
                start(app != null ? app : new Intent(Intent.ACTION_VIEW, Uri.parse(PRIMEGRAM_WEB)));
            }
        });
        return tile.view;
    }

    private void launch(AppEntry app, View from) {
        try {
            launcherApps.startMainActivity(app.component, Process.myUserHandle(), null, null);
            hideKeyboard();
        } catch (RuntimeException e) {
            toast(app.label + " could not be opened. It may have been removed.");
            loadApps();
        }
    }

    private void start(Intent intent) {
        try {
            startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (RuntimeException e) {
            toast("No app on this phone can open that.");
        }
    }

    private void toast(String message) {
        Toast.makeText(this, message, Toast.LENGTH_LONG).show();
    }

    private void filter() {
        String query = search.getText().toString().trim().toLowerCase(Locale.getDefault());
        shown.clear();
        for (AppEntry app : apps) {
            if (query.length() == 0 || app.label.toLowerCase(Locale.getDefault()).contains(query)) shown.add(app);
        }
        adapter.notifyDataSetChanged();
        boolean nothing = shown.isEmpty() && query.length() > 0;
        webSearch.setText("No app found. Tap to search the web for “" + search.getText().toString().trim() + "”");
        webSearch.setVisibility(nothing ? View.VISIBLE : View.GONE);
    }

    private void searchWeb() {
        String query = search.getText().toString().trim();
        if (query.length() == 0) return;
        start(new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com/search?q=" + Uri.encode(query))));
    }

    private final class AppAdapter extends BaseAdapter {
        @Override public int getCount() { return shown.size(); }
        @Override public Object getItem(int position) { return shown.get(position); }
        @Override public long getItemId(int position) { return position; }

        @Override
        public View getView(int position, View recycled, ViewGroup parent) {
            Tile tile;
            if (recycled == null) {
                tile = makeTile(true);
                tile.view.setTag(tile);
            } else {
                tile = (Tile) recycled.getTag();
            }
            bind(tile, shown.get(position));
            return tile.view;
        }
    }

    // ---- Opening and closing the app list ----

    private void openDrawer(boolean typing) {
        if (drawerOpen) return;
        drawerOpen = true;
        grid.setNumColumns(columns());
        grid.setSelection(0);
        home.setVisibility(View.GONE);
        drawer.setVisibility(View.VISIBLE);
        drawer.setAlpha(0f);
        drawer.setTranslationY(dp(90));
        drawer.animate().alpha(1f).translationY(0).setDuration(220).withEndAction(new Runnable() {
            @Override public void run() { glass.invalidatePanels(); }
        }).start();
        background.invalidate();
        if (typing) {
            search.requestFocus();
            handler.postDelayed(new Runnable() {
                @Override
                public void run() {
                    InputMethodManager input = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
                    if (drawerOpen) input.showSoftInput(search, InputMethodManager.SHOW_IMPLICIT);
                }
            }, 250);
        }
    }

    private void closeDrawer() {
        if (!drawerOpen) return;
        drawerOpen = false;
        hideKeyboard();
        search.setText("");
        search.clearFocus();
        drawer.animate().cancel();
        drawer.setVisibility(View.GONE);
        home.setVisibility(View.VISIBLE);
        home.setAlpha(0f);
        home.animate().alpha(1f).setDuration(180).start();
        background.invalidate();
    }

    private void hideKeyboard() {
        InputMethodManager input = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
        input.hideSoftInputFromWindow(search.getWindowToken(), 0);
    }

    private void showBattery(Intent status) {
        if (status == null || battery == null) return;
        int level = status.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = status.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        if (level < 0 || scale <= 0) return;
        boolean charging = status.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0;
        battery.setText((charging ? "Charging, " : "Battery ") + (level * 100 / scale) + "%");
    }

    // ---- Menus ----

    private AlertDialog.Builder dialog() {
        return new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert);
    }

    private void showAppMenu(final AppEntry app) {
        final boolean docked = saved("dock").contains(app.key());
        final boolean pinned = saved("home").contains(app.key());
        String[] items = {
            docked ? "Remove from dock" : "Add to dock",
            pinned ? "Remove from home screen" : "Add to home screen",
            "App info",
            "Uninstall",
        };
        dialog().setTitle(app.label).setItems(items, new DialogInterface.OnClickListener() {
            @Override
            public void onClick(DialogInterface d, int which) {
                if (which == 0) {
                    toggle("dock", app, docked, DOCK_LIMIT, "The dock holds 5 apps. Remove one first.");
                } else if (which == 1) {
                    // One home space is always taken by Primegram X.
                    toggle("home", app, pinned, columns() * homeRows() - 1, "The home screen is full. Remove an app first.");
                } else if (which == 2) {
                    try {
                        launcherApps.startAppDetailsActivity(app.component, Process.myUserHandle(), null, null);
                    } catch (RuntimeException e) {
                        toast("App info is not available for this app.");
                    }
                } else {
                    start(new Intent(Intent.ACTION_DELETE,
                            Uri.fromParts("package", app.component.getPackageName(), null)));
                }
            }
        }).show();
    }

    private void toggle(String list, AppEntry app, boolean present, int limit, String full) {
        ArrayList<String> keys = saved(list);
        if (present) {
            keys.remove(app.key());
        } else {
            // Entries for apps that have been uninstalled should not take up space.
            ArrayList<String> installed = new ArrayList<String>();
            for (String key : keys) if (byKey.containsKey(key)) installed.add(key);
            keys = installed;
            if (keys.size() >= limit) {
                toast(full);
                return;
            }
            keys.add(app.key());
            toast(app.label + " added");
        }
        save(list, keys);
        refreshHome();
    }

    private void showSettings() {
        final boolean motion = prefs.getBoolean("motion", true);
        final boolean shine = prefs.getBoolean("shine", true);
        final int cols = prefs.getInt("columns", 4);
        String[] items = {
            "Make this my home screen",
            "Colour: " + glass.palette.name,
            "Icons per row: " + cols,
            motion ? "Moving background: on" : "Moving background: off",
            shine ? "Tilt shine: on" : "Tilt shine: off",
        };
        dialog().setTitle("Aurora Launcher").setItems(items, new DialogInterface.OnClickListener() {
            @Override
            public void onClick(DialogInterface d, int which) {
                if (which == 0) {
                    start(new Intent(Settings.ACTION_HOME_SETTINGS));
                } else if (which == 1) {
                    chooseColour();
                } else if (which == 2) {
                    prefs.edit().putInt("columns", cols == 4 ? 5 : 4).apply();
                    grid.setNumColumns(columns());
                    adapter.notifyDataSetChanged();
                    refreshHome();
                } else if (which == 3) {
                    prefs.edit().putBoolean("motion", !motion).apply();
                    handler.removeCallbacks(frame);
                    handler.post(frame);
                } else {
                    prefs.edit().putBoolean("shine", !shine).apply();
                    sensors.unregisterListener(MainActivity.this);
                    if (!shine) {
                        Sensor gravity = sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
                        if (gravity != null) {
                            sensors.registerListener(MainActivity.this, gravity, SensorManager.SENSOR_DELAY_UI);
                        }
                    } else {
                        glass.lightX = -0.4f;
                        glass.lightY = -0.7f;
                        glass.invalidatePanels();
                    }
                }
            }
        }).show();
    }

    private void chooseColour() {
        String[] names = new String[Palette.ALL.length];
        for (int i = 0; i < names.length; i++) names[i] = Palette.ALL[i].name;
        dialog().setTitle("Colour").setItems(names, new DialogInterface.OnClickListener() {
            @Override
            public void onClick(DialogInterface d, int which) {
                prefs.edit().putInt("palette", which).apply();
                glass.palette = Palette.at(which);
                drawScene();
            }
        }).show();
    }
}
