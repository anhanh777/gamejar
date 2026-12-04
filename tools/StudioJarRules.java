package game;

public final class StudioJarRules {
    private StudioJarRules() {}

    public static int[] learn(short[][][] db, int species, int level, byte[] known) {
        short[] pet = db[0][species];
        int tier = level >= 40 ? 4 : level >= 30 ? 3 : level >= 20 ? 2 : level >= 10 ? 1 : 0;
        short[] thresholds = db[8][pet[18]];
        int[] options = new int[db[1].length];
        int size = 0;
        for (int id = 0; id < db[1].length; id++) {
            short[] skill = db[1][id];
            if (skill[0] != pet[1] || skill.length > 11 && skill[11] != 0) continue;
            int required = -1;
            for (int i = 25; i < pet.length; i += 2) {
                if (pet[i] == id) {
                    required = pet[i + 1];
                    break;
                }
            }
            if (required == 0 || required > level || required < 0 && skill[4] > thresholds[tier]) continue;
            int index = 0;
            while (index < known.length && known[index] != id) index++;
            if (index == known.length) options[size++] = id;
        }
        if (size == 0) return null;
        int[] result = new int[size];
        System.arraycopy(options, 0, result, 0, size);
        return result;
    }

    public static int template(int skill, short[][][] db) {
        short[] row = db[1][skill];
        return row.length > 10 ? row[10] : skill;
    }

    public static int dexElement(int element) {
        return element > 6 ? 6 : element;
    }

    public static int dexElementForSpecies(int element, int species) {
        // The native bestiary uses contiguous species ranges. All appended IDs extend its last range.
        return species >= 100 ? 6 : dexElement(element);
    }

    public static int label(int element, short[][][] db) {
        int index = element + 4;
        if (index >= 4 && index < db[8].length && db[8][index].length > 0) return db[8][index][0];
        return 365 + element;
    }

    public static int starter(int species, short[][][] db) {
        short[] row = db[0][species];
        return row.length > 23 && row[23] >= 0 ? row[23] : row[1] * 10;
    }

    public static int[] giftSkills(int[] original, int species, short[][][] db) {
        short[] pet = db[0][species];
        if (pet.length <= 23 || pet[23] < 0) return original;
        int id = pet[23];
        return new int[]{1, id, db[1][id][5]};
    }

    public static int[] orEmpty(int[] skills) {
        return skills == null ? new int[0] : skills;
    }
}
