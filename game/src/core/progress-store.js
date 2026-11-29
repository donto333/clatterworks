// What the game remembers between visits, kept in the browser's localStorage: the stars earned
// on each challenge, the last build on each one, and whether sound is off. A browser that
// refuses storage just plays without remembering.

const STORAGE_KEY = 'clatterworks/progress/v1';

export class ProgressStore {
  constructor(enabled = true) {
    this.enabled = enabled;
    this.data = { stars: {}, builds: {}, muted: false, lastChallenge: 0 };
    if (!enabled) return;
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
      if (saved !== null && typeof saved === 'object') this.data = { ...this.data, ...saved };
    } catch {
      // Unreadable or blocked storage: start fresh.
    }
  }

  save() {
    if (!this.enabled) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Storage full or blocked: the game goes on, unsaved.
    }
  }

  starsOf(challengeId) {
    return this.data.stars[challengeId] ?? 0;
  }

  /** Keep the best star count ever earned on a challenge. */
  recordStars(challengeId, stars) {
    if (stars > this.starsOf(challengeId)) {
      this.data.stars[challengeId] = stars;
      this.save();
    }
  }

  buildOf(challengeId) {
    return this.data.builds[challengeId] ?? null;
  }

  recordBuild(challengeId, serializedBlueprint) {
    this.data.builds[challengeId] = serializedBlueprint;
    this.save();
  }

  get muted() {
    return this.data.muted;
  }

  set muted(value) {
    this.data.muted = value;
    this.save();
  }

  get lastChallenge() {
    return this.data.lastChallenge;
  }

  set lastChallenge(index) {
    this.data.lastChallenge = index;
    this.save();
  }
}
