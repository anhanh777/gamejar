import { parseStoryPetKey } from './nativeStoryPets.ts';
import { nativeNpcValueIsValid, parseNativeNpcKey } from './nativeNpcs.ts';

export type NativeEdits = Record<string, Record<string, string | number>>;

export const nativeTables: Partial<Record<string, { name: string; format?: 'text' | 'short' | 'byte' }>> = {
  'data/script/bTask.mid': { name: 'Nội dung nhiệm vụ bảng tin', format: 'text' },
  'data/script/mTask.mid': { name: 'Nội dung nhiệm vụ chính', format: 'text' },
  'data/script/bqTask.mid': { name: 'Điều kiện nhiệm vụ gốc' },
  'data/script/petRide.mid': { name: 'Quy tắc cưỡi sủng vật theo phòng', format: 'byte' },
  'data/script/petArea.mid': { name: 'Nhóm sủng vật hoang dã' },
  'data/script/battleNpc.mid': { name: 'Dữ liệu trận NPC' },
  'data/script/backPic.mid': { name: 'Màu nền theo phòng', format: 'short' },
  'data/script/pos.mid': { name: 'Tọa độ trong trận', format: 'short' },
  'data/script/cpos.mid': { name: 'Tọa độ hiệu ứng trong trận', format: 'short' },
  'data/script/blood.mid': { name: 'Tọa độ số sát thương', format: 'short' },
  'data/script/bufDebuf.mid': { name: 'Hiệu ứng trạng thái' },
  'data/script/effect.mid': { name: 'Hiệu ứng kỹ năng gốc' },
  'data/script/speffect.mid': { name: 'Hiệu ứng đặc biệt' },
  'data/script/db.mid': { name: 'Bảng chỉ số và quy tắc game' },
  'data/script/chs.mid': { name: 'Văn bản dùng chung' },
  'data/script/npcDialog.mid': { name: 'Hội thoại NPC' },
  'data/script/sprite.mid': { name: 'Danh mục sprite' },
};

export const isNativeScene = (path: string) => /^data\/event\/scene_(?:[0-7]|9|10|11|12)\.mid$/.test(path);

export function nativeEditFormat(path: string) {
  return isNativeScene(path) ? 'text' : nativeTables[path]?.format;
}

export function nativeNumberBounds(path: string) {
  if (path === 'data/script/backPic.mid') return [0, 255] as const;
  if (path === 'data/script/petRide.mid') return [1, 2] as const;
  return [-32768, 32767] as const;
}

export function nativeColumnIsEditable(path: string, column: number, row: (string | number)[]) {
  if (row[column] === undefined) return false;
  if (path === 'data/script/backPic.mid') return row[2] === 1 && column >= 3 && column <= 5;
  if (path === 'data/script/petRide.mid') return column < 4;
  return Boolean(nativeEditFormat(path));
}

export function nativeColumnLabel(path: string, column: number, value: string | number) {
  if (path === 'data/script/backPic.mid') return ['Cảnh', 'Phòng', 'Kiểu nền', 'Đỏ', 'Lục', 'Lam'][column];
  if (path === 'data/script/petRide.mid') return column < 4 ? 'Nhóm cưỡi #' + column + ' (1: cấm, 2: cho phép)' : 'Vùng bản đồ';
  return (typeof value === 'string' ? 'Nội dung #' : 'Cột #') + column;
}

export function nativeValueIsValid(path: string, value: unknown) {
  const format = nativeEditFormat(path);
  const [min, max] = nativeNumberBounds(path);
  return format === 'text' ? typeof value === 'string' && value.length <= 32767 :
    Boolean(format) && typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export function isNativeEdits(value: unknown): value is NativeEdits {
  const record = (data: unknown): data is Record<string, unknown> =>
    data !== null && typeof data === 'object' && !Array.isArray(data);
  return record(value) && Object.entries(value).every(([path, edits]) =>
    nativeEditFormat(path) && record(edits) && Object.entries(edits).every(([key, entry]) => {
      const npc = isNativeScene(path) && parseNativeNpcKey(key);
      if (npc) return npc.kind === 'field' ? nativeNpcValueIsValid(npc.field, entry)
        : typeof entry === 'string' && entry.length <= 32767;
      const pet = isNativeScene(path) && parseStoryPetKey(key);
      if (pet) return typeof entry === 'number' && Number.isInteger(entry) &&
        (pet.field === 'level' ? entry >= 1 && entry <= 127 : entry >= 0 && entry <= 32767);
      return /^(0|[1-9]\d{0,4}):(0|[1-9]\d{0,4}):(0|[1-9]\d{0,4})$/.test(key) && nativeValueIsValid(path, entry);
    }));
}
