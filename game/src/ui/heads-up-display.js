// The heads-up display: the top bar (challenge, goal meter, budget, stars, play button), the
// hint bar, the fuel gauge, the result banner and the challenge menu. It only shows what the
// game tells it and reports clicks back through the handlers it is given.

const STAR = '★';

function starMarkup(earned, outOf = 3) {
  let html = '';
  for (let i = 0; i < outOf; i += 1) html += `<span class="${i < earned ? 'earned' : ''}">${STAR}</span>`;
  return html;
}

export class HeadsUpDisplay {
  /**
   * @param handlers { onPlayToggle, onSlowMo, onUndo, onClear, onMenu, onSound, onPickChallenge, onNext }
   */
  constructor(handlers) {
    const byId = (id) => document.getElementById(id);
    this.handlers = handlers;
    this.title = byId('challenge-title');
    this.brief = byId('challenge-brief');
    this.progressFill = byId('goal-progress-fill');
    this.goalStatus = byId('goal-status');
    this.goalMeter = byId('goal-meter');
    this.budget = byId('budget-readout');
    this.starRow = byId('star-row');
    this.playButton = byId('play-button');
    this.slowMoButton = byId('slowmo-button');
    this.undoButton = byId('undo-button');
    this.clearButton = byId('clear-button');
    this.soundButton = byId('sound-button');
    this.hintBar = byId('hint-bar');
    this.toast = byId('toast-message');
    this.fuelGauge = byId('fuel-gauge');
    this.fuelFill = byId('fuel-gauge-fill');
    this.liveCard = byId('live-controls-card');
    this.resultBanner = byId('result-banner');
    this.resultTitle = byId('result-title');
    this.resultStars = byId('result-stars');
    this.resultDetail = byId('result-detail');
    this.resultNext = byId('result-next-button');
    this.menu = byId('challenge-menu');
    this.grid = byId('challenge-grid');
    this.toastTimer = 0;

    this.playButton.addEventListener('click', handlers.onPlayToggle);
    this.slowMoButton.addEventListener('click', handlers.onSlowMo);
    this.undoButton.addEventListener('click', handlers.onUndo);
    this.clearButton.addEventListener('click', handlers.onClear);
    this.soundButton.addEventListener('click', handlers.onSound);
    byId('challenges-button').addEventListener('click', handlers.onMenu);
    byId('result-rewind-button').addEventListener('click', handlers.onPlayToggle);
    this.resultNext.addEventListener('click', handlers.onNext);
  }

  showChallenge(level, number, stars) {
    this.title.textContent = level.sandbox ? level.title : `${number}. ${level.title}`;
    this.brief.textContent = level.brief;
    this.starRow.innerHTML = level.sandbox ? '' : starMarkup(stars);
    this.goalMeter.style.visibility = 'visible';
  }

  showBudget(cost, budget) {
    if (budget === Infinity) {
      this.budget.innerHTML = `$${cost}<small>SPENT · NO LIMIT</small>`;
    } else {
      this.budget.innerHTML = `$${cost} / $${budget}<small>BUDGET</small>`;
    }
    this.budget.classList.toggle('over', cost > budget);
  }

  showGoal(progress, status) {
    this.progressFill.style.width = `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`;
    this.goalStatus.textContent = status;
  }

  showMode(live, slowMo, canUndo) {
    this.playButton.textContent = live ? '⟲ Rewind' : '▶ Play';
    this.playButton.title = live ? 'Back to the drawing board (Space or R)' : 'Set the yard live (Space)';
    this.slowMoButton.classList.toggle('active', slowMo);
    this.undoButton.disabled = live || !canUndo;
    this.clearButton.disabled = live;
  }

  showSound(muted) {
    this.soundButton.textContent = muted ? '♪ off' : '♪ on';
  }

  showHint(html) {
    if (this.hintBar.innerHTML !== html) this.hintBar.innerHTML = html;
  }

  /** The card that reminds a player which keys run the machines they built; hidden when it has nothing to say. */
  showLiveControls(lines) {
    this.liveCard.hidden = lines.length === 0;
    const html = lines.join('<br>');
    if (this.liveCard.innerHTML !== html) this.liveCard.innerHTML = html;
  }

  /** Show the fuel gauge at `level` (0 to 1), or hide it when the yard has no rockets (null). */
  showFuel(level) {
    this.fuelGauge.hidden = level === null;
    if (level !== null) this.fuelFill.style.width = `${Math.round(level * 100)}%`;
  }

  /** A short message that fades: why a click was refused. */
  flash(message) {
    this.toast.textContent = message;
    this.toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.classList.remove('show'), 1400);
  }

  showResult(won, title, stars, detail, hasNext) {
    this.resultBanner.hidden = false;
    this.resultBanner.classList.toggle('lost', !won);
    this.resultTitle.textContent = title;
    this.resultStars.innerHTML = won ? starMarkup(stars) : '';
    this.resultStars.hidden = !won;
    this.resultDetail.textContent = detail;
    this.resultNext.hidden = !won || !hasNext;
  }

  hideResult() {
    this.resultBanner.hidden = true;
  }

  /** Show the challenge menu: one tile per challenge with the stars earned on it. */
  showMenu(challenges, starsOf) {
    this.grid.textContent = '';
    challenges.forEach((level, index) => {
      const tile = document.createElement('button');
      tile.className = 'challenge-tile';
      const stars = level.sandbox ? '' : `<span class="tile-stars">${starMarkup(starsOf(level))}</span>`;
      tile.innerHTML = `<span class="tile-number">${level.sandbox ? 'SANDBOX' : `CHALLENGE ${index + 1}`}</span><span class="tile-title">${level.title}</span><span class="tile-brief">${level.brief}</span>${stars}`;
      tile.addEventListener('click', () => this.handlers.onPickChallenge(index));
      this.grid.append(tile);
    });
    this.menu.hidden = false;
  }

  hideMenu() {
    this.menu.hidden = true;
  }

  get menuOpen() {
    return !this.menu.hidden;
  }
}
