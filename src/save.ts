// Sauvegarde dans le navigateur (localStorage).

const SAVE_KEY = 'derniere-lueur:save:v2';
const BEST_KEY = 'derniere-lueur:best:v1';

export interface Best {
  night: number;
  kills: number;
}

export function loadSave(): any | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    return data && data.v === 2 ? data : null;
  } catch {
    return null;
  }
}

export function writeSave(data: unknown) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    /* quota / navigation privée : on ignore */
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* ignore */
  }
}

export function loadBest(): Best {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (raw) return JSON.parse(raw) as Best;
  } catch {
    /* ignore */
  }
  return { night: 0, kills: 0 };
}

export function saveBest(b: Best) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(b));
  } catch {
    /* ignore */
  }
}
