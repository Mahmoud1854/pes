import {
  loadCards,
  cardImageUrl,
  escapeHtml,
  playerCards,
  managerCards,
} from "./cards.js";
import { loadState, updateState, BENCH_SIZE } from "./storage.js";
import { initSharedUI } from "./ui.js";
import {
  FORMATIONS,
  getFormation,
  pickSlots,
  remapLineup,
} from "./formations.js";

const SLOT_COUNT = 11;

const CLOSE = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"></path></svg>`;

const root = document.querySelector("[data-lineup-root]");

const app = {
  cards: [],
  managers: [],
  ownedIds: new Set(),
  state: null,
  formation: getFormation(),
  picker: null,
  pickerContext: null,
  switchNote: "",
};

initSharedUI();
boot();

async function boot() {
  renderLoading();

  try {
    const cards = await loadCards();
    app.cards = playerCards(cards);
    app.managers = managerCards(cards);
    app.state = loadState();
    app.formation = getFormation(app.state.formation);
    app.ownedIds = new Set(app.state.ownedCardIds);
    cleanLineup();
    cleanBench();
    renderLineup();
  } catch (error) {
    console.error("Lineup could not start.", error);
    renderError();
  }
}

function normalizeLineup(raw) {
  return pickSlots(raw, app.formation);
}

function cleanLineup() {
  const normalized = normalizeLineup(app.state.lineup);
  const cleaned = {};
  const seen = new Set();

  app.formation.slots.forEach((slot) => {
    const cardId = normalized[slot.id];
    if (!Number.isInteger(cardId) || seen.has(cardId)) return;
    if (!app.ownedIds.has(cardId)) return;

    cleaned[slot.id] = cardId;
    seen.add(cardId);
  });

  const currentManagerId = Number.isInteger(app.state.managerId)
    ? app.state.managerId
    : null;
  const managerValid =
    currentManagerId !== null &&
    app.ownedIds.has(currentManagerId) &&
    app.managers.some((card) => card.id === currentManagerId);
  const cleanedManagerId = managerValid ? currentManagerId : null;

  if (
    JSON.stringify(cleaned) === JSON.stringify(normalized) &&
    cleanedManagerId === currentManagerId
  ) {
    app.state.lineup = cleaned;
    app.state.managerId = cleanedManagerId;
    return;
  }

  app.state = updateState((state) => {
    state.lineup = cleaned;
    state.managerId = cleanedManagerId;
    return state;
  });
}

function benchSlots(state = app.state) {
  const raw = Array.isArray(state.bench) ? state.bench : [];

  return Array.from({ length: BENCH_SIZE }, (_, index) =>
    Number.isInteger(raw[index]) ? raw[index] : null
  );
}

function cleanBench() {
  const raw = Array.isArray(app.state.bench) ? app.state.bench : [];
  const xiIds = new Set(
    Object.values(app.state.lineup).filter(Number.isInteger)
  );
  const playerIds = new Set(app.cards.map((card) => card.id));
  const seen = new Set();

  const cleaned = Array.from({ length: BENCH_SIZE }, (_, index) => {
    const cardId = raw[index];
    if (!Number.isInteger(cardId) || seen.has(cardId)) return null;
    if (!playerIds.has(cardId) || !app.ownedIds.has(cardId)) return null;
    if (xiIds.has(cardId)) return null;

    seen.add(cardId);
    return cardId;
  });

  const unchanged =
    cleaned.length === raw.length &&
    cleaned.every((cardId, index) => cardId === raw[index]);

  if (unchanged) {
    app.state.bench = cleaned;
    return;
  }

  app.state = updateState((state) => {
    state.bench = cleaned;
    return state;
  });
}

