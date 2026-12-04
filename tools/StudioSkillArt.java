package game;

import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import javax.microedition.lcdui.Graphics;
import javax.microedition.lcdui.Image;

public final class StudioSkillArt {
    private static final String ROOT = "/data/studio/skill-";
    private static final int ICON = 14, TILE = 64, COLUMNS = 4;
    private static final int[][] clips = new int[128][];
    private static final Image[] icons = new Image[128];
    private static final boolean[] hasIcon = new boolean[128];
    private static final char TAG = '\u0001';
    private static boolean loaded, replace;
    private static byte[] aliases;
    private static Image atlas;
    private static int lastSkill = -1, startX, startY, endX, endY, count, duration;
    private static long start;

    private StudioSkillArt() {}

    private static String resource(int id, String suffix) {
        return ROOT.concat(String.valueOf(id)).concat(suffix);
    }

    private static void loadCatalog() {
        if (loaded) return;
        loaded = true;
        InputStream raw = new StudioSkillArt().getClass().getResourceAsStream("/data/studio/skill-art.mid");
        if (raw == null) return;
        DataInputStream input = new DataInputStream(raw);
        try {
            int entries = input.readUnsignedByte();
            for (int i = 0; i < entries; i++) {
                int id = input.readUnsignedByte();
                if (id >= clips.length) return;
                hasIcon[id] = input.readUnsignedByte() != 0;
                int placement = input.readUnsignedByte();
                int frames = input.readUnsignedByte();
                int frameMs = input.readUnsignedShort();
                if (frames > 0 && frameMs > 0) clips[id] = new int[]{placement, frames, frameMs};
            }
            aliases = new byte[3 * input.readUnsignedShort()];
            input.readFully(aliases);
        } catch (IOException ignored) {
            // A missing or unreadable resource leaves the original art available.
        } finally {
            try { input.close(); } catch (IOException ignored) {}
        }
    }

    public static String label(String text, int id) {
        loadCatalog();
        if (id < 0 || id >= hasIcon.length || !hasIcon[id]) return text;
        return new String(new char[]{TAG, (char)(id + 1)}).concat(text);
    }

    private static int iconId(String text) {
        if (text.length() < 2 || text.charAt(0) != TAG) return -1;
        int id = text.charAt(1) - 1;
        return id >= 0 && id < hasIcon.length && hasIcon[id] ? id : -1;
    }

    public static String clean(String text) {
        return iconId(text) < 0 ? text : text.substring(2);
    }

    public static int iconSpace(String text) {
        return iconId(text) < 0 ? 0 : ICON + 3;
    }

    public static void icon(Graphics graphics, String text, int x, int y, int height) {
        int id = iconId(text);
        if (id < 0) return;
        if (icons[id] == null) {
            try {
                icons[id] = Image.createImage(resource(id, "-icon.png"));
            } catch (IOException | IllegalArgumentException ignored) {
                hasIcon[id] = false;
                return;
            }
        }
        graphics.drawImage(icons[id], x + 1, y + (height - ICON) / 2, Graphics.TOP | Graphics.LEFT);
    }

    public static void begin(int id, int species, int templateId, int fromX, int fromY, int toX, int toY) {
        loadCatalog();
        replace = false;
        duration = 0;
        if (id < 0 || id >= clips.length) return;
        int visualId = clips[id] != null ? id : templateId;
        if (aliases != null) {
            for (int i = 0; i < aliases.length; i += 3) {
                if (aliases[i] == species && (aliases[i + 1] & 255) == id) {
                    visualId = aliases[i + 2] & 255;
                    break;
                }
            }
        }
        if (visualId < 0 || visualId >= clips.length || clips[visualId] == null) return;
        if (lastSkill != visualId) {
            lastSkill = -1;
            atlas = null;
            try {
                atlas = Image.createImage(resource(visualId, "-effect.png"));
            } catch (IOException | IllegalArgumentException ignored) {
                return;
            }
            lastSkill = visualId;
        }
        int[] clip = clips[visualId];
        count = clip[1];
        duration = count * clip[2];
        startX = clip[0] == 2 ? toX : fromX;
        startY = (clip[0] == 2 ? toY : fromY) - 24;
        endX = clip[0] == 1 ? toX : startX;
        endY = clip[0] == 1 ? toY - 24 : startY;
        start = System.currentTimeMillis();
        replace = atlas != null;
    }

    public static boolean playing(int phase) {
        return phase == 7 && replace && System.currentTimeMillis() - start < duration;
    }

    public static boolean replaceOriginal(int phase) {
        return phase == 7 && replace;
    }

    public static void draw(Graphics graphics, int phase) {
        if (!playing(phase)) return;
        int elapsed = Math.max(0, (int)(System.currentTimeMillis() - start));
        int index = Math.min(count - 1, elapsed * count / duration);
        int x = startX + (endX - startX) * elapsed / duration;
        int y = startY + (endY - startY) * elapsed / duration;
        graphics.drawRegion(atlas, index % COLUMNS * TILE, index / COLUMNS * TILE, TILE, TILE,
            0, x, y, Graphics.HCENTER | Graphics.VCENTER);
    }
}
