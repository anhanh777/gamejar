import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const SUPABASE_URL = 'https://dpervjtuzoayaszgxnsy.supabase.co';
const SUPABASE_KEY = 'sb_publishable_g74dIEflAxN6-xyRRPmZUA_Q_mwhRWs';

const RAW_UNPACKED = 'e:/modgame/raw_unpacked';
const EXTRACTED_SCRIPT = 'e:/modgame/extracted/script';
const BUILD_DIR = 'e:/modgame/work/jar_build';
const OUT_JAR = 'e:/modgame/vqsv-modded.jar';

class BinWriter {
  constructor() {
    this.chunks = [];
  }
  writeI8(v) {
    const b = Buffer.alloc(1);
    b.writeInt8(v, 0);
    this.chunks.push(b);
  }
  writeU8(v) {
    const b = Buffer.alloc(1);
    b.writeUInt8(v & 0xff, 0);
    this.chunks.push(b);
  }
  writeI16(v) {
    const b = Buffer.alloc(2);
    b.writeInt16BE(Math.max(-32768, Math.min(32767, v | 0)), 0);
    this.chunks.push(b);
  }
  writeU16(v) {
    const b = Buffer.alloc(2);
    b.writeUInt16BE(v & 0xffff, 0);
    this.chunks.push(b);
  }
  toBuffer() {
    return Buffer.concat(this.chunks);
  }
}

function encodeStringArrays(rows) {
  const w = new BinWriter();
  w.writeI16(rows.length);
  for (const row of rows) {
    w.writeI16(row.length);
    for (const str of row) {
      const s = String(str ?? '');
      if (s.length < 255) {
        w.writeU8(s.length);
      } else {
        w.writeU8(255);
        w.writeI16(s.length);
      }
      for (let k = 0; k < s.length; k++) {
        w.writeU16(s.charCodeAt(k));
      }
    }
  }
  return w.toBuffer();
}

function encodeShortArrays(w, rows) {
  w.writeI16(rows.length);
  for (const row of rows) {
    w.writeI16(row.length);
    for (const val of row) {
      w.writeI16(val);
    }
  }
}

function encodeDb(tables) {
  const w = new BinWriter();
  for (let t = 0; t < 9; t++) {
    encodeShortArrays(w, tables[t] || []);
  }
  return w.toBuffer();
}

function encodeMap(map) {
  const w = new BinWriter();
  const ver = map.version === 1 && map.width <= 127 && map.height <= 127 ? 1 : 2;
  w.writeI8(ver);
  w.writeI8(map.tilesetId ?? 0);
  if (ver === 1) {
    w.writeI8(map.width);
    w.writeI8(map.height);
  } else {
    w.writeI16(map.width);
    w.writeI16(map.height);
  }
  w.writeI8(map.tileSize || 16);
  w.writeI8(map.layers.length);

  for (let i = 0; i < map.layers.length; i++) {
    const layer = map.layers[i];
    w.writeI8(i);
    w.writeI8(layer.type);
    if (layer.type === 0 || layer.type === 1) {
      const cells = [];
      for (let ty = 0; ty < map.height; ty++) {
        for (let tx = 0; tx < map.width; tx++) {
          const val = layer.grid?.[ty]?.[tx] ?? -1;
          if (val !== -1) cells.push([tx, ty, val]);
        }
      }
      w.writeI16(cells.length);
      for (const [tx, ty, val] of cells) {
        if (ver === 1) {
          w.writeI8(tx);
          w.writeI8(ty);
        } else {
          w.writeI16(tx);
          w.writeI16(ty);
        }
        w.writeI16(val);
      }
    } else {
      const objs = layer.objects || [];
      w.writeI16(objs.length);
      for (const obj of objs) {
        if (ver === 1) {
          w.writeI8(obj.x);
          w.writeI8(obj.y);
        } else {
          w.writeI16(obj.x);
          w.writeI16(obj.y);
        }
        const packed = (obj.tileIdx & 0xfff) | (((obj.transform ?? 0) & 0x7) << 12);
        w.writeI16(packed);
      }
    }
  }
  return w.toBuffer();
}

