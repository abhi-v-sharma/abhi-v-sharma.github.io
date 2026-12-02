// office.js — office sizes, purchasable upgrades, and CLE training.

// Office tiers. `w`/`h` are the room size in 16px tiles on the office canvas.
export const OFFICE_TIERS = [
  { name: 'Solo Office',        desks: 1,  rent: 150,  cost: 0,     reqPrestige: 0, w: 8,  h: 7,  floor: 'floor_wood' },
  { name: 'Small Suite',        desks: 3,  rent: 600,  cost: 8000,  reqPrestige: 1, w: 12, h: 9,  floor: 'floor_carpet' },
  { name: 'Downtown Floor',     desks: 6,  rent: 1800, cost: 30000, reqPrestige: 3, w: 16, h: 11, floor: 'floor_carpet' },
  { name: 'Skyscraper Corner',  desks: 10, rent: 4500, cost: 90000, reqPrestige: 6, w: 20, h: 12, floor: 'floor_marble' },
];

// One-time purchases. Effects are applied by the helper functions below.
export const UPGRADES = [
  { id: 'plant',    name: 'Office Plants',      sprite: 'plant',     cost: 300,  upkeep: 0,   minTier: 0,
    desc: 'A little green. Resting restores 10% more energy.' },
  { id: 'coffee',   name: 'Coffee Machine',     sprite: 'coffee',    cost: 1200, upkeep: 0,   minTier: 0,
    desc: 'Attorneys burn 25% less energy while working.' },
  { id: 'cooler',   name: 'Water Cooler',       sprite: 'cooler',    cost: 600,  upkeep: 0,   minTier: 0,
    desc: 'Hydration! Resting restores 15% more energy.' },
  { id: 'research', name: 'Research Database',  sprite: 'server',    cost: 3000, upkeep: 250, minTier: 0,
    desc: '+10% output in every skill and +5% win chance. $250/week subscription.' },
  { id: 'library',  name: 'Law Library',        sprite: 'bookshelf', cost: 5000, upkeep: 0,   minTier: 1,
    desc: '+15% Drafting and Appellate output.' },
  { id: 'couch',    name: 'Break Room Couch',   sprite: 'couch',     cost: 2000, upkeep: 0,   minTier: 1,
    desc: 'Resting restores 30% more energy.' },
  { id: 'art',      name: 'Lobby Art',          sprite: 'painting',  cost: 6000, upkeep: 0,   minTier: 1,
    desc: 'Impress clients: +0.5 prestige, and better recruits apply.' },
  { id: 'podium',   name: 'Mock Courtroom',     sprite: 'podium',    cost: 9000, upkeep: 0,   minTier: 2,
    desc: '+15% Trial output.' },
];

export const has = (state, id) => !!state.upgrades[id];

export function outputMult(state, skill) {
  let m = 1;
  if (has(state, 'research')) m += 0.10;
  if (has(state, 'library') && (skill === 'draft' || skill === 'appeal')) m += 0.15;
  if (has(state, 'podium') && skill === 'trial') m += 0.15;
  return m;
}

export const drainMult = (state) => (has(state, 'coffee') ? 0.75 : 1);

export function restMult(state) {
  let m = 1;
  if (has(state, 'plant')) m += 0.10;
  if (has(state, 'cooler')) m += 0.15;
  if (has(state, 'couch')) m += 0.30;
  return m;
}

export const winBonusFromOffice = (state) => (has(state, 'research') ? 0.05 : 0);

export function weeklyUpkeep(state) {
  return UPGRADES.filter((u) => has(state, u.id)).reduce((s, u) => s + u.upkeep, 0);
}

// ---------------------------------------------------------------------------
// CLE / training: costs and time go up with the current skill level.
// ---------------------------------------------------------------------------
export const CLE_COURSES = {
  draft:   'Contract Drafting Intensive',
  trial:   'Trial Advocacy Bootcamp',
  appeal:  'Appellate Brief-Writing Seminar',
  stamina: 'Wellness & Stamina Retreat',
};

export const cleCost = (level) => Math.round((400 * Math.pow(level + 1, 1.5)) / 50) * 50;
export const cleDays = (level) => 3 + level;
