import type { GameDatabase } from '../types/game';
import type { BattleSkill, Combatant } from './battleRules';

export function describeSkill(gameDb: GameDatabase, { id: skillId, row }: BattleSkill, attacker: Combatant, target: Combatant) {
  const id = row[10] ?? skillId;
  const effects = [];
  if (row[6] === 2 && row[7] === 0) {
    const power = Math.max(1, Math.trunc((attacker.attack - target.defense) / row[8]));
    effects.push(`Bỏng trong ${gameDb.db[7][0][2]} lượt của mục tiêu, khoảng ${power} HP mỗi lượt trước chí mạng và tăng giảm chỉ số.`);
  } else if (row[6] === 2 && row[7] === 1) {
    effects.push(`${row[8]}% cơ hội gây Mê Muội trong ${gameDb.db[7][1][2]} lượt. Nham băng và Thổ Chi Loạn Vũ gây thêm sát thương lên mục tiêu này.`);
  } else if (row[6] === 2 && row[7] === 2) {
    effects.push(`Quấn Quanh ${gameDb.db[7][2][2]} lượt. Khi còn hiệu lực, không thể dùng thuốc, đổi sủng vật hoặc chạy trốn.`);
  } else if (row[6] === 2 && row[7] === 10) {
    effects.push(`${row[8]}% cơ hội gây Tê Liệt trong ${gameDb.db[7][10][2]} lượt. Hiệu ứng ra đòn chậm hơn.`);
  } else if (id === 54) {
    effects.push('Gây Quỷ Mị 4 lượt. Bản web đấu 1 chọi 1 chỉ có một mục tiêu để chọn.');
  } else if (id === 55) {
    effects.push('Gây Hỗn Loạn 1 lượt. Mục tiêu tự chọn chiêu và không thể đổi sủng vật.');
  } else if (id === 53 || id === 59) {
    effects.push('HP của sủng vật ra đòn càng thấp, đòn đánh càng mạnh.');
  } else if (id === 62 || id === 68) {
    effects.push(`Tăng ${gameDb.db[6][10][3]}% lực đánh trong ${gameDb.db[6][10][2]} lượt.`);
  } else if (id === 44) {
    effects.push(`Tăng ${gameDb.db[6][8][3]}% sát thương và dùng gấp đôi lượt kỹ năng trong ${gameDb.db[6][8][2]} lượt.`);
  } else {
    effects.push(gameDb.chs[row[2]] ?? 'Gây sát thương trực tiếp lên đối thủ.');
  }
  return effects.join(' ');
}
