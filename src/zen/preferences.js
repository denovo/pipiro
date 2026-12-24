import { stepCount } from './lesson.js';

const intro = 'pipiro-zen-intro-v1';
const hints = 'pipiro-zen-hints-v1';
const progress = 'pipiro-zen-step-v1';

function read(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function save(key, value) {
  try { localStorage.setItem(key, value); } catch { /* Session only. */ }
}

export function openingStep() {
  if (['skipped', 'completed'].includes(read(intro))) return null;
  try {
    const data = JSON.parse(read('pipiro-collection-v1'));
    if (data?.rush > 0 || (Array.isArray(data?.found) && data.found.length) ||
        Object.values(data?.best ?? {}).some(value => Number.isFinite(value) && value > 0)) return null;
  } catch { /* Ignore a corrupt save. */ }
  const step = Number(read(progress));
  return Number.isInteger(step) && step >= 0 && step < stepCount ? step : 0;
}

export function finishIntro(result) {
  if (!['skipped', 'completed'].includes(read(intro))) save(intro, result);
}

export const saveStep = step => save(progress, String(step));
export const saveHints = value => save(hints, value);
export function readHints() {
  const value = read(hints);
  return ['scoring', 'off'].includes(value) ? value : 'guided';
}
