import { loadCards, cardImageUrl, escapeHtml } from "./cards.js";
import { loadState, updateState } from "./storage.js";
import { dateKey, humanDate } from "./dates.js";
import { initSharedUI } from "./ui.js";
import { showReveal } from "./reveal.js";
import { loadDivisions } from "./division-data.js";
import {
  lineupSummary,
  progressToNext,
  sortedDivisions,
  matchesLeft,
  nextReward,
  resolveMatch,
  grantDueRewards,
} from "./divisions.js";

const WAIT_SECONDS = 15;

const COMMENTARY = [
  "Kick-off. Both sides settle into shape.",
  "Your midfield wins the first challenge.",
  "A shot from the edge of the box.",
  "The AI pushes forward down the wing.",
  "Into the closing minutes.",
];

const numberFormat = new Intl.NumberFormat("en-US");

const root = document.querySelector("[data-division-root]");

const app = {
  config: null,
  cards: [],
  cardById: new Map(),
  state: null,
  previousState: null,
  phase: "idle",
  result: null,
  timer: null,
};

initSharedUI();

const dateLabel = document.querySelector("[data-division-date]");
if (dateLabel) dateLabel.textContent = humanDate();

boot();

async function boot() {
  try {
    const [config, cards] = await Promise.all([loadDivisions(), loadCards()]);
    app.config = config;
    app.cards = cards;
    app.cardById = new Map(cards.map((card) => [card.id, card]));

    const loaded = loadState();
    const reconciled = grantDueRewards(loaded, config);
    app.state =
      reconciled.granted.length > 0
        ? updateState(() => reconciled.state)
        : loaded;

    const lastMatch = app.state.divisions.lastMatch;
    if (lastMatch && lastMatch.at === dateKey() && lastMatch.outcome) {
      app.phase = "result";
      app.result = {
        outcome: lastMatch.outcome,
        score: lastMatch.score ?? null,
        pointsDelta: Number.isFinite(lastMatch.pointsDelta)
          ? lastMatch.pointsDelta
          : 0,
        divisionUp: false,
        granted: [],
        fromStored: true,
      };
    }

    renderStage();
  } catch (error) {
    console.error("Divisions could not start.", error);
    renderError();
  }
}

function renderError() {
  root.removeAttribute("aria-busy");
  root.innerHTML = `
    <div class="stage-card stage-card--error" role="alert">
      <p class="eyebrow">Divisions are unavailable</p>
      <p class="stage-card__title">The table did not load.</p>
      <p class="stage-card__text">
        Refresh the page to try again. Your points and cards are safe.
      </p>
      <a class="btn btn--primary" href="./index.html">Back home</a>
    </div>
  `;
}

function formatPoints(value) {
  return numberFormat.format(Math.max(0, Math.round(Number(value) || 0)));
}

function renderStage() {
  root.removeAttribute("aria-busy");

  // While the clock runs, the page keeps showing the numbers he had before
  // kick-off: the points are already banked, but showing them would give the
  // result away before full time.
  const state =
    app.phase === "playing" && app.previousState
      ? app.previousState
      : app.state;
  const today = dateKey();
  const summary = lineupSummary(state, app.cards);
  const progress = progressToNext(app.config, state.divisions.points);
  const left = matchesLeft(app.config, state, today);

  root.innerHTML = `
    ${renderSummary(progress, state, left)}
    ${renderMatchPanel(summary, progress, left)}
    ${renderLadder(progress)}
  `;

  root.querySelectorAll("[data-start-match]").forEach((button) => {
    button.addEventListener("click", startMatch);
  });
}

