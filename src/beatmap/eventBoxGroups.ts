export const eventBoxSources = [
   ['color', 'lightColorEventBoxGroups'],
   ['rotate', 'lightRotationEventBoxGroups'],
   ['translate', 'lightTranslationEventBoxGroups'],
   ['fx', 'fxEventBoxGroups'],
] as const;

export type EventBoxCollection = (typeof eventBoxSources)[number][1];