function renderLineup() {
  root.removeAttribute("aria-busy");
  const cardById = new Map(app.cards.map((card) => [card.id, card]));
  const lineup = app.state.lineup;
  const selected = app.formation.slots.map((slot) =>
    cardById.get(lineup[slot.id])
  ).filter(Boolean);
  const filled = selected.length;
  const rating =
    filled > 0
      ? selected.reduce((total, card) => total + card.rating, 0) / filled
      : null;
  const percent = Math.round((filled / SLOT_COUNT) * 100);
  const ownedCount = app.ownedIds.size;
  const manager = app.managers.find(
    (card) => card.id === app.state.managerId
  );

  const formationLabel = document.querySelector("[data-formation-label]");
  if (formationLabel) formationLabel.textContent = app.formation.id;

  const rows = app.formation.rows
    .map((row) => {
      const slots = row.slots
        .map((slot) => renderSlot(slot, cardById))
        .join("");
      const wide = row.slots.length >= 5 ? " pitch__row--wide" : "";

      return `
      <div class="pitch__row pitch__row--${row.group}${wide}">
        ${slots}
      </div>
    `;
    })
    .join("");

  const bench = benchSlots();
  const benchFilled = bench.filter((cardId) => cardById.has(cardId)).length;
  const benchMarkup = Array.from({ length: BENCH_SIZE }, (_, index) =>
    renderBenchSlot(index, cardById, bench)
  ).join("");

  root.innerHTML = `
    <div class="lineup-summary">
      <div class="lineup-summary__stat">
        <span class="lineup-summary__value" data-team-rating>
          ${rating === null ? "—" : rating.toFixed(1)}
        </span>
        <span class="lineup-summary__label">Team rating</span>
      </div>

      <div class="lineup-summary__progress">
        <div
          class="collection-meter"
          role="img"
          aria-label="${filled} of ${SLOT_COUNT} slots filled"
        >
          <span class="collection-meter__fill" style="width: ${percent}%"></span>
        </div>
        <p class="lineup-summary__hint">
          ${filled} of ${SLOT_COUNT} slots filled${
            filled === SLOT_COUNT ? " · your XI is complete" : ""
          }
        </p>
      </div>

      <button
        class="btn btn--ghost lineup-summary__clear"
        type="button"
        data-clear-lineup
        ${filled === 0 ? "disabled" : ""}
      >
        Clear XI
      </button>
    </div>

    ${renderFormationBar()}

    <div class="pitch">
      ${rows}
    </div>

    <section class="lineup-bench" aria-labelledby="bench-title">
      <div class="lineup-bench__head">
        <div class="lineup-bench__copy">
          <p class="eyebrow">
            <span class="eyebrow__dot" aria-hidden="true"></span>
            Squad
            <span class="eyebrow__separator" aria-hidden="true">/</span>
            Bench
          </p>
          <h2 class="lineup-bench__title" id="bench-title">Bench</h2>
          <p class="lineup-bench__hint">
            ${benchFilled} of ${BENCH_SIZE} named. The bench does not change the team rating.
          </p>
        </div>
        <button
          class="btn btn--ghost lineup-bench__clear"
          type="button"
          data-clear-bench
          ${benchFilled === 0 ? "disabled" : ""}
        >
          Clear bench
        </button>
      </div>

      <div class="lineup-bench__row">
        ${benchMarkup}
      </div>
    </section>

    <div class="lineup-manager">
      <div class="lineup-manager__copy">
        <p class="eyebrow">
          <span class="eyebrow__dot" aria-hidden="true"></span>
          Staff
        </p>
        <h2 class="lineup-manager__title">Manager</h2>
        <p class="lineup-manager__hint">
          Optional. Managers do not change the team rating.
        </p>
      </div>
      ${renderManagerSlot(manager)}
    </div>

    <div class="lineup-footer">
      <p class="lineup-footer__hint">
        ${
          ownedCount < SLOT_COUNT
            ? `You own ${ownedCount} of the ${SLOT_COUNT} cards needed to fill the XI. <a href="./store.html">Open a pack</a> to add more.`
            : "Tap any slot to change the card in it. The rating is the average of the cards you pick."
        }
      </p>
      <a class="lineup-footer__link" href="./collection.html">View collection</a>
    </div>
  `;

  root.querySelectorAll("[data-formation]").forEach((button) => {
    button.addEventListener("click", () =>
      switchFormation(button.dataset.formation)
    );
  });

  root.querySelectorAll("[data-slot]").forEach((button) => {
    button.addEventListener("click", () => openPicker(button.dataset.slot));
  });

  root
    .querySelector("[data-manager-slot]")
    ?.addEventListener("click", openManagerPicker);

  root
    .querySelector("[data-clear-lineup]")
    ?.addEventListener("click", clearLineup);

  root.querySelectorAll("[data-bench-slot]").forEach((button) => {
    button.addEventListener("click", () =>
      openBenchPicker(Number(button.dataset.benchSlot))
    );
  });

  root
    .querySelector("[data-clear-bench]")
    ?.addEventListener("click", clearBench);
}

