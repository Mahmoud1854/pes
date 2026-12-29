import { loadCards, cardImageUrl, escapeHtml } from "./cards.js";
import { loadExchanges } from "./exchanges-data.js";
import { loadState, updateState } from "./storage.js";
import { initSharedUI, refreshCoinDisplay } from "./ui.js";
import { showReveal } from "./reveal.js";

const DEV_COIN_AMOUNT = 1000;
const ARROW = `<svg class="icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h11M11 5l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const COIN = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#f0c75e"></circle><circle cx="12" cy="12" r="7" fill="none" stroke="#9a6406" stroke-width="1.5"></circle></svg>`;

const root = document.querySelector("[data-exchange-root]");

const app = {
  cards: [],
  exchanges: [],
  swapping: false,
};

initSharedUI();
setupDevTools();
boot();

async function boot() {
  renderLoading();

  try {
    const [cards, exchanges] = await Promise.all([loadCards(), loadExchanges()]);
    app.cards = cards;
    app.exchanges = exchanges.filter((entry) =>
      cards.some((card) => card.id === entry.cardId)
    );
    renderExchanges();
  } catch (error) {
    console.error("Exchanges could not start.", error);
    renderError();
  }
}

function cardFor(entry) {
  return app.cards.find((card) => card.id === entry.cardId) ?? null;
}

function renderExchanges() {
  root.removeAttribute("aria-busy");

  const state = loadState();

  root.innerHTML = `
    <div class="package-grid">
      ${app.exchanges
        .map((entry) => renderExchangeCard(entry, state))
        .join("")}
    </div>
  `;

  root.querySelectorAll("[data-exchange-buy]").forEach((button) => {
    button.addEventListener("click", () =>
      swapForCard(Number(button.dataset.exchangeBuy))
    );
  });
}

function renderExchangeCard(entry, state) {
  const card = cardFor(entry);
  if (!card) return "";

  const owned = state.ownedCardIds.includes(card.id);
  const canAfford = state.coins >= entry.price;
  const shortfall = entry.price - state.coins;

  const hint = owned
    ? "Already in your collection."
    : canAfford
      ? "One swap per player. The card is yours as soon as you swap."
      : `You need ${shortfall} more coins. <a href="./trivia.html">Answer today's four</a> to earn some.`;

  const button = owned
    ? `<button class="btn btn--ghost btn--wide" type="button" disabled>
        <span>Owned</span>
      </button>`
    : `<button class="btn btn--primary btn--wide" type="button" data-exchange-buy="${card.id}" ${canAfford ? "" : "disabled"}>
        <span>Exchange · ${entry.price} coins</span>
        ${ARROW}
      </button>`;

  return `
    <article class="store-panel package-card exchange-card ${
      card.type === "unique" ? "is-unique" : ""
    } ${owned ? "is-owned" : ""}" data-exchange="${card.id}">
      <div class="exchange-card__visual">
        <div class="exchange-card__frame">
          <img
            src="${cardImageUrl(card)}"
            alt="${escapeHtml(card.name)}, ${escapeHtml(card.club)}, ${escapeHtml(card.position)}, rated ${card.rating}"
            width="470"
            height="660"
            loading="lazy"
          />
        </div>
      </div>
      <div class="store-panel__body">
        <div class="store-meta">
          <span class="store-meta__label">Exchange</span>
          <span class="store-meta__cost">${COIN}${entry.price}</span>
        </div>
        <h2 class="exchange-card__name">${escapeHtml(card.name)}</h2>
        <ul class="package-facts">
          <li><span>Rating</span><strong>${card.rating}</strong></li>
          <li><span>Position</span><strong>${escapeHtml(card.position)}</strong></li>
          <li><span>Club</span><strong>${escapeHtml(card.club)}</strong></li>
        </ul>
        ${button}
        <p class="store-panel__hint">${hint}</p>
      </div>
    </article>
  `;
}

function swapForCard(cardId) {
  if (app.swapping || app.cards.length === 0) return;

  const entry = app.exchanges.find((item) => item.cardId === cardId);
  const card = entry ? cardFor(entry) : null;
  if (!entry || !card) return;

  const current = loadState();
  if (current.ownedCardIds.includes(card.id)) return;
  if (current.coins < entry.price) {
    renderExchanges();
    return;
  }

  app.swapping = true;

  let swapped = false;
  updateState((state) => {
    if (state.coins < entry.price) return state;
    if (state.ownedCardIds.includes(card.id)) return state;

    state.coins -= entry.price;
    state.ownedCardIds.push(card.id);
    swapped = true;
    return state;
  });

  if (!swapped) {
    app.swapping = false;
    renderExchanges();
    return;
  }

  refreshCoinDisplay({ bump: true });
  renderExchanges();

  showReveal({
    card,
    isNew: true,
    sourceLabel: "Exchange",
    returnFocus: () =>
      root.querySelector(`[data-exchange="${card.id}"] [data-exchange-buy]`),
    onClose: () => {
      app.swapping = false;
      renderExchanges();
    },
    actions: [
      { label: "View collection", kind: "primary", arrow: true, href: "./collection.html" },
      { label: "Build your XI", kind: "ghost", href: "./lineup.html" },
    ],
    hint: `${entry.price} coins went out. ${card.name} is in your collection now, and he is off the exchange list.`,
  });
}

function setupDevTools() {
  const params = new URLSearchParams(window.location.search);
  const tools = document.querySelector("[data-dev-tools]");
  const button = document.querySelector("[data-dev-coins]");

  if (params.get("dev") !== "1" || !tools || !button) return;

  tools.hidden = false;
  button.addEventListener("click", () => {
    updateState((state) => {
      state.coins += DEV_COIN_AMOUNT;
      return state;
    });
    refreshCoinDisplay({ bump: true });
    renderExchanges();
  });
}

function renderLoading() {
  root.setAttribute("aria-busy", "true");
  root.innerHTML = `
    <div class="stage-card stage-card--loading" role="status">
      <p class="eyebrow">Loading the exchanges</p>
      <div class="loading-lights" aria-hidden="true">
        <span></span><span></span><span></span>
      </div>
      <p class="stage-card__text">Checking your coins and the players on the list.</p>
    </div>
  `;
}

function renderError() {
  root.removeAttribute("aria-busy");
  root.innerHTML = `
    <div class="stage-card stage-card--error" role="alert">
      <p class="eyebrow">Something went wrong</p>
      <h2 class="stage-card__title">The exchange list didn't load.</h2>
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
