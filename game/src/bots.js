// Built-in reference bots. A bot is a factory: create(seedText) returns
// the bidding function for one playing. The function receives the
// visible state { orderIndex, ordersLeft, size, ceiling, cost,
// capacityLeft } and returns an integer bid, or null to pass. Every bot
// here is deterministic: Zufall-fix draws only from its seeded stream.

import { mulberry32, seedFromString } from './engine.js';

function canBid(view) {
  return view.size <= view.capacityLeft && view.ceiling > view.cost;
}

/** Sprint: bids one point above cost to win volume, while capacity lasts. */
export const sprintBot = {
  id: 'sprint',
  name: 'Sprint',
  version: 'v1',
  description: 'Bids cost + 1 on every order it can carry: wins volume, earns 1 point a win, runs dry early.',
  create() {
    return (view) => (canBid(view) ? view.cost + 1 : null);
  },
};

/** Marge: bids for margin, asking roughly 2.2 points per capacity unit. */
export const margeBot = {
  id: 'marge',
  name: 'Marge',
  version: 'v1',
  description: 'Asks cost + about 2.2 points per unit, capped by the ceiling; passes thin orders.',
  create() {
    return (view) => {
      if (!canBid(view)) return null;
      const ask = view.cost + Math.ceil(view.size * 2.2);
      if (ask > view.ceiling) return view.ceiling - view.cost >= 2 ? view.ceiling : null;
      return ask;
    };
  },
};

/**
 * Taktik v1: adapts to remaining capacity and orders left. Capacity is
 * scarce (24 units for 30 orders averaging 3), so early it only takes
 * orders with real headroom, and it spends freely near the end.
 */
export function taktikBid(view, aggression = 1) {
  if (!canBid(view)) return null;
  const headroom = view.ceiling - view.cost;
  const capacityPerOrder = view.capacityLeft / view.ordersLeft;
  const late = view.ordersLeft <= 6;
  if (!late && capacityPerOrder < 1.2 && headroom < 4) return null;
  if (!late && view.size >= 4 && headroom < 5) return null;
  const share = late ? 0.25 : capacityPerOrder > 1.6 ? 0.45 : 0.6;
  const margin = Math.max(1, Math.round(headroom * share * aggression));
  return Math.min(view.ceiling, view.cost + margin);
}

export const taktikV1Bot = {
  id: 'taktik-v1',
  name: 'Taktik',
  version: 'v1',
  description: 'Adapts to remaining capacity and orders left: selective early, spends capacity late.',
  create() {
    return (view) => taktikBid(view, 1);
  },
};

/**
 * Taktik v2: the newer version for the comparison screen. Testing v1
 * showed it underpriced: winning cheaply wastes scarce capacity (24
 * units against 30 orders) that a later fat order would have paid far
 * more for. v2 asks about half again as much of the headroom, refuses
 * big low-headroom orders longer, and only discounts in the last three
 * orders so capacity is not left unspent. The comparison screen shows
 * the difference on identical opponents and seeds.
 */
export const taktikV2Bot = {
  id: 'taktik-v2',
  name: 'Taktik',
  version: 'v2',
  description: 'Taktik refined: asks more of the headroom, stricter on big thin orders, discounts only at the end.',
  create() {
    return (view) => {
      if (!canBid(view)) return null;
      const headroom = view.ceiling - view.cost;
      if (view.ordersLeft <= 3) {
        return Math.min(view.ceiling, view.cost + Math.max(1, Math.round(headroom * 0.5)));
      }
      if (view.size >= 4 && headroom < 7 && view.ordersLeft > 8) return null;
      return taktikBid(view, 1.5);
    };
  },
};

/** Zufall-fix: seeded pseudo-random bids; same seed, same bids. */
export const zufallFixBot = {
  id: 'zufall-fix',
  name: 'Zufall-fix',
  version: 'v1',
  description: 'Seeded pseudo-random: passes about one order in six, otherwise bids anywhere valid.',
  create(seedText) {
    const rand = mulberry32(seedFromString(`zufall:${seedText}`));
    return (view) => {
      if (!canBid(view)) return null;
      if (rand() < 0.16) return null;
      const span = view.ceiling - view.cost;
      return view.cost + 1 + Math.floor(rand() * span);
    };
  },
};

/** Sparsam: hoards capacity for fat ceilings, bids high when it moves. */
export const sparsamBot = {
  id: 'sparsam',
  name: 'Sparsam',
  version: 'v1',
  description: 'Only bids when the ceiling beats cost by 6+, then asks most of the headroom.',
  create() {
    return (view) => {
      if (!canBid(view)) return null;
      const headroom = view.ceiling - view.cost;
      if (headroom < 6 && view.ordersLeft > 5) return null;
      return Math.min(view.ceiling, view.cost + Math.max(2, Math.round(headroom * 0.75)));
    };
  },
};

/** The shipped roster: five reference bots, Taktik in two versions. */
export const BUILT_IN_BOTS = [sprintBot, margeBot, taktikV1Bot, taktikV2Bot, zufallFixBot, sparsamBot];

export function botById(id) {
  return BUILT_IN_BOTS.find((bot) => bot.id === id) ?? null;
}

/** Display name with version, e.g. "Taktik v2". */
export function botLabel(bot) {
  return bot.version ? `${bot.name} ${bot.version}` : bot.name;
}
