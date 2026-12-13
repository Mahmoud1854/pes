const QUESTS_URL = new URL("../data/quests.json", import.meta.url);

function isValidTier(tier) {
  return (
    tier &&
    Number.isInteger(tier.count) &&
    tier.count > 0 &&
    Number.isInteger(tier.reward) &&
    tier.reward > 0
  );
}

function isValidQuest(quest) {
  if (
    !quest ||
    typeof quest.id !== "string" ||
    quest.id.length === 0 ||
    typeof quest.name !== "string" ||
    quest.name.length === 0 ||
    typeof quest.type !== "string" ||
    quest.type.length === 0
  ) {
    return false;
  }

  if (
    quest.type === "count_owned_with_min_rating" &&
    !Number.isFinite(quest.minRating)
  ) {
    return false;
  }

  if (!Array.isArray(quest.tiers) || quest.tiers.length === 0) return false;
  if (!quest.tiers.every(isValidTier)) return false;

  const counts = quest.tiers.map((tier) => tier.count);
  return new Set(counts).size === counts.length;
}

export async function loadQuests() {
  let response;

  try {
    response = await fetch(QUESTS_URL);
  } catch (error) {
    throw new Error(
      "The quests file could not be loaded. Serve the project from a local web server.",
      { cause: error }
    );
  }

  if (!response.ok) {
    throw new Error(`The quests file returned ${response.status}.`);
  }

  const data = await response.json();
  if (!Array.isArray(data)) {
    throw new Error("The quests file is not a list.");
  }

  const quests = data.filter(isValidQuest);
  if (quests.length === 0) {
    throw new Error("There are no valid quests in the file.");
  }

  return quests.map((quest) => ({
    ...quest,
    tiers: [...quest.tiers].sort((a, b) => a.count - b.count),
  }));
}
