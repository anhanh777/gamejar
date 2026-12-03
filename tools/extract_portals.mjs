import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const eventDir = new URL('../raw_unpacked/data/event/', import.meta.url);
const mapDir = new URL('../web/public/assets/map/', import.meta.url);
const rooms = new Map();

// Regular map doors are type 1, mode 1, sprite 223 in game/a.java.
for (const file of readdirSync(eventDir).filter((name) => /^scene_\d+\.mid$/.test(name))) {
  const scene = Number(file.match(/\d+/)[0]);
  const bytes = readFileSync(new URL(file, eventDir));
  let offset = 0;
  const byte = () => bytes.readInt8(offset++);
  const short = () => {
    const value = bytes.readInt16BE(offset);
    offset += 2;
    return value;
  };
  const lengths = Array.from({ length: short() }, short);
  for (const [room, length] of lengths.entries()) {
    const end = offset + length;
    const strings = short();
    for (let i = 0; i < strings; i++) {
      const characters = short();
      offset += characters * 2;
    }
    const nameLength = byte();
    offset += nameLength * 2;
    const mapId = short();
    short();
    const actors = Array.from({ length: short() }, () => {
      short();
      const type = byte();
      const sprite = short();
      short();
      const actor = { type, sprite, x: short(), y: short(), visible: byte(), mode: byte() };
      switch (type) {
        case 0: offset += 8; break;
        case 1: Object.assign(actor, { direction: byte(), scene: short(), room: short(), exit: short() }); break;
        case 2: if (short() === 1) offset += 5; break;
        case 3: offset += 7; break;
        default: throw new Error(`Unexpected actor ${type} in ${file} room ${room}`);
      }
      return actor;
    });
    if (offset > end) throw new Error(`Room ${room} overflow in ${file}`);
    rooms.set(`${scene}:${room}`, { mapId, actors });
    offset = end;
  }
}

const maps = new Map(JSON.parse(readFileSync(new URL('index.json', mapDir))).map((map) => [map.id,
  JSON.parse(readFileSync(new URL(`map_${map.id}.json`, mapDir))),
]));
const tile = (actor, map) => [
  Math.min(map.width - 1, Math.floor(actor.x / map.tileSize)),
  Math.min(map.height - 1, Math.floor(actor.y / map.tileSize)),
];
const candidates = new Map();
for (const { mapId, actors } of rooms.values()) {
  const source = maps.get(mapId);
  if (!source) continue;
  for (const actor of actors) {
    if (actor.type !== 1 || actor.sprite !== 223 || actor.mode !== 1 || actor.visible !== 1) continue;
    const destination = rooms.get(`${actor.scene}:${actor.room}`);
    const exit = destination?.actors[actor.exit];
    const target = maps.get(destination?.mapId);
    if (!exit || !target || mapId === target.id) continue;
    const [x, y] = tile(actor, source);
    if (source.layers[0]?.grid?.[y]?.[x] !== 0) continue;
    const [toX, toY] = tile(exit, target);
    const key = `${mapId}:${x}:${y}`;
    const route = [mapId, x, y, target.id, toX, toY];
    const variants = candidates.get(key) ?? [];
    if (!variants.some((entry) => entry.join() === route.join())) variants.push(route);
    candidates.set(key, variants);
  }
}

// Some story rooms reuse the same map tiles with different doors. Keep destinations
// that are unambiguous without the original story-room state.
const routes = [...candidates.values()].filter((variants) => variants.length === 1).map(([route]) => route)
  .sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]);
writeFileSync(new URL('portals.json', mapDir), `[\n${routes.map((route) => `  ${JSON.stringify(route)}`).join(',\n')}\n]\n`);
console.log(`${routes.length} regular map doors across ${new Set(routes.map(([id]) => id)).size} maps`);
