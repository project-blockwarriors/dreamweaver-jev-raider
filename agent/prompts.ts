import type { Observation } from '../types.ts';
import type { Memory } from './memory.ts';
import type { Plan, Skill } from './strategy.ts';

export function context(o: Observation, memory: Memory, plan: Plan | null) {
  return {
    tick: o.tick,
    memory: memory.summary(o),
    self: o.self,
    opponent: o.opponent,
    shrine: o.beacon,
    nodes: o.nodes,
    hazard: o.hazard,
    walls: o.blocks,
    loot: o.loot ?? [],
    plan,
  };
}
export function tacticQuestion(o: Observation, memory: Memory, plan: Plan | null, choices: Skill[]) {
  return {
    state: context(o, memory, plan),
    questions: {
      skill: {
        type: 'choice',
        instructions: `You play the Raider in Dream Relay: win by taking the opponent's crystals as well as harvesting. Pick one option for the next half-second. Bank 1/2/3 crystals for 10/20/${30 + (o.beacon.fullLoadBonus ?? 0)} points by standing still at the shrine for ${o.beacon.depositTicks ?? 24} ticks. Disrupt reaches 3 cells, charges for half a second, and spills one crystal from an unprotected carrier. Ward blocks one Disrupt and then needs 5 seconds; Disrupt needs 3. So: "raid:pressure" far from the shrine to burn Ward, "raid:shadow" to stay close, "raid:strike" when Ward is down, then the "loot" option and bank. Prefer strike and loot whenever offered. Damage alone scores nothing, so stop chasing when memory shows a long hunt with no spill, or when our own delivery is worth more than the chase. 20 ticks = 1 second.`,
        criteria: Object.fromEntries(choices.map((s) => [s.id, s.description])),
      },
    },
  };
}
export function planningPrompt(o: Observation, memory: Memory) {
  return (
    `Plan the next ten seconds in Dream Relay. Return ONLY JSON with goal (score|deny|recover), stance (safe|balanced|aggressive), bankAt (integer 1..3). No prose. One bot per team. Carry at most 3 crystals; a stationary ${o.beacon.depositTicks ?? 24}-tick delivery scores 10/20/${30 + (o.beacon.fullLoadBonus ?? 0)} for 1/2/3. Read source yields, positions and readyAt from the observation. Disrupt can steal cargo but damage earns no points. Emergency code reacts immediately and Jev chooses short skills. Choose a useful strategy from the observed state and match memory:\n` +
    JSON.stringify(context(o, memory, null))
  );
}