function renderFormationBar() {
  const chips = FORMATIONS.map(
    (formation) => `
      <button
        class="segment"
        type="button"
        data-formation="${formation.id}"
        aria-pressed="${formation.id === app.formation.id}"
      >
        ${formation.id}
      </button>
    `
  ).join("");

  return `
    <div class="lineup-formation">
      <div class="lineup-formation__head">
        <p class="eyebrow">
          <span class="eyebrow__dot" aria-hidden="true"></span>
          Formation
        </p>
        <p class="lineup-formation__hint" aria-live="polite">
          ${
            app.switchNote ||
            "Pick a shape. Every card you own stays yours, and a player keeps his line while the shape has room for it."
          }
        </p>
      </div>
      <div class="segmented lineup-formation__chips" role="group" aria-label="Formation">
        ${chips}
      </div>
    </div>
  `;
}

function switchFormation(formationId) {
  if (!formationId || formationId === app.formation.id) return;

  const next = getFormation(formationId);
  if (next.id !== formationId) return;

  const before = app.state.lineup;
  const beforeFormation = app.formation;
  const remapped = remapLineup(before, beforeFormation.id, next.id);

  app.state = updateState((state) => {
    state.formation = next.id;
    state.lineup = remapped;
    return state;
  });

  app.formation = getFormation(app.state.formation);
  app.switchNote = describeSwitch(
    before,
    beforeFormation,
    app.state.lineup,
    app.formation
  );
  renderLineup();
}

function describeSwitch(before, beforeFormation, after, afterFormation) {
  const beforeGroup = new Map();

  beforeFormation.slots.forEach((slot) => {
    const cardId = before[slot.id];
    if (Number.isInteger(cardId)) beforeGroup.set(cardId, slot.group);
  });

  let stayed = 0;
  let moved = 0;

  afterFormation.slots.forEach((slot) => {
    const cardId = after[slot.id];
    if (!Number.isInteger(cardId)) return;
    if (beforeGroup.get(cardId) === slot.group) stayed += 1;
    else if (beforeGroup.has(cardId)) moved += 1;
  });

  if (stayed === 0 && moved === 0) {
    return `${afterFormation.id} set. Tap a slot to pick a card.`;
  }

  if (moved === 0) {
    return `${afterFormation.id} set. All ${stayed} players stay in their line.`;
  }

  return `${afterFormation.id} set. ${stayed} players stay in their line, ${moved} moved to an open slot. No card leaves your XI.`;
}

