package game;

import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;

public final class StudioNpcPositions {
    private static final short[] positions = load();

    private StudioNpcPositions() {}

    private static short[] load() {
        InputStream resource = StudioNpcPositions.class.getResourceAsStream("/data/studio/npc-positions.mid");
        if (resource == null) return new short[0];
        DataInputStream input = new DataInputStream(resource);
        try {
            short[] data = new short[input.readUnsignedShort() * 5];
            for (int index = 0; index < data.length; index++) data[index] = input.readShort();
            return data;
        } catch (IOException error) {
            return new short[0];
        } finally {
            try { input.close(); } catch (IOException ignored) {}
        }
    }

    public static void apply(int scene, int room, int actor, short[] record) {
        if (record[0] != 0) return;
        for (int index = 0; index < positions.length; index += 5) {
            if (positions[index] != scene || positions[index + 1] != room || positions[index + 2] != actor) continue;
            record[3] = positions[index + 3];
            record[4] = positions[index + 4];
            return;
        }
    }
}
