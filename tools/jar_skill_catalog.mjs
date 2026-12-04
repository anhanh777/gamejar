import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const originalElements = 7;
const originalSkills = 70;
const effectPath = 'data/script/effect.mid';
const compilationExports = ['asm', 'asm.tree'].flatMap((name) =>
  ['--add-exports', `java.base/jdk.internal.org.objectweb.${name}=ALL-UNNAMED`]);
const toolsDir = fileURLToPath(new URL('./', import.meta.url));

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function integer(value, min, max, label) {
  requireValue(Number.isInteger(value) && value >= min && value <= max, `${label} phải từ ${min} đến ${max}.`);
  return value;
}

function entries(value, label) {
  requireValue(value === undefined || value && typeof value === 'object' && !Array.isArray(value), `${label} không hợp lệ.`);
  return Object.entries(value ?? {}).map(([key, row]) => {
    const id = integer(Number(key), 0, 4095, 'Mã ' + label);
    requireValue(String(id) === key, 'Mã ' + label + ' không đúng định dạng.');
    return [id, row];
  }).sort(([a], [b]) => a - b);
}

function catalogName(entry, fields, context) {
  requireValue(entry && typeof entry === 'object' && !Array.isArray(entry) &&
    Object.keys(entry).every((field) => fields.includes(field)) &&
    typeof entry.name === 'string' && entry.name.trim() && entry.name.length <= 100 &&
    (entry.archived === undefined || typeof entry.archived === 'boolean'), context + ' không hợp lệ.');
  return entry.name.trim();
}

function encodeEffects(rows) {
  const bytes = Buffer.alloc(2 + rows.reduce((size, row) => size + 2 + row.length, 0));
  bytes.writeInt16BE(rows.length);
  let offset = 2;
  for (const row of rows) {
    offset = bytes.writeInt16BE(row.length, offset);
    for (const value of row) offset = bytes.writeInt8(value, offset);
  }
  return bytes;
}

