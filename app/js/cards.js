const CARDS_URL = new URL("../data/cards.json", import.meta.url);
const ASSET_BASE = new URL("../", import.meta.url);

function isValidCard(card) {
  if (
    !card ||
    !Number.isInteger(card.id) ||
    typeof card.name !== "string" ||
    typeof card.club !== "string" ||
    typeof card.image !== "string"
  ) {
    return false;
  }

  if (card.type === "manager") return true;

  return (
    typeof card.position === "string" &&
    Number.isFinite(card.rating) &&
    (card.type === "unique" || card.type === "basic")
  );
}

export async function loadCards() {
  let response;

  try {
    response = await fetch(CARDS_URL);
  } catch (error) {
    throw new Error(
      "The cards file could not be loaded. Serve the project from a local web server.",
      { cause: error }
    );
  }

  if (!response.ok) {
    throw new Error(`The cards file returned ${response.status}.`);
  }

  const data = await response.json();
  if (!Array.isArray(data)) {
    throw new Error("The cards file is not a list.");
  }

  const cards = data.filter(isValidCard);
  if (cards.length === 0) {
    throw new Error("There are no valid cards in the file.");
  }

  return cards;
}

export function cardImageUrl(card) {
  return new URL(card.image, ASSET_BASE).href;
}

export function playerCards(cards) {
  return cards.filter((card) => card.type !== "manager");
}

export function managerCards(cards) {
  return cards.filter((card) => card.type === "manager");
}

export function uniqueCards(cards) {
  return cards.filter((card) => card.type === "unique");
}

export function basicCards(cards) {
  return cards.filter((card) => card.type === "basic");
}

export function welcomeCard(cards) {
  return (
    cards.find(
      (card) => card.welcome === true && card.type !== "manager"
    ) ?? null
  );
}

// Odds for one open of a random pack. A pack that lists coach cards (see
// managerIds in packages.json) gives them their own share of the draw first;
// the rest of the open is the usual unique/basic split. Managers never come
// out of a pack that does not list them.
export const PACK_ODDS = {
  coach: 0.1,
  unique: 0.2,
};

export function pickPackCard(
  cards,
  ownedIds = new Set(),
  random = Math.random,
  coachCards = []
) {
  // Reward cards (division prizes) and exchange-only players never come out of
  // a pack: those cards are earned by playing or bought in the Exchanges.
  const eligible = (list) =>
    list.filter(
      (card) => card.rewardOnly !== true && card.exchangeOnly !== true
    );

  const coaches = eligible(coachCards).filter(
    (card) => card.type === "manager"
  );
  const unownedCoaches = coaches.filter((card) => !ownedIds.has(card.id));

  const players = eligible(playerCards(cards));
  const unowned = players.filter((card) => !ownedIds.has(card.id));

  // The pack closes only when every card is collected, so a pack whose players
  // are all owned still owes the player the coaches it has left.
  if (unowned.length === 0 && unownedCoaches.length > 0) {
    return (
      unownedCoaches[Math.floor(random() * unownedCoaches.length)] ?? null
    );
  }

  if (unownedCoaches.length > 0 && random() < PACK_ODDS.coach) {
    return (
      unownedCoaches[Math.floor(random() * unownedCoaches.length)] ?? null
    );
  }

  const source = unowned.length > 0 ? unowned : players;

  const unique = uniqueCards(source);
  const basic = basicCards(source);
  const wantUnique = random() < PACK_ODDS.unique;

  const pool =
    wantUnique && unique.length > 0
      ? unique
      : basic.length > 0
        ? basic
        : unique;

  if (pool.length === 0) return null;
  return pool[Math.floor(random() * pool.length)] ?? null;
}

const escapeMap = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => escapeMap[character]);
}