function renderSummary(progress, state, left) {
  const { division, next } = progress;
  const points = state.divisions.points;
  const percent = Math.round(progress.percent);
  const upcoming = nextReward(app.config, state);
  const nextCard = upcoming ? app.cardById.get(upcoming.cardId) : null;
  const owned = new Set(state.ownedCardIds);

  const meterLabel = next
    ? `${formatPoints(points)} of ${formatPoints(next.minPoints)} points to Division ${next.division}`
    : `${formatPoints(points)} points, top division`;

  return `
    <section class="division-card" aria-labelledby="division-title">
      <div class="division-card__main">
        <p class="eyebrow">
          <span class="eyebrow__dot" aria-hidden="true"></span>
          Your division
        </p>

        <p class="division-card__value">
          <span class="division-card__number">${division.division}</span>
          <span class="division-card__unit">Division</span>
        </p>

        <p class="division-card__points">
          <span>${formatPoints(points)}</span> points
        </p>

        <div
          class="division-meter"
          role="img"
          aria-label="${escapeHtml(meterLabel)}"
        >
          <span class="division-meter__fill" style="width: ${percent}%"></span>
        </div>

        <p class="division-card__next">
          ${
            next
              ? `${formatPoints(progress.remaining)} more to Division ${next.division}`
              : "You are in the top division."
          }
        </p>

        <p class="division-card__matches">
          ${left} of ${app.config.matchesPerDay} matches left today
        </p>
      </div>

      ${renderRewardPreview(upcoming, nextCard, owned)}
    </section>
  `;
}

function renderRewardPreview(upcoming, card, owned) {
  if (!upcoming || !card) {
    return `
      <div class="reward-preview reward-preview--empty">
        <span class="reward-preview__label">Top division</span>
        <p class="reward-preview__text">
          Every reward card is in your collection. Keep your points up.
        </p>
      </div>
    `;
  }

  const has = owned.has(card.id);

  return `
    <figure class="reward-preview ${has ? "is-owned" : "is-locked"}">
      <div class="reward-preview__frame">
        <img
          src="${cardImageUrl(card)}"
          alt="${escapeHtml(card.name)}, ${escapeHtml(card.position)}, rated ${card.rating}"
          width="470"
          height="660"
          loading="lazy"
        />
      </div>
      <figcaption class="reward-preview__caption">
        <span class="reward-preview__label">
          ${has ? "Unlocked" : "Next reward"}
        </span>
        <span class="reward-preview__name">${escapeHtml(card.name)}</span>
        <span class="reward-preview__meta">
          ${card.rating} ${escapeHtml(card.position)} · Division ${upcoming.division}
        </span>
      </figcaption>
    </figure>
  `;
}

function renderMatchPanel(summary, progress, left) {
  if (app.phase === "playing") return renderPlaying(summary, progress);
  if (app.phase === "result" && app.result) {
    return renderResult(summary, progress, left);
  }
  return renderIdle(summary, progress, left);
}

function renderBoard(summary, division) {
  return `
    <div class="match-board">
      <div class="match-side">
        <span class="match-side__label">Your XI</span>
        <span class="match-side__overall">
          ${summary.complete ? summary.overall.toFixed(1) : "—"}
        </span>
        <span class="match-side__meta">
          ${summary.filled} of ${summary.total} slots filled
        </span>
      </div>

      <span class="match-board__vs" aria-hidden="true">vs</span>

      <div class="match-side match-side--ai">
        <span class="match-side__label">AI</span>
        <span class="match-side__overall">${division.aiOverall}</span>
        <span class="match-side__meta">Overall only. Its formation stays hidden.</span>
      </div>
    </div>
  `;
}

function renderIdle(summary, progress, left) {
  const { division } = progress;
  const canPlay = summary.complete && left > 0;

  let hint;
  if (!summary.complete) {
    hint = `Fill all ${summary.total} slots on the <a href="./lineup.html">Lineup page</a> to play. A match uses your XI's average rating.`;
  } else if (left === 0) {
    hint = `That is all ${app.config.matchesPerDay} matches for today. They reset tomorrow.`;
  } else {
    hint = `Kick-off takes about ${WAIT_SECONDS} seconds, then the result lands.`;
  }

  return `
    <section class="match-panel" aria-labelledby="match-title">
      <div class="match-panel__head">
        <p class="eyebrow" id="match-title">
          Next match
          <span class="eyebrow__separator" aria-hidden="true">/</span>
          Division ${division.division}
        </p>
        <span class="match-panel__count">${left} left today</span>
      </div>

      ${renderBoard(summary, division)}

      <button
        class="btn btn--primary btn--wide"
        type="button"
        data-start-match
        ${canPlay ? "" : "disabled"}
      >
        <span>Start match</span>
      </button>

      <p class="match-panel__hint">${hint}</p>
    </section>
  `;
}

