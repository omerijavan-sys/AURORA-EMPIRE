package ke.co.primegramx.launcher;

/** The colour themes a person can pick in launcher settings. */
final class Palette {
    final String name;
    final int base, first, second, third;

    private Palette(String name, int base, int first, int second, int third) {
        this.name = name;
        this.base = base;
        this.first = first;
        this.second = second;
        this.third = third;
    }

    static final Palette[] ALL = {
        new Palette("Aurora gold", 0xFF06070B, 0xFFFBBF24, 0xFFEF4444, 0xFF7C3AED),
        new Palette("Ocean", 0xFF04101A, 0xFF22D3EE, 0xFF2563EB, 0xFF14B8A6),
        new Palette("Emerald", 0xFF04110C, 0xFF34D399, 0xFF0EA5E9, 0xFFFDE68A),
        new Palette("Violet", 0xFF0C0716, 0xFFA78BFA, 0xFFF472B6, 0xFF38BDF8),
    };

    static Palette at(int index) {
        return ALL[index >= 0 && index < ALL.length ? index : 0];
    }
}
