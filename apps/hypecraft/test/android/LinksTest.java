import android.net.Uri;
import java.lang.reflect.Method;

/** Checks which links the HypeCraft app keeps inside, and how it takes the sign-in key back from the browser. */
public class LinksTest {
    static int failed = 0, passed = 0;
    static void check(String name, Object got, Object want) {
        boolean ok = want == null ? got == null : want.equals(got);
        if (ok) passed++; else failed++;
        System.out.println((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "  got=" + got + " want=" + want));
    }
    public static void main(String[] a) throws Exception {
        Class<?> c = Class.forName("ke.co.primegramx.hypecraft.MainActivity");
        Method ours = c.getDeclaredMethod("ours", Uri.class); ours.setAccessible(true);
        Method signin = c.getDeclaredMethod("signinUrl", Uri.class); signin.setAccessible(true);
        java.lang.reflect.Field hf = c.getDeclaredField("HOME"); hf.setAccessible(true);
        String home = (String) hf.get(null);
        check("home is the live store", home, "https://auroraprime.co.ke/hypecraft/");

        check("store stays in the app", ours.invoke(null, Uri.parse("https://auroraprime.co.ke/hypecraft/?paid=BZ-ABCDEF123456")), true);
        check("www store stays in the app", ours.invoke(null, Uri.parse("https://www.auroraprime.co.ke/hypecraft/")), true);
        check("vercel store stays in the app", ours.invoke(null, Uri.parse("https://aurora-empire.vercel.app/hypecraft/")), true);
        check("old /market/ address stays in the app", ours.invoke(null, Uri.parse("https://auroraprime.co.ke/market/?paid=BZ-ABCDEF123456")), true);
        check("Aurora AI sign-in opens in the browser", ours.invoke(null, Uri.parse("https://auroraprime.co.ke/ai/?return=hypecraft-app")), false);
        check("Primegram sign-in opens in the browser", ours.invoke(null, Uri.parse("https://primegramx.co.ke/connect")), false);
        check("plain http is never trusted", ours.invoke(null, Uri.parse("http://auroraprime.co.ke/hypecraft/")), false);
        check("look-alike host is not ours", ours.invoke(null, Uri.parse("https://auroraprime.co.ke.evil.com/hypecraft/")), false);

        check("sign-in link opens the store with the key", signin.invoke(null, Uri.parse("hypecraft://signin?account=eyJ0b2tlbiI6IkFBQUEifQ")),
              "https://auroraprime.co.ke/hypecraft/?signin=1#ae-account=eyJ0b2tlbiI6IkFBQUEifQ");
        check("a damaged key just opens the store", signin.invoke(null, Uri.parse("hypecraft://signin?account=%3Cscript%3E")), home);
        check("no key just opens the store", signin.invoke(null, Uri.parse("hypecraft://signin")), home);
        check("other hypecraft links are not sign-ins", signin.invoke(null, Uri.parse("hypecraft://other?account=abc")), null);
        check("web links are not sign-ins", signin.invoke(null, Uri.parse("https://auroraprime.co.ke/hypecraft/")), null);
        check("nothing is not a sign-in", signin.invoke(null, (Object) null), null);

        System.out.println(passed + " passed, " + failed + " failed");
        if (failed > 0) System.exit(1);
    }
}