export function planSkillCatalog({ mods, db, tables, textReference, patches }) {
  const hasProfile = (pet) => pet.skillGroup !== undefined || pet.starterSkillId !== undefined ||
    Object.keys(pet.skillLevels ?? {}).length > 0;
  const elements = entries(mods.elements, 'hệ');
  const skills = entries(mods.skills, 'chiêu');
  const active = elements.length > 0 || skills.length > 0 || mods.pets?.some(hasProfile);
  const nativeElements = new Map(Array.from({ length: originalElements }, (_, id) => [id, id]));
  const nativeSkills = new Map(Array.from({ length: originalSkills }, (_, id) => [id, id]));
  const archivedElements = new Set();
  for (const [id, entry] of elements) {
    const name = catalogName(entry, ['name', 'archived'], 'Hệ #' + id);
    if (!nativeElements.has(id)) nativeElements.set(id, integer(nativeElements.size, 7, 127, 'Mã hệ JAR'));
    const index = 4 + nativeElements.get(id);
    while (db[8].length <= index) db[8].push([]);
    db[8][index] = [textReference(name, 'Tên hệ')];
    if (entry.archived) archivedElements.add(id);
  }
  if (skills.length) {
    const effects = tables(effectPath)[0];
    const originals = db[1].slice();
    requireValue(effects.length === originalSkills && originals.length === originalSkills, 'Bảng chiêu gốc không đúng cấu trúc.');
    for (const [id, entry] of skills) {
      const label = 'Chiêu #' + id;
      const name = catalogName(entry, ['name', 'archived', 'templateId', 'element', 'power', 'uses', 'tier'], label);
      const templateId = integer(entry.templateId, 0, originalSkills - 1, 'Chiêu mẫu');
      const element = nativeElements.get(entry.element);
      requireValue(element !== undefined && (!archivedElements.has(entry.element) || entry.archived), label + ' dùng hệ không khả dụng.');
      if (id < originalSkills) requireValue(id === templateId && element === originals[id][0], label + ' phải giữ mẫu và hệ gốc.');
      const index = nativeSkills.get(id) ?? integer(db[1].length, originalSkills, 127, 'Mã chiêu JAR');
      nativeSkills.set(id, index);
      const row = [...originals[templateId]];
      row[0] = element;
      row[1] = textReference(name, label);
      row[3] = integer(entry.power, 0, 1000, 'Sức mạnh');
      row[4] = integer(entry.tier, 0, 3, 'Bậc chiêu');
      row[5] = integer(entry.uses, 1, 999, 'Lượt dùng');
      row[10] = templateId;
      row[11] = entry.archived ? 1 : 0;
      db[1][index] = row;
      if (index >= originalSkills) effects.push([...effects[templateId]]);
    }
    if (effects.length > originalSkills) patches.set(effectPath, encodeEffects(effects));
  }
  for (const id of archivedElements) {
    requireValue(!db[1].some((row) => row[0] === nativeElements.get(id) && row[11] !== 1), 'Hệ đã ẩn vẫn có chiêu đang dùng.');
  }

  function applyProfile(pet, row) {
    const label = 'Sủng vật #' + pet.id;
    const element = nativeElements.get(pet.element);
    requireValue(element !== undefined && !archivedElements.has(pet.element), label + ' dùng hệ không khả dụng.');
    requireValue(pet.isCustom || element < originalElements, label + ' là loài gốc nên cần giữ một hệ gốc trong JAR.');
    row[1] = element;
    if (pet.skillGroup !== undefined) row[18] = integer(pet.skillGroup, 0, 3, 'Nhóm học chiêu');
    const resolve = (id) => {
      const native = nativeSkills.get(id);
      requireValue(native !== undefined && db[1][native][0] === element, label + ' có chiêu khác hệ hoặc không tồn tại #' + id);
      return native;
    };
    const starter = pet.starterSkillId !== undefined ? resolve(pet.starterSkillId)
      : element < originalElements ? element * 10 : db[1].findIndex((skill) => skill[0] === element && skill[11] !== 1);
    requireValue(starter >= 0 && db[1][starter][11] !== 1, label + ' cần một chiêu khởi đầu đang hoạt động.');
    if (hasProfile(pet) || element >= originalElements) {
      row[23] = pet.starterSkillId !== undefined || element >= originalElements ? starter : -1;
      row[24] = 0;
      for (const [id, level] of entries(pet.skillLevels, 'cấp học')) {
        row.push(resolve(id), integer(level, 0, 50, 'Cấp học'));
      }
    }
    return starter;
  }

  return { active, applyProfile, nativeSkills };
}

export function patchSkillRuntime(read, patches, temporary, artwork) {
  const folder = join(temporary, 'studio-skills');
  const classes = ['game/b.class', 'game/d.class', 'game/g.class', 'game/h.class'];
  if (artwork) classes.push('k.class');
  for (const name of classes) {
    const file = join(folder, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, patches.get(name) ?? read(name));
  }
  const sources = [join(toolsDir, 'StudioJarRules.java')];
  if (artwork) {
    // Compiler signatures only. The actual MIDP implementation comes from the emulator.
    const lcd = join(folder, 'javax', 'microedition', 'lcdui');
    mkdirSync(lcd, { recursive: true });
    const image = join(lcd, 'Image.java');
    const graphics = join(lcd, 'Graphics.java');
    writeFileSync(image, 'package javax.microedition.lcdui; public class Image { public static native Image createImage(String name) throws java.io.IOException; }');
    writeFileSync(graphics, `package javax.microedition.lcdui;
      public class Graphics {
        public static final int TOP=16, LEFT=4, HCENTER=1, VCENTER=2;
        public native void drawImage(Image i, int x, int y, int anchor);
        public native void drawRegion(Image i, int rx, int ry, int width, int height, int transform, int x, int y, int anchor);
      }`);
    sources.push(image, graphics, join(toolsDir, 'StudioSkillArt.java'));
  }
  execFileSync('javac', ['--release', '8', '-Xlint:-options', '-d', folder, ...sources]);
  execFileSync('java', [...compilationExports, join(toolsDir, 'PatchStudioJar.java'), folder, artwork ? 'artwork' : 'rules']);
  for (const file of [...classes, 'game/StudioJarRules.class', ...(artwork ? ['game/StudioSkillArt.class'] : [])]) {
    patches.set(file, readFileSync(join(folder, file)));
  }
}
