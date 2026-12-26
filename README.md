# BotArena — a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Jihuayz/botarena-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Jihuayz/botarena-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a complete, static browser app where two autonomous bot
strategies duel over sealed-bid delivery orders. Developers use it to
watch a duel, replay a loss order by order, run a round-robin league,
and compare two versions of their own bot on identical tasks. No build
step, no network requests: plain HTML, CSS and ES modules.

## The discipline: sealed-bid delivery orders

- A duel has exactly 30 delivery orders. Each needs 1–5 capacity units
  and pays at most 8–28 points (its price ceiling).
- Each bot starts with 24 capacity units.
- On every order both bots see the order size, the price ceiling and
  their own remaining capacity. Each submits one hidden integer bid,
  or passes.
- A bid is valid only above the bot's cost (3 points per capacity
  unit), not above the ceiling, and only with enough capacity left.
- The lowest valid bid wins. On equal bids the fixed seat priority
  decides: seat 0 wins ties (shown in the app and in every log line).
- The winner spends the capacity and earns its bid minus its cost.
- The same order sequence is played twice with the seats swapped, each
  bot starting each playing at 24 capacity. The higher total score
  wins the duel; equal totals are a draw.
- An order nobody can profitably take (ceiling at or below cost) goes
  to nobody — passing on it is part of the game.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play order
   by order with both bids, the winner, capacity left and running
   score visible; play, pause, step forward and back.
2. **Replay** — open any finished duel from its seed and step through
   every order; each step says why the order was won or lost. The seed
   and the duel-log hash are shown large.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both
   seat orders), with wins, draws, losses, league points (3 per win,
   1 per draw) and average score.
4. **Version comparison** — bot version X and version Y against the
   same three opponents on the same seeds, the score difference, and
   every order where the result changed.
5. **Developer page** — the bot interface, a try-your-own-bot box, and
   JSON export/import of a full duel log (import re-checks the hash).

## Determinism

The same seed and the same two bots always produce exactly the same
duel log. Orders come from a seeded PRNG (mulberry32 over an xfnv1a
seed hash), Zufall-fix draws only from its seeded stream, and the log
carries a short hash (cyrb53) shown on the arena and replay screens —
for seed `arena-42`, Taktik v2 vs Marge hashes to `616d8a1f8a70f628`
on every machine.

## Built-in bots

- **Sprint** — bids cost + 1 to win volume; runs dry early.
- **Marge** — bids for margin, about 2.2 points per unit.
- **Taktik v1** — adapts to remaining capacity and orders left.
- **Taktik v2** — v1 underpriced: winning cheaply wastes scarce
  capacity. v2 asks more of the headroom; the comparison screen shows
  it scoring 1645 against v1's 1054 on the same opponents and seeds.
- **Zufall-fix** — seeded pseudo-random bids.
- **Sparsam** — hoards capacity for fat ceilings.

## The bot interface

A bot is a JavaScript factory. `create(seedText)` is called once per
playing and returns the bidding function, which receives the visible
state and returns an integer bid or `null` to pass:

```js
export const myBot = {
  id: 'my-bot', name: 'MyBot', version: 'v1',
  description: 'What it does, in one line.',
  create(seedText) {
    return (view) => {
      // view: { orderIndex, ordersLeft, size, ceiling, cost, capacityLeft }
      if (view.size > view.capacityLeft) return null;
      if (view.ceiling <= view.cost) return null;
      return view.cost + 2;
    };
  },
};
```

To add a bot permanently: put it in `game/src/bots.js`, add it to
`BUILT_IN_BOTS`, and it appears in every picker, the league and the
comparison. To try one quickly, paste its bidding-function body into
the developer page — it joins the pickers for that session. Keep bots
deterministic: derive randomness from the seed text so replays stay
exact.

## Open the app

Serve the `game/` folder with any static HTTP server (Chrome does not
load ES modules from a double-clicked file):

```sh
node serve.ts        # then open http://localhost:8080
```

Screenshot states are deep-linkable: `?shot=arena`, `?shot=replay`,
`?shot=league`, `?shot=compare`.

## Handing in (make.fun)

`main.ts` (Node 22, standard library only) copies `game/` and
`screenshots/` to `/output` and writes `dossier.json` there:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT — see [LICENSE](LICENSE).
