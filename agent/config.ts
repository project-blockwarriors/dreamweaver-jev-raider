/** Commit your settings: hosted matches do not inherit your development environment. */
export const config = {
  mode: 'jev' as 'scripted' | 'jev' | 'hybrid',
  // Bank own harvests at two. A stolen third crystal turns the load into a 35-point delivery.
  bankAt: 2,
  // Raids are short openings, so routes are held for one second, not two.
  commitmentTicks: 20,
  raid: {
    // A hunt that has not spilled a crystal after this long is abandoned (10 seconds).
    budgetTicks: 200,
    // After an abandoned hunt, harvest and bank for this long before hunting again (12 seconds).
    restTicks: 240,
    // First Disrupt only while the carrier is at least this far from the shrine. Disrupt returns
    // in 3 seconds and Ward in 5, so the second Disrupt must arrive before the delivery finishes.
    pressureFromCells: 10,
    // Follow the opponent only within this distance; beyond it, harvest instead.
    stalkCells: 8,
  },
  jev: { intervalTicks: 10, maxCalls: 300, timeoutMs: 800, maxAgeTicks: 16, choiceTicks: 20 },
  planner: { intervalTicks: 200, maxCalls: 12, timeoutMs: 8000, maxAgeTicks: 160, planTicks: 200 },
  maxRequestBytes: 11000,
  maxTotalRequestBytes: 1800000,
  traceEveryTicks: 20,
};
export type Config = typeof config;
