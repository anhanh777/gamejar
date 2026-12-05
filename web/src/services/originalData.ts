type SourceFile = { path: string; offset: number; length: number };
type SourceIndex = { version: number; byteLength: number; files: SourceFile[] };

const directory = '/assets/original/';
let pendingSource: Promise<Awaited<ReturnType<typeof fetchSource>>> | undefined;

async function fetchSource() {
  const [indexResponse, dataResponse] = await Promise.all([fetch(directory + 'index.json'), fetch(directory + 'data.bin')]);
  if (!indexResponse.ok || !dataResponse.ok) throw new Error('Không tải được dữ liệu JAR gốc.');
  const [index, data] = await Promise.all([indexResponse.json() as Promise<SourceIndex>, dataResponse.arrayBuffer()]);
  let offset = 0;
  const paths = new Map<string, SourceFile>();
  for (const file of index.files) {
    if (!file.path.startsWith('data/') || paths.has(file.path) || file.offset !== offset ||
      !Number.isSafeInteger(file.length) || file.length < 0) throw new Error('Chỉ mục dữ liệu JAR không hợp lệ.');
    paths.set(file.path, file);
    offset += file.length;
  }
  if (index.version !== 1 || offset !== data.byteLength || index.byteLength !== data.byteLength) {
    throw new Error('Kích thước dữ liệu JAR không khớp với chỉ mục.');
  }
  return {
    files: index.files,
    read(path: string) {
      const file = paths.get(path);
      if (!file) throw new Error('Không tìm thấy tệp ' + path);
      return data.slice(file.offset, file.offset + file.length);
    },
  };
}

export function loadOriginalData() {
  pendingSource ??= fetchSource().catch((error) => {
    pendingSource = undefined;
    throw error;
  });
  return pendingSource;
}

function reader(data: ArrayBuffer) {
  const view = new DataView(data);
  let offset = 0;
  const byte = () => view.getUint8(offset++);
  const signedByte = () => view.getInt8(offset++);
  const short = () => {
    const value = view.getInt16(offset);
    offset += 2;
    return value;
  };
  const list = <T>(length: number, read: (_: unknown, index: number) => T) => {
    if (length < 0 || length > view.byteLength - offset) throw new Error('Số bản ghi không hợp lệ.');
    return Array.from({ length }, read);
  };
  const text = (length: number) => list(length, () => String.fromCharCode(short())).join('');
  const rows = <T>(read: () => T) => list(short(), () => list(short(), read));
  const at = () => offset;
  const expect = (end: number) => {
    if (offset !== end) throw new Error('Độ dài bản ghi không khớp với tệp gốc.');
  };
  return { byte, signedByte, short, list, text, rows, at, expect };
}

// Standard scene_*.mid files use room offsets and store string references by index.
export function readOriginalScene(data: ArrayBuffer) {
  const { byte, signedByte, short, list, text, at, expect } = reader(data);
  const roomLengths = list(short(), short);
  const rooms = roomLengths.map((length, id) => {
    const end = at() + length;
    const strings = list(short(), () => text(short()));
    const name = text(byte());
    const mapId = short();
    const flags = short();
    const actors = list(short(), (_, id) => {
      const recordSize = short();
      const type = byte();
      const spriteId = short();
      const parameter = short();
      const x = short();
      const y = short();
      const visibility = signedByte();
      const mode = signedByte();
      let args: number[];
      switch (type) {
        case 0: args = list(4, short); break;
        case 1: args = [signedByte(), short(), short(), short()]; break;
        case 2: {
          const condition = short();
          args = condition === 1 ? [condition, signedByte(), short(), short()] : [condition];
          break;
        }
        case 3: args = [signedByte(), signedByte(), signedByte(), short(), short()]; break;
        default: throw new Error('Kiểu nhân vật JAR chưa hỗ trợ: ' + type);
      }
      return { id, recordSize, type, spriteId, parameter, x, y, visibility, mode, args };
    });
    const labels = actors.length ? list(short(), () => text(byte())) : [];
    const events = list(short(), (_, id) => ({
      id,
      commands: list(short(), () => {
        const opcode = short();
        const count = byte();
        const numberCount = byte();
        const args = list(numberCount, short);
        const textIds = list(count - numberCount, short);
        if (textIds.some((index) => index < 0 || index >= strings.length)) throw new Error('Mã hội thoại ngoài bảng.');
        return { opcode, args, textIds };
      }),
    }));
    expect(end);
    return { id, name, mapId, flags, strings, actors, labels, events };
  });
  expect(data.byteLength);
  return rooms;
}

export function sceneDialogueIds(room: ReturnType<typeof readOriginalScene>[number]) {
  const dialogue = new Set<number>();
  const parameters = new Set<number>();
  for (const { commands } of room.events) {
    for (const { opcode, textIds } of commands) {
      for (const id of textIds) (opcode === 4 ? dialogue : parameters).add(id);
    }
  }
  return [...dialogue].filter((id) => !parameters.has(id)).sort((a, b) => a - b);
}

export function readOriginalTable(path: string, data: ArrayBuffer) {
  const { byte, signedByte, short, text, rows, expect } = reader(data);
  let tables: (number[][] | string[][])[];
  switch (path) {
    case 'data/script/chs.mid':
    case 'data/script/npcDialog.mid':
    case 'data/script/bTask.mid':
    case 'data/script/mTask.mid':
      tables = [rows(() => {
        const size = byte();
        return text(size === 255 ? short() : size);
      })];
      break;
    case 'data/script/bqTask.mid': tables = [rows(signedByte), rows(signedByte)]; break;
    case 'data/script/bufDebuf.mid': tables = Array.from({ length: 3 }, () => rows(signedByte)); break;
    case 'data/script/cpos.mid': tables = Array.from({ length: 3 }, () => rows(short)); break;
    case 'data/script/db.mid': tables = Array.from({ length: 9 }, () => rows(short)); break;
    case 'data/script/effect.mid':
    case 'data/script/petRide.mid':
      tables = [rows(signedByte)];
      break;
    case 'data/script/backPic.mid':
    case 'data/script/battleNpc.mid':
    case 'data/script/blood.mid':
    case 'data/script/pos.mid':
    case 'data/script/speffect.mid':
    case 'data/script/sprite.mid':
    case 'data/script/petArea.mid':
      tables = [rows(short)];
      break;
    default: return;
  }
  expect(data.byteLength);
  return tables;
}
