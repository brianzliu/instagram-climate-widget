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

export const PHOTO_ATTRIBUTES = {
  coastal: 'Coastal & ocean views',
  sunset: 'Sunset & golden hour',
  greenery: 'Parks, trees & greenery',
  watercraft: 'Boats & watercraft',
  mountains: 'Mountains & lakes',
  wildlife: 'Wildlife & marine life',
  outdoorWalking: 'Walking & outdoor trails',
};

const captionKinds = {
  bus: 'transit', bike: 'cycling', walk: 'walking', plant: 'plantForward',
  reuse: 'reuse', repair: 'repair', thrift: 'secondhand', leftovers: 'foodWaste',
};

const PHOTO_ATTRIBUTE_PATTERNS = [
  ['coastal', /\b(?:coast(?:al|line)?|ocean|sea|beach|shore(?:line)?|harbor|bay)\b/i],
  ['sunset', /\b(?:sunsets?|sunrise|golden hour|dusk)\b/i],
  ['greenery', /\b(?:green field|green lawn|(?:shoreline|beach|ocean) with palm trees|field of (?:red )?flowers|among (?:red )?flowers|trees, a green field|botanical garden|meadow|forest)\b/i],
  ['watercraft', /\b(?:boats?|sailing|kayak(?:ing)?|canoe(?:ing)?)\b/i],
  ['mountains', /\b(?:mountains?|alpine|lakes?)\b/i],
  ['outdoorWalking', /\b(?:people walk|walking along|coastal bluff trail)\b/i],
  ['wildlife', /\b(?:seals?|sea turtles?|turtles?|wildlife|birds?|whales?|dolphins?|marine life)\b/i],
];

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

export function postPhotoAttributes(finding) {
  if (finding?.signal !== 'supportive') return [];
  if (Array.isArray(finding.attributes)) {
    return [...new Set(finding.attributes.filter(id => typeof id === 'string' && Object.hasOwn(PHOTO_ATTRIBUTES, id)))];
  }

  // Older scans only have an observation and evidence from the original model.
  const text = `${finding.observation || ''} ${finding.evidence || ''}`;
  return PHOTO_ATTRIBUTE_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([id]) => id);
}
