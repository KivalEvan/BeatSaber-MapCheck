// Imported maps can use any spelling, including names inherited by ordinary objects.
function nameTable<T>(entries: Record<string, T>): Readonly<Record<string, T | undefined>> {
   return Object.freeze(Object.assign(Object.create(null), entries));
}

export const CHARACTERISTIC_ORDER = nameTable({
   Standard: 0,
   NoArrows: 1,
   OneSaber: 2,
   Legacy: 3,
   '360Degree': 4,
   '90Degree': 5,
   Lightshow: 6,
   Lawless: 7,
});

export const CHARACTERISTIC_LABELS = nameTable({
   Standard: 'Standard',
   NoArrows: 'No Arrows',
   OneSaber: 'One Saber',
   Legacy: 'Legacy',
   '360Degree': '360 Degree',
   '90Degree': '90 Degree',
   Lightshow: 'Lightshow',
   Lawless: 'Lawless',
});

export const DIFFICULTY_LABELS = nameTable({
   Easy: 'Easy',
   Normal: 'Normal',
   Hard: 'Hard',
   Expert: 'Expert',
   ExpertPlus: 'Expert+',
});

export const CHARACTERISTIC_ICONS = nameTable({
   Standard: 'standard.png',
   NoArrows: 'no-arrows.png',
   OneSaber: 'one-saber.png',
   Legacy: 'legacy.png',
   '360Degree': '360.png',
   '90Degree': '90.png',
   Lightshow: 'lightshow.png',
   Lawless: 'lawless.png',
});
