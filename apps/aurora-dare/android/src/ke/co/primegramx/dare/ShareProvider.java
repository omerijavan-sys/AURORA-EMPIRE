package ke.co.primegramx.dare;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

/** Lends exactly one file, the latest dare video, to the app the player chooses to share with. */
public class ShareProvider extends ContentProvider {
    static final String MP4 = "aurora-dare.mp4";
    static final String WEBM = "aurora-dare.webm";

    static Uri uri(String name) {
        return Uri.parse("content://ke.co.primegramx.dare.share/" + name);
    }

    static File file(Context context, String name) {
        return new File(context.getCacheDir(), name);
    }

    private static boolean known(Uri uri) {
        String name = uri.getLastPathSegment();
        return MP4.equals(name) || WEBM.equals(name);
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!known(uri) || !"r".equals(mode)) {
            throw new FileNotFoundException("Not available");
        }
        return ParcelFileDescriptor.open(file(getContext(), uri.getLastPathSegment()), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] args, String order) {
        if (!known(uri)) {
            return null;
        }
        String[] columns = projection != null ? projection
                : new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor cursor = new MatrixCursor(columns);
        Object[] row = new Object[columns.length];
        for (int i = 0; i < columns.length; i++) {
            if (OpenableColumns.DISPLAY_NAME.equals(columns[i])) {
                row[i] = uri.getLastPathSegment();
            } else if (OpenableColumns.SIZE.equals(columns[i])) {
                row[i] = file(getContext(), uri.getLastPathSegment()).length();
            }
        }
        cursor.addRow(row);
        return cursor;
    }

    @Override
    public String getType(Uri uri) {
        return WEBM.equals(uri.getLastPathSegment()) ? "video/webm" : "video/mp4";
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        throw new UnsupportedOperationException();
    }

    @Override
    public int delete(Uri uri, String selection, String[] args) {
        throw new UnsupportedOperationException();
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] args) {
        throw new UnsupportedOperationException();
    }
}
