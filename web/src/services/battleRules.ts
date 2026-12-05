import type { GameDatabase, PartyPetSlot, StudioModState } from '../types/game';
import { encounterQualityFactors } from './mapEncounters.ts';

// Ported from game/b.java (B, b, a, q, c) and game/d.java (damage and turn phases).
type Stat = 'attack' | 'defense' | 'agility';
export type BattleStatus = { kind: 'buff' | 'debuff'; id: number; turns: number; value: number; extra?: number };
export type Combatant = {
  hp: number; maxHp: number; level: number; element: number; form: number;
  attack: number; defense: number; agility: number;
  gear?: readonly number[];
  statuses: BattleStatus[];
};
type Tables = readonly (readonly (readonly number[])[])[];
export type BattleSkill = { id: number; row: readonly number[] };

const ELEMENT_ADVANTAGE = [1, 2, 3, 0, 5, 6, 4];
const SELF_BUFF_ATTACKS = [21, 27, 42, 48, 62, 68];
const CHANCE_DEBUFF_ATTACKS = [2, 8, 22, 28, 41, 47];
const pct = (amount: number, percent: number) => Math.trunc(amount * percent / 100);
const roll = (random: () => number) => Math.floor(random() * 100);
export const findStatus = (actor: Combatant, kind: BattleStatus['kind'], id: number) =>
  actor.statuses.find((status) => status.kind === kind && status.id === id);

export function jarCombatStats(row: readonly number[], level: number) {
  // Values before the quality multiplier.
  return {
    attack: row[8] + row[9] * level + row[10],
    defense: row[11] + Math.trunc(row[12] * level / 10) + row[13],
    agility: row[14] + Math.trunc(row[15] * level / 10) + row[16],
  };
}

export function getPetCombatant(gameDb: GameDatabase, mods: StudioModState, slot: Omit<PartyPetSlot, 'instanceId'>,
  statuses: BattleStatus[] = []): Combatant {
  const pet = mods.pets.find((entry) => entry.id === slot.petId);
  const row = !pet?.isCustom ? gameDb.db[0][slot.petId] : undefined;
  const stats = row ? jarCombatStats(row, slot.level) : {
    attack: (pet?.atk ?? 20) + slot.level * 3,
    defense: (pet?.def ?? 0) + slot.level,
    agility: pet?.spd ?? 5,
  };
  const item = mods.items.find((entry) => entry.id === slot.equippedItemId && entry.category === 'equipment');
  const factor = encounterQualityFactors[(slot.quality ?? 3) - 1] ?? 100;
  return {
    hp: slot.hp, maxHp: slot.maxHp, level: slot.level, element: pet?.element ?? -1, form: row?.[22] ?? 0,
    attack: pct(stats.attack + (row && pet ? pet.atk - row[5] * 2 : 0), factor) + (slot.bonusAtk ?? 0) + (item?.isCustom ? item.power : 0),
    defense: pct(stats.defense + (row && pet ? pet.def - row[6] * 2 : 0), factor) + (slot.bonusDef ?? 0),
    agility: pct(stats.agility + (row && pet ? pet.spd - row[8] * 3 : 0), factor),
    gear: item && !item.isCustom ? gameDb.db[3][item.id - 1] : undefined,
    statuses,
  };
}

function currentStat(actor: Combatant, stat: Stat) {
  const statuses = actor.statuses;
  const buff = (id: number) => statuses.find((entry) => entry.kind === 'buff' && entry.id === id)?.value ?? 0;
  const debuff = (id: number) => statuses.find((entry) => entry.kind === 'debuff' && entry.id === id)?.value ?? 0;
  if (stat === 'attack') return actor.attack + buff(10);
  if (stat === 'agility') return actor.agility + buff(7) + buff(9) - debuff(5);
  const defensePenalty = findStatus(actor, 'buff', 9)?.extra ?? 0;
  return actor.defense + buff(0) - buff(1) + buff(2) + buff(4) - defensePenalty - debuff(7);
}

function baseDamage(attacker: Combatant, target: Combatant) {
  let attack = currentStat(attacker, 'attack');
  let defense = currentStat(target, 'defense');
  if (target.gear?.[1] === 3) defense = pct(defense, 100 + target.gear[5]);
  if (attacker.gear?.[1] === 1 && attacker.hp <= pct(attacker.maxHp, attacker.gear[5])) {
    attack = pct(attack, 100 + attacker.gear[6]);
    defense = currentStat(target, 'defense');
  } else if (attacker.gear?.[1] === 2) {
    attack = pct(attack, 100 + attacker.gear[5]);
    defense = currentStat(target, 'defense');
  }
  return attack - defense;
}

