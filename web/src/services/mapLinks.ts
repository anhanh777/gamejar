import type { CustomPortal, GameMap } from '../types/game';
import { isNativeScene } from './nativeEdits';
import { loadOriginalData, readOriginalScene } from './originalData';

export type MapCell = { x: number; y: number };
type Room = ReturnType<typeof readOriginalScene>[number];
let pendingRooms: Promise<Map<number, Room[]>> | undefined;

export function loadMapLinkRooms() {
  pendingRooms ??= loadOriginalData().then((source) => {
    const byMap = new Map<number, Room[]>();
    for (const { path } of source.files) {
      if (!isNativeScene(path)) continue;
      for (const room of readOriginalScene(source.read(path))) {
        const rooms = byMap.get(room.mapId) ?? [];
        rooms.push(room);
        byMap.set(room.mapId, rooms);
      }
    }
    return byMap;
  }).catch((error) => {
    pendingRooms = undefined;
    throw error;
  });
  return pendingRooms;
}

export function sameMapCell(first: MapCell, second: MapCell) {
  return first.x === second.x && first.y === second.y;
}

export function mapLinkTileError(map: GameMap, cell: MapCell, rooms: Room[] | undefined,
  used: MapCell[]) {
  if (!rooms?.length) return 'Map #' + map.id + ' chưa có phòng trong JAR.';
  if (rooms.length !== 1) return 'Map #' + map.id + ' có nhiều phòng. Cần chọn phòng cụ thể để xuất sang JAR.';
  if (!Number.isInteger(cell.x) || !Number.isInteger(cell.y) || cell.x < 0 || cell.y < 0 ||
    cell.x >= map.width || cell.y >= map.height || map.layers[0]?.grid?.[cell.y]?.[cell.x] !== 0) {
    return 'Chọn một ô đất có thể đi qua.';
  }
  const tileSize = map.tileSize || 16;
  if (used.some((entry) => sameMapCell(entry, cell)) || rooms[0].actors.some((entry) =>
    Math.floor(entry.x / tileSize) === cell.x && Math.floor(entry.y / tileSize) === cell.y)) {
    return 'Ô này đã có cổng, điểm đáp hoặc nhân vật.';
  }
}

export function arrivalCell(portal: CustomPortal): MapCell {
  return { x: portal.toX, y: portal.toY };
}

export function adjacentMapCells({ x, y }: MapCell): MapCell[] {
  return [{ x, y: y + 1 }, { x: x + 1, y }, { x: x - 1, y }, { x, y: y - 1 }];
}