async function loadMods(argPath) {
  if (argPath && fs.existsSync(argPath)) {
    console.log(`Reading mods from local file: ${argPath}`);
    return JSON.parse(fs.readFileSync(argPath, 'utf8'));
  }
  console.log('Fetching latest mods from Supabase Cloud...');
  const res = await fetch(`${SUPABASE_URL}/rest/v1/game_mods?id=eq.vqsv_main&select=data`, {
    headers: {
      apikey: SUPABASE_KEY,
    },
  });
  if (!res.ok) {
    console.warn(`Warning: Supabase fetch returned ${res.status} (${await res.text()}). Packing with base data.`);
    return null;
  }
  const rows = await res.json();
  if (!rows?.[0]?.data) {
    console.log('No Cloud mods found yet — packing with base extracted data.');
    return null;
  }
  console.log('Loaded Cloud mods from Supabase!');
  return rows[0].data;
}

async function main() {
  const argPath = process.argv[2];
  const mods = await loadMods(argPath);

  // 1. Copy clean raw_unpacked (keeps 100% original .class, ui/, tex/, img/, spr/)
  fs.rmSync(BUILD_DIR, { recursive: true, force: true });
  fs.cpSync(RAW_UNPACKED, BUILD_DIR, { recursive: true });

  const chs = JSON.parse(fs.readFileSync(`${EXTRACTED_SCRIPT}/chs.json`, 'utf8'));
  const npcDialog = JSON.parse(fs.readFileSync(`${EXTRACTED_SCRIPT}/npcDialog.json`, 'utf8'));
  const db = JSON.parse(fs.readFileSync(`${EXTRACTED_SCRIPT}/db.json`, 'utf8'));

  if (mods) {
    // Patch original Pets (table 0)
    if (Array.isArray(mods.pets)) {
      for (const pet of mods.pets) {
        if (pet.id >= 0 && pet.id < db[0].length) {
          const row = db[0][pet.id];
          if (pet.name && row[0] >= 0 && row[0] < chs.length) chs[row[0]] = pet.name;
          row[1] = pet.element ?? row[1];
          row[4] = Math.max(1, Math.round((pet.hp ?? 40) / 10));
          row[5] = Math.max(1, Math.round((pet.atk ?? 10) / 2));
          row[6] = Math.max(1, Math.round((pet.def ?? 10) / 2));
          row[8] = Math.max(1, Math.round((pet.spd ?? 5) / 3));
        }
      }
    }

    // Patch original Items (tables 3, 4, 6, 7)
    if (Array.isArray(mods.items)) {
      let cursor = 0;
      const patchGroup = (tableIdx, priceCol, powerCol, nameCol) => {
        for (const row of db[tableIdx] || []) {
          const item = mods.items[cursor++];
          if (!item) continue;
          if (item.name && row[nameCol] >= 0 && row[nameCol] < chs.length) {
            chs[row[nameCol]] = item.name;
          }
          if (priceCol >= 0 && priceCol < row.length) row[priceCol] = item.price ?? row[priceCol];
          if (powerCol >= 0 && powerCol < row.length) row[powerCol] = item.power ?? row[powerCol];
        }
      };
      patchGroup(3, 6, 4, 0); // consumables
      patchGroup(4, 6, 3, 0); // capture balls
      patchGroup(6, 4, 3, 0); // equipment
      patchGroup(7, -1, 2, 0); // key items
    }

    // Patch edited NPC dialogs
    if (mods.editedDialogs) {
      for (const [idxStr, lines] of Object.entries(mods.editedDialogs)) {
        const idx = Number(idxStr);
        if (idx >= 0 && idx < npcDialog.length && Array.isArray(lines)) {
          npcDialog[idx] = lines;
        }
      }
    }

    // Patch edited Maps
    if (mods.editedMaps) {
      for (const [idStr, mapData] of Object.entries(mods.editedMaps)) {
        const mapFile = `${BUILD_DIR}/data/map/map_${idStr}.mid`;
        if (fs.existsSync(mapFile)) {
          fs.writeFileSync(mapFile, encodeMap(mapData));
          console.log(`Patched map_${idStr}.mid`);
        }
      }
    }
  }

  // Write patched script binaries
  fs.writeFileSync(`${BUILD_DIR}/data/script/chs.mid`, encodeStringArrays(chs.map((s) => [s])));
  fs.writeFileSync(`${BUILD_DIR}/data/script/npcDialog.mid`, encodeStringArrays(npcDialog));
  fs.writeFileSync(`${BUILD_DIR}/data/script/db.mid`, encodeDb(db));

  // Repackage into vqsv-modded.jar using jar.exe
  execSync(`jar cfm "${OUT_JAR}" META-INF/MANIFEST.MF .`, {
    cwd: BUILD_DIR,
    stdio: 'inherit',
  });
  console.log(`SUCCESS: Built ${OUT_JAR} (original Java UI preserved, Web data applied)!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
