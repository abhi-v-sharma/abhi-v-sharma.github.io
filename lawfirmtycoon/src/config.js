// config.js — every tuning number in one place.
// Balancing a tycoon game is mostly tweaking this file and playing again.

// Shown on the title screen, so you can tell which version is running.
export const VERSION = 'v0.6';

export const CONFIG = {
  startingCash: 5000,
  startingMorality: 50,     // 0 (pure evil) .. 100 (saint)
  maxPrestige: 10,

  // Time. One "tick" = one working day. Five working days = one week.
  daysPerWeek: 5,
  msPerDay: [Infinity, 2800, 1200, 400], // ms per game day; index = speed (0 = paused)

  // The news feed under the office shows this many days of history (3 weeks).
  feedDays: 15,

  // Case board: how many offers are listed at once (always includes
  // one dubious and one righteous case).
  boardSize: 5,
  boardOfferDays: [8, 15],  // an offer stays on the board this many days

  // Event chance per active case per day.
  eventChance: 0.035,

  // Energy (0..100). Working drains energy, resting restores it.
  energyDrainBase: 7,       // daily drain = base - staminaRelief * stamina
  staminaRelief: 0.55,
  energyRest: 14,
  burnoutDays: 5,

  // Debt: this many consecutive weeks ending in the red = bankruptcy.
  debtWeeksAllowed: 4,

  // Skill growth. XP needed for the next level = xpPerLevel * current level.
  xpPerLevel: 60,
  // Everyone on a case earns XP in every skill it needed. Attorneys who actually
  // WORKED a skill earn up to full XP (by share of their days spent on it);
  // everyone else earns this fraction.
  xpOffTaskShare: 0.35,

  // Raises: when a hired attorney's skills outgrow their pay, they ask for one.
  // Quit chance if you refuse / meet them halfway, plus extra per past grievance.
  raiseRefuseQuit: 0.35,
  raiseHalfQuit: 0.12,
  raiseGrievanceQuit: 0.15,
};

// The four skills. `key` is used in code; `label` is shown to the player.
export const SKILLS = [
  { key: 'draft',   label: 'Drafting',  icon: 'icon_draft' },
  { key: 'trial',   label: 'Trial',     icon: 'icon_trial' },
  { key: 'appeal',  label: 'Appellate', icon: 'icon_appeal' },
  { key: 'stamina', label: 'Stamina',   icon: 'icon_stamina' },
];

// Work skills are the three that cases demand. Stamina is a "support" skill.
export const WORK_SKILLS = ['draft', 'trial', 'appeal'];
