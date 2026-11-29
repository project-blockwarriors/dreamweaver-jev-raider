import type { Observation } from '../types.ts';

/** Match-local, bounded memory. A new match always starts fresh. */
export class Memory {
  matchId = '';
  last: Observation | null = null;
  stationarySince = 0;
  deliveries = 0;
  damage = 0;
  selected = '';
  /** Tick the current hunt began, or -1 while not hunting. */
  huntSince = -1;
  /** No hunting before this tick: the last hunt ran out of time. */
  restUntil = 0;
  /** Crystals knocked out of the opponent's hands this match. */
  spills = 0;
  /** Hunts abandoned without a spill. */
  abandoned = 0;
  limits: { budgetTicks: number; restTicks: number };
  constructor(limits = { budgetTicks: 200, restTicks: 240 }) {
    this.limits = limits;
  }
  update(o: Observation) {
    if (this.matchId !== o.matchId) {
      this.matchId = o.matchId;
      this.last = null;
      this.deliveries = 0;
      this.damage = 0;
      this.selected = '';
      this.stationarySince = o.tick;
      this.huntSince = -1;
      this.restUntil = 0;
      this.spills = 0;
      this.abandoned = 0;
    }
    if (this.last) {
      if (o.self.score > this.last.self.score) this.deliveries++;
      this.damage += Math.max(0, this.last.self.health - o.self.health);
      const a = this.last.self.position ?? this.last.self;
      const b = o.self.position ?? o.self;
      if (Math.hypot(a.x - b.x, a.z - b.z) > 0.05) this.stationarySince = o.tick;
      // The opponent lost health and cargo without scoring: our Disrupt landed. The hunt clock restarts.
      if (
        o.opponent.health < this.last.opponent.health &&
        o.opponent.cargo < this.last.opponent.cargo &&
        o.opponent.score === this.last.opponent.score
      ) {
        this.spills++;
        this.huntSince = o.tick;
      }
    }
    // `selected` is what the previous step did. Reflexes (finishing a Disrupt, a delivery) do not end a hunt.
    if (this.selected.startsWith('raid:')) {
      if (this.huntSince < 0) this.huntSince = o.tick;
      else if (o.tick - this.huntSince > this.limits.budgetTicks) {
        this.huntSince = -1;
        this.restUntil = o.tick + this.limits.restTicks;
        this.abandoned++;
      }
    } else if (/^(source|bank$|reposition)/.test(this.selected)) this.huntSince = -1;
    this.last = structuredClone(o);
  }
  summary(o: Observation) {
    return {
      deliveries: this.deliveries,
      damageTaken: this.damage,
      crystalsSpilledFromOpponent: this.spills,
      huntsAbandoned: this.abandoned,
      huntTicks: this.huntSince < 0 ? 0 : o.tick - this.huntSince,
      restingTicks: Math.max(0, this.restUntil - o.tick),
      lastSkill: this.selected,
      stationaryTicks: o.tick - this.stationarySince,
      scoreLead: o.self.score - o.opponent.score,
      ticksLeft: o.duration - o.tick,
    };
  }
}
