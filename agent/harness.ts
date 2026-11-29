import type { Observation } from '../types.ts';
import { config, type Config } from './config.ts';
import { Memory } from './memory.ts';
import { Models } from './models.ts';
import { skills, reflex, type Plan } from './strategy.ts';
import { tacticQuestion, planningPrompt } from './prompts.ts';

export class Harness {
  memory: Memory;
  models: Models;
  settings: Config;
  intent: { id: string; until: number; cargo: number; source: string } | null = null;
  seq = 0;
  tick = 0;
  lastTrace = -100;
  choice: { id: string; until: number } | null = null;
  /** Tick at which the best option first became an interrupt (danger or a short opening). */
  alertSince: number | null = null;
  plan: { value: Plan; until: number } | null = null;
  constructor(settings: Config = config, now?: () => number) {
    this.settings = settings;
    this.models = new Models(settings, now);
    this.memory = new Memory(settings.raid);
  }
  respond(message: unknown) {
    if (!message || typeof message !== 'object') return;
    const response = this.models.respond(message, this.tick);
    if (response?.provider === 'jev' && response.id)
      this.choice = { id: response.id, until: response.requestedTick + this.settings.jev.choiceTicks };
    if (response?.provider === 'claude' && response.plan)
      this.plan = { value: response.plan, until: response.requestedTick + this.settings.planner.planTicks };
  }
  step(o: Observation) {
    if (o.protocol !== 'dreamweaver.v4') throw Error('Expected dreamweaver.v4');
    if (o.matchId !== this.memory.matchId) {
      this.models.reset();
      this.intent = null;
      this.choice = null;
      this.plan = null;
      this.alertSince = null;
      this.lastTrace = -100;
    }
    this.tick = o.tick;
    this.memory.update(o);
    this.models.expire(o.tick);
    if (this.plan && this.plan.until <= o.tick) this.plan = null;
    if (this.choice && this.choice.until <= o.tick) this.choice = null;
    const choices = skills(o, this.memory, this.settings, this.plan?.value ?? null).slice(0, 12);
    const emergency = reflex(o);
    // An interrupt option ends the committed route. Model advice requested before the alert began is
    // advice about a different situation, so it waits for a fresh answer.
    const alert = !!choices[0]?.interrupt;
    if (!alert) this.alertSince = null;
    else this.alertSince ??= o.tick;
    const current =
      !alert || (!!this.choice && this.choice.until - this.settings.jev.choiceTicks >= this.alertSince!);
    const chosen =
      this.settings.mode !== 'scripted' && this.choice && current
        ? choices.find((s) => s.id === this.choice!.id)
        : null;
    const committed =
      !alert &&
      this.intent &&
      this.intent.until > o.tick &&
      this.intent.cargo === o.self.cargo &&
      o.tick - this.memory.stationarySince <= 40
        ? choices.find((s) => s.id === this.intent!.id)
        : null;
    const selected = committed ?? chosen ?? choices[0]!;
    const source = committed ? this.intent!.source : chosen ? 'jev' : 'local';
    if (emergency) this.intent = null;
    else if (!committed)
      this.intent = {
        id: selected.id,
        until: o.tick + this.settings.commitmentTicks,
        cargo: o.self.cargo,
        source,
      };
    const action = emergency?.action ?? selected.run(o);
    action.seq = ++this.seq;
    action.observedTick = o.tick;
    const requests: object[] = [];
    if (o.status === 'running' && !emergency) {
      if (this.settings.mode !== 'scripted' && choices.length > 1) {
        const r = this.models.request(
          'jev',
          o.tick,
          tacticQuestion(o, this.memory, this.plan?.value ?? null, choices),
          choices.map((s) => s.id),
        );
        if (r) requests.push(r);
      }
      if (this.settings.mode === 'hybrid' && o.duration - o.tick > 160) {
        const r = this.models.request('claude', o.tick, { prompt: planningPrompt(o, this.memory) });
        if (r) requests.push(r);
      }
    }
    this.memory.selected = emergency?.reason ?? selected.id;
    const trace =
      o.tick - this.lastTrace >= this.settings.traceEveryTicks
        ? {
            tick: o.tick,
            skill: this.memory.selected,
            source: emergency ? 'reflex' : source,
            plan: this.plan?.value ?? null,
            lead: o.self.score - o.opponent.score,
            cargo: o.self.cargo,
            requests: this.models.calls,
            modelResults: this.models.metrics,
          }
        : null;
    if (trace) this.lastTrace = o.tick;
    return { action, requests, trace };
  }
}
