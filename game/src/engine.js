// BotArena duel engine: sealed-bid delivery orders, fully deterministic.
//
// The rules, exactly as the brief states them:
//   * a duel is 30 delivery orders, each needing 1-5 capacity units and
//     paying at most 8-28 points (its price ceiling);
//   * each bot starts each playing with 24 capacity units;
//   * on every order both bots see the order size, the price ceiling and
//     their own remaining capacity, then submit one hidden integer bid
//     or pass (return null);
//   * a bid is valid only above the bot's cost (3 points per capacity
//     unit), not above the ceiling, and only with enough capacity left;
//   * the lowest valid bid wins; on equal bids the fixed seat priority
//     decides (seat 0, the first-named seat, wins ties);
//   * the winner spends the capacity and earns its bid minus its cost;
//   * the same order sequence is played twice with the seats swapped,
//     each bot starting each playing at 24 capacity; the higher total
//     score wins the duel, equal totals are a draw.
//
// Same seed + same two bots => byte-identical duel log. The log carries
// a short hash so a replay can be checked at a glance.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_SEAT = 0; // fixed seat priority: seat 0 wins equal bids

/** xfnv1a string hash -> 32-bit seed, so any text works as a seed. */
export function seedFromString(text) {
  let h = 2166136261 >>> 0;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32: small deterministic PRNG, same stream on every machine. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The 30 orders for a seed. Size 1-5, ceiling 8-28. Some orders are
 * deliberately unprofitable (ceiling at or below cost): no valid bid
 * exists for them and they go to nobody, which is part of the game.
 */
export function generateOrders(seed) {
  const rand = mulberry32(seedFromString(`orders:${seed}`));
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    const size = 1 + Math.floor(rand() * 5);
    const ceiling = 8 + Math.floor(rand() * 21);
    orders.push({ index: i, size, ceiling, cost: COST_PER_UNIT * size });
  }
  return orders;
}

/** Why a bid is valid or not, in words a replay screen can show. */
export function judgeBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'passed' };
  if (!Number.isInteger(bid)) return { valid: false, reason: `bid ${bid} is not an integer` };
  if (order.size > capacityLeft) {
    return { valid: false, reason: `needs ${order.size} capacity, only ${capacityLeft} left` };
  }
  if (bid <= order.cost) {
    return { valid: false, reason: `bid ${bid} is not above cost ${order.cost}` };
  }
  if (bid > order.ceiling) {
    return { valid: false, reason: `bid ${bid} is above the ceiling ${order.ceiling}` };
  }
  return { valid: true, reason: `valid bid ${bid} (cost ${order.cost}, ceiling ${order.ceiling})` };
}

/**
 * What a bot may see when it bids: the order size, the price ceiling,
 * its own remaining capacity, and where it is in the sequence. It never
 * sees the opponent's bid (sealed) or the opponent's capacity.
 */
export function botView(order, capacityLeft, ordersLeft) {
  return {
    orderIndex: order.index,
    ordersLeft,
    size: order.size,
    ceiling: order.ceiling,
    cost: order.cost,
    capacityLeft,
  };
}

/**
 * One playing of the sequence. seatBots[0] sits in seat 0 (tie priority),
 * seatBots[1] in seat 1. Each bot is a fresh function from bot.create().
 * Returns the per-order log plus each seat's score and capacity left.
 */