function renderManagerSlot(manager) {
  if (!manager) {
    return `
      <button
        class="pitch-slot is-empty manager-slot"
        type="button"
        data-manager-slot
        aria-label="Manager slot: empty. Choose a manager."
      >
        <span class="pitch-slot__position">MGR</span>
        <span class="pitch-slot__plus" aria-hidden="true">+</span>
        <span class="pitch-slot__empty-label">Manager</span>
      </button>
    `;
  }

  return `
    <button
      class="pitch-slot is-filled is-manager manager-slot"
      type="button"
      data-manager-slot
      aria-label="Manager slot: ${escapeHtml(manager.name)}, ${escapeHtml(
        manager.club
      )}. Change manager."
    >
      <img
        class="pitch-slot__image"
        src="${cardImageUrl(manager)}"
        alt=""
        width="470"
        height="660"
        loading="lazy"
      />
      <span class="pitch-slot__shade" aria-hidden="true"></span>
      <span class="pitch-slot__position">MGR</span>
      <span class="pitch-slot__name">${escapeHtml(manager.name)}</span>
    </button>
  `;
}

function renderSlot(slot, cardById) {
  const card = cardById.get(app.state.lineup[slot.id]);

  if (!card) {
    return `
      <button
        class="pitch-slot is-empty"
        type="button"
        data-slot="${slot.id}"
        aria-label="${slot.label} slot: empty. Choose a card."
      >
        <span class="pitch-slot__position">${slot.label}</span>
        <span class="pitch-slot__plus" aria-hidden="true">+</span>
        <span class="pitch-slot__empty-label">Add</span>
      </button>
    `;
  }

  const isUnique = card.type === "unique";

  return `
    <button
      class="pitch-slot is-filled ${isUnique ? "is-unique" : ""}"
      type="button"
      data-slot="${slot.id}"
      aria-label="${slot.label} slot: ${escapeHtml(card.name)}, rated ${
        card.rating
      }. Change card."
    >
      <img
        class="pitch-slot__image"
        src="${cardImageUrl(card)}"
        alt=""
        width="470"
        height="660"
        loading="lazy"
      />
      <span class="pitch-slot__shade" aria-hidden="true"></span>
      <span class="pitch-slot__position">${slot.label}</span>
      <span class="pitch-slot__rating">${card.rating}</span>
      <span class="pitch-slot__name">${escapeHtml(card.name)}</span>
    </button>
  `;
}

function renderBenchSlot(index, cardById, bench) {
  const card = cardById.get(bench[index]);
  const label = `Bench ${index + 1}`;

  if (!card) {
    return `
      <button
        class="bench-slot is-empty"
        type="button"
        data-bench-slot="${index}"
        aria-label="${label}: empty. Choose a card."
      >
        <span class="bench-slot__plus" aria-hidden="true">+</span>
        <span class="bench-slot__label">${label}</span>
      </button>
    `;
  }

  const isUnique = card.type === "unique";

  return `
    <button
      class="bench-slot is-filled ${isUnique ? "is-unique" : ""}"
      type="button"
      data-bench-slot="${index}"
      aria-label="${label}: ${escapeHtml(card.name)}, rated ${
        card.rating
      }. Change card."
    >
      <img
        class="bench-slot__image"
        src="${cardImageUrl(card)}"
        alt=""
        width="470"
        height="660"
        loading="lazy"
      />
      <span class="bench-slot__shade" aria-hidden="true"></span>
      <span class="bench-slot__rating">${card.rating}</span>
      <span class="bench-slot__name">${escapeHtml(card.name)}</span>
    </button>
  `;
}

function ensurePicker() {
  if (app.picker) return app.picker;

  const dialog = document.createElement("dialog");
  dialog.className = "card-picker";
  dialog.setAttribute("aria-labelledby", "picker-title");
  dialog.innerHTML = `
    <div class="card-picker__inner">
      <header class="card-picker__head">
        <div>
          <p class="eyebrow">
            <span class="eyebrow__dot" aria-hidden="true"></span>
            Slot
            <span class="eyebrow__separator" aria-hidden="true">/</span>
            <span data-picker-slot>LW</span>
          </p>
          <h2 class="card-picker__title" id="picker-title" data-picker-title>
            Choose a card
          </h2>
        </div>
        <button
          class="card-picker__close"
          type="button"
          data-picker-close
          aria-label="Close card picker"
        >
          ${CLOSE}
        </button>
      </header>

      <div class="card-picker__body" data-picker-body></div>

      <footer class="card-picker__footer">
        <button
          class="btn btn--ghost btn--wide"
          type="button"
          data-picker-remove
        >
          Remove from this slot
        </button>
      </footer>
    </div>
  `;

  document.body.appendChild(dialog);

  dialog.querySelector("[data-picker-close]")?.addEventListener("click", () => {
    dialog.close();
  });

  dialog.querySelector("[data-picker-remove]")?.addEventListener("click", () => {
    const context = app.pickerContext;
    if (!context?.onRemove) return;
    dialog.close();
    context.onRemove();
  });

  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  app.picker = dialog;
  return dialog;
}

