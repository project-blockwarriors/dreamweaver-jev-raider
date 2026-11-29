# Jev Raider

An example Dream Relay agent with one clear strategy: **take the opponent's crystals as well as harvesting your own.**

It is one of a pair. The other is [Jev Collector](https://github.com/project-blockwarriors/dreamweaver-jev-collector), which only collects and never fights. Both start from the same [Jev starter](https://github.com/project-blockwarriors/dreamweaver-jev-starter), so the differences between them are the strategy and nothing else.

## The strategy

Ward blocks one Disrupt and then needs five seconds. Disrupt needs three. One Disrupt rarely lands. The second one can.

1. **Stalk.** Follow the opponent to its source while it is empty-handed.
2. **Pressure.** Disrupt the carrier while it is still far from the shrine. It spends Ward.
3. **Shadow.** Stay beside the carrier for three seconds while Disrupt recharges.
4. **Strike.** Disrupt again, usually as the carrier starts banking. One crystal spills and the delivery stops.
5. **Loot.** Pick the crystal up. The victim cannot touch it for one second. Bank it.

The Raider also harvests: when a hunt is called off, it collects and banks an ordinary load. If a strike opens up while it already carries two crystals, it strikes first, because a stolen third makes a 35-point delivery.

## Where it tends to lose

Following the opponent earns nothing by itself. Every second spent chasing is a second not harvesting.

So a hunt has a time limit. If ten seconds pass with no crystal spilled, the Raider gives up, harvests and banks one ordinary load, then hunts again. It only follows an opponent within eight cells. It never pressures a carrier that is close to the shrine, because that delivery would finish before the second Disrupt.

An opponent that walls off or steps away while its Ward is down is hard to hit. The Collector has a switch for exactly that.

## On the real arena

Two three-minute Minecraft matches with live Jev calls, one with each agent on each side. Dream Relay 0.6, seed 809.

| Lime | Cyan | Score | Replay |
| --- | --- | ---: | --- |
| Jev Collector | Jev Raider | 240–225 | [Watch](https://mcpanel.blockwarriors.ai/dreamweaver/?replay=strategy-matchup-20261129-0#Arena) |
| Jev Raider | Jev Collector | 245–240 | [Watch](https://mcpanel.blockwarriors.ai/dreamweaver/?replay=strategy-matchup-20261129-1#Arena) |

The raid did not complete in either game. The Raider started three Disrupts in total and all three were blocked: two by Ward, one by a wall (first replay, 1:02 and 1:06). No crystal was stolen.

Its points came from harvesting. In each game it banked three 35-point loads from the north cache, which the Collector never took, and that is what won the second game.

Open **Bot decisions** under a replay to see what Jev answered for each side. Two games do not show which strategy is stronger.

## In simulation

| Collector setting | Collector mean | Raider mean | Raider wins | Crystals the Raider spilled |
| --- | ---: | ---: | ---: | ---: |
| Plain Collector | 414 | 403 | 5 of 8 | 34 |
| Collector with `evadeWhenExposed: true` | 464 | 406 | 0 of 8 | 2 |

Eight three-minute games each: seeds 701, 809, 907 and 1009, both sides. These are grid simulations with no model calls, so each bot played its first-choice option every time. They are not Minecraft matches and they do not measure Jev.

## What Jev decides, and what code decides

About twice a second the agent sends Jev a short list of options and Jev picks one.

- **Code** builds the list. A raid option appears only when it can work: `raid:strike` needs the opponent's Ward to be down, `raid:pressure` needs the carrier far from the shrine.
- **Jev** picks from the list: keep hunting, bank what it has, or go and harvest.
- **Code** handles timing: it holds still while Disrupt charges, and it only starts a strike on a target that will still be in range half a second later.

If Jev is slow or unavailable, the agent takes the first option on its own list.

## Settings to try

In `agent/config.ts`:

| Setting | Default | What it changes |
| --- | ---: | --- |
| `raid.budgetTicks` | 200 | How long a hunt may run without a spill (20 ticks = 1 second) |
| `raid.restTicks` | 240 | How long it harvests before hunting again |
| `raid.stalkCells` | 8 | How far away an opponent may be and still be followed |
| `raid.pressureFromCells` | 10 | How far from the shrine a carrier must be for the first Disrupt |

## Files

| File | What is in it |
| --- | --- |
| `agent/strategy.ts` | The whole strategy: the five raid steps, their conditions and their order |
| `agent/memory.ts` | The hunt clock, and a count of crystals spilled |
| `agent/config.ts` | The settings above |
| `agent/prompts.ts` | What the agent tells Jev |
| `tests/raider.test.ts` | One test per step |

## Run the checks

Use Node 24.

```sh
npm ci --ignore-scripts
npm run check
```

To submit a version, practice against the house bots and open replays, follow the [Jev starter instructions](https://github.com/project-blockwarriors/dreamweaver-jev-starter#your-first-submission). They apply to this repository unchanged.
