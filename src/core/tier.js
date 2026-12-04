import { isMastered } from './srs.js';
import { recentAccuracy } from './playerdata.js';

export const TIERS = [
  { name: 'Bronze', cefr: 'A1', min: 0 },
  { name: 'Silver', cefr: 'A2', min: 100 },
  { name: 'Gold', cefr: 'B1', min: 300 },
  { name: 'Platinum', cefr: 'B2', min: 650 },
  { name: 'Diamond', cefr: 'C1', min: 1100 },
];

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export function tierScore(d) {
  const level = clamp(d.placement?.level ?? 1, 1, 5);
  const accuracy = recentAccuracy(d.recentAnswers) ?? 0.5;
  // Only sentence cards count: vocabulary cards (ids 'w-...') are fun-mode extras and must not inflate the tier.
  const mastered = Object.entries(d.cards ?? {}).filter(([id, c]) => !id.startsWith('w-') && isMastered(c)).length;
  return TIERS[level - 1].min + mastered * (0.6 + 0.6 * accuracy);
}

export function tierInfo(d) {
  const score = tierScore(d);
  let computed = 0;
  TIERS.forEach((t, i) => { if (score >= t.min) computed = i; });
  const index = clamp(Math.max(computed, d.tierHighWater ?? 0), 0, TIERS.length - 1);
  const tier = TIERS[index];
  const next = TIERS[index + 1] ?? null;
  const fraction = next ? clamp((score - tier.min) / (next.min - tier.min), 0, 1) : 1;
  return { index, tier, next, fraction };
}
