// The shapes the lineup can take. Every formation is ten outfield slots plus
// the keeper, and every slot id belongs to a line: d1..d5 at the back,
// m1..m5 in midfield, a1..a4 up front, gk in goal. Slot ids are shared between
// formations, so a player whose line still has room in the new shape keeps his
// slot when the formation changes.

const LINES = [
  { key: "attack", prefix: "a" },
  { key: "midfield", prefix: "m" },
  { key: "defence", prefix: "d" },
];

const KEEPER = { id: "gk", label: "GK", group: "keeper" };

// Labels are read left to right, the way the row sits on the pitch.
const SHAPES = [
  {
    id: "4-3-3",
    attack: ["LW", "ST", "RW"],
    midfield: ["LCM", "CM", "RCM"],
    defence: ["LB", "CB", "CB", "RB"],
  },
  {
    id: "4-2-4",
    attack: ["LW", "ST", "ST", "RW"],
    midfield: ["CM", "CM"],
    defence: ["LB", "CB", "CB", "RB"],
  },
  {
    id: "3-4-3",
    attack: ["LW", "ST", "RW"],
    midfield: ["LM", "LCM", "RCM", "RM"],
    defence: ["CB", "CB", "CB"],
  },
  {
    id: "3-5-2",
    attack: ["ST", "ST"],
    midfield: ["LM", "LCM", "CM", "RCM", "RM"],
    defence: ["CB", "CB", "CB"],
  },
  {
    id: "5-3-2",
    attack: ["ST", "ST"],
    midfield: ["LCM", "CM", "RCM"],
    defence: ["LB", "CB", "CB", "CB", "RB"],
  },
];

// The old single-shape lineup, saved before formations existed.
const LEGACY_IDS = {
  lw: "a1",
  st: "a2",
  rw: "a3",
  lcm: "m1",
  cm: "m2",
  rcm: "m3",
  lb: "d1",
  lcb: "d2",
  rcb: "d3",
  rb: "d4",
  gk: "gk",
};

function buildFormation(shape) {
  const rows = LINES.map(({ key, prefix }) => ({
    group: key,
    slots: shape[key].map((label, index) => ({
      id: `${prefix}${index + 1}`,
      label,
      group: key,
    })),
  }));

  rows.push({ group: "keeper", slots: [KEEPER] });

  return {
    id: shape.id,
    rows,
    slots: rows.flatMap((row) => row.slots),
  };
}

export const FORMATIONS = SHAPES.map(buildFormation);

export const DEFAULT_FORMATION_ID = FORMATIONS[0].id;

export const FORMATION_IDS = FORMATIONS.map((formation) => formation.id);

export function getFormation(formationId) {
  return (
    FORMATIONS.find((formation) => formation.id === formationId) ??
    FORMATIONS[0]
  );
}

export function slotIdsFor(formationId) {
  return new Set(getFormation(formationId).slots.map((slot) => slot.id));
}

// Moves a saved lineup onto a shape: a card whose line still has a slot keeps
// it, and a card whose line got smaller moves to a slot that is still open.
// Nothing is dropped, because both shapes have eleven slots.
export function remapLineup(lineup, fromFormationId, toFormationId) {
  const target = getFormation(toFormationId);

  if (!lineup || typeof lineup !== "object" || Array.isArray(lineup)) {
    return {};
  }

  if (getFormation(fromFormationId).id === target.id) {
    return pickSlots(lineup, target);
  }

  const entries = getFormation(fromFormationId)
    .slots.map((slot) => ({
      cardId: lineup[slot.id],
      group: slot.group,
    }))
    .filter((entry) => Number.isInteger(entry.cardId));

  const moved = {};
  const placed = new Set();

  target.slots.forEach((slot) => {
    const match = entries.find(
      (entry) => entry.group === slot.group && !placed.has(entry.cardId)
    );
    if (!match) return;

    placed.add(match.cardId);
    moved[slot.id] = match.cardId;
  });

  const waiting = entries.filter((entry) => !placed.has(entry.cardId));

  target.slots.forEach((slot) => {
    if (Number.isInteger(moved[slot.id])) return;

    const next = waiting.shift();
    if (next) moved[slot.id] = next.cardId;
  });

  return moved;
}

// Keeps only the slots the formation has, one card per slot.
export function pickSlots(lineup, formationOrId) {
  const slots =
    typeof formationOrId === "string"
      ? getFormation(formationOrId).slots
      : formationOrId.slots;
  const picked = {};
  const seen = new Set();

  slots.forEach((slot) => {
    const cardId = lineup?.[slot.id];
    if (!Number.isInteger(cardId) || seen.has(cardId)) return;

    seen.add(cardId);
    picked[slot.id] = cardId;
  });

  return picked;
}

// Reads a lineup saved before formations existed and returns it on slot ids
// the lineup page can use.
export function migrateLegacyLineup(lineup, formationId) {
  if (!lineup || typeof lineup !== "object" || Array.isArray(lineup)) {
    return {};
  }

  const migrated = {};

  Object.entries(lineup).forEach(([slotId, cardId]) => {
    if (!Number.isInteger(cardId)) return;
    migrated[LEGACY_IDS[slotId] ?? slotId] = cardId;
  });

  return pickSlots(migrated, formationId);
}
