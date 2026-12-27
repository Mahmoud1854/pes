import { playerCards } from "./cards.js";
import { BENCH_SIZE } from "./storage.js";
import { dateKey } from "./dates.js";

// Same 11 slots as FORMATION in lineup.js.
export const XI_SLOTS = 11;

// One entry per quest type. A new quest that reuses an existing rule only needs
// a new object in quests.json; a new rule needs a new entry here.
export const QUEST_TYPES = {
  count_owned_with_min_rating(quest, { cards, ownedIds }) {
    const pool = playerCards(cards).filter(
      (card) => card.rating >= quest.minRating
    );
    const owned = pool.filter((card) => ownedIds.has(card.id));
    const goal = quest.tiers[quest.tiers.length - 1]?.count ?? 0;

    return {
      count: owned.length,
      goal,
      poolSize: pool.length,
      progressText:
        `You own ${owned.length} ${owned.length === 1 ? "card" : "cards"} ` +
        `with OVR ${quest.minRating} or higher.`,
    };
  },

  // Biggest group of owned cards that share one club.
  count_same_club(quest, { cards, ownedIds }) {
    const perClub = new Map();

    playerCards(cards).forEach((card) => {
      if (!ownedIds.has(card.id)) return;
      if (typeof card.club !== "string" || card.club.length === 0) return;
      perClub.set(card.club, (perClub.get(card.club) ?? 0) + 1);
    });

    let best = 0;
    let bestClub = null;
    perClub.forEach((count, club) => {
      if (count > best) {
        best = count;
        bestClub = club;
      }
    });

    const goal = quest.tiers[quest.tiers.length - 1]?.count ?? 0;

    return {
      count: best,
      goal,
      poolSize: perClub.size,
      progressText:
        best === 0
          ? "No club set yet. Own two cards from the same club to start one."
          : `Your biggest club set is ${best} ${best === 1 ? "card" : "cards"} from ${bestClub}.`,
    };
  },

  // Formation slots on the Lineup page filled with a card you own.
  count_lineup_slots(quest, { cards, ownedIds, state }) {
    const playerIds = new Set(playerCards(cards).map((card) => card.id));
    const lineup =
      state.lineup && typeof state.lineup === "object" ? state.lineup : {};
    const filled = new Set(
      Object.values(lineup).filter(
        (cardId) =>
          Number.isInteger(cardId) &&
          playerIds.has(cardId) &&
          ownedIds.has(cardId)
      )
    ).size;

    return {
      count: filled,
      goal: XI_SLOTS,
      poolSize: XI_SLOTS,
      progressText:
        filled >= XI_SLOTS
          ? `Your XI is complete: ${XI_SLOTS} of ${XI_SLOTS} slots filled.`
          : `Your XI has ${filled} of ${XI_SLOTS} slots filled.`,
    };
  },

  // Bench slots on the Lineup page holding a card you own.
  count_bench_slots(quest, { cards, ownedIds, state }) {
    const playerIds = new Set(playerCards(cards).map((card) => card.id));
    const bench = Array.isArray(state.bench) ? state.bench : [];
    const filled = new Set(
      bench.filter(
        (cardId) =>
          Number.isInteger(cardId) &&
          playerIds.has(cardId) &&
          ownedIds.has(cardId)
      )
    ).size;

    return {
      count: filled,
      goal: BENCH_SIZE,
      poolSize: BENCH_SIZE,
      progressText: `Your bench has ${filled} of ${BENCH_SIZE} players named.`,
    };
  },

  // Today's quiz only: correct answers from today's set of questions.
  count_daily_quiz_correct(quest, { state, today }) {
    const trivia =
      state.trivia && typeof state.trivia === "object" ? state.trivia : {};
    const isToday = trivia.date === today;
    const answers =
      isToday && Array.isArray(trivia.answers)
        ? trivia.answers.filter((answer) => answer && answer.correct === true)
        : [];
    const questionCount =
      isToday && Array.isArray(trivia.questionIds) && trivia.questionIds.length > 0
        ? trivia.questionIds.length
        : 0;
    const goal = quest.tiers[quest.tiers.length - 1]?.count ?? 0;

    return {
      count: answers.length,
      goal,
      poolSize: questionCount,
      progressText: isToday
        ? `You answered ${answers.length} of ${questionCount || goal} correctly today. This quest comes back every day.`
        : "No quiz answers today yet. Get every question right in one day to claim this. It comes back every day.",
    };
  },
};

// A quest with "reset": "daily" banks its claimed tiers per day, so it can be
// claimed again the next day. Everything else is claimed once and stays claimed.
export function claimedKey(quest, today = dateKey()) {
  return quest.reset === "daily" ? `${quest.id}@${today}` : quest.id;
}

export function claimedTiers(quest, state, today = dateKey()) {
  return state.claimedQuestTiers[claimedKey(quest, today)] ?? [];
}

export function unitLabel(quest, count) {
  const unit =
    typeof quest.unit === "string" && quest.unit ? quest.unit : "cards";
  if (count !== 1) return unit;
  return unit.endsWith("s") ? unit.slice(0, -1) : unit;
}

export function questContext(state, cards, today = dateKey()) {
  return {
    cards,
    ownedIds: new Set(state.ownedCardIds),
    state,
    today,
  };
}

export function progressFor(quest, context) {
  const handler = QUEST_TYPES[quest.type];
  if (!handler) return null;
  return handler(quest, context);
}

// Pays one tier once. Returns the new state, or null when the tier is already
// claimed or the quest's condition is not met.
export function claimTier(state, quest, tierCount, context) {
  const handler = QUEST_TYPES[quest.type];
  if (!handler) return null;

  const tier = quest.tiers.find((item) => item.count === tierCount);
  if (!tier) return null;

  const key = claimedKey(quest, context.today);
  const alreadyClaimed = state.claimedQuestTiers[key] ?? [];
  if (alreadyClaimed.includes(tier.count)) return null;

  const current = handler(quest, context);
  if (!current || current.count < tier.count) return null;

  const claimedQuestTiers = { ...state.claimedQuestTiers };

  // Drop yesterday's record for a daily quest so the saved list stays small.
  if (quest.reset === "daily") {
    Object.keys(claimedQuestTiers).forEach((entryKey) => {
      if (entryKey.startsWith(`${quest.id}@`) && entryKey !== key) {
        delete claimedQuestTiers[entryKey];
      }
    });
  }

  claimedQuestTiers[key] = [...alreadyClaimed, tier.count].sort((a, b) => a - b);

  return {
    ...state,
    claimedQuestTiers,
    coins: state.coins + tier.reward,
  };
}
