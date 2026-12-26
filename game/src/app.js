// BotArena screens: arena (live duel), replay, leaderboard, version
// comparison and the developer page. Everything is driven by the real
// engine in engine.js and the roster in bots.js; nothing here talks to
// the network, and the same seed always replays the same duel.

import {
  playDuel, roundRobin, compareVersions, exportDuelLog, importDuelLog,
  START_CAPACITY,
} from './engine.js';
import { BUILT_IN_BOTS, botLabel } from './bots.js';

const $ = (id) => document.getElementById(id);
const roster = [...BUILT_IN_BOTS];

/* ---------- shared helpers ---------- */

function fillBotSelect(select, selectedId) {
  select.innerHTML = '';
  for (const bot of roster) {
    const option = document.createElement('option');
    option.value = bot.id;
    option.textContent = botLabel(bot);
    select.append(option);
  }
  if (selectedId) select.value = selectedId;
}

function botFrom(select) {
  return roster.find((bot) => bot.id === select.value) ?? roster[0];
}

/** Flatten a duel's two legs into one 60-step timeline for playback. */
function timeline(duel) {
  const steps = [];
  for (const leg of duel.legs) {
    for (const entry of leg.log) steps.push({ leg: leg.leg, entry });
  }
  return steps;
}

/** Score and capacity per named bot after `upto` timeline steps. */
function stateAfter(duel, upto) {
  const steps = timeline(duel);
  const totals = { [duel.botA.id]: 0, [duel.botB.id]: 0 };
  let capacity = { [duel.botA.id]: START_CAPACITY, [duel.botB.id]: START_CAPACITY };
  for (let i = 0; i < upto; i++) {
    const { leg, entry } = steps[i];
    const seatIds = duel.legs[leg - 1].seatBotIds;
    totals[seatIds[0]] = (leg === 1 ? 0 : duel.legs[0].seatScores[1]) + entry.scoreAfter[0];
    totals[seatIds[1]] = (leg === 1 ? 0 : duel.legs[0].seatScores[0]) + entry.scoreAfter[1];
    capacity = { [seatIds[0]]: entry.capacityAfter[0], [seatIds[1]]: entry.capacityAfter[1] };
  }
  return { totals, capacity };
}

function bidText(bid) {
  return bid === null ? 'pass' : String(bid);
}

function winnerName(duel, entry) {
  if (entry.winnerBotId === null) return 'nobody';
  return entry.winnerBotId === duel.botA.id ? duel.botA.name : duel.botB.name;
}

/** Render the full 60-row log; rows past `upto` are dimmed as future. */
function renderLogTable(tbody, duel, upto) {
  tbody.innerHTML = '';
  timeline(duel).forEach(({ leg, entry }, i) => {
    const row = document.createElement('tr');
    if (i === upto - 1) row.className = 'current';
    if (i >= upto) row.className = 'future';
    // Bids are stored per seat; show them per named bot (A first).
    const aSeat = leg === 1 ? 0 : 1;
    const cells = [
      leg, entry.index + 1, entry.size, entry.ceiling,
      bidText(entry.bids[aSeat]), bidText(entry.bids[1 - aSeat]),
      winnerName(duel, entry), entry.winnerBotId ? `+${entry.profit}` : '0',
    ];
    for (const cell of cells) {
      const td = document.createElement('td');
      td.textContent = cell;
      row.append(td);
    }
    const why = document.createElement('td');
    why.className = 'why-cell';
    why.textContent = entry.why;
    row.append(why);
    tbody.append(row);
  });
}

/* ---------- tabs ---------- */

function showScreen(name) {
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.screen === name);
  });
  document.querySelectorAll('.screen').forEach((screen) => {
    screen.classList.toggle('active', screen.id === `screen-${name}`);
  });
}
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => showScreen(tab.dataset.screen));
});

/* ---------- 1. arena / live duel ---------- */

const arena = { duel: null, step: 0, timer: null };

function arenaNewDuel() {
  arenaStop();
  arena.duel = playDuel(botFrom($('arena-bot-a')), botFrom($('arena-bot-b')), $('arena-seed').value || 'arena-42');
  arena.step = 0;
  arenaRender();
}

