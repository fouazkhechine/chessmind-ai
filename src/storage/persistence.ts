import type { EngineSettings, SavedGame } from '../types/chess';

const SETTINGS_KEY = 'chessmind_settings_v1';
const GAMES_KEY = 'chessmind_saved_games_v1';

export const DEFAULT_SETTINGS: EngineSettings = {
  depth: 14,
  multiPv: 3,
  autoAnalyze: true,
  showArrows: true,
  showThreatArrow: true,
  showCoordinates: true,
  animationMs: 180,
  boardTheme: 'emerald',
};

export function loadSettings(): EngineSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<EngineSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: EngineSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedGames(): SavedGame[] {
  try {
    const raw = localStorage.getItem(GAMES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedGame[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGameToStorage(game: SavedGame): SavedGame[] {
  const existing = loadSavedGames().filter((g) => g.id !== game.id);
  const next = [game, ...existing].slice(0, 25);
  try {
    localStorage.setItem(GAMES_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
  return next;
}

export function deleteSavedGame(id: string): SavedGame[] {
  const next = loadSavedGames().filter((g) => g.id !== id);
  try {
    localStorage.setItem(GAMES_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
  return next;
}
