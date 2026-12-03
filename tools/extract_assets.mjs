import fs from 'fs';
import path from 'path';

const RAW_DIR = 'e:/modgame/raw_unpacked/data';
const OUT_DIR = 'e:/modgame/extracted';

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

// CRC32 table for PNG chunk reconstruction (matching ae.java)
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[i] = c >>> 0;
}

function crc32(buf, start, len) {
  let c = 0xffffffff;
  for (let i = 0; i < len; i++) {
    c = crcTable[(c ^ buf[start + i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

class BinReader {
  constructor(buf) {
    this.buf = buf;
    this.pos = 0;
  }
  readU8() { return this.buf[this.pos++]; }
  readI8() { const v = this.buf.readInt8(this.pos); this.pos += 1; return v; }
  readI16() { const v = this.buf.readInt16BE(this.pos); this.pos += 2; return v; }
  readU16() { const v = this.buf.readUInt16BE(this.pos); this.pos += 2; return v; }
  readI32() { const v = this.buf.readInt32BE(this.pos); this.pos += 4; return v; }
  readBytes(n) { const b = this.buf.subarray(this.pos, this.pos + n); this.pos += n; return b; }
}

// Reconstruct stripped PNG from ae.f()
function reconstructPng(buf) {
  // Check if already a PNG
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return buf;
  }
  const r = new BinReader(buf);
  const chunks = [];
  const magic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  chunks.push(magic);

  function makeChunk(typeStr, dataBuf) {
    const out = Buffer.alloc(12 + dataBuf.length);
    out.writeUInt32BE(dataBuf.length, 0);
    out.write(typeStr, 4, 4, 'ascii');
    dataBuf.copy(out, 8);
    const c = crc32(out, 4, 4 + dataBuf.length);
    out.writeUInt32BE(c, 8 + dataBuf.length);
    return out;
  }

  const w = r.readI32();
  const h = r.readI32();
  const bitDepth = r.readU8();
  const colorType = r.readU8();

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w >>> 0, 0);
  ihdr.writeUInt32BE(h >>> 0, 4);
  ihdr[8] = bitDepth;
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  chunks.push(makeChunk('IHDR', ihdr));

  let idatLen = 0;
  if (colorType === 3) {
    const plteLen = r.readI32();
    const plte = r.readBytes(plteLen);
    chunks.push(makeChunk('PLTE', plte));

    const nextTag = r.readI32();
    if (nextTag === 1951551059) { // 'tRNS'
      let trnsLen = r.readU8();
      if (trnsLen === 0) trnsLen = 256;
      const transIdx = r.readU8();
      const trns = Buffer.alloc(trnsLen, 255);
      if (transIdx < trnsLen) trns[transIdx] = 0;
      chunks.push(makeChunk('tRNS', trns));
      idatLen = r.readI32();
    } else {
      idatLen = nextTag;
    }
  } else if (colorType === 6) {
    idatLen = r.readI32();
  } else {
    idatLen = r.readI32();
  }

  const idat = r.readBytes(idatLen);
  chunks.push(makeChunk('IDAT', idat));
  chunks.push(makeChunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(chunks);
}

// 1. Extract img/ -> img/*.png
ensureDir(`${OUT_DIR}/img`);
let imgCount = 0;
for (const file of fs.readdirSync(`${RAW_DIR}/img`)) {
  if (!file.endsWith('.mid')) continue;
  const buf = fs.readFileSync(`${RAW_DIR}/img/${file}`);
  const outName = file.replace(/\.mid$/, '.png');
  fs.writeFileSync(`${OUT_DIR}/img/${outName}`, buf);
  imgCount++;
}

// 2. Extract tex/ -> tex/*.png
ensureDir(`${OUT_DIR}/tex`);
let texCount = 0;
for (const file of fs.readdirSync(`${RAW_DIR}/tex`)) {
  if (!file.endsWith('.mid')) continue;
  const buf = fs.readFileSync(`${RAW_DIR}/tex/${file}`);
  const outName = file.replace(/\.mid$/, '.png');
  try {
    const png = reconstructPng(buf);
    fs.writeFileSync(`${OUT_DIR}/tex/${outName}`, png);
    texCount++;
  } catch (e) {
    console.error(`Failed tex ${file}:`, e.message);
  }
}

// 3. Copy logo & icon
ensureDir(`${OUT_DIR}/logo`);
for (const file of fs.readdirSync(`${RAW_DIR}/logo`)) {
  fs.copyFileSync(`${RAW_DIR}/logo/${file}`, `${OUT_DIR}/logo/${file}`);
}
if (fs.existsSync('e:/modgame/raw_unpacked/icon.png')) {
  fs.copyFileSync('e:/modgame/raw_unpacked/icon.png', `${OUT_DIR}/icon.png`);
}

// 4. Decode modInfo.mid & mod_*.mid
ensureDir(`${OUT_DIR}/mod`);
{
  const r = new BinReader(fs.readFileSync(`${RAW_DIR}/mod/modInfo.mid`));
  const count = r.readI8();
  const modInfo = [];
  for (let i = 0; i < count; i++) {
    const len = r.readI8();
    const arr = [];
    for (let j = 0; j < len; j++) arr.push(r.readI16());
    modInfo.push(arr);
  }
  fs.writeFileSync(`${OUT_DIR}/mod/modInfo.json`, JSON.stringify(modInfo, null, 2));
}

let modCount = 0;
for (const file of fs.readdirSync(`${RAW_DIR}/mod`)) {
  if (!/^mod_\d+\.mid$/.test(file)) continue;
  const r = new BinReader(fs.readFileSync(`${RAW_DIR}/mod/${file}`));
  const n = r.readI16();
  const tiles = [];
  for (let i = 0; i < n; i++) {
    tiles.push({
      imgSlot: r.readI8(),
      x: r.readI16(),
      y: r.readI16(),
      w: r.readI16(),
      h: r.readI16(),
    });
  }
  fs.writeFileSync(`${OUT_DIR}/mod/${file.replace('.mid', '.json')}`, JSON.stringify(tiles));
  modCount++;
}

// 5. Decode map_*.mid
ensureDir(`${OUT_DIR}/map`);
const mapSummary = [];
for (const file of fs.readdirSync(`${RAW_DIR}/map`)) {
  if (!/^map_\d+\.mid$/.test(file)) continue;
  const id = parseInt(file.match(/\d+/)[0], 10);
  const r = new BinReader(fs.readFileSync(`${RAW_DIR}/map/${file}`));
  const version = r.readI8();
  const tilesetId = r.readI8();
  const width = version === 1 ? r.readI8() : r.readI16();
  const height = version === 1 ? r.readI8() : r.readI16();
  const tileSize = r.readI8();
  const layerCount = r.readI8();

  const layers = new Array(layerCount);
  const layerTypes = new Array(layerCount);
  for (let i = 0; i < layerCount; i++) {
    const layerIdx = r.readI8();
    const layerType = r.readI8();
    layerTypes[i] = layerType;
    const itemCount = r.readI16();

    if (layerType === 0 || layerType === 1) {
      // Grid [x][y] -> convert to [y][x] or flat array for JSON
      const grid = Array.from({ length: height }, () => new Array(width).fill(-1));
      for (let k = 0; k < itemCount; k++) {
        const tx = version === 1 ? r.readI8() : r.readI16();
        const ty = version === 1 ? r.readI8() : r.readI16();
        const val = r.readI16();
        if (ty >= 0 && ty < height && tx >= 0 && tx < width) {
          grid[ty][tx] = layerType === 1 ? val : (val & 0xfff);
        }
      }
      layers[layerIdx] = { type: layerType, grid };
    } else {
      const objects = [];
      for (let k = 0; k < itemCount; k++) {
        const ox = version === 1 ? r.readI8() : r.readI16();
        const oy = version === 1 ? r.readI8() : r.readI16();
        const val = r.readI16();
        objects.push({
          tileIdx: val & 0xfff,
          x: ox,
          y: oy,
          transform: (val & 0x7000) >> 12,
        });
      }
      layers[layerIdx] = { type: layerType, objects };
    }
  }

  const mapData = { id, version, tilesetId, width, height, tileSize, layers };
  fs.writeFileSync(`${OUT_DIR}/map/map_${id}.json`, JSON.stringify(mapData));
  mapSummary.push({ id, tilesetId, width, height, tileSize, layerCount });
}
mapSummary.sort((a, b) => a.id - b.id);
fs.writeFileSync(`${OUT_DIR}/map/index.json`, JSON.stringify(mapSummary, null, 2));

// 6. Decode scripts: chs.mid, npcDialog.mid, db.mid, sprite.mid
ensureDir(`${OUT_DIR}/script`);
function readShortArrays(r) {
  const n = r.readI16();
  if (n < 0) return [];
  const res = [];
  for (let i = 0; i < n; i++) {
    const len = r.readI16();
    const row = [];
    for (let j = 0; j < len; j++) row.push(r.readI16());
    res.push(row);
  }
  return res;
}

function readStringArrays(r) {
  const n = r.readI16();
  if (n <= 0) return [];
  const res = [];
  for (let i = 0; i < n; i++) {
    const m = r.readI16();
    const row = [];
    for (let j = 0; j < m; j++) {
      let charLen = r.readU8();
      if (charLen === 255) charLen = r.readI16();
      let str = '';
      for (let k = 0; k < charLen; k++) {
        str += String.fromCharCode(r.readU16());
      }
      row.push(str);
    }
    res.push(row);
  }
  return res;
}

{
  const r = new BinReader(fs.readFileSync(`${RAW_DIR}/script/chs.mid`));
  const rows = readStringArrays(r).map(row => row.join(''));
  fs.writeFileSync(`${OUT_DIR}/script/chs.json`, JSON.stringify(rows, null, 2));
}
{
  const r = new BinReader(fs.readFileSync(`${RAW_DIR}/script/npcDialog.mid`));
  const rows = readStringArrays(r);
  fs.writeFileSync(`${OUT_DIR}/script/npcDialog.json`, JSON.stringify(rows, null, 2));
}
{
  const r = new BinReader(fs.readFileSync(`${RAW_DIR}/script/sprite.mid`));
  const rows = readShortArrays(r);
  fs.writeFileSync(`${OUT_DIR}/script/sprite.json`, JSON.stringify(rows));
}
{
  const r = new BinReader(fs.readFileSync(`${RAW_DIR}/script/db.mid`));
  const tables = [];
  for (let i = 0; i < 9; i++) tables.push(readShortArrays(r));
  fs.writeFileSync(`${OUT_DIR}/script/db.json`, JSON.stringify(tables));
}

// 7. Decode spr/spr_*_all(r)
ensureDir(`${OUT_DIR}/spr`);
function readShortBlock1(r) {
  const s2 = r.readI16();
  const n2 = r.readI16();
  if (s2 === 0) return null;
  const arr = [];
  for (let i = 0; i < s2 * n2; i++) arr.push(r.readI16());
  return arr;
}
function readShortBlock2(r) {
  const n2 = r.readI16();
  const s2 = r.readI16();
  if (n2 === 0) return null;
  const arr = [];
  for (let i = 0; i < n2; i++) {
    const n3 = r.readI16();
    const sub = [];
    for (let j = 0; j < n3 * s2; j++) sub.push(r.readI16());
    arr.push(sub);
  }
  return arr;
}

let sprCount = 0;
const defaultB = [0, 10, 3, 7, -10];
const defaultC = [[2, 0], [1, 0, 1, 1, 1, 2, 1, 3, 1, 2], [5, 0, 5, 4]];
for (const file of fs.readdirSync(`${RAW_DIR}/spr`)) {
  const m = file.match(/^spr_(\d+)_all\(r\)$/);
  if (!m) continue;
  const id = parseInt(m[1], 10);
  const r = new BinReader(fs.readFileSync(`${RAW_DIR}/spr/${file}`));
  const parts = readShortBlock1(r);
  let frames = readShortBlock2(r);
  let anims = readShortBlock2(r);
  if (id >= 86 && id <= 185 && frames && frames.length > 0) {
    frames = defaultB.map(offset => [frames[0][0], frames[0][1] + offset, frames[0][2], frames[0][3]]);
    anims = defaultC;
  }
  const box1 = readShortBlock1(r);
  const box2 = readShortBlock1(r);
  fs.writeFileSync(`${OUT_DIR}/spr/spr_${id}.json`, JSON.stringify({ id, parts, frames, anims, box1, box2 }));
  sprCount++;
}

console.log(`Extracted: ${imgCount} img, ${texCount} tex, ${modCount} mod, ${mapSummary.length} map, ${sprCount} spr`);
