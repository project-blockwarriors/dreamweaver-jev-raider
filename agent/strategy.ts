/**
 * RAIDER. Take the opponent's crystals as well as harvesting.
 *
 * Ward blocks one Disrupt, then needs 5 seconds. Disrupt needs 3. So one Disrupt rarely lands,
 * but the second one can:
 *
 * 1. stalk     follow the opponent to its source.
 * 2. pressure  Disrupt the carrier far from the shrine. It spends Ward.
 * 3. shadow    stay within two cells while Disrupt recharges and its Ward is still down.
 * 4. strike    Disrupt again. One crystal spills and the delivery is interrupted.
 * 5. loot      pick the crystal up (the victim is locked out for one second) and bank it.
 *
 * A hunt that produces no spill within the budget is abandoned for one ordinary harvest.
 * Jev picks among the options this file offers.
 */
import type { Action, Observation } from '../types.ts';
import { distance, execute, options, pulseClear, threatened, travel } from '../tactical.ts';
import type { Config } from './config.ts';
import type { Memory } from './memory.ts';

export type Plan = {
  goal: 'score' | 'deny' | 'recover';
  stance: 'safe' | 'balanced' | 'aggressive';
  bankAt: number;
};
export type Skill = {
  id: string;
  description: string;
  value: number;
  /** Replaces a committed route at once. Used for short openings and danger. */
  interrupt?: boolean;
  run: (o: Observation) => Action;
};

// Grid ticks per cell. Native movement is slower; this only ranks routes against each other.
const CELL = 4;
// Disrupt charges for 10 ticks before it fires.
const CHARGE = 10;
const up = (b: Observation['self'], tick: number) => (b.respawnUntil ?? 0) <= tick;
const seconds = (ticks: number) => (ticks / 20).toFixed(1);

/** Ticks until our Disrupt can start. */
export function disruptIn(o: Observation) {
  return Math.max(0, o.self.cooldowns[4], (o.self.recoveryUntil ?? 0) - o.tick);
}
/** Ticks for which the opponent cannot start a Ward: cooldown, recovery, or no flux until the next refill. */
export function wardGap(o: Observation) {
  const foe = o.opponent;
  const noFlux = foe.flux > 0 ? 0 : 100 - (o.tick % 100);
  return Math.max(foe.cooldowns[2], (foe.recoveryUntil ?? 0) - o.tick, noFlux, 0);
}
/** A Disrupt started now fires in 10 ticks. It lands if Ward is neither active then nor startable before then. */
export function opening(o: Observation) {
  return wardGap(o) > CHARGE && o.opponent.wardUntil - o.tick <= CHARGE;
}
const still = (o: Observation) => {
  const foe = o.opponent;
  return (foe.depositUntil ?? 0) - o.tick >= CHARGE || (foe.recoveryUntil ?? 0) - o.tick >= CHARGE;
};
/** Strike: the Disrupt must still be in range when it fires, so wait for a standing or adjacent target. */
function fire(o: Observation): Action {
  const gap = distance(o.self, o.opponent);
  // Start the charge even while a Ward is running out; execute('intercept') would wait for it to end.
  if (gap <= 3 && pulseClear(o) && (still(o) || gap <= 1))
    return { seq: o.tick, observedTick: o.tick, dx: 0, dz: 0, slot: 5, activate: true };
  return travel(o, o.opponent, 1);
}
/** Pressure: the carrier only spends Ward if it sees the charge start close by, so close to two cells first. */
function press(o: Observation): Action {
  const foe = o.opponent;
  if (distance(o.self, foe) <= 2 && pulseClear(o) && foe.wardUntil <= o.tick)
    return { seq: o.tick, observedTick: o.tick, dx: 0, dz: 0, slot: 5, activate: true };
  return travel(o, foe, 1);
}

/** Immediate reactions run before model advice. Keep channels stationary unless danger requires escape. */
export function reflex(o: Observation): { action: Action; reason: string } | null {
  const legal = options(o);
  const incoming = (o.opponent.pulseUntil ?? 0) > o.tick && distance(o.self, o.opponent) <= 3;
  if (o.self.wardUntil <= o.tick && (threatened(o) || incoming)) {
    const tactic = legal.includes('shield') ? 'shield' : 'escape';
    return { action: execute(o, tactic), reason: tactic };
  }
  if ((o.self.respawnUntil ?? 0) > o.tick) return { action: execute(o, 'bank'), reason: 'respawning' };
  if ((o.self.depositUntil ?? 0) > o.tick) return { action: execute(o, 'bank'), reason: 'finish delivery' };
  // Moving cancels a charging Disrupt, so stand still until it fires.
  if ((o.self.pulseUntil ?? 0) > o.tick) return { action: execute(o, 'intercept'), reason: 'finish disrupt' };
  if (o.self.cargo > 0 && (o.self.cargo === 3 || o.duration - o.tick < distance(o.self, o.beacon) * 20 + 100))
    return { action: execute(o, 'bank'), reason: 'bank before timeout' };
  return null;
}