function openPicker(slotId) {
  const slot = app.formation.slots.find((item) => item.id === slotId);
  if (!slot) return;

  const currentId = app.state.lineup[slotId];
  const benchIds = new Set(benchSlots().filter(Number.isInteger));
  const usedIds = new Set([
    ...Object.entries(app.state.lineup)
      .filter(([key]) => key !== slotId)
      .map(([, cardId]) => cardId),
    ...benchIds,
  ]);

  const cards = app.cards
    .filter((card) => app.ownedIds.has(card.id))
    .sort((a, b) => {
      if (a.id === currentId) return -1;
      if (b.id === currentId) return 1;

      const aUsed = usedIds.has(a.id);
      const bUsed = usedIds.has(b.id);
      if (aUsed !== bUsed) return aUsed ? 1 : -1;

      return b.rating - a.rating || a.name.localeCompare(b.name);
    });

  openPickerPanel({
    slotLabel: slot.label,
    title: `Choose a card for ${slot.label}`,
    currentId,
    cards,
    usedIds,
    usedLabel: (cardId) => (benchIds.has(cardId) ? "On bench" : "In XI"),
    removeLabel: "Remove from this slot",
    emptyTitle: "You don't own any cards yet.",
    emptyAction: { label: "Open a pack", href: "./store.html" },
    onPick: (cardId) => assignCard(slotId, cardId),
    onRemove: () => clearSlot(slotId),
  });
}

function openManagerPicker() {
  const currentId = Number.isInteger(app.state.managerId)
    ? app.state.managerId
    : undefined;

  const cards = app.managers
    .filter((card) => app.ownedIds.has(card.id))
    .sort((a, b) => {
      if (a.id === currentId) return -1;
      if (b.id === currentId) return 1;
      return a.name.localeCompare(b.name);
    });

  openPickerPanel({
    slotLabel: "Manager",
    title: "Choose your manager",
    currentId,
    cards,
    usedIds: new Set(),
    removeLabel: "Remove manager",
    emptyTitle: "You don't own a manager yet.",
    emptyHint:
      "Managers come from the Real Madrid and Barcelona packages, or the New Year pack.",
    emptyAction: { label: "Visit the store", href: "./store.html" },
    onPick: (cardId) => assignManager(cardId),
    onRemove: () => clearManager(),
  });
}

