// cases.js — case templates, the case generator, and the math that decides
// how fast a team works and how likely it is to win.

import { CONFIG, WORK_SKILLS } from './config.js';
import { rand, randInt, pick, chance, clamp, fill } from './util.js';
import { outputMult, winBonusFromOffice } from './office.js';

// ---------------------------------------------------------------------------
// Flavor text. All names are invented.
// ---------------------------------------------------------------------------
const CORPS = [
  'Crestline Chemical', 'Brightwater Bank', 'Monolith Mining', 'Pinnacle Pharma',
  'Vandermeer Holdings', 'Gilded Gate Realty', 'Northwind Freight', 'Halcyon Foods',
  'Ironclad Insurance', 'Sable Ridge Energy', 'Quillfeather Media', 'Tessellate Tech',
];
const BIZ = [
  'a corner bakery', 'a family hardware store', 'a craft brewery', 'a dental clinic',
  'a yoga studio', 'a used bookshop', 'a food truck', 'a bike repair shop',
];
const PEOPLE = [
  'Rosa Delgado', 'Marcus Webb', 'Elena Park', 'Dorothy Finch', 'Samuel Okafor',
  'Priya Raman', 'Tom Kowalski', 'Grace Liu', 'Hank Brennan', 'Amara Nwosu',
];
const PLACES = ['Eastside', 'Riverbend', 'Old Mill', 'Harbor Heights', 'Cedar Flats'];

// `needs` are weights: 1 = main skill (difficulty ~ tier),
// smaller numbers = supporting skill (easier, less work).
const TEMPLATES = {
  neutral: [
    { title: 'Commercial lease for {biz}', needs: { draft: 1 } },
    { title: 'Merger agreement for {corp}', needs: { draft: 1, appeal: 0.4 } },
    { title: 'Breach of contract suit vs. {corp}', needs: { draft: 0.6, trial: 1 } },
    { title: 'Slip-and-fall defense for {biz}', needs: { trial: 1 } },
    { title: 'Zoning appeal for {biz}', needs: { appeal: 1 } },
    { title: '{corp} v. {corp2}: appeal', needs: { appeal: 1, draft: 0.5 } },
    { title: 'Estate plan for {person}', needs: { draft: 1 } },
    { title: 'Patent dispute for {corp}', needs: { trial: 1, appeal: 0.6 } },
  ],
  dubious: [
    { title: 'Extremely broad non-compete for {corp}', needs: { draft: 1 } },
    { title: 'Defend {corp} in a toxic-spill suit', needs: { trial: 1, draft: 0.5 } },
    { title: 'Evict {place} tenants on a technicality', needs: { trial: 1, draft: 0.4 } },
    { title: 'Overturn {corp}\'s pollution fine', needs: { appeal: 1 } },
    { title: 'Bury a product-defect class action vs. {corp}', needs: { trial: 1, appeal: 0.6 } },
    { title: 'Fine-print arbitration traps for {corp}', needs: { draft: 1 } },
    { title: 'Intimidation suit against a {place} reporter', needs: { trial: 1 } },
  ],
  righteous: [
    { title: 'Stop an unlawful eviction for {person}', needs: { trial: 1 } },
    { title: 'Wrongful-conviction appeal for {person}', needs: { appeal: 1, draft: 0.4 } },
    { title: 'Land-trust charter for {place}', needs: { draft: 1 } },
    { title: 'Wage-theft claim against {corp}', needs: { trial: 1, draft: 0.5 } },
    { title: 'Clean-water suit for {place} residents', needs: { trial: 1, appeal: 0.5 } },
    { title: 'Defend a whistleblower from {corp}', needs: { trial: 1 } },
    { title: 'Tenant-rights appeal for {place}', needs: { appeal: 1 } },
  ],
};

// ---------------------------------------------------------------------------
// Generator
// ---------------------------------------------------------------------------
export function pickTier(prestige) {
  const base = Math.floor(prestige);
  return randInt(Math.max(1, base - 1), Math.min(10, base + 2));
}

export function makeCase(state, kind, tier) {
  const t = tier;
  const tpl = pick(TEMPLATES[kind]);
  const corp = pick(CORPS);
  const title = fill(tpl.title, {
    corp, corp2: pick(CORPS.filter((c) => c !== corp)),
    biz: pick(BIZ), person: pick(PEOPLE), place: pick(PLACES),
  });

  // Skill difficulty for each needed skill (1..10).
  const needs = {};
  for (const [skill, weight] of Object.entries(tpl.needs)) {
    needs[skill] = clamp(Math.round(t * weight + rand(-1, 1)), 1, 10);
  }

  // Amount of work. Bigger cases expect a bigger team (~1 lawyer per 3 tiers).
  const expectedTeam = Math.ceil(t / 3);
  const duration = 15 + t * 3;
  const nBuckets = Object.keys(needs).length;
  const work = {}, progress = {};
  for (const k of Object.keys(needs)) {
    const weight = tpl.needs[k];
    work[k] = Math.round(t * weight * duration * 0.55 * expectedTeam / nBuckets) + 4;
    progress[k] = 0;
  }

  // Money, prestige and morality.
  let fee = (900 * t * t + 1500) * rand(0.85, 1.15);
  let prestigeGain = 0.25 + 0.06 * t;
  let moralityDelta = 0;
  let proBono = false;
  let highProfile = true;
  if (kind === 'dubious') {
    fee *= 1.7;
    highProfile = chance(0.5);
    prestigeGain *= highProfile ? 1.3 : 0.4;
    moralityDelta = -(5 + t + randInt(0, 4));
  } else if (kind === 'righteous') {
    proBono = chance(0.3);
    fee = proBono ? 0 : fee * 0.35;
    highProfile = chance(0.4);
    prestigeGain *= highProfile ? 1.2 : 0.3;
    moralityDelta = 5 + Math.ceil(t / 2) + randInt(0, 3);
  }

  return {
    id: state.nextId++,
    kind, tier: t, title, proBono, highProfile,
    reqPrestige: Math.max(0, t - 2),
    needs, work, progress,
    fee: Math.round(fee / 50) * 50,
    prestigeGain: +prestigeGain.toFixed(2),
    moralityDelta,
    duration,
    daysLeft: duration,
    offerDays: randInt(...CONFIG.boardOfferDays),
    maxStaff: expectedTeam + 1,
    team: [],
    mods: { winBonus: 0, feeMult: 1, prestigeMult: 1 },
  };
}

// Keep the board full and ALWAYS offering one dubious + one righteous case.
export function refillBoard(state) {
  const has = (k) => state.board.some((c) => c.kind === k);
  if (!has('dubious')) state.board.push(makeCase(state, 'dubious', pickTier(state.prestige)));
  if (!has('righteous')) state.board.push(makeCase(state, 'righteous', pickTier(state.prestige)));
  while (state.board.length < CONFIG.boardSize) {
    state.board.push(makeCase(state, 'neutral', pickTier(state.prestige)));
  }
}

// ---------------------------------------------------------------------------
// Work & win math
// ---------------------------------------------------------------------------

// How much an attorney gets done in one day, in each skill.
export function energyFactor(a) {
  if (a.burnout > 0) return 0;
  return a.energy >= 40 ? 1 : 0.5 + a.energy / 80;
}

// Each attorney spends the day on the unfinished task they are BEST at.
// (Ties go to whichever task has the most work left.)
export function chooseTask(a, c) {
  let best = null;
  for (const k of Object.keys(c.needs)) {
    const left = c.work[k] - c.progress[k];
    if (left <= 0) continue;
    if (!best || a.skills[k] > a.skills[best] ||
        (a.skills[k] === a.skills[best] && left > c.work[best] - c.progress[best])) {
      best = k;
    }
  }
  return best;
}

export function dailyOutput(state, a, skill) {
  return a.skills[skill] * energyFactor(a) * outputMult(state, skill);
}

export function completion(c) {
  let done = 0, total = 0;
  for (const k of Object.keys(c.needs)) {
    done += Math.min(c.progress[k], c.work[k]);
    total += c.work[k];
  }
  return total ? done / total : 1;
}

export function isComplete(c) {
  return Object.keys(c.needs).every((k) => c.progress[k] >= c.work[k]);
}

// The quality of the team = the BEST skill on the team for each need.
// Beating the difficulty raises your odds; falling short lowers them.
export function winChance(state, c, team, completionOverride) {
  if (!team.length) return 0.05;
  const gaps = Object.keys(c.needs).map((k) => {
    const best = Math.max(...team.map((a) => a.skills[k]));
    return best - c.needs[k];
  });
  const avgGap = gaps.reduce((s, g) => s + g, 0) / gaps.length;
  let p = 0.6 + 0.09 * avgGap + c.mods.winBonus + winBonusFromOffice(state);
  const comp = completionOverride ?? completion(c);
  p *= comp * comp;
  return clamp(p, 0.05, 0.95);
}

// Estimate days to finish with a given team (ignores energy for simplicity).
export function estimateDays(state, c, team) {
  if (!team.length) return Infinity;
  const prog = { ...c.progress };
  const fake = { ...c, progress: prog };
  for (let d = 1; d <= 300; d++) {
    for (const a of team) {
      const k = chooseTask(a, fake);
      if (k) prog[k] += a.skills[k] * outputMult(state, k);
    }
    if (isComplete(fake)) return d;
  }
  return Infinity;
}