function arenaRender() {
  const duel = arena.duel;
  if (!duel) return;
  const steps = timeline(duel);
  const { totals, capacity } = stateAfter(duel, arena.step);
  $('arena-seed-show').textContent = duel.seed;
  $('arena-hash').textContent = duel.hash;
  $('arena-name-a').textContent = `${duel.botA.name} ${duel.botA.version}`.trim();
  $('arena-name-b').textContent = `${duel.botB.name} ${duel.botB.version}`.trim();
  $('arena-score-a').textContent = totals[duel.botA.id];
  $('arena-score-b').textContent = totals[duel.botB.id];
  $('arena-cap-a').textContent = capacity[duel.botA.id];
  $('arena-cap-b').textContent = capacity[duel.botB.id];
  $('arena-capbar-a').style.width = `${(capacity[duel.botA.id] / START_CAPACITY) * 100}%`;
  $('arena-capbar-b').style.width = `${(capacity[duel.botB.id] / START_CAPACITY) * 100}%`;
  $('arena-progress').textContent = arena.step === 0
    ? 'Order 0 of 60 (two playings, seats swapped)'
    : `Order ${arena.step} of 60 — leg ${steps[arena.step - 1].leg} of 2${steps[arena.step - 1].leg === 2 ? ' (seats swapped)' : ''}`;
  $('arena-result').textContent = arena.step >= steps.length ? duel.result : '';
  $('arena-card-a').classList.toggle('winner', arena.step >= steps.length && duel.winnerBotId === duel.botA.id);
  $('arena-card-b').classList.toggle('winner', arena.step >= steps.length && duel.winnerBotId === duel.botB.id);
  if (arena.step === 0) {
    $('arena-bid-a').textContent = '–';
    $('arena-bid-b').textContent = '–';
    $('arena-order-title').textContent = 'Ready';
    $('arena-order-size').textContent = '30 orders × 2 legs';
    $('arena-order-ceiling').textContent = '8–28';
    $('arena-order-cost').textContent = '3 / unit';
    $('arena-why').textContent = 'Press Play or Step: both bots bid hidden, lowest valid bid wins, seat 0 wins ties.';
  } else {
    const { leg, entry } = steps[arena.step - 1];
    const aSeat = leg === 1 ? 0 : 1;
    $('arena-bid-a').textContent = bidText(entry.bids[aSeat]);
    $('arena-bid-b').textContent = bidText(entry.bids[1 - aSeat]);
    $('arena-order-title').textContent = `Leg ${leg} · Order ${entry.index + 1} of 30`;
    $('arena-order-size').textContent = `${entry.size} unit${entry.size > 1 ? 's' : ''}`;
    $('arena-order-ceiling').textContent = entry.ceiling;
    $('arena-order-cost').textContent = entry.cost;
    $('arena-why').textContent = entry.winnerBotId
      ? `${winnerName(duel, entry)} wins it (+${entry.profit}). ${entry.why}.`
      : `Nobody wins it. ${entry.why}.`;
  }
  renderLogTable($('arena-log').querySelector('tbody'), duel, arena.step);
}

function arenaStep(delta) {
  if (!arena.duel) arenaNewDuel();
  arena.step = Math.max(0, Math.min(60, arena.step + delta));
  if (arena.step >= 60) arenaStop();
  arenaRender();
}

function arenaStop() {
  if (arena.timer !== null) clearInterval(arena.timer);
  arena.timer = null;
  $('arena-play').textContent = 'Play';
}

function arenaTogglePlay() {
  if (arena.timer !== null) { arenaStop(); return; }
  if (arena.step >= 60) arena.step = 0;
  $('arena-play').textContent = 'Pause';
  arena.timer = setInterval(() => arenaStep(1), Number($('arena-speed').value));
}

$('arena-new').addEventListener('click', arenaNewDuel);
$('arena-step').addEventListener('click', () => { arenaStop(); arenaStep(1); });
$('arena-back').addEventListener('click', () => { arenaStop(); arenaStep(-1); });
$('arena-play').addEventListener('click', arenaTogglePlay);
$('arena-speed').addEventListener('change', () => {
  if (arena.timer !== null) { arenaStop(); arenaTogglePlay(); }
});

/* ---------- 2. replay ---------- */

const replay = { duel: null, step: 0 };