function openPickerPanel({
  slotLabel,
  title,
  currentId,
  cards,
  usedIds,
  usedLabel = () => "In XI",
  removeLabel,
  emptyTitle,
  emptyHint = "",
  emptyAction,
  onPick,
  onRemove,
}) {
  const dialog = ensurePicker();
  app.pickerContext = { onRemove };

  dialog.querySelector("[data-picker-slot]").textContent = slotLabel;
  dialog.querySelector("[data-picker-title]").textContent = title;

  const removeButton = dialog.querySelector("[data-picker-remove]");
  const canRemove = Number.isInteger(currentId);
  if (removeButton) {
    removeButton.textContent = removeLabel;
    removeButton.disabled = !canRemove;
    removeButton.hidden = !canRemove;
  }

  const body = dialog.querySelector("[data-picker-body]");
  body.innerHTML =
    cards.length > 0
      ? cards
          .map((card) =>
            renderPickerCard(
              card,
              currentId,
              usedIds.has(card.id),
              usedLabel(card.id)
            )
          )
          .join("")
      : `
        <div class="card-picker__empty">
          <p>${escapeHtml(emptyTitle)}</p>
          ${emptyHint ? `<p>${escapeHtml(emptyHint)}</p>` : ""}
          ${
            emptyAction
              ? `<a class="btn btn--primary btn--wide" href="${escapeHtml(
                  emptyAction.href
                )}">
                  <span>${escapeHtml(emptyAction.label)}</span>
                </a>`
              : ""
          }
        </div>
      `;

  body.querySelectorAll("[data-pick-card]").forEach((button) => {
    button.addEventListener("click", () => {
      const cardId = Number(button.dataset.pickCard);
      dialog.close();
      onPick(cardId);
    });
  });

  if (!dialog.open) dialog.showModal();
}