/** The options offered to Jev, best first. The first one is also the fallback when no model answer is usable. */
export function skills(o: Observation, memory: Memory, settings: Config, plan: Plan | null): Skill[] {
  const result: Skill[] = [];
  const me = o.self,
    foe = o.opponent,
    raid = settings.raid;
  const bankAt = plan?.bankAt ?? settings.bankAt;
  const urgent = o.duration - o.tick < distance(me, o.beacon) * 5 + 80;
  const mustBank = me.cargo >= bankAt || (me.cargo > 0 && (urgent || me.health === 1));
  const gap = distance(me, foe);
  const ready = disruptIn(o);
  const resting = memory.restUntil > o.tick;
  // Hunting needs a live target, room for a stolen crystal and time left to bank it.
  const hunting = up(foe, o.tick) && me.cargo < 3 && !resting && !urgent && me.health > 1;

  if (me.cargo > 0)
    result.push({
      id: 'bank',
      description: `Bank ${me.cargo} crystals for ${me.cargo * 10 + (me.cargo === 3 ? (o.beacon.fullLoadBonus ?? 0) : 0)} points. Shrine is ${distance(me, o.beacon)} cells away.`,
      value: mustBank ? 100 : 30,
      run: (o) => execute(o, 'bank'),
    });

  if (me.cargo < 3)
    for (const l of o.loot ?? []) {
      if (l.until <= o.tick || (l.lockedSeat === me.seat && (l.unlockAt ?? 0) > o.tick)) continue;
      if (distance(me, l) > 8) continue;
      const stolen = l.lockedSeat !== undefined && l.lockedSeat !== null && l.lockedSeat !== me.seat;
      result.push({
        id: `loot:${l.x}:${l.z}`,
        description: `Pick up ${l.amount} ${stolen ? 'spilled' : 'dropped'} crystals ${distance(me, l)} cells away${stolen && (l.unlockAt ?? 0) > o.tick ? `; the opponent is locked out for ${seconds((l.unlockAt ?? 0) - o.tick)} s` : ''}.`,
        value: 140 - 6 * distance(me, l),
        interrupt: true,
        run: (o) => execute(o, 'collect', l, 0),
      });
    }

  if (hunting && foe.cargo > 0) {
    const carried = `the carrier holds ${foe.cargo}, ${gap} cells from us and ${distance(foe, o.beacon)} from the shrine`;
    if (ready === 0 && opening(o) && gap <= 6)
      result.push({
        id: 'raid:strike',
        description: `Its Ward is down for ${seconds(wardGap(o))} s. Disrupt now: one crystal spills and its delivery stops; ${carried}.`,
        value: 130,
        interrupt: true,
        run: fire,
      });
    else if (wardGap(o) > ready + CHARGE && gap <= 10)
      result.push({
        id: 'raid:shadow',
        description: `Its Ward is down for ${seconds(wardGap(o))} s and our Disrupt returns in ${seconds(ready)} s. Stay within two cells so the strike lands; ${carried}.`,
        // Worth delaying our own delivery only when the strike is under two seconds away.
        value: ready <= 40 ? 105 : 90,
        interrupt: ready <= 40,
        run: (o) => travel(o, o.opponent, 1),
      });
    else if (ready === 0 && !opening(o) && distance(foe, o.beacon) >= raid.pressureFromCells && gap <= 6)
      result.push({
        id: 'raid:pressure',
        description: `Disrupt now to make it spend Ward (5 s to return; our Disrupt returns in 3 s). The second Disrupt arrives before it can bank; ${carried}.`,
        value: 90,
        run: press,
      });
  }
  if (hunting && gap <= raid.stalkCells && !result.some((s) => s.id.startsWith('raid:')))
    result.push({
      id: 'raid:stalk',
      description: foe.cargo
        ? `Follow the carrier (${gap} cells away, holding ${foe.cargo}). No opening yet: its Ward is ready and it is close to the shrine.`
        : `Follow the opponent (${gap} cells away, empty-handed) to its next source, ready to Disrupt as soon as it harvests.`,
      value: 70 - gap,
      run: (o) => travel(o, o.opponent, 1),
    });

  if (me.cargo < 3 && !mustBank && !urgent)
    for (const n of o.nodes) {
      const journey = distance(me, n) * CELL;
      const wait = Math.max(0, (n.readyAt ?? 0) - o.tick - journey);
      if (wait > 40) continue; // Do not camp an empty source.
      const amount = Math.min(n.yield ?? 1, 3 - me.cargo);
      const raced = foe.cargo < 3 && up(foe, o.tick) && distance(foe, n) + 2 < distance(me, n);
      const cost = journey + wait + distance(n, o.beacon) * CELL + (o.beacon.depositTicks ?? 24);
      const reward = 10 * amount + (me.cargo + amount === 3 ? (o.beacon.fullLoadBonus ?? 0) : 0);
      const id = `source:${n.x}:${n.z}`;
      const stuck = memory.selected === id && o.tick - memory.stationarySince > 40 && distance(me, n) > 1;
      result.push({
        id,
        description: `Harvest source (${n.x},${n.z}): ${amount} crystals, ${distance(me, n)} cells away${wait ? `, ready in ${Math.round(wait / 20)} s` : ''}. Ordinary income; no raid.`,
        value: (reward * 120) / Math.max(1, cost) - (raced ? 12 : 0) - (stuck ? 50 : 0),
        run: (o) => execute(o, (n.yield ?? 1) >= 3 ? 'contest' : 'collect', n),
      });
    }
  if (!result.length)
    result.push({
      id: 'reposition',
      description: 'Move toward the shrine while supplies recover.',
      value: 0,
      run: (o) => execute(o, 'bank'),
    });
  return result.sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));
}
