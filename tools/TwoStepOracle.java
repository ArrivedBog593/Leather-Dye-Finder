import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Random;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/**
 * Brute-force oracle for the two-step search. Evaluates every pair
 * (1-step color as base, 1–8 dye second step), about 4.5e11 crafts, on all
 * cores, and records exact results for a fixed sample of target colors in
 * test/fixtures/two-step.json. Same float32 formula as GoldenVectors.java.
 *
 * Bases use their cheapest 1-step recipe (fewest dyes), so a target's 2-step
 * minimum is min(count(base) + dyes in step 2).
 *
 * Run from the project root (about 10 minutes on 12 cores):
 *   java -Xmx8g tools/TwoStepOracle.java
 */
public class TwoStepOracle {
    static final String[] IDS = {"white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray",
            "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black"};
    static final int[] RGB = {0xF9FFFE, 0xF9801D, 0xC74EBD, 0x3AB3DA, 0xFED83D, 0x80C71F, 0xF38BAA, 0x474F52,
            0x9D9D97, 0x169C9C, 0x8932B8, 0x3C44AA, 0x835432, 0x5E7C16, 0xB02E26, 0x1D1D21};
    static final int COMBOS = 735_470;
    static final int RANDOM_TARGETS = 1000;
    static final int MAX_UNREACHABLE_CASES = 100;

    static final int[] dR = new int[16], dG = new int[16], dB = new int[16], dM = new int[16];
    static final int[] sR = new int[COMBOS], sG = new int[COMBOS], sB = new int[COMBOS], sM = new int[COMBOS];
    static final int[] sN = new int[COMBOS], sPacked = new int[COMBOS];
    static int combos = 0;

    static int mix(int sumR, int sumG, int sumB, int sumMax, int n) {
        int r = sumR / n, g = sumG / n, b = sumB / n;
        float f = (float) sumMax / (float) n;
        float f1 = (float) Math.max(r, Math.max(g, b));
        return ((int) ((float) r * f / f1) << 16) | ((int) ((float) g * f / f1) << 8) | (int) ((float) b * f / f1);
    }

    static void enumerate(int start, int depth, int r, int g, int b, int m, int packed) {
        for (int i = start; i < 16; i++) {
            int c = combos++;
            sR[c] = r + dR[i];
            sG[c] = g + dG[i];
            sB[c] = b + dB[i];
            sM[c] = m + dM[i];
            sN[c] = depth + 1;
            sPacked[c] = packed | (i << (4 * depth));
            if (depth + 1 < 8) enumerate(i, depth + 1, sR[c], sG[c], sB[c], sM[c], sPacked[c]);
        }
    }

    /** Result of one task: solution counts at this level plus the hits themselves. */
    record Partial(int[] counts, List<long[]> hits) {}