function renderPickerCard(card, currentId, isUsed, usedLabel = "In XI") {
  const isCurrent = card.id === currentId;
  const isManager = card.type === "manager";
  const status = isCurrent
    ? "Selected"
    : isUsed
      ? usedLabel
      : isManager
        ? "Manager"
        : `#${card.rating}`;
  const meta = isManager
    ? `${escapeHtml(card.club)} · Manager`
    : `${escapeHtml(card.club)} · ${escapeHtml(card.position)}`;
  const aria = isManager
    ? `${escapeHtml(card.name)}, manager of ${escapeHtml(card.club)}`
    : `${escapeHtml(card.name)}, ${escapeHtml(card.club)}, ${escapeHtml(
        card.position
      )}, rated ${card.rating}`;
  const classes = [
    "picker-card",
    isCurrent ? "is-current" : "",
    isUsed ? "is-used" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return `
    <button
      class="${classes}"
      type="button"
      data-pick-card="${card.id}"
      ${isUsed ? "disabled" : ""}
      aria-label="${aria}${
        isCurrent
          ? ", currently selected"
          : isUsed
            ? `, ${usedLabel.toLowerCase()}`
            : ""
      }"
    >
      <span class="picker-card__thumb">
        <img
          src="${cardImageUrl(card)}"
          alt=""
          width="470"
          height="660"
          loading="lazy"
        />
      </span>
      <span class="picker-card__info">
        <span class="picker-card__name">${escapeHtml(card.name)}</span>
        <span class="picker-card__meta">${meta}</span>
      </span>
      <span class="picker-card__status">${status}</span>
    </button>
  `;
}

function assignCard(slotId, cardId) {
  if (!app.ownedIds.has(cardId)) return;

  app.switchNote = "";

  app.state = updateState((state) => {
    const lineup = normalizeLineup(state.lineup);

    Object.keys(lineup).forEach((key) => {
      if (lineup[key] === cardId) delete lineup[key];
    });

    lineup[slotId] = cardId;
    state.lineup = lineup;
    state.bench = benchSlots(state).map((id) =>
      id === cardId ? null : id
    );
    return state;
  });

  renderLineup();
}

function clearSlot(slotId) {
  app.switchNote = "";

  app.state = updateState((state) => {
    const lineup = normalizeLineup(state.lineup);
    delete lineup[slotId];
    state.lineup = lineup;
    return state;
  });

  renderLineup();
}

function assignManager(cardId) {
  if (!app.ownedIds.has(cardId)) return;
  if (!app.managers.some((card) => card.id === cardId)) return;

  app.state = updateState((state) => {
    state.managerId = cardId;
    return state;
  });

  renderLineup();
}

function clearManager() {
  app.state = updateState((state) => {
    state.managerId = null;
    return state;
  });

  renderLineup();
}

function clearLineup() {
  const filled = app.formation.slots.some((slot) =>
    Number.isInteger(app.state.lineup[slot.id])
  );

  if (!filled) return;
  if (!window.confirm("Clear all eleven slots?")) return;

  app.state = updateState((state) => {
    state.lineup = {};
    return state;
  });

  renderLineup();
}

function openBenchPicker(index) {
  if (!Number.isInteger(index) || index < 0 || index >= BENCH_SIZE) return;

  const bench = benchSlots();
  const currentId = bench[index] ?? undefined;
  const xiIds = new Set(
    Object.values(app.state.lineup).filter(Number.isInteger)
  );
  const otherBenchIds = new Set(
    bench.filter((cardId, slot) => slot !== index && Number.isInteger(cardId))
  );
  const usedIds = new Set([...xiIds, ...otherBenchIds]);

  const cards = app.cards
    .filter((card) => app.ownedIds.has(card.id))
    .sort((a, b) => {
      if (a.id === currentId) return -1;
      if (b.id === currentId) return 1;

      const aUsed = usedIds.has(a.id);
      const bUsed = usedIds.has(b.id);
      if (aUsed !== bUsed) return aUsed ? 1 : -1;

      return b.rating - a.rating || a.name.localeCompare(b.name);
    });

  openPickerPanel({
    slotLabel: `Bench ${index + 1}`,
    title: `Choose a card for bench ${index + 1}`,
    currentId,
    cards,
    usedIds,
    usedLabel: (cardId) => (xiIds.has(cardId) ? "In XI" : "On bench"),
    removeLabel: "Remove from the bench",
    emptyTitle: "You don't own any cards yet.",
    emptyAction: { label: "Open a pack", href: "./store.html" },
    onPick: (cardId) => assignBenchCard(index, cardId),
    onRemove: () => clearBenchSlot(index),
  });
}

function assignBenchCard(index, cardId) {
  if (!app.ownedIds.has(cardId)) return;
  if (!app.cards.some((card) => card.id === cardId)) return;

  app.state = updateState((state) => {
    const lineup = normalizeLineup(state.lineup);
    Object.keys(lineup).forEach((key) => {
      if (lineup[key] === cardId) delete lineup[key];
    });
    state.lineup = lineup;

    const bench = benchSlots(state);
    bench.forEach((id, slot) => {
      if (id === cardId) bench[slot] = null;
    });
    bench[index] = cardId;
    state.bench = bench;
    return state;
  });

  renderLineup();
}

function clearBenchSlot(index) {
  if (!Number.isInteger(index)) return;

  app.state = updateState((state) => {
    const bench = benchSlots(state);
    bench[index] = null;
    state.bench = bench;
    return state;
  });

  renderLineup();
}

function clearBench() {
  if (!benchSlots().some((cardId) => Number.isInteger(cardId))) return;
  if (!window.confirm("Clear all seven bench slots?")) return;

  app.state = updateState((state) => {
    state.bench = [];
    return state;
  });

  renderLineup();
}

function renderLoading() {
  root.setAttribute("aria-busy", "true");
  root.innerHTML = `
    <div class="stage-card stage-card--loading" role="status">
      <p class="eyebrow">Loading your lineup</p>
      <div class="loading-lights" aria-hidden="true">
        <span></span><span></span><span></span>
      </div>
      <p class="stage-card__text">Checking the cards you own.</p>
    </div>
  `;
}

function renderError() {
  root.removeAttribute("aria-busy");
  root.innerHTML = `
    <div class="stage-card stage-card--error" role="alert">
      <p class="eyebrow">Something went wrong</p>
      <h2 class="stage-card__title">The lineup didn't load.</h2>
      <p class="stage-card__text">
        Check that the <code>data</code> and <code>cards</code> folders are published with the site, then refresh the page.
      </p>
      <button class="btn btn--primary btn--wide" type="button" data-retry>
        <span>Try again</span>
      </button>
    </div>
  `;

  root.querySelector("[data-retry]")?.addEventListener("click", () => {
    window.location.reload();
  });
}
