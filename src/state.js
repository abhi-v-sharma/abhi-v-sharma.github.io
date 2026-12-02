// state.js — the single object that holds the whole game, plus save/load.
//
// Keeping ALL game data in one plain object makes saving trivial:
// JSON.stringify(state) is the save file.

import { CONFIG } from './config.js';
import { makeAttorney, refreshCandidates } from './staff.js';
import { refillBoard } from './cases.js';
import { lookName } from './sprites.js';

const SAVE_KEY = 'law-firm-tycoon-save-v1';

export function newGame(playerName = 'You', look = null) {
  const state = {
    version: 1,
    firmName: `${playerName}, Esq.`,
    day: 0,
    cash: CONFIG.startingCash,
    prestige: 0,
    morality: CONFIG.startingMorality,
    officeTier: 0,
    upgrades: {},
    attorneys: [],
    candidates: [],
    board: [],
    active: [],
    stats: { won: 0, lost: 0, earned: 0 },
    log: [],
    debtWeeks: 0,
    raiseRequests: [],
    reachedMaxPrestige: false,
    gameOver: false,
    nextId: 1,
  };
  const player = makeAttorney(state, {
    name: playerName, isPlayer: true, salary: 0,
    // A custom look becomes a layered sprite name; otherwise the stock player.
    sprite: look ? lookName(look) : 'player',
    skills: { draft: 1, trial: 1, appeal: 1, stamina: 1 },
  });
  if (look) player.look = { ...look };
  state.attorneys.push(player);
  refreshCandidates(state);
  refillBoard(state);
  return state;
}

export function save(state) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); return true; }
  catch { return false; }
}

export function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}

// Convenience lookups
export const attorney = (state, id) => state.attorneys.find((a) => a.id === id);
export const teamOf = (state, c) => c.team.map((id) => attorney(state, id)).filter(Boolean);
export const officeTier = (state) => state.officeTier;