export function playSequence(orders, seatBots, seed, leg) {
  const seats = seatBots.map((bot, seat) => ({
    seat,
    botId: bot.id,
    botName: bot.name,
    capacity: START_CAPACITY,
    score: 0,
    won: 0,
    bidFn: bot.create(`${seed}:leg${leg}:${bot.id}`),
  }));
  const log = [];
  for (const order of orders) {
    const ordersLeft = ORDERS_PER_DUEL - order.index;
    const bids = seats.map((s) => {
      try {
        const bid = s.bidFn(botView(order, s.capacity, ordersLeft));
        return bid === undefined ? null : bid;
      } catch {
        return null; // a crashing bot passes; the duel still replays
      }
    });
    const judged = bids.map((bid, seat) => judgeBid(bid, order, seats[seat].capacity));
    const validSeats = [0, 1].filter((seat) => judged[seat].valid);
    let winnerSeat = null;
    let why;
    if (validSeats.length === 0) {
      why = order.ceiling <= order.cost
        ? `no valid bid exists: ceiling ${order.ceiling} is not above cost ${order.cost}`
        : 'no valid bid: both bots passed or bid invalidly';
    } else if (validSeats.length === 1) {
      winnerSeat = validSeats[0];
      why = `only ${seats[winnerSeat].botName} bid validly`;
    } else if (bids[0] === bids[1]) {
      winnerSeat = TIE_SEAT;
      why = `equal bids ${bids[0]}: fixed seat priority gives it to seat ${TIE_SEAT} (${seats[TIE_SEAT].botName})`;
    } else {
      winnerSeat = bids[0] < bids[1] ? 0 : 1;
      why = `lowest valid bid wins: ${bids[winnerSeat]} beats ${bids[1 - winnerSeat]}`;
    }
    let profit = 0;
    if (winnerSeat !== null) {
      profit = bids[winnerSeat] - order.cost;
      seats[winnerSeat].capacity -= order.size;
      seats[winnerSeat].score += profit;
      seats[winnerSeat].won += 1;
    }
    log.push({
      leg,
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      bids,
      bidReasons: judged.map((j) => j.reason),
      winnerSeat,
      winnerBotId: winnerSeat === null ? null : seats[winnerSeat].botId,
      profit,
      why,
      capacityAfter: seats.map((s) => s.capacity),
      scoreAfter: seats.map((s) => s.score),
    });
  }
  return {
    leg,
    seatBotIds: seats.map((s) => s.botId),
    seatScores: seats.map((s) => s.score),
    seatCapacityLeft: seats.map((s) => s.capacity),
    seatOrdersWon: seats.map((s) => s.won),
    log,
  };
}

/**
 * A full duel: the sequence twice, seats swapped, 24 capacity each bot
 * in each playing. Totals decide; equal totals are a draw.
 */
export function playDuel(botA, botB, seed) {
  const orders = generateOrders(seed);
  const leg1 = playSequence(orders, [botA, botB], seed, 1);
  const leg2 = playSequence(orders, [botB, botA], seed, 2);
  const totals = {
    [botA.id]: leg1.seatScores[0] + leg2.seatScores[1],
    [botB.id]: leg1.seatScores[1] + leg2.seatScores[0],
  };
  const winnerBotId = totals[botA.id] === totals[botB.id]
    ? null
    : (totals[botA.id] > totals[botB.id] ? botA.id : botB.id);
  const duel = {
    format: 'botarena/duel-log/v1',
    seed: String(seed),
    botA: { id: botA.id, name: botA.name, version: botA.version ?? '' },
    botB: { id: botB.id, name: botB.name, version: botB.version ?? '' },
    orders,
    legs: [leg1, leg2],
    totals,
    winnerBotId,
    result: winnerBotId === null
      ? `Draw ${totals[botA.id]}-${totals[botB.id]}`
      : `${winnerBotId === botA.id ? botA.name : botB.name} wins ${totals[winnerBotId]}-${totals[winnerBotId === botA.id ? botB.id : botA.id]}`,
  };
  duel.hash = hashDuelLog(duel);
  return duel;
}

