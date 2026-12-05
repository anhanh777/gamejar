package game;

import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.io.InputStream;

public final class StudioMounts {
    private static final int STOCK = 4;
    private static final short[][] data = load("/data/studio/mounts.mid");
    private static final short[][] roomRules = load("/data/studio/mount-rooms.mid");
    private static int page;
    private static boolean reopen;

    private StudioMounts() {}

    private static short[][] load(String path) {
        InputStream resource = new StudioMounts().getClass().getResourceAsStream(path);
        if (resource == null) return new short[0][];
        DataInputStream input = new DataInputStream(resource);
        try {
            short[][] rows = new short[input.readUnsignedByte()][];
            for (int index = 0; index < rows.length; index++) {
                short[] row = new short[input.readUnsignedShort()];
                for (int column = 0; column < row.length; column++) row[column] = input.readShort();
                rows[index] = row;
            }
            return rows;
        } catch (IOException error) {
            return new short[0][];
        } finally {
            try { input.close(); } catch (IOException ignored) {}
        }
    }

    public static byte[] extend(byte[] original) {
        byte[] mounts = new byte[STOCK + data.length];
        System.arraycopy(original, 0, mounts, 0, STOCK);
        return mounts;
    }

    public static void clearActive(byte[] mounts) {
        for (int index = 0; index < mounts.length; index++) {
            if (mounts[index] == 2) mounts[index] = 1;
        }
    }

    public static void switchMount(byte[] mounts, int slot) {
        if (slot >= STOCK) clearActive(mounts);
        else for (int index = STOCK; index < mounts.length; index++) {
            if (mounts[index] == 2) mounts[index] = 1;
        }
    }

    public static boolean owned(byte[] original, int slot, int milestone) {
        if (slot < 0) return false;
        if (slot < STOCK) return original[slot] != 0;
        int index = slot - STOCK;
        return index < data.length && milestone >= data[index][2];
    }

    public static int permissionSlot(int slot) {
        return slot < STOCK ? slot : 0;
    }

    public static boolean canRide(byte[] rules, int slot, int milestone, int scene, int room) {
        if (slot < 0) return false;
        if (slot < STOCK) return rules[slot] != 1;
        int index = slot - STOCK;
        if (index >= data.length || milestone < data[index][2]) return false;
        if (index >= roomRules.length) return rules[0] != 1;
        short[] allowed = roomRules[index];
        if (allowed.length == 1 && allowed[0] == -1) return rules[0] != 1;
        int key = (scene << 8) | room;
        for (int position = 0; position < allowed.length; position++) {
            if (allowed[position] == key) return true;
        }
        return false;
    }

    public static int sprite(int slot) {
        return slot < STOCK ? slot + 1 : data[slot - STOCK][0];
    }

    public static void openMenu() {
        if (!reopen) page = 0;
        reopen = false;
    }

    public static void changePage(int delta) {
        int pages = 1 + (data.length + STOCK - 1) / STOCK;
        page = (page + pages + delta) % pages;
        reopen = true;
    }

    public static int menuSlot(int visible) {
        return page * STOCK + visible;
    }

    public static int menuSprite(int visible) {
        int index = menuSlot(visible) - STOCK;
        return index < 0 || index >= data.length ? 260 : data[index][1];
    }

    private static String text(short[] row, int offset, int count) {
        char[] letters = new char[count];
        for (int index = 0; index < count; index++) letters[index] = (char)row[offset + index];
        return new String(letters);
    }

    public static String menuLabel(String original, int visible, int selected, int milestone) {
        if (visible != selected) return original;
        int index = menuSlot(visible) - STOCK;
        int pages = 1 + (data.length + STOCK - 1) / STOCK;
        String number = " (".concat(String.valueOf(page + 1)).concat("/").concat(String.valueOf(pages)).concat(")");
        if (index < 0) return (original.length() == 0 ? "Trang" : original).concat(number);
        if (index >= data.length) return "Trang".concat(number);
        short[] row = data[index];
        String name = text(row, 4, Math.min(row[3], 20));
        return name.concat(milestone >= row[2] ? number : " - Khóa");
    }

    public static int legacySlot(int slot) {
        return slot < STOCK ? slot : -1;
    }

    public static void saveSelection(DataOutputStream output, int slot) throws IOException {
        int index = slot - STOCK;
        if (index < 0 || index >= data.length) return;
        short[] row = data[index];
        int offset = 4 + row[3];
        output.writeUTF(text(row, offset, row.length - offset));
    }

    public static int readSelection(int original, DataInputStream input) {
        if (original >= 0 && original < STOCK) return original;
        try {
            if (input.available() == 0) return -1;
            String saved = input.readUTF();
            for (int index = 0; index < data.length; index++) {
                short[] row = data[index];
                int offset = 4 + row[3];
                if (saved.equals(text(row, offset, row.length - offset))) return index + STOCK;
            }
        } catch (IOException ignored) {}
        return -1;
    }
}
