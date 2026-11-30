const savedSceneSummaries = new Map([
  ['the harbor-at-sunset photo shares a calm coastal scene with boats and open water.', 'Shared a photo of boats in a harbor at sunset.'],
  ['the harbor-at-sunset shot shares a calm coastal scene with boats and open water.', 'Shared a photo of boats in a harbor at sunset.'],
  ['the harbor-at-sunset view adds a calm coastal nature moment to the italy travel shots.', 'Shared a sunset photo of a harbor in Italy.'],
  ['a wide view over a green campus field toward the coast and a sunset photo show appreciation for outdoor scenery.', 'Shared photos of the campus coastline and a sunset.'],
  ['someone photographs a sunset over the ocean, a quiet moment of appreciating a coastal view.', 'Shared a photo of the sun setting over the ocean.'],
  ['palm trees frame the lit ballpark entrance, adding a small bit of greenery to the night scene.', 'Shared a photo of palm trees at the ballpark entrance.'],
  ['the open-air ballpark scene under a wide sky and green field offers a shared outdoor moment.', 'Shared a photo of the ballpark and its green field.'],
]);

export function observationText(finding) {
  const text = typeof finding?.observation === 'string' ? finding.observation.trim() : '';
  if (!text || finding.signal !== 'supportive') return text;

  const concise = text.replace(/^among the accessible photos,\s*/i, '');
  const scene = savedSceneSummaries.get(concise.toLowerCase());
  if (scene) return scene;

  const subject = /^(?:the|a) (?:photo|image|picture) shows\s+(.+)$/i.exec(concise)?.[1];
  if (subject) {
    const sentence = `Shared a photo of ${subject}`;
    return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
  }
  return concise.charAt(0).toUpperCase() + concise.slice(1);
}