function replayLoad(duel) {
  replay.duel = duel ?? playDuel(botFrom($('replay-bot-a')), botFrom($('replay-bot-b')), $('replay-seed').value || 'arena-42');
  replay.step = 0;
  $('replay-slider').value = '0';
  replayRender();
}

function replayRender() {
  const duel = replay.duel;
  if (!duel) return;
  $('replay-seed-show').textContent = duel.seed;
  $('replay-hash').textContent = duel.hash;
  $('replay-slider').value = String(replay.step);
  if (replay.step === 0) {
    $('replay-detail').textContent =
      `${duel.botA.name} vs ${duel.botB.name}, seed ${duel.seed}, log hash ${duel.hash}. ` +
      `Final: ${duel.result}. Step forward to see why each order was won or lost.`;
  } else {
    const { leg, entry } = timeline(duel)[replay.step - 1];
    const aSeat = leg === 1 ? 0 : 1;
    const { totals } = stateAfter(duel, replay.step);
    $('replay-detail').textContent =
      `Leg ${leg}, order ${entry.index + 1}: ${entry.size} units, ceiling ${entry.ceiling}, cost ${entry.cost}. ` +
      `${duel.botA.name} bid ${bidText(entry.bids[aSeat])} (${entry.bidReasons[aSeat]}); ` +
      `${duel.botB.name} bid ${bidText(entry.bids[1 - aSeat])} (${entry.bidReasons[1 - aSeat]}). ` +
      (entry.winnerBotId
        ? `${winnerName(duel, entry)} wins +${entry.profit} — ${entry.why}.`
        : `Nobody wins — ${entry.why}.`) +
      ` Running total ${totals[duel.botA.id]}–${totals[duel.botB.id]}.`;
  }
  renderLogTable($('replay-log').querySelector('tbody'), duel, replay.step);
}

$('replay-load').addEventListener('click', () => replayLoad());
$('replay-step').addEventListener('click', () => {
  replay.step = Math.min(60, replay.step + 1); replayRender();
});
$('replay-back').addEventListener('click', () => {
  replay.step = Math.max(0, replay.step - 1); replayRender();
});
$('replay-slider').addEventListener('input', (event) => {
  replay.step = Number(event.target.value); replayRender();
});

/* ---------- 3. leaderboard ---------- */

function runLeague() {
  const seed = $('league-seed').value || 'league-7';
  const { rows, duels } = roundRobin(roster, seed);
  const tbody = $('league-table').querySelector('tbody');
  tbody.innerHTML = '';
  rows.forEach((row, i) => {
    const tr = document.createElement('tr');
    const bot = roster.find((b) => b.id === row.botId);
    const cells = [i + 1, botLabel(bot), row.played, row.wins, row.draws,
      row.losses, row.leaguePoints, row.averageScore.toFixed(1)];
    for (const cell of cells) {
      const td = document.createElement('td');
      td.textContent = cell;
      tr.append(td);
    }
    tbody.append(tr);
  });
  $('league-note').textContent =
    `${duels.length} duels on league seed ${seed}: every pair in both seat orders, ` +
    'each duel seat-swapped. Re-running the same seed gives the same table.';
}
$('league-run').addEventListener('click', runLeague);

/* ---------- 4. version comparison ---------- */

function runCompare() {
  const botX = botFrom($('compare-x'));
  const botY = botFrom($('compare-y'));
  const opponents = roster.filter((bot) => bot.id !== botX.id && bot.id !== botY.id).slice(0, 3);
  const seeds = $('compare-seeds').value.split(',').map((s) => s.trim()).filter(Boolean);
  const result = compareVersions(botX, botY, opponents, seeds.length ? seeds : ['cmp-1']);
  $('compare-summary').textContent =
    `${botLabel(botY)} vs ${botLabel(botX)}: ${result.totalY} against ${result.totalX} ` +
    `over ${opponents.length} opponents × ${result.seeds.length} seeds ` +
    `(difference ${result.totalDifference >= 0 ? '+' : ''}${result.totalDifference}). ` +
    `${result.changedOrders.length} orders changed outcome.`;
  const tbody = $('compare-table').querySelector('tbody');
  tbody.innerHTML = '';
  for (const row of result.rows) {
    const tr = document.createElement('tr');
    for (const cell of [row.opponent, row.scoreX, row.scoreY,
      `${row.difference >= 0 ? '+' : ''}${row.difference}`, row.opponentVsX, row.opponentVsY]) {
      const td = document.createElement('td');
      td.textContent = cell;
      tr.append(td);
    }
    tbody.append(tr);
  }
  const changed = $('compare-changed').querySelector('tbody');
  changed.innerHTML = '';
  for (const order of result.changedOrders.slice(0, 80)) {
    const tr = document.createElement('tr');
    for (const cell of [order.opponent, order.seed, order.leg, order.index + 1,
      order.size, order.ceiling, bidText(order.xBid), bidText(order.yBid),
      order.xOutcome, order.yOutcome]) {
      const td = document.createElement('td');
      td.textContent = cell;
      tr.append(td);
    }
    changed.append(tr);
  }
}
$('compare-run').addEventListener('click', runCompare);

