import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  advanceCombatant, blocksBattleAction, findStatus, jarCombatStats, previewSkillDamage, resolveBattleSkill,
} from '../src/services/battleRules.ts';

const db = JSON.parse(readFileSync(new URL('../public/assets/script/db.json', import.meta.url)));
const chs = JSON.parse(readFileSync(new URL('../public/assets/script/chs.json', import.meta.url)));
const actor = (overrides = {}) => ({
  hp: 1000, maxHp: 1000, level: 30, element: 0, form: 0, attack: 100, defense: 20, agility: 10,
  statuses: [], ...overrides,
});
const skill = (id) => ({ id, row: db[1][id] });
const high = () => 0.99;
const low = () => 0;

test('all 70 skills have valid outcomes and matching DB durations', () => {
  assert.equal(db[1].length, 70);
  for (let id = 0; id < db[1].length; id++) {
    for (const random of [low, high]) {
      const attacker = actor({ hp: 600 });
      const target = actor();
      const move = skill(id);
      const result = resolveBattleSkill(attacker, target, db, move, random);
      assert(Number.isFinite(result.damage) && result.damage >= 0, String(id));
      assert.equal(result.damage, 1000 - target.hp, String(id));
      if (move.row[3] === 0) assert.equal(result.damage, 0, String(id));
      if (result.applied) assert.equal(result.applied.turns, db[result.applied.kind === 'buff' ? 6 : 7][result.applied.id][2]);
    }
  }
});

test('Dương viêm and Chước nhiệt chi xúc use attack-based burns with three owner-turn ticks', () => {
  for (const [id, direct, perTurn] of [[1, 60, 20], [7, 86, 26]]) {
    const attacker = actor();
    const target = actor();
    assert.equal(previewSkillDamage(attacker, target, skill(id)), direct);
    assert.equal(resolveBattleSkill(attacker, target, db, skill(id), high).damage, direct);
    assert.equal(findStatus(target, 'debuff', 0).turns, 3);
    for (let remaining = 2; remaining >= 0; remaining--) {
      const before = target.hp;
      advanceCombatant(attacker, db, chs);
      assert.equal(target.hp, before);
      advanceCombatant(target, db, chs);
      assert.equal(before - target.hp, perTurn);
      assert.equal(findStatus(target, 'debuff', 0)?.turns ?? 0, remaining);
    }
    assert.deepEqual(advanceCombatant(target, db, chs), []);
  }
});

test('Mê Muội and Tê Liệt are different statuses; only Mê Muội powers up Nham băng', () => {
  const attacker = actor();
  const target = actor();
  assert.equal(resolveBattleSkill(attacker, target, db, skill(2), high).applied, undefined);
  resolveBattleSkill(attacker, target, db, skill(2), low);
  assert.equal(findStatus(target, 'debuff', 1).turns, 2);
  assert.equal(previewSkillDamage(attacker, target, skill(23)), 200);
  resolveBattleSkill(attacker, target, db, skill(41), low);
  assert.equal(findStatus(target, 'debuff', 10).turns, 4);
  advanceCombatant(target, db, chs);
  advanceCombatant(target, db, chs);
  assert.equal(findStatus(target, 'debuff', 1), undefined);
  assert.equal(findStatus(target, 'debuff', 10).turns, 2);
  assert.equal(previewSkillDamage(attacker, target, skill(23)), 80);
});

test('Quấn Quanh lasts three ticks and restricts utility actions without changing damage', () => {
  const attacker = actor();
  const target = actor();
  const basic = previewSkillDamage(target, attacker);
  resolveBattleSkill(attacker, target, db, skill(12), high);
  for (let remaining = 3; remaining > 0; remaining--) {
    assert.equal(findStatus(target, 'debuff', 2).turns, remaining);
    for (const action of ['item', 'switch', 'flee']) assert(blocksBattleAction(target, action));
    assert.equal(previewSkillDamage(target, attacker), basic);
    advanceCombatant(target, db, chs);
  }
  assert.equal(blocksBattleAction(target, 'switch'), false);
});

test('Thực Loại ticks once at expiry; self buffs, recovery and dispel follow their skill IDs', () => {
  const ally = actor({ hp: 500 });
  const enemy = actor();
  resolveBattleSkill(ally, enemy, db, skill(13), high);
  const before = enemy.hp;
  advanceCombatant(enemy, db, chs);
  advanceCombatant(enemy, db, chs);
  assert.equal(enemy.hp, before);
  advanceCombatant(enemy, db, chs);
  assert.equal(before - enemy.hp, 120);
  resolveBattleSkill(ally, enemy, db, skill(21), high);
  assert.equal(findStatus(ally, 'buff', 4).value, 2);
  const heal = resolveBattleSkill(ally, enemy, db, skill(15), high);
  assert.equal(heal.healed, 50);
  resolveBattleSkill(enemy, ally, db, skill(43), high);
  assert.equal(ally.statuses.length, 0);
});

test('base stats and elemental multipliers use the JAR rules', () => {
  assert.deepEqual(jarCombatStats(db[0][0], 5), { attack: 28, defense: 10, agility: 8 });
  assert.equal(previewSkillDamage(actor(), actor({ element: 1 })), 240);
  assert.equal(previewSkillDamage(actor({ element: 1 }), actor()), 48);
});
