export const CHARACTERISTIC_ORDER: Readonly<Record<string, number>> = Object.freeze({
   Standard: 0,
   NoArrows: 1,
   OneSaber: 2,
   Legacy: 3,
   '360Degree': 4,
   '90Degree': 5,
   Lightshow: 6,
   Lawless: 7,
});

export const CHARACTERISTIC_LABELS: Readonly<Record<string, string>> = Object.freeze({
   Standard: 'Standard',
   NoArrows: 'No Arrows',
   OneSaber: 'One Saber',
   Legacy: 'Legacy',
   '360Degree': '360 Degree',
   '90Degree': '90 Degree',
   Lightshow: 'Lightshow',
   Lawless: 'Lawless',
});

export const DIFFICULTY_LABELS: Readonly<Record<string, string>> = Object.freeze({
   Easy: 'Easy',
   Normal: 'Normal',
   Hard: 'Hard',
   Expert: 'Expert',
   ExpertPlus: 'Expert+',
});
