import { classifyCaption } from './domain.js';

export const POST_ACTIVITIES = {
  transit: 'Public transit',
  cycling: 'Cycling',
  walking: 'Walking and hiking',
  plantForward: 'Plant-forward meals',
  reuse: 'Reusing items',
  repair: 'Repairing items',
  secondhand: 'Shopping secondhand',
  foodWaste: 'Cutting food waste',
  gardening: 'Gardening',
  cleanup: 'Cleaning up shared spaces',
};

const captionKinds = {
  bus: 'transit', bike: 'cycling', walk: 'walking', plant: 'plantForward',
  reuse: 'reuse', repair: 'repair', thrift: 'secondhand', leftovers: 'foodWaste',
};

export function postActivity(finding) {
  if (finding?.signal !== 'supportive') return null;
  if (finding.activity === 'none') return null;
  if (typeof finding.activity === 'string' && Object.hasOwn(POST_ACTIVITIES, finding.activity)) return finding.activity;

  const text = finding.observation?.trim();
  if (!text || /\b(?:no|not|never|could|would|might|want to|plan to)\b/i.test(text) || text.includes('?')) return null;
  if (/^(?:took|rode|caught) the campus bus\b/i.test(text)) return 'transit';
  if (/^(?:took (?:a |the )?hike|hiked|went hiking|went for a walk)\b/i.test(text)) return 'walking';
  if (/^(?:planted|grew|tended|watered)\b.*\b(?:plants?|seeds?|trees?|herbs?|garden|vegetables|flowers)\b/i.test(text)) return 'gardening';
  if (/^(?:picked up (?:litter|trash)|joined a (?:beach |park )?cleanup)\b/i.test(text)) return 'cleanup';
  const match = classifyCaption(text).find(item => item.confidence === 'Caption match');
  return captionKinds[match?.kind] ?? null;
}
