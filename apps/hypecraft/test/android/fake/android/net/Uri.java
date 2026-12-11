package android.net;

/** Stand-in for Android's Uri on a plain JVM (the parts MainActivity uses), backed by java.net.URI. */
public class Uri {
    private final java.net.URI u;
    private Uri(java.net.URI u) { this.u = u; }
    public static Uri parse(String s) { return new Uri(java.net.URI.create(s)); }
    public String getScheme() { return u.getScheme(); }
    public String getHost() { return u.getHost(); }
    public String getPath() { return u.getPath(); }
    public String getQueryParameter(String key) {
        String q = u.getRawQuery();
        if (q == null) return null;
        for (String part : q.split("&")) {
            int i = part.indexOf('=');
            String k = i < 0 ? part : part.substring(0, i);
            if (k.equals(key)) return i < 0 ? "" : java.net.URLDecoder.decode(part.substring(i + 1), java.nio.charset.StandardCharsets.UTF_8);
        }
        return null;
    }
    @Override public String toString() { return u.toString(); }
}