/* ---------- 5. developer page ---------- */

function renderRoster() {
  const list = $('bot-roster');
  list.innerHTML = '';
  for (const bot of roster) {
    const li = document.createElement('li');
    li.innerHTML = '';
    const strong = document.createElement('strong');
    strong.textContent = botLabel(bot);
    li.append(strong, document.createTextNode(` — ${bot.description}`));
    list.append(li);
  }
}

function refreshPickers() {
  fillBotSelect($('arena-bot-a'), $('arena-bot-a').value || 'taktik-v2');
  fillBotSelect($('arena-bot-b'), $('arena-bot-b').value || 'marge');
  fillBotSelect($('replay-bot-a'), $('replay-bot-a').value || 'taktik-v2');
  fillBotSelect($('replay-bot-b'), $('replay-bot-b').value || 'marge');
  fillBotSelect($('compare-x'), $('compare-x').value || 'taktik-v1');
  fillBotSelect($('compare-y'), $('compare-y').value || 'taktik-v2');
  renderRoster();
}

$('custom-add').addEventListener('click', () => {
  const name = $('custom-name').value.trim() || 'MyBot';
  try {
    // The pasted body becomes the bidding function; it runs locally only.
    const bidFn = new Function('view', $('custom-body').value);
    const probe = bidFn({ orderIndex: 0, ordersLeft: 30, size: 2, ceiling: 20, cost: 6, capacityLeft: 24 });
    if (probe !== null && !Number.isInteger(probe)) throw new Error('the function must return an integer bid or null');
    const id = `custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${roster.length}`;
    roster.push({
      id, name, version: 'custom',
      description: 'Your own bot, added on the developer page.',
      create: () => (view) => bidFn(view),
    });
    refreshPickers();
    $('custom-note').textContent = `${name} added to every bot picker.`;
  } catch (err) {
    $('custom-note').textContent = `Not added: ${err.message}`;
  }
});

$('log-export').addEventListener('click', () => {
  if (!arena.duel) arenaNewDuel();
  $('log-text').value = exportDuelLog(arena.duel);
  $('log-note').textContent = `Exported seed ${arena.duel.seed}, hash ${arena.duel.hash}.`;
});

$('log-download').addEventListener('click', () => {
  if (!$('log-text').value) $('log-export').click();
  const blob = new Blob([$('log-text').value], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `botarena-${arena.duel?.seed ?? 'duel'}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
});

$('log-import').addEventListener('click', () => {
  try {
    const duel = importDuelLog($('log-text').value);
    replayLoad(duel);
    showScreen('replay');
    $('log-note').textContent = `Imported seed ${duel.seed}, hash verified ${duel.hash}.`;
  } catch (err) {
    $('log-note').textContent = `Import refused: ${err.message}`;
  }
});

/* ---------- boot + screenshot states (?shot=arena|replay|league|compare) ---------- */

refreshPickers();
arenaNewDuel();
replayLoad();
runLeague();
runCompare();

const shot = new URLSearchParams(location.search).get('shot');
if (shot === 'arena') { arena.step = 17; arenaRender(); showScreen('arena'); }
if (shot === 'replay') { replay.step = 23; replayRender(); showScreen('replay'); }
if (shot === 'league') showScreen('leaderboard');
if (shot === 'compare') showScreen('compare');