/** Short deterministic hash (cyrb53) of the canonical duel log. */
export function hashDuelLog(duel) {
  const canonical = JSON.stringify({
    seed: duel.seed,
    a: duel.botA.id,
    b: duel.botB.id,
    orders: duel.orders.map((o) => [o.size, o.ceiling]),
    legs: duel.legs.map((leg) => leg.log.map((e) => [e.bids, e.winnerSeat, e.profit])),
    totals: duel.totals,
  });
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

/** Export a duel log as portable JSON text. */
export function exportDuelLog(duel) {
  return JSON.stringify(duel, null, 2);
}

/** Import and validate a duel log; throws with a readable reason. */
export function importDuelLog(text) {
  const duel = JSON.parse(text);
  if (duel.format !== 'botarena/duel-log/v1') throw new Error('not a botarena/duel-log/v1 log');
  if (!Array.isArray(duel.orders) || duel.orders.length !== ORDERS_PER_DUEL) {
    throw new Error(`a duel log holds exactly ${ORDERS_PER_DUEL} orders`);
  }
  if (!Array.isArray(duel.legs) || duel.legs.length !== 2) {
    throw new Error('a duel log holds two playings (seats swapped)');
  }
  for (const leg of duel.legs) {
    if (!Array.isArray(leg.log) || leg.log.length !== ORDERS_PER_DUEL) {
      throw new Error('each playing logs every order');
    }
  }
  const recomputed = hashDuelLog(duel);
  if (duel.hash && duel.hash !== recomputed) {
    throw new Error(`log hash mismatch: file says ${duel.hash}, contents hash to ${recomputed}`);
  }
  duel.hash = recomputed;
  return duel;
}

/**
 * Round-robin leaderboard: every pair meets in both seat orders (a duel
 * with A named first and a duel with B named first, on derived seeds),
 * each duel itself already seat-swapped. League points 3/1/0.
 */
export function roundRobin(bots, seed) {
  const table = new Map(bots.map((bot) => [bot.id, {
    botId: bot.id, name: bot.name, played: 0, wins: 0, draws: 0,
    losses: 0, leaguePoints: 0, totalScore: 0, averageScore: 0,
  }]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const [first, second] of [[bots[i], bots[j]], [bots[j], bots[i]]]) {
        const duel = playDuel(first, second, `${seed}:${first.id}-vs-${second.id}`);
        duels.push(duel);
        for (const bot of [first, second]) {
          const row = table.get(bot.id);
          row.played += 1;
          row.totalScore += duel.totals[bot.id];
          if (duel.winnerBotId === null) { row.draws += 1; row.leaguePoints += 1; }
          else if (duel.winnerBotId === bot.id) { row.wins += 1; row.leaguePoints += 3; }
          else row.losses += 1;
        }
      }
    }
  }
  const rows = [...table.values()];
  for (const row of rows) row.averageScore = row.played ? row.totalScore / row.played : 0;
  rows.sort((x, y) => y.leaguePoints - x.leaguePoints
    || y.averageScore - x.averageScore || x.name.localeCompare(y.name));
  return { seed: String(seed), rows, duels };
}

/**
 * Version comparison: X and Y against the same three opponents on the
 * same seeds. Reports the score difference per opponent and every order
 * whose outcome changed between the X duel and the Y duel.
 */
export function compareVersions(botX, botY, opponents, seeds) {
  const rows = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  for (const opponent of opponents) {
    let scoreX = 0;
    let scoreY = 0;
    let oppVsX = 0;
    let oppVsY = 0;
    for (const seed of seeds) {
      const duelX = playDuel(botX, opponent, seed);
      const duelY = playDuel(botY, opponent, seed);
      scoreX += duelX.totals[botX.id];
      scoreY += duelY.totals[botY.id];
      oppVsX += duelX.totals[opponent.id];
      oppVsY += duelY.totals[opponent.id];
      for (let leg = 0; leg < 2; leg++) {
        for (let index = 0; index < ORDERS_PER_DUEL; index++) {
          const ex = duelX.legs[leg].log[index];
          const ey = duelY.legs[leg].log[index];
          const xWon = ex.winnerBotId === botX.id;
          const yWon = ey.winnerBotId === botY.id;
          if (xWon !== yWon || (xWon && ex.profit !== ey.profit)) {
            changedOrders.push({
              opponent: opponent.name, seed: String(seed), leg: leg + 1, index,
              size: ex.size, ceiling: ex.ceiling,
              xBid: ex.bids[leg === 0 ? 0 : 1], yBid: ey.bids[leg === 0 ? 0 : 1],
              xOutcome: xWon ? `won, +${ex.profit}` : 'did not win',
              yOutcome: yWon ? `won, +${ey.profit}` : 'did not win',
            });
          }
        }
      }
    }
    totalX += scoreX;
    totalY += scoreY;
    rows.push({
      opponent: opponent.name, scoreX, scoreY, difference: scoreY - scoreX,
      opponentVsX: oppVsX, opponentVsY: oppVsY,
    });
  }
  return {
    botX: { id: botX.id, name: botX.name },
    botY: { id: botY.id, name: botY.name },
    seeds: seeds.map(String), rows, totalX, totalY,
    totalDifference: totalY - totalX, changedOrders,
  };
}