function scaledDamage(attacker: Combatant, target: Combatant, raw: number, skill?: BattleSkill) {
  const id = skill?.row[10] ?? skill?.id;
  const power = skill?.row[3] ?? 100;
  const extra = skill?.row[8] ?? 0;
  let damage = pct(raw, power);
  if (id === 1 || id === 7) damage += Math.trunc(raw / extra);
  if ((id === 3 || id === 9) && findStatus(target, 'debuff', 0)) damage = pct(raw, extra);
  if ((id === 23 || id === 29) && findStatus(target, 'debuff', 1)) damage = pct(raw, extra);
  if (id === 53 || id === 59) damage = pct(raw, extra - Math.trunc(attacker.hp * 100 / attacker.maxHp));
  const charge = findStatus(attacker, 'buff', 0);
  if (charge?.turns === 1) damage += charge.extra ?? 0;
  damage += pct(damage, findStatus(attacker, 'buff', 1)?.extra ?? 0);
  damage -= pct(damage, findStatus(attacker, 'debuff', 6)?.value ?? 0);
  damage += pct(damage, findStatus(attacker, 'buff', 8)?.value ?? 0);
  if (attacker.form === 2 || target.form !== 2) {
    if (ELEMENT_ADVANTAGE[attacker.element] === target.element) return damage * 3;
  }
  if (target.form === 2 || attacker.form !== 2) {
    if (ELEMENT_ADVANTAGE[target.element] === attacker.element) return pct(damage, 60);
  }
  return damage;
}

export function previewSkillDamage(attacker: Combatant, target: Combatant, skill?: BattleSkill) {
  if (skill?.row[3] === 0) return 0;
  return Math.min(target.hp, Math.max(1, scaledDamage(attacker, target, baseDamage(attacker, target), skill)));
}

function applyStatus(target: Combatant, status: BattleStatus) {
  const group = target.statuses.filter((entry) => entry.kind === status.kind);
  const old = group.find((entry) => entry.id === status.id);
  if (old && status.kind === 'buff' && status.id === 4) status.value += old.value;
  const replaced = old ?? (group.length >= 3 ? group[0] : undefined);
  target.statuses = [...target.statuses.filter((entry) => entry !== replaced), status];
}

function heal(target: Combatant, amount: number) {
  const restored = Math.min(target.maxHp - target.hp, Math.max(0, amount));
  target.hp += restored;
  return restored;
}

function hurt(target: Combatant, amount: number) {
  const damage = Math.min(target.hp, Math.max(1, amount));
  target.hp -= damage;
  return damage;
}

export function statusName(tables: Tables, strings: readonly string[], status: Pick<BattleStatus, 'kind' | 'id'>) {
  if (status.kind === 'debuff' && status.id === 0) return 'Bỏng';
  const index = status.kind === 'buff' ? 6 : 7;
  return strings[tables[index][status.id]?.[0]] ?? 'Hiệu ứng';
}

export function advanceCombatant(actor: Combatant, tables: Tables, strings: readonly string[]) {
  const log: string[] = [];
  if (findStatus(actor, 'buff', 13) || findStatus(actor, 'buff', 14)) {
    actor.statuses = actor.statuses.filter((status) => status.kind === 'buff');
  }
  // The JAR ticks effects before that combatant's action, then decrements the counters.
  for (const status of actor.statuses) {
    const name = statusName(tables, strings, status);
    if (status.kind === 'debuff' && (status.id === 0 || status.id === 3 && status.turns === 1)) {
      log.push(`${name}: −${hurt(actor, status.value)} HP`);
    }
    if (status.kind === 'buff' && (status.id === 3 || status.id === 13)) {
      const restored = heal(actor, status.value);
      if (restored) log.push(`${name}: +${restored} HP`);
    }
    if (actor.hp === 0) break;
  }
  actor.statuses = actor.statuses.flatMap((status) => status.turns > 1
    ? [{ ...status, turns: status.turns - 1 }] : []);
  return log;
}

export function blocksBattleAction(actor: Combatant, action: 'item' | 'switch' | 'flee', beforeTick = false) {
  const bind = findStatus(actor, 'debuff', 2)?.turns ?? 0;
  const confusion = action === 'switch' ? findStatus(actor, 'debuff', 9)?.turns ?? 0 : 0;
  return bind > (beforeTick ? 1 : 0) || confusion > 0;
}

