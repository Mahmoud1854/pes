import {
  DEFAULT_FORMATION_ID,
  FORMATION_IDS,
  migrateLegacyLineup,
} from "./formations.js";

const STORAGE_KEY = "ffc.state.v1";

export const BENCH_SIZE = 7;

const THEMES = ["light", "dark", "auto"];
const ORIENTATIONS = ["auto", "portrait", "landscape"];

export function createDefaultState() {
  return {
    version: 1,
    coins: 0,
    ownedCardIds: [],
    lineup: {},
    formation: DEFAULT_FORMATION_ID,
    bench: [],
    managerId: null,
    trivia: {
      date: null,
      questionIds: [],
      answers: [],
      completed: false,
    },
    lastWeeklyPackDate: null,
    welcomeCardClaimed: false,
    openedPackages: [],
    claimedQuestTiers: {},
    divisions: {
      points: 0,
      matchesDate: null,
      matchesPlayed: 0,
      rewards: [],
      lastMatch: null,
    },
    theme: "auto",
    orientation: "auto",
  };
}

function normalizeClaimedQuestTiers(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};

  return Object.fromEntries(
    Object.entries(raw)
      .filter(([, tiers]) => Array.isArray(tiers))
      .map(([questId, tiers]) => [
        questId,
        [...new Set(tiers.filter(Number.isInteger))],
      ])
  );
}

function normalizeDivisions(raw) {
  const base = {
    points: 0,
    matchesDate: null,
    matchesPlayed: 0,
    rewards: [],
    lastMatch: null,
  };

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;

  return {
    points: Number.isFinite(raw.points)
      ? Math.max(0, Math.floor(raw.points))
      : base.points,
    matchesDate: typeof raw.matchesDate === "string" ? raw.matchesDate : null,
    matchesPlayed: Number.isInteger(raw.matchesPlayed)
      ? Math.min(500, Math.max(0, raw.matchesPlayed))
      : base.matchesPlayed,
    rewards: Array.isArray(raw.rewards)
      ? [...new Set(raw.rewards.filter(Number.isInteger))]
      : [],
    lastMatch:
      raw.lastMatch &&
      typeof raw.lastMatch === "object" &&
      !Array.isArray(raw.lastMatch)
        ? { ...raw.lastMatch }
        : null,
  };
}

function normalizeBench(raw) {
  if (!Array.isArray(raw)) return [];

  const seen = new Set();

  return raw.slice(0, BENCH_SIZE).map((cardId) => {
    if (!Number.isInteger(cardId) || seen.has(cardId)) return null;
    seen.add(cardId);
    return cardId;
  });
}

function needsMigration(raw) {
  return (
    !THEMES.includes(raw.theme) ||
    !ORIENTATIONS.includes(raw.orientation) ||
    typeof raw.welcomeCardClaimed !== "boolean" ||
    !Array.isArray(raw.openedPackages) ||
    !Array.isArray(raw.bench) ||
    !FORMATION_IDS.includes(raw.formation) ||
    !(raw.managerId === null || Number.isInteger(raw.managerId)) ||
    !raw.claimedQuestTiers ||
    typeof raw.claimedQuestTiers !== "object" ||
    Array.isArray(raw.claimedQuestTiers) ||
    !raw.divisions ||
    typeof raw.divisions !== "object" ||
    Array.isArray(raw.divisions)
  );
}

function normalizeState(raw) {
  const fallback = createDefaultState();

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return fallback;
  }

  const trivia =
    raw.trivia && typeof raw.trivia === "object" && !Array.isArray(raw.trivia)
      ? raw.trivia
      : {};

  const answers = Array.isArray(trivia.answers)
    ? trivia.answers.filter(
        (answer) =>
          answer &&
          Number.isInteger(answer.questionId) &&
          Number.isInteger(answer.choice) &&
          typeof answer.correct === "boolean"
      )
    : [];

  const formation = FORMATION_IDS.includes(raw.formation)
    ? raw.formation
    : fallback.formation;

  return {
    ...fallback,
    coins: Number.isFinite(raw.coins)
      ? Math.max(0, Math.floor(raw.coins))
      : fallback.coins,
    ownedCardIds: Array.isArray(raw.ownedCardIds)
      ? [...new Set(raw.ownedCardIds.filter(Number.isInteger))]
      : [],
    lineup: migrateLegacyLineup(raw.lineup, formation),
    formation,
    bench: normalizeBench(raw.bench),
    managerId: Number.isInteger(raw.managerId) ? raw.managerId : null,
    trivia: {
      date: typeof trivia.date === "string" ? trivia.date : fallback.trivia.date,
      questionIds: Array.isArray(trivia.questionIds)
        ? trivia.questionIds.filter(Number.isInteger)
        : [],
      answers,
      completed: Boolean(trivia.completed),
    },
    lastWeeklyPackDate:
      typeof raw.lastWeeklyPackDate === "string"
        ? raw.lastWeeklyPackDate
        : fallback.lastWeeklyPackDate,
    welcomeCardClaimed: Boolean(raw.welcomeCardClaimed),
    openedPackages: Array.isArray(raw.openedPackages)
      ? [...new Set(raw.openedPackages.filter((id) => typeof id === "string"))]
      : [],
    claimedQuestTiers: normalizeClaimedQuestTiers(raw.claimedQuestTiers),
    divisions: normalizeDivisions(raw.divisions),
    theme: THEMES.includes(raw.theme) ? raw.theme : fallback.theme,
    orientation: ORIENTATIONS.includes(raw.orientation)
      ? raw.orientation
      : fallback.orientation,
  };
}

function announce(state) {
  window.dispatchEvent(
    new CustomEvent("ffc:statechange", { detail: state })
  );
}

export function loadState() {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) return createDefaultState();

    const raw = JSON.parse(saved);
    const next = normalizeState(raw);

    if (raw && typeof raw === "object" && needsMigration(raw)) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }

    return next;
  } catch (error) {
    console.warn("Could not read saved progress.", error);
    return createDefaultState();
  }
}

export function saveState(state) {
  const next = normalizeState(state);

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    announce(next);
    return next;
  } catch (error) {
    console.warn("Could not save progress.", error);
    return next;
  }
}

export function updateState(updater) {
  const current = loadState();
  const result = updater(current);
  const next = result && typeof result === "object" ? result : current;
  return saveState(next);
}

export function resetState() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.warn("Could not reset progress.", error);
  }
  const fresh = createDefaultState();
  announce(fresh);
  return fresh;
}
