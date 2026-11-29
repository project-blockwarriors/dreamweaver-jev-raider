import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Harness } from '../agent/harness.ts';
import { Memory } from '../agent/memory.ts';
import { config } from '../agent/config.ts';
import { opening, skills, wardGap } from '../agent/strategy.ts';
const fixture = JSON.parse(
  readFileSync(new URL('../fixtures/observation.json', import.meta.url), 'utf8'),
).observation;
const obs = (tick = 400) => ({ ...structuredClone(fixture), tick });
const offer = (o: any, memory = new Memory(config.raid)) => skills(o, memory, config, null);
/** We stand at (6,5); the carrier has just harvested (4,4) and stands at (5,5), 14 cells from the shrine. */
function carrierAtSource(tick = 400) {
  const o = obs(tick);
  o.self.x = 6;
  o.self.z = 5;
  o.opponent.x = 5;
  o.opponent.z = 5;
  o.opponent.cargo = 2;
  return o;
}

test('pressure: Ward ready and the carrier far from the shrine, so the first Disrupt goes out', () => {
  const o = carrierAtSource();
  assert.ok(!opening(o));
  const top = offer(o)[0]!;
  assert.equal(top.id, 'raid:pressure');
  const action = top.run(o);
  assert.equal(action.slot, 5);
  assert.equal(action.activate, true);
});

test('no pressure close to the shrine: the delivery would finish before a second Disrupt', () => {
  const o = carrierAtSource();
  o.opponent.x = 12;
  o.opponent.z = 14;
  o.self.x = 12;
  o.self.z = 15;
  assert.ok(!offer(o).some((s) => s.id === 'raid:pressure' || s.id === 'raid:strike'));
});

test('shadow, then strike: Ward on cooldown is the opening', () => {
  const o = carrierAtSource();
  o.opponent.cooldowns[2] = 90; // It just spent Ward.
  o.self.cooldowns[4] = 50; // Our Disrupt is recharging.
  assert.equal(wardGap(o), 90);
  assert.equal(offer(o)[0]!.id, 'raid:shadow');
  // Three seconds later: Disrupt is back, Ward is not.
  o.tick += 60;
  o.self.cooldowns[4] = 0;
  o.opponent.cooldowns[2] = 30;
  o.opponent.x = 12;
  o.opponent.z = 13;
  o.opponent.depositUntil = o.tick + 20;
  o.self.x = 12;
  o.self.z = 15;
  assert.ok(opening(o));
  const top = offer(o)[0]!;
  assert.equal(top.id, 'raid:strike');
  assert.ok(top.interrupt);
  assert.equal(top.run(o).slot, 5);
});

test('strike waits for a target that will still be in range when the charge fires', () => {
  const o = carrierAtSource();
  o.opponent.cooldowns[2] = 60;
  o.self.x = 8; // Three cells behind a walking carrier: a charge would miss.
  const action = offer(o)[0]!.run(o);
  assert.equal(offer(o)[0]!.id, 'raid:strike');
  assert.notEqual(action.slot, 5);
  assert.ok(action.dx !== 0 || action.dz !== 0);
});

test('spilled crystals come first, and the hunt never starts with a full backpack', () => {
  const o = carrierAtSource();
  o.loot = [{ x: 7, z: 5, amount: 1, until: o.tick + 150, lockedSeat: 1, unlockAt: o.tick + 15 }];
  assert.equal(offer(o)[0]!.id, 'loot:7:5');
  o.self.cargo = 3;
  assert.ok(!offer(o).some((s) => s.id.startsWith('raid:') || s.id.startsWith('loot:')));
});

test('a hunt without a spill is abandoned for ordinary harvesting, then resumes', () => {
  const memory = new Memory({ budgetTicks: 200, restTicks: 240 });
  const o = carrierAtSource(400);
  o.opponent.cargo = 0; // Nothing to steal yet: the Raider follows.
  memory.update(o);
  assert.equal(offer(o, memory)[0]!.id, 'raid:stalk');
  memory.selected = 'raid:stalk';
  for (let tick = 404; tick <= 612; tick += 4) memory.update({ ...o, tick });
  assert.equal(memory.abandoned, 1);
  const resting = { ...o, tick: 616 };
  assert.match(offer(resting, memory)[0]!.id, /^source:/);
  const later = { ...o, tick: memory.restUntil + 4 };
  assert.equal(offer(later, memory)[0]!.id, 'raid:stalk');
});

test('a landed Disrupt is remembered and restarts the hunt clock', () => {
  const memory = new Memory(config.raid);
  const before = carrierAtSource(400);
  memory.update(before);
  const after = structuredClone(before);
  after.tick = 404;
  after.opponent.cargo = 1;
  after.opponent.health = 2;
  memory.update(after);
  assert.equal(memory.spills, 1);
  assert.equal(memory.huntSince, 404);
});

test('with two crystals and no opening the Raider banks; a strike window delays the delivery', () => {
  const o = carrierAtSource();
  o.self.cargo = 2;
  assert.equal(offer(o)[0]!.id, 'bank');
  o.opponent.cooldowns[2] = 60;
  assert.equal(offer(o)[0]!.id, 'raid:strike');
  const h = new Harness({ ...structuredClone(config), mode: 'scripted' });
  h.step(o);
  assert.equal(h.memory.selected, 'raid:strike');
});
