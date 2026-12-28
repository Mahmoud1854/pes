import { playerCards } from "./cards.js";

// Same 11 slots as FORMATION in lineup.js.
export const SLOT_IDS = [
  "lw",
  "st",
  "rw",
  "lcm",
  "cm",
  "rcm",
  "lb",
  "lcb",
  "rcb",
  "rb",
  "gk",
];

export function emptyDivisions() {
  return {
    points: 0,
    matchesDate: null,
    matchesPlayed: 0,
    rewards: [],
    lastMatch: null,
  };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

// Ascending by points needed: division 5 (0) first, division 1 (1500) last.
export function sortedDivisions(config) {
  return [...config.divisions].sort((a, b) => a.minPoints - b.minPoints);
}

export function divisionForPoints(config, points) {
  const divisions = sortedDivisions(config);
  let current = divisions[0];

  divisions.forEach((division) => {
    if (points >= division.minPoints) current = division;
  });

  return current;
}

// The division one step up (a smaller number), or null in division 1.
export function nextDivisionUp(config, division) {
  const divisions = sortedDivisions(config);
  const index = divisions.findIndex(
    (entry) => entry.division === division.division
  );

  return index >= 0 && index + 1 < divisions.length
    ? divisions[index + 1]
    : null;
}

export function progressToNext(config, points) {
  const division = divisionForPoints(config, points);
  const next = nextDivisionUp(config, division);

  if (!next) {
    return {
      division,
      next: null,
      pointsIntoDivision: points - division.minPoints,
      span: 0,
      remaining: 0,
      percent: 100,
    };
  }

  const span = next.minPoints - division.minPoints;
  const into = clamp(points - division.minPoints, 0, span);

  return {
    division,
    next,
    pointsIntoDivision: into,
    span,
    remaining: Math.max(0, next.minPoints - points),
    percent: span > 0 ? clamp((into / span) * 100, 0, 100) : 100,
  };
}

// Win odds from the gap between his overall and the AI's: 2% per rating point,
// never better than 85% and never worse than 10%. A draw is likelier the closer
// the two sides are.
export function matchChances(overall, aiOverall) {
  const diff = overall - aiOverall;
  const win = clamp(0.5 + diff * 0.02, 0.1, 0.85);
  const draw = clamp(0.3 - Math.abs(diff) * 0.005, 0.1, 0.3);
  const loss = Math.max(0.02, 1 - win - draw);
  const total = win + draw + loss;

  return { win: win / total, draw: draw / total, loss: loss / total };
}

export function rollOutcome(chances, random = Math.random) {
  const roll = random();
  if (roll < chances.win) return "win";
  if (roll < chances.win + chances.draw) return "draw";
  return "loss";
}

// A scoreline that matches the result, for flavour only.
export function scoreFor(outcome, random = Math.random) {
  const pick = (max) => Math.floor(random() * (max + 1));

  if (outcome === "win") {
    const away = pick(2);
    return { home: away + 1 + pick(1), away };
  }

  if (outcome === "loss") {
    const home = pick(2);
    return { home, away: home + 1 + pick(1) };
  }

  const goals = pick(2);
  return { home: goals, away: goals };
}

// Average rating of the eleven slots, using the same rule as the Lineup page:
// only cards he owns, one card per slot.
export function lineupSummary(state, cards) {
  const players = new Map(playerCards(cards).map((card) => [card.id, card]));
  const owned = new Set(state.ownedCardIds);
  const lineup =
    state.lineup && typeof state.lineup === "object" ? state.lineup : {};
  const picked = [];

  SLOT_IDS.forEach((slotId) => {
    const cardId = lineup[slotId];
    if (!Number.isInteger(cardId)) return;
    if (!owned.has(cardId)) return;

    const card = players.get(cardId);
    if (!card) return;
    if (picked.some((item) => item.id === card.id)) return;

    picked.push(card);
  });

  const total = picked.reduce((sum, card) => sum + card.rating, 0);

  return {
    filled: picked.length,
    total: SLOT_IDS.length,
    complete: picked.length === SLOT_IDS.length,
    overall: picked.length > 0 ? round1(total / picked.length) : 0,
  };
}

export function matchesPlayedToday(state, today) {
  const divisions = state.divisions ?? emptyDivisions();
  return divisions.matchesDate === today ? divisions.matchesPlayed : 0;
}

export function matchesLeft(config, state, today) {
  return Math.max(0, config.matchesPerDay - matchesPlayedToday(state, today));
}

// The closest reward card still ahead of him: a division above his own whose
// card he has neither earned nor been handed yet.
export function nextReward(config, state) {
  const divisions = { ...emptyDivisions(), ...(state.divisions ?? {}) };
  const rewards = new Set(divisions.rewards);
  const owned = new Set(state.ownedCardIds);
  const current = divisionForPoints(config, divisions.points);

  const ahead = sortedDivisions(config)
    .filter((division) => division.division < current.division)
    .filter((division) => Number.isInteger(division.rewardCardId))
    .filter((division) => !rewards.has(division.division))
    .filter((division) => !owned.has(division.rewardCardId))
    .sort((a, b) => b.division - a.division);

  return ahead[0]
    ? { division: ahead[0].division, cardId: ahead[0].rewardCardId }
    : null;
}

// Hands over every reward card he has already earned but does not own yet.
// Safe to run on every load: a division is only granted once.
export function grantDueRewards(state, config) {
  const divisions = { ...emptyDivisions(), ...(state.divisions ?? {}) };
  const rewards = [...divisions.rewards];
  const owned = new Set(state.ownedCardIds);
  const granted = [];

  sortedDivisions(config).forEach((division) => {
    if (!Number.isInteger(division.rewardCardId)) return;
    if (divisions.points < division.minPoints) return;
    if (rewards.includes(division.division)) return;

    rewards.push(division.division);
    owned.add(division.rewardCardId);
    granted.push({ division: division.division, cardId: division.rewardCardId });
  });

  if (granted.length === 0) return { state, granted };

  return {
    state: {
      ...state,
      ownedCardIds: [...owned],
      divisions: { ...divisions, rewards },
    },
    granted,
  };
}

// Plays one match. Returns null when today's matches are used up.
// A loss never drops him below the floor of the division he is in, so a bad run
// costs points but never demotes him.
export function resolveMatch({
  config,
  state,
  overall,
  today,
  random = Math.random,
}) {
  const divisions = { ...emptyDivisions(), ...(state.divisions ?? {}) };
  const playedToday =
    divisions.matchesDate === today ? divisions.matchesPlayed : 0;

  if (playedToday >= config.matchesPerDay) return null;

  const divisionBefore = divisionForPoints(config, divisions.points);
  const chances = matchChances(overall, divisionBefore.aiOverall);
  const outcome = rollOutcome(chances, random);
  const score = scoreFor(outcome, random);
  const rawDelta = config.pointsPerResult[outcome] ?? 0;
  const pointsAfter = Math.max(
    divisionBefore.minPoints,
    divisions.points + rawDelta
  );
  const pointsDelta = pointsAfter - divisions.points;
  const divisionAfter = divisionForPoints(config, pointsAfter);

  const next = {
    ...state,
    divisions: {
      ...divisions,
      points: pointsAfter,
      matchesDate: today,
      matchesPlayed: playedToday + 1,
      lastMatch: {
        at: today,
        outcome,
        score,
        pointsDelta,
        pointsAfter,
        division: divisionAfter.division,
        aiOverall: divisionBefore.aiOverall,
        overall: round1(overall),
      },
    },
  };

  const granted = grantDueRewards(next, config);

  return {
    state: granted.state,
    outcome,
    score,
    pointsDelta,
    pointsBefore: divisions.points,
    pointsAfter,
    divisionBefore,
    divisionAfter,
    divisionUp: divisionAfter.division < divisionBefore.division,
    chances,
    granted: granted.granted,
  };
}
