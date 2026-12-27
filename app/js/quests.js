import { loadCards, escapeHtml } from "./cards.js";
import { loadQuests } from "./quest-data.js";
import { loadState, updateState } from "./storage.js";
import {
  claimTier,
  claimedTiers,
  progressFor,
  questContext,
  unitLabel,
} from "./quest-types.js";
import { initSharedUI, refreshCoinDisplay } from "./ui.js";

const COIN = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#f0c75e"></circle><circle cx="12" cy="12" r="7" fill="none" stroke="#9a6406" stroke-width="1.5"></circle></svg>`;

const root = document.querySelector("[data-quests-root]");

const app = {
  cards: [],
  quests: [],
  state: null,
};

initSharedUI();
boot();

async function boot() {
  renderLoading();

  try {
    [app.cards, app.quests] = await Promise.all([loadCards(), loadQuests()]);
    app.state = loadState();
    renderQuests();
  } catch (error) {
    console.error("Quests could not start.", error);
    renderError();
  }
}

function contextFor(state) {
  return questContext(state, app.cards);
}

function renderQuests() {
  root.removeAttribute("aria-busy");

  const state = app.state;
  const entries = app.quests
    .map((quest) => ({ quest, progress: progressFor(quest, contextFor(state)) }))
    .filter((entry) => entry.progress !== null);

  const skipped = app.quests.length - entries.length;
  if (skipped > 0) {
    console.warn(
      `${skipped} quest${skipped === 1 ? " is" : "s are"} using a type this page does not know yet.`
    );
  }

  if (entries.length === 0) {
    renderEmpty();
    return;
  }

  root.innerHTML = `
    <div class="quest-list">
      ${entries
        .map(({ quest, progress }) => renderQuest(quest, progress, state))
        .join("")}
    </div>
  `;

  root.querySelectorAll("[data-claim]").forEach((button) => {
    button.addEventListener("click", () => {
      claim(button.dataset.claimQuest, Number(button.dataset.claim));
    });
  });
}

function renderQuest(quest, progress, state) {
  const claimed = claimedTiers(quest, state);
  const readyCount = quest.tiers.filter(
    (tier) => progress.count >= tier.count && !claimed.includes(tier.count)
  ).length;
  const allClaimed = quest.tiers.every((tier) => claimed.includes(tier.count));
  const percent =
    progress.goal === 0
      ? 0
      : Math.min(100, Math.round((progress.count / progress.goal) * 100));

  const badge = allClaimed
    ? `<span class="quest-card__badge is-done">Completed</span>`
    : readyCount > 0
      ? `<span class="quest-card__badge is-ready">${readyCount} ready</span>`
      : "";

  return `
    <article class="quest-card" data-quest="${escapeHtml(quest.id)}">
      <header class="quest-card__head">
        <div>
          <p class="eyebrow">
            <span class="eyebrow__dot" aria-hidden="true"></span>
            Quest
          </p>
          <h2 class="quest-card__title">${escapeHtml(quest.name)}</h2>
        </div>
        ${badge}
      </header>

      <div class="quest-card__progress">
        <p class="quest-card__progress-text">${escapeHtml(progress.progressText)}</p>
        <div
          class="collection-meter"
          role="img"
          aria-label="${progress.count} of ${progress.goal} counted"
        >
          <span class="collection-meter__fill" style="width: ${percent}%"></span>
        </div>
      </div>

      <ul class="quest-tiers">
        ${quest.tiers
          .map((tier) => renderTier(quest, tier, progress, claimed))
          .join("")}
      </ul>
    </article>
  `;
}

function renderTier(quest, tier, progress, claimed) {
  const isClaimed = claimed.includes(tier.count);
  const isReady = !isClaimed && progress.count >= tier.count;
  const remaining = Math.max(0, tier.count - progress.count);

  const stateClass = isClaimed ? "is-claimed" : isReady ? "is-ready" : "";
  const action = isClaimed
    ? `<span class="quest-tier__state">Claimed</span>`
    : isReady
      ? `<button class="btn btn--primary" type="button" data-claim="${tier.count}" data-claim-quest="${escapeHtml(quest.id)}">
          <span>Claim</span>
        </button>`
      : `<span class="quest-tier__state">${remaining} to go</span>`;

  return `
    <li class="quest-tier ${stateClass}">
      <span class="quest-tier__goal">${tier.count} ${unitLabel(quest, tier.count)}</span>
      <span class="quest-tier__reward">${COIN}${tier.reward}</span>
      ${action}
    </li>
  `;
}

function claim(questId, tierCount) {
  const quest = app.quests.find((item) => item.id === questId);
  if (!quest) return;

  const before = app.state.coins;

  app.state = updateState((state) => {
    const next = claimTier(state, quest, tierCount, contextFor(state));
    return next ?? state;
  });

  if (app.state.coins !== before) refreshCoinDisplay({ bump: true });
  renderQuests();
}

function renderEmpty() {
  root.removeAttribute("aria-busy");
  root.innerHTML = `
    <div class="stage-card" role="status">
      <p class="eyebrow">No quests yet</p>
      <h2 class="stage-card__title">Nothing to chase right now.</h2>
      <p class="stage-card__text">
        New quests appear here as soon as they are added.
      </p>
    </div>
  `;
}

function renderLoading() {
  root.setAttribute("aria-busy", "true");
  root.innerHTML = `
    <div class="stage-card stage-card--loading" role="status">
      <p class="eyebrow">Loading quests</p>
      <div class="loading-lights" aria-hidden="true">
        <span></span><span></span><span></span>
      </div>
      <p class="stage-card__text">Checking what you have collected.</p>
    </div>
  `;
}

function renderError() {
  root.removeAttribute("aria-busy");
  root.innerHTML = `
    <div class="stage-card stage-card--error" role="alert">
      <p class="eyebrow">Something went wrong</p>
      <h2 class="stage-card__title">The quests didn't load.</h2>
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
