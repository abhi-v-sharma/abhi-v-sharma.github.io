// staff.js — attorneys: creating them, recruiting, salaries and skill growth.

import { CONFIG, SKILLS } from './config.js';
import { randInt, pick, chance, clamp } from './util.js';
import { has } from './office.js';
import { parts, lookName } from './sprites.js';

const FIRST = ['Ada', 'Ben', 'Cora', 'Dev', 'Esme', 'Felix', 'Gwen', 'Hugo', 'Iris', 'Jonah',
  'Kira', 'Leo', 'Maya', 'Nico', 'Opal', 'Pete', 'Quinn', 'Rhea', 'Sol', 'Tess', 'Uma',
  'Vik', 'Wren', 'Xavi', 'Yara', 'Zeke'];
const LAST = ['Abernathy', 'Bishop', 'Castillo', 'Dunmore', 'Eze', 'Fairweather', 'Goldberg',
  'Hollis', 'Ito', 'Jansen', 'Kowalczyk', 'Lindqvist', 'Moreau', 'Nakamura', 'Osei',
  'Pemberton', 'Quarles', 'Rivera', 'Singh', 'Thorne', 'Ueda', 'Valdez', 'Whitlock'];
const PRESET_SPRITES = ['atty_a', 'atty_b', 'atty_c', 'atty_d', 'atty_e', 'atty_f'];

// Hair colours are weighted so most recruits have natural colours and the odd
// one shows up with plum or blue hair. Seasoned lawyers are likelier to be grey.
const HAIR_COLOUR_WEIGHTS = { black: 5, dkbrown: 5, brown: 5, auburn: 3, blonde: 4, grey: 2, plum: 1, blue: 1 };

function weightedPick(weights) {
  const entries = Object.entries(weights);
  let r = Math.random() * entries.reduce((s, [, w]) => s + w, 0);
  for (const [id, w] of entries) { r -= w; if (r <= 0) return id; }
  return entries[0][0];
}

// A random look built from the same options as the character creator.
export function randomLook(veteran = false) {
  let P = null;
  try { P = parts(); } catch { /* sprite sheet not loaded, e.g. outside a browser */ }
  if (!P) return null;
  const weights = { ...HAIR_COLOUR_WEIGHTS };
  if (veteran) weights.grey = 8;
  const known = new Set(P.hairColours.map((c) => c.id));
  for (const k of Object.keys(weights)) if (!known.has(k)) delete weights[k];
  return {
    hair: pick(P.hairStyles).id,
    colour: weightedPick(weights),
    skin: pick(P.skins).id,
    outfit: pick(P.outfits).id,
  };
}

export function makeAttorney(state, { name, skills, salary, sprite, isPlayer = false, trait = null }) {
  return {
    id: state.nextId++,
    name, sprite, isPlayer, trait, salary,
    skills: { ...skills },
    xp: { draft: 0, trial: 0, appeal: 0, stamina: 0 },
    energy: 100,
    burnout: 0,        // days left out sick
    caseId: null,      // case currently assigned to
    cle: null,         // { skill, daysLeft } while away at training
    wins: 0, losses: 0,
    grievances: 0,     // refused raises; makes quitting more likely
  };
}

// Market rate for an attorney's skills, per week.
// Each skill's value grows faster than its level (12L + 5L²), so each level is
// worth more than the last: 2→3 adds $37/wk, 7→8 adds $87/wk.
// Stamina counts, but at about half the value of a work skill.
const skillValue = (L) => 12 * L + 5 * L * L;
const staminaValue = (L) => 6 * L + 2 * L * L;

export function salaryFor(skills) {
  const work = skillValue(skills.draft) + skillValue(skills.trial) + skillValue(skills.appeal);
  return Math.round((100 + work + staminaValue(skills.stamina)) / 10) * 10;
}

// Better candidates only show up as the firm's prestige rises.
export function talentCap(state) {
  return clamp(2 + Math.floor(state.prestige) + (has(state, 'art') ? 1 : 0), 2, 10);
}

export function makeCandidate(state) {
  const cap = talentCap(state);
  const skills = {};
  for (const s of SKILLS) skills[s.key] = randInt(1, Math.max(1, cap - 1));
  // Everyone has a specialty near the cap.
  const spec = pick(['draft', 'trial', 'appeal']);
  skills[spec] = randInt(Math.max(1, cap - 1), cap);
  const r = Math.random();
  const trait = r < 0.2 ? 'idealist' : r < 0.4 ? 'shark' : null;
  const cand = makeAttorney(state, {
    name: `${pick(FIRST)} ${pick(LAST)}`,
    skills, salary: salaryFor(skills), sprite: pick(PRESET_SPRITES), trait,
  });
  // Every recruit gets their own randomly rolled appearance.
  const look = randomLook(Math.max(skills.draft, skills.trial, skills.appeal) >= 8);
  if (look) { cand.look = look; cand.sprite = lookName(look); }
  return cand;
}

export function refreshCandidates(state) {
  state.candidates = [makeCandidate(state), makeCandidate(state), makeCandidate(state)];
}

// Idealists won't work for a shady firm; sharks find a saintly firm boring.
export function refusalReason(state, cand) {
  if (cand.trait === 'idealist' && state.morality < 40) return 'Idealist: your firm is too shady.';
  if (cand.trait === 'shark' && state.morality > 65) return 'Shark: your firm is too soft.';
  return null;
}

export const signingBonus = (cand) => cand.salary * 2;

export function available(a) {
  return a.caseId == null && !a.cle;
}

// Give XP; level up when it crosses the threshold. Returns list of level-ups.
export function addXp(a, skill, amount) {
  const ups = [];
  a.xp[skill] += amount;
  while (a.skills[skill] < 10 && a.xp[skill] >= CONFIG.xpPerLevel * a.skills[skill]) {
    a.xp[skill] -= CONFIG.xpPerLevel * a.skills[skill];
    a.skills[skill] += 1;
    ups.push(skill);
  }
  if (a.skills[skill] >= 10) a.xp[skill] = 0;
  return ups;
}

export function xpToNext(a, skill) {
  return a.skills[skill] >= 10 ? null : CONFIG.xpPerLevel * a.skills[skill];
}