function renderPlaying(summary, progress) {
  const { division } = progress;

  return `
    <section class="match-panel" data-state="playing" aria-labelledby="match-title">
      <div class="match-panel__head">
        <p class="eyebrow" id="match-title">
          Match in progress
          <span class="eyebrow__separator" aria-hidden="true">/</span>
          Division ${division.division}
        </p>
        <span class="match-panel__count" aria-hidden="true">
          <span data-match-countdown>${WAIT_SECONDS}</span>s
        </span>
      </div>

      ${renderBoard(summary, division)}

      <div
        class="match-progress"
        data-match-progress
        role="progressbar"
        aria-label="Match in progress"
        aria-valuemin="0"
        aria-valuemax="${WAIT_SECONDS}"
        aria-valuenow="0"
      >
        <span class="match-progress__fill" data-match-fill style="width: 0%"></span>
      </div>

      <p class="match-panel__commentary" data-match-commentary role="status">
        ${COMMENTARY[0]}
      </p>

      <button class="btn btn--primary btn--wide" type="button" disabled>
        <span>Playing...</span>
      </button>
    </section>
  `;
}

function outcomeLabel(outcome) {
  if (outcome === "win") return "Win";
  if (outcome === "draw") return "Draw";
  return "Loss";
}

function renderResult(summary, progress, left) {
  const result = app.result;
  const state = app.state;
  const points = state.divisions.points;
  const score = result.score
    ? `${result.score.home} – ${result.score.away}`
    : "";
  const delta = `${result.pointsDelta > 0 ? "+" : ""}${result.pointsDelta}`;
  const canPlay = summary.complete && left > 0;
  const rule = app.config.pointsPerResult[result.outcome];
  const clamped =
    result.outcome === "loss" &&
    Number.isFinite(rule) &&
    result.pointsDelta !== rule;

  const rewards = (result.granted ?? [])
    .map((entry) => app.cardById.get(entry.cardId))
    .filter(Boolean);

  return `
    <section class="match-result" data-tone="${result.outcome}" aria-labelledby="result-title">
      <p class="eyebrow">
        <span class="eyebrow__dot" aria-hidden="true"></span>
        ${result.fromStored ? "Last result" : "Full time"}
        <span class="eyebrow__separator" aria-hidden="true">/</span>
        Division ${progress.division.division}
      </p>

      <div class="match-result__head">
        <span class="match-result__score" id="result-title">${score}</span>
        <span class="match-result__badge">${outcomeLabel(result.outcome)}</span>
      </div>

      <p class="match-result__points">
        <strong>${delta} points</strong>
        <span>${formatPoints(points)} total</span>
      </p>

      ${
        clamped
          ? `<p class="match-result__note">You are on the floor of Division ${progress.division.division}, so this loss costs less. A loss never drops you down a division.</p>`
          : ""
      }

      ${
        result.divisionUp
          ? `<p class="match-result__promo">Promoted to Division ${progress.division.division}.</p>`
          : ""
      }

      ${
        rewards.length > 0
          ? `<p class="match-result__reward">${rewards
              .map((card) => `${escapeHtml(card.name)} (${card.rating})`)
              .join(", ")} joined your collection.</p>`
          : ""
      }

      ${
        !summary.complete
          ? `<p class="match-result__note">Your XI is not full, so the next match waits. Fill all ${summary.total} slots on the <a href="./lineup.html">Lineup page</a>.</p>`
          : left === 0
            ? `<p class="match-result__note">No matches left today. They reset tomorrow.</p>`
            : ""
      }

      <div class="match-result__actions">
        ${canPlay
          ? `<button class="btn btn--primary btn--wide" type="button" data-start-match>
               <span>Play next match</span>
             </button>`
          : !summary.complete
            ? `<a class="btn btn--primary btn--wide" href="./lineup.html">
                 <span>Fill your XI</span>
               </a>`
            : ""}
        <a class="btn btn--ghost btn--wide" href="./index.html">Back home</a>
      </div>
    </section>
  `;
}

