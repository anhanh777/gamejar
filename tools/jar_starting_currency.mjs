// vqsv-6.jar, game.g constructor. Keep the code length and branch offsets unchanged.
// The last assignment writes false to y, which is already the JVM default on this new instance.
const originalTail = Buffer.from('2a1103e8b500572a03b500582a02b500682a03b5006db1', 'hex');
const initial = { gold: 1000, medal: 0 };

export function initialJarBalances(changes) {
  const balances = { ...initial };
  for (const change of changes) {
    if (change?.category !== 'currency' || !Object.hasOwn(initial, change.currency)) {
      throw new Error('JAR hiện chỉ hỗ trợ vàng và huy chương khi chơi mới. Gỡ thay đổi vật phẩm hoặc sủng vật khởi đầu trước khi đóng gói.');
    }
    const { currency, mode, quantity } = change;
    if ((mode !== 'add' && mode !== 'set') || !Number.isSafeInteger(quantity) || quantity < (mode === 'add' ? 1 : 0)) {
      throw new Error('Cấu hình vàng hoặc huy chương khởi đầu không hợp lệ.');
    }
    const balance = mode === 'add' ? balances[currency] + quantity : quantity;
    if (balance > 2147483647) throw new Error('Số dư khởi đầu vượt giới hạn số nguyên của JAR.');
    balances[currency] = balance;
  }
  return balances.gold === initial.gold && balances.medal === initial.medal ? undefined : balances;
}

export function patchStartingCurrency(classFile, balances) {
  const poolCount = classFile.readUInt16BE(8);
  const widths = { 3: 4, 4: 4, 5: 8, 6: 8, 7: 2, 8: 2, 9: 4, 10: 4, 11: 4, 12: 4, 15: 3, 16: 2, 17: 4, 18: 4, 19: 2, 20: 2 };
  let poolEnd = 10;
  for (let index = 1; index < poolCount; index++) {
    const tag = classFile[poolEnd++];
    const length = tag === 1 ? 2 + classFile.readUInt16BE(poolEnd) : widths[tag];
    if (length === undefined) throw new Error('Bảng hằng khởi tạo của JAR không đúng định dạng.');
    poolEnd += length;
    if (tag === 5 || tag === 6) index++;
  }
  const position = classFile.indexOf(originalTail, poolEnd);
  if (position < 0 || classFile.indexOf(originalTail, position + 1) !== -1 || poolCount > 65533) {
    throw new Error('Không nhận diện được khối khởi tạo vàng và huy chương trong JAR gốc.');
  }

  const header = Buffer.from(classFile.subarray(0, 10));
  header.writeUInt16BE(poolCount + 2, 8);
  const constants = Buffer.alloc(10);
  constants[0] = constants[5] = 3; // CONSTANT_Integer
  constants.writeInt32BE(balances.gold, 1);
  constants.writeInt32BE(balances.medal, 6);
  const tail = Buffer.from('2a130000b500572a130000b500582a02b50068000000b1', 'hex');
  tail.writeUInt16BE(poolCount, 2);
  tail.writeUInt16BE(poolCount + 1, 9);
  return Buffer.concat([header, classFile.subarray(10, poolEnd), constants, classFile.subarray(poolEnd, position),
    tail, classFile.subarray(position + originalTail.length)]);
}