export function resolveBattleSkill(attacker: Combatant, target: Combatant, tables: Tables, skill?: BattleSkill, random = Math.random, allowBonus = true) {
  const row = skill?.row;
  const id = skill?.row[10] ?? skill?.id ?? -1;
  const power = row?.[3] ?? 100;
  const effectId = row?.[7] ?? -1;
  const parameter = row?.[8] ?? 0;
  const raw = baseDamage(attacker, target);
  const criticalChance = 5 + Math.trunc(currentStat(attacker, 'agility') / 2) + (attacker.gear?.[1] === 5 ? attacker.gear[5] : 0);
  const critical = power > 0 && roll(random) <= criticalChance;
  const strength = critical ? pct(raw, 150) : raw;
  const dodge = attacker.gear?.[1] === 10 ? 0 : Math.min(20, Math.max(0, 2 * (target.level - attacker.level
    + (findStatus(attacker, 'buff', 4) ? findStatus(attacker, 'debuff', 4)?.value ?? 0 : 0))));
  let computed = scaledDamage(attacker, target, strength, skill);
  if (target.statuses.some((status) => status.kind === 'buff' && status.id === 6 && roll(random) <= status.value)) {
    computed = pct(computed, 50);
  }
  if (computed > 0 && pct(computed, 2) === 0) computed += roll(random) > 50 ? 1 : -1;
  if (id === 43 || id === 49) target.statuses = target.statuses.filter((status) => status.kind !== 'buff');
  const missed = power > 0 && roll(random) < dodge;
  let damage = missed || !power ? 0 : hurt(target, computed);
  if (damage && attacker.gear?.[1] === 11 && target.hp < attacker.gear[5]) {
    const previous = target.hp;
    target.hp = Math.min(attacker.gear[5], target.maxHp);
    damage -= target.hp - previous;
    damage = Math.max(0, damage);
  }
  let healed = 0;
  let reflected = 0;
  let applied: BattleStatus | undefined;
  if (row?.[6] === 2 && effectId >= 0 && target.hp > 0 && !findStatus(target, 'buff', 14)) {
    const chance = CHANCE_DEBUFF_ATTACKS.includes(id) ? parameter : -1;
    const resistance = target.gear?.[1] === 4 ? target.gear[5] : 0;
    const applies = resistance ? roll(random) <= pct(chance, 100 - resistance) && chance >= 0
      : chance === -1 || roll(random) <= chance;
    if (applies) {
      let value = parameter;
      if (effectId === 0) value = Math.max(1, Math.trunc(Math.max(1, strength) / parameter));
      if (effectId === 3) value = Math.max(1, pct(Math.max(1, strength), parameter));
      if (effectId === 5) value = pct(target.agility, parameter);
      if (effectId === 7) value = pct(target.defense, parameter);
      applied = { kind: 'debuff', id: effectId, turns: tables[7][effectId][2], value };
      applyStatus(target, applied);
    }
  }
  if (row?.[6] === 1 && effectId >= 0 && attacker.hp > 0) {
    const [, , turns, amount, extra] = tables[6][effectId];
    const recipient = row[9] === 1 || SELF_BUFF_ATTACKS.includes(id) || effectId === 11 ? attacker : target;
    let value = amount;
    let secondary = extra;
    if (effectId <= 2) value = pct(recipient.defense, amount);
    if (effectId === 0) secondary = pct(raw - value, extra);
    if (effectId === 3 || effectId === 13) value = pct(recipient.maxHp, amount);
    if (effectId === 4) value = pct(recipient.defense, parameter);
    if (effectId === 7) value = pct(recipient.agility, parameter);
    if (effectId === 9) { value = pct(recipient.agility, amount); secondary = pct(recipient.defense, extra); }
    if (effectId === 10) value = pct(recipient.attack, amount);
    if (effectId === 3 || effectId === 13) healed += heal(recipient, value);
    if (effectId === 13 || effectId === 14) recipient.statuses = recipient.statuses.filter((status) => status.kind === 'buff');
    if (effectId === 11) {
      for (const buff of target.statuses.filter((status) => status.kind === 'buff')) applyStatus(attacker, { ...buff });
      target.statuses = target.statuses.filter((status) => status.kind !== 'buff');
    }
    applied = { kind: 'buff', id: effectId, turns, value, extra: secondary };
    applyStatus(recipient, applied);
  }
  if (id === 11 || id === 17) healed += heal(attacker, Math.max(1, pct(baseDamage(attacker, target), parameter)));
  if ((id === 52 || id === 58) && roll(random) <= 30) healed += heal(attacker, pct(damage, parameter));
  if (power && damage) {
    if (attacker.gear?.[1] === 9 && roll(random) <= attacker.gear[5]) healed += heal(attacker, pct(damage, attacker.gear[6]));
    const thorns = findStatus(target, 'buff', 2);
    const reflect = findStatus(target, 'buff', 5);
    if (thorns) reflected += hurt(attacker, pct(damage, thorns.extra ?? 0));
    if (reflect && roll(random) <= reflect.value) reflected += hurt(attacker, damage);
  }
  const repeat = allowBonus && target.hp > 0 && attacker.hp > 0 && power > 0
    && (Boolean(findStatus(attacker, 'buff', 12)) || (id === 63 || id === 69) && roll(random) <= parameter);
  return { damage, critical: critical && !missed, missed, healed, reflected, applied, repeat };
}
