import { createSoccerMode } from './soccerMode.mjs';

const MODE_FACTORIES = {
  football: createSoccerMode,
  futsal: createSoccerMode,
};

export function createModeAdapter(joinMsg, opts = {}) {
  const kind = String(joinMsg?.kind || 'football').toLowerCase();
  const factory = MODE_FACTORIES[kind] ?? createSoccerMode;
  return factory(joinMsg, opts);
}

export function listSupportedModes() {
  return Object.keys(MODE_FACTORIES);
}