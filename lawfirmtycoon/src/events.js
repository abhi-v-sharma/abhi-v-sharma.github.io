// events.js — "key events" that pop up during a case and ask for a decision.
//
// Each event has:
//   when(state, c)   -> should this event be possible for case c?
//   text(c)          -> what the player reads
//   options[]        -> buttons; apply(state, c, team) changes the game and
//                       returns a short result message for the log.

import { chance, money, clamp } from './util.js';

const drainTeam = (team, n) => team.forEach((a) => (a.energy = clamp(a.energy - n, 0, 100)));
const addWork = (c, skill, frac) => {
  if (!(skill in c.needs)) return false;
  c.work[skill] = Math.round(c.work[skill] * (1 + frac));
  return true;
};
const boostProgress = (c, frac) => {
  for (const k of Object.keys(c.needs)) {
    c.progress[k] = Math.min(c.work[k], c.progress[k] + c.work[k] * frac);
  }
};

export const EVENTS = [
  {
    id: 'settlement',
    when: (s, c) => 'trial' in c.needs && c.kind !== 'righteous',
    text: (c) => `Opposing counsel in "${c.title}" offers to settle for ${money(c.fee * 0.6)}.`,
    options: [
      { label: 'Take the deal', hint: 'Case ends now as a win. 60% fee, half prestige.',
        apply: (s, c) => { c.mods.feeMult *= 0.6; c.mods.prestigeMult *= 0.5; c.settleNow = true;
          return 'You settled. A bird in the hand...'; } },
      { label: 'Counter-offer', hint: '50/50: settle at 85%, or they walk away angry (-5% odds).',
        apply: (s, c) => {
          if (chance(0.5)) { c.mods.feeMult *= 0.85; c.mods.prestigeMult *= 0.6; c.settleNow = true;
            return 'They accepted your counter!'; }
          c.mods.winBonus -= 0.05; return 'They stormed off. No deal.'; } },
      { label: 'See you in court', hint: 'Keep fighting.', apply: () => 'You decline. Onward.' },
    ],
  },
  {
    id: 'surprise_motion',
    when: (s, c) => true,
    text: (c) => `The other side filed a surprise motion in "${c.title}". It's due Monday.`,
    options: [
      { label: 'Pull an all-nighter', hint: 'Team loses 30 energy, case jumps ahead 10%.',
        apply: (s, c, team) => { drainTeam(team, 30); boostProgress(c, 0.10);
          return 'Bleary-eyed, the team files a stellar response.'; } },
      { label: 'Let it ride', hint: '-8% win chance.',
        apply: (s, c) => { c.mods.winBonus -= 0.08; return 'You file something adequate.'; } },
    ],
  },
  {
    id: 'discovery_dump',
    when: (s, c) => 'draft' in c.needs || 'trial' in c.needs,
    text: (c) => `40,000 pages of discovery just landed on your desk for "${c.title}".`,
    options: [
      { label: 'Hire contract reviewers', hint: (c) => `Costs ${money(300 * c.tier)}.`,
        apply: (s, c) => { s.cash -= 300 * c.tier; return 'Temp reviewers handle the paper mountain.'; } },
      { label: 'Grind through it', hint: '+25% more work on the main task.',
        apply: (s, c) => { const k = Object.keys(c.needs)[0]; addWork(c, k, 0.25);
          return 'Your team settles in for a long slog.'; } },
    ],
  },
  {
    id: 'witness',
    when: (s, c) => 'trial' in c.needs,
    text: (c) => `Your star witness in "${c.title}" is getting cold feet.`,
    options: [
      { label: 'Intensive witness prep', hint: 'Team loses 20 energy, +5% win chance.',
        apply: (s, c, team) => { drainTeam(team, 20); c.mods.winBonus += 0.05;
          return 'The witness is ready for anything.'; } },
      { label: 'Find an expert instead', hint: (c) => `Costs ${money(250 * c.tier)}.`,
        apply: (s, c) => { s.cash -= 250 * c.tier; return 'A pricey expert takes the stand.'; } },
      { label: 'Proceed without them', hint: '-10% win chance.',
        apply: (s, c) => { c.mods.winBonus -= 0.10; return 'You will make do.'; } },
    ],
  },
  {
    id: 'bury_document',
    when: (s, c) => c.kind === 'dubious',
    text: (c) => `Your client in "${c.title}" hints that a damaging memo should quietly... disappear.`,
    options: [
      { label: 'Shred it', hint: '+15% win chance, -10 morality, and it might come out later.',
        apply: (s, c) => { c.mods.winBonus += 0.15; s.morality = clamp(s.morality - 10, 0, 100);
          c.buriedEvidence = true; return 'The shredder hums. You try not to think about it.'; } },
      { label: 'Refuse', hint: '-5% win chance, +3 morality.',
        apply: (s, c) => { c.mods.winBonus -= 0.05; s.morality = clamp(s.morality + 3, 0, 100);
          return 'You remind the client what "officer of the court" means.'; } },
    ],
  },
  {
    id: 'media',
    when: (s, c) => c.kind === 'righteous',
    text: (c) => `Reporters want to cover "${c.title}".`,
    options: [
      { label: 'Give interviews', hint: 'Team loses 10 energy. Prestige x1.5 if you win.',
        apply: (s, c, team) => { drainTeam(team, 10); c.mods.prestigeMult *= 1.5;
          return 'Your firm is on the evening news!'; } },
      { label: 'No comment', hint: 'Stay focused.', apply: () => 'You keep your head down.' },
    ],
  },
  {
    id: 'clerk_friend',
    when: (s, c) => 'trial' in c.needs || 'appeal' in c.needs,
    text: (c) => `The judge's new clerk on "${c.title}" is your old law-school roommate.`,
    options: [
      { label: 'Disclose it', hint: '+2 morality.',
        apply: (s) => { s.morality = clamp(s.morality + 2, 0, 100); return 'You file a disclosure. Clean hands.'; } },
      { label: 'Say nothing', hint: '+5% win chance, -4 morality.',
        apply: (s, c) => { c.mods.winBonus += 0.05; s.morality = clamp(s.morality - 4, 0, 100);
          return 'Probably nobody will notice.'; } },
    ],
  },
  {
    id: 'rush_bonus',
    when: (s, c) => !c.proBono && c.daysLeft > 8,
    text: (c) => `The client in "${c.title}" will pay 25% more if you finish sooner.`,
    options: [
      { label: 'Promise it', hint: 'Deadline shrinks by 25%. Fee x1.25.',
        apply: (s, c) => { c.daysLeft = Math.max(3, Math.round(c.daysLeft * 0.75)); c.mods.feeMult *= 1.25;
          return 'Clock is ticking!'; } },
      { label: 'Decline', hint: 'Keep the current deadline.', apply: () => 'Quality takes time.' },
    ],
  },
  {
    id: 'eureka',
    when: (s, c) => true,
    text: (c) => `Late at night, someone on "${c.title}" finds a perfect precedent!`,
    options: [
      { label: 'Excellent!', hint: '+5% progress, +5% win chance.',
        apply: (s, c) => { boostProgress(c, 0.05); c.mods.winBonus += 0.05; return 'The team celebrates with vending-machine snacks.'; } },
    ],
  },
];