    public static void main(String[] args) throws Exception {
        for (int i = 0; i < 16; i++) {
            dR[i] = (RGB[i] >> 16) & 0xFF;
            dG[i] = (RGB[i] >> 8) & 0xFF;
            dB[i] = RGB[i] & 0xFF;
            dM[i] = Math.max(dR[i], Math.max(dG[i], dB[i]));
        }
        enumerate(0, 0, 0, 0, 0, 0, 0);

        // Cheapest 1-step dye count per color (0 = unreachable in one step).
        byte[] best1 = new byte[1 << 24];
        for (int c = 0; c < combos; c++) {
            int color = mix(sR[c], sG[c], sB[c], sM[c], sN[c]);
            if (best1[color] == 0 || sN[c] < best1[color]) best1[color] = (byte) sN[c];
        }
        int[][] basesByCount = new int[9][];
        for (int k = 1; k <= 8; k++) {
            final int kk = k;
            basesByCount[k] = java.util.stream.IntStream.range(0, 1 << 24).filter(c -> best1[c] == kk).toArray();
        }
        int[][] combosBySize = new int[9][];
        for (int m = 1; m <= 8; m++) {
            final int mm = m;
            combosBySize[m] = java.util.stream.IntStream.range(0, combos).filter(c -> sN[c] == mm).toArray();
        }

        // Fixed sample: the user's test color, then uniform random colors.
        LinkedHashSet<Integer> sample = new LinkedHashSet<>();
        sample.add(0xA6352D);
        Random rnd = new Random(20261128L);
        while (sample.size() < RANDOM_TARGETS + 1) sample.add(rnd.nextInt(1 << 24));
        int[] targets = sample.stream().mapToInt(Integer::intValue).toArray();
        int[] targetIndex = new int[1 << 24];
        Arrays.fill(targetIndex, -1);
        long[] isTarget = new long[1 << 18];
        for (int i = 0; i < targets.length; i++) {
            targetIndex[targets[i]] = i;
            isTarget[targets[i] >>> 6] |= 1L << (targets[i] & 63);
        }

        long[] solutions = new long[targets.length];
        int[] minTotal = new int[targets.length];
        List<List<long[]>> minimal = new ArrayList<>();
        for (int i = 0; i < targets.length; i++) minimal.add(new ArrayList<>());

        int threads = Runtime.getRuntime().availableProcessors();
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        long t0 = System.nanoTime();
        for (int total = 2; total <= 16; total++) {
            List<Callable<Partial>> tasks = new ArrayList<>();
            for (int k = Math.max(1, total - 8); k <= Math.min(8, total - 1); k++) {
                int[] bases = basesByCount[k];
                int[] step2 = combosBySize[total - k];
                int n = total - k + 1;
                int chunk = Math.max(1, bases.length / (threads * 4));
                for (int from = 0; from < bases.length; from += chunk) {
                    final int lo = from, hi = Math.min(bases.length, from + chunk);
                    tasks.add(() -> {
                        int[] counts = new int[targets.length];
                        List<long[]> hits = new ArrayList<>();
                        for (int bi = lo; bi < hi; bi++) {
                            int base = bases[bi];
                            int r = (base >> 16) & 0xFF, g = (base >> 8) & 0xFF, b = base & 0xFF;
                            int max = Math.max(r, Math.max(g, b));
                            for (int c : step2) {
                                int out = mix(r + sR[c], g + sG[c], b + sB[c], max + sM[c], n);
                                if ((isTarget[out >>> 6] & (1L << (out & 63))) != 0) {
                                    int ti = targetIndex[out];
                                    counts[ti]++;
                                    if (minTotal[ti] == 0) hits.add(new long[]{ti, base, c});
                                }
                            }
                        }
                        return new Partial(counts, hits);
                    });
                }
            }
            int[] level = new int[targets.length];
            for (Future<Partial> future : pool.invokeAll(tasks)) {
                Partial p = future.get();
                for (int i = 0; i < targets.length; i++) level[i] += p.counts()[i];
                for (long[] h : p.hits()) minimal.get((int) h[0]).add(h);
            }
            for (int i = 0; i < targets.length; i++) {
                solutions[i] += level[i];
                if (minTotal[i] == 0 && level[i] > 0) minTotal[i] = total;
            }
            System.out.printf("total %2d dyes done at %.0fs%n", total, (System.nanoTime() - t0) / 1e9);
        }
        pool.shutdown();

        StringBuilder json = new StringBuilder();
        json.append("{\n  \"generatedBy\": \"tools/TwoStepOracle.java (brute force over every base x step-2 pair)\",\n");
        json.append("  \"cases\": [\n");
        List<String> cases = new ArrayList<>();
        int unreachable = 0;
        for (int i = 0; i < targets.length; i++) {
            if (minTotal[i] == 0 && (i > 0 && unreachable++ >= MAX_UNREACHABLE_CASES)) continue;
            StringBuilder c = new StringBuilder("    {\"color\": ").append(hex(targets[i]));
            c.append(", \"oneStepDyes\": ").append(best1[targets[i]] == 0 ? "null" : String.valueOf(best1[targets[i]]));
            if (minTotal[i] == 0) {
                c.append(", \"twoStep\": null}");
            } else {
                List<String> recipes = new ArrayList<>();
                for (long[] h : minimal.get(i)) {
                    int combo = (int) h[2];
                    StringBuilder rcp = new StringBuilder("{\"base\": ").append(hex((int) h[1])).append(", \"step2\": [");
                    for (int d = 0; d < sN[combo]; d++) {
                        if (d > 0) rcp.append(", ");
                        rcp.append('"').append(IDS[(sPacked[combo] >>> (4 * d)) & 0xF]).append('"');
                    }
                    recipes.add(rcp.append("]}").toString());
                }
                recipes.sort(null);
                c.append(", \"twoStep\": {\"minTotal\": ").append(minTotal[i]);
                c.append(", \"solutions\": ").append(solutions[i]);
                c.append(", \"minimal\": [").append(String.join(", ", recipes)).append("]}}");
            }
            cases.add(c.toString());
        }
        json.append(String.join(",\n", cases)).append("\n  ]\n}\n");
        Path out = Path.of("test", "fixtures", "two-step.json");
        Files.createDirectories(out.getParent());
        Files.writeString(out, json.toString(), StandardCharsets.UTF_8);
        System.out.println("Wrote " + cases.size() + " cases to " + out);
    }

    static String hex(int color) {
        return String.format("\"#%06X\"", color);
    }
}