function renderLadder(progress) {
  const divisions = [...sortedDivisions(app.config)].reverse();
  const owned = new Set(app.state.ownedCardIds);

  const rows = divisions
    .map((division) => {
      const current = division.division === progress.division.division;
      const reached = app.state.divisions.points >= division.minPoints;
      const card = Number.isInteger(division.rewardCardId)
        ? app.cardById.get(division.rewardCardId)
        : null;

      const reward = card
        ? `${escapeHtml(card.name)} <strong>${card.rating}</strong>`
        : "—";

      return `
        <li
          class="division-row ${current ? "is-current" : ""} ${reached ? "is-reached" : ""}"
        >
          <span class="division-row__rank">${division.division}</span>
          <div class="division-row__copy">
            <span class="division-row__name">Division ${division.division}</span>
            <span class="division-row__meta">
              ${formatPoints(division.minPoints)} pts · AI ${division.aiOverall}
            </span>
          </div>
          <span class="division-row__reward ${card && owned.has(card.id) ? "is-owned" : ""}">
            ${reward}
          </span>
        </li>
      `;
    })
    .join("");

  return `
    <section class="division-ladder" aria-labelledby="ladder-title">
      <h2 class="division-ladder__title" id="ladder-title">The ladder</h2>
      <ol class="division-ladder__list">
        ${rows}
      </ol>
    </section>
  `;
}

function startMatch() {
  if (app.phase === "playing") return;

  const state = loadState();
  const today = dateKey();
  const summary = lineupSummary(state, app.cards);

  if (!summary.complete) return;
  if (matchesLeft(app.config, state, today) <= 0) return;

  const result = resolveMatch({
    config: app.config,
    state,
    overall: summary.overall,
    today,
  });
  if (!result) return;

  app.previousState = state;
  app.state = updateState(() => result.state);
  app.result = result;
  app.phase = "playing";
  renderStage();
  runClock();
}

function runClock() {
  window.clearInterval(app.timer);
  const startedAt = Date.now();

  app.timer = window.setInterval(() => {
    const elapsed = (Date.now() - startedAt) / 1000;
    const left = Math.max(0, WAIT_SECONDS - elapsed);

    paintClock(left);

    if (left <= 0) {
      window.clearInterval(app.timer);
      app.timer = null;
      app.phase = "result";
      renderStage();
      announceReward();
    }
  }, 200);
}

function paintClock(left) {
  const elapsed = WAIT_SECONDS - left;
  const percent = Math.min(100, (elapsed / WAIT_SECONDS) * 100);
  const fill = root.querySelector("[data-match-fill]");
  const countdown = root.querySelector("[data-match-countdown]");
  const bar = root.querySelector("[data-match-progress]");
  const commentary = root.querySelector("[data-match-commentary]");

  if (fill) fill.style.width = `${percent}%`;
  if (countdown) countdown.textContent = String(Math.ceil(left));
  if (bar) bar.setAttribute("aria-valuenow", String(Math.round(elapsed)));

  if (commentary) {
    const step = Math.floor(
      (elapsed / WAIT_SECONDS) * COMMENTARY.length
    );
    const line = COMMENTARY[Math.min(COMMENTARY.length - 1, Math.max(0, step))];
    if (commentary.textContent.trim() !== line) commentary.textContent = line;
  }
}

function announceReward() {
  const granted = app.result?.granted ?? [];
  if (granted.length === 0) return;

  const entry = granted[granted.length - 1];
  const card = app.cardById.get(entry.cardId);
  if (!card) return;

  showReveal({
    card,
    isNew: true,
    sourceLabel: `Division ${entry.division} reward`,
    actions: [
      {
        label: "View collection",
        kind: "primary",
        arrow: true,
        href: "./collection.html",
      },
      { label: "Back home", kind: "ghost", href: "./index.html" },
    ],
    hint: "A one-time reward for reaching this division. It stays in your collection.",
  });
}
