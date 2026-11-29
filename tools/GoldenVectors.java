import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Random;

/**
 * Independent oracle for the JS module: reimplements the leather dye formula in
 * Java, where float arithmetic is native 32-bit IEEE (strict since Java 17), and
 * writes expected results to test/fixtures/golden.json.
 *
 * Run from the project root: java tools/GoldenVectors.java
 */
public class GoldenVectors {
    static final String[] IDS = {"white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray",
            "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black"};
    static final int[] RGB = {0xF9FFFE, 0xF9801D, 0xC74EBD, 0x3AB3DA, 0xFED83D, 0x80C71F, 0xF38BAA, 0x474F52,
            0x9D9D97, 0x169C9C, 0x8932B8, 0x3C44AA, 0x835432, 0x5E7C16, 0xB02E26, 0x1D1D21};

    /** base < 0 means undyed armor. */
    static int mix(int[] dyes, int base, boolean useFloat) {
        int sumR = 0, sumG = 0, sumB = 0, sumMax = 0, n = 0;
        List<Integer> entries = new ArrayList<>();
        if (base >= 0) entries.add(base);
        for (int d : dyes) entries.add(RGB[d]);
        for (int c : entries) {
            int r = (c >> 16) & 0xFF, g = (c >> 8) & 0xFF, b = c & 0xFF;
            sumMax += Math.max(r, Math.max(g, b));
            sumR += r;
            sumG += g;
            sumB += b;
            n++;
        }
        int r = sumR / n, g = sumG / n, b = sumB / n;
        if (useFloat) {
            float f = (float) sumMax / (float) n;
            float f1 = (float) Math.max(r, Math.max(g, b));
            r = (int) ((float) r * f / f1);
            g = (int) ((float) g * f / f1);
            b = (int) ((float) b * f / f1);
        } else {
            double f = (double) sumMax / n;
            double f1 = Math.max(r, Math.max(g, b));
            r = (int) (r * f / f1);
            g = (int) (g * f / f1);
            b = (int) (b * f / f1);
        }
        return (r << 16) | (g << 8) | b;
    }

    record Case(String note, int[] dyes, int base) {}

    static void floatSensitive(List<Case> out, int[] cur, int len, int start) {
        if (len > 0) {
            int[] d = Arrays.copyOf(cur, len);
            if (mix(d, -1, true) != mix(d, -1, false)) out.add(new Case("float-sensitive", d, -1));
        }
        if (len == 8) return;
        for (int i = start; i < 16; i++) {
            cur[len] = i;
            floatSensitive(out, cur, len + 1, i);
        }
    }

    static int[] randomDyes(Random rnd) {
        int[] d = new int[1 + rnd.nextInt(8)];
        for (int k = 0; k < d.length; k++) d[k] = rnd.nextInt(16);
        return d;
    }

    static String hex(int c) {
        return String.format("\"#%06X\"", c);
    }

    public static void main(String[] args) throws IOException {
        List<Case> cases = new ArrayList<>();
        for (int i = 0; i < 16; i++) cases.add(new Case("single dye", new int[]{i}, -1));
        floatSensitive(cases, new int[8], 0, 0);
        Random rnd = new Random(20261128L);
        for (int k = 0; k < 300; k++) cases.add(new Case("random undyed", randomDyes(rnd), -1));
        for (int k = 0; k < 200; k++) cases.add(new Case("random retint", randomDyes(rnd), rnd.nextInt(1 << 24)));
        for (int base : new int[]{0x000000, 0xFFFFFF, 0xA06540}) {
            for (int i = 0; i < 16; i++) cases.add(new Case("edge base", new int[]{i}, base));
        }

        StringBuilder json = new StringBuilder("{\n  \"generatedBy\": \"tools/GoldenVectors.java (Java float32 oracle)\",\n  \"cases\": [\n");
        for (int k = 0; k < cases.size(); k++) {
            Case c = cases.get(k);
            json.append("    {\"note\": \"").append(c.note()).append("\", \"dyes\": [");
            for (int j = 0; j < c.dyes().length; j++) {
                if (j > 0) json.append(", ");
                json.append('"').append(IDS[c.dyes()[j]]).append('"');
            }
            json.append("], \"base\": ").append(c.base() < 0 ? "null" : hex(c.base()));
            json.append(", \"color\": ").append(hex(mix(c.dyes(), c.base(), true)));
            int d = mix(c.dyes(), c.base(), false);
            if (d != mix(c.dyes(), c.base(), true)) json.append(", \"doubleWouldGive\": ").append(hex(d));
            json.append(k + 1 < cases.size() ? "},\n" : "}\n");
        }
        json.append("  ]\n}\n");

        Path out = Path.of("test", "fixtures", "golden.json");
        Files.createDirectories(out.getParent());
        Files.writeString(out, json.toString(), StandardCharsets.UTF_8);
        System.out.println("Wrote " + cases.size() + " cases to " + out);
    }
}
