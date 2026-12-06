import { defineCheck, defineToggleCheck, type IToggleCheckParams } from '../../types/checks/order';
import { controlList, numberControl, toggleControl } from '../../types/checks/controls';

export const aprilFoolsDefinition = defineCheck({
   id: 'aprilFools',
   category: 'general',
   title: 'April Fools',
   description: 'xdd.',
   defaults: { enabled: true },
   controls: [],
});

export type IAprilFoolsParams = typeof aprilFoolsDefinition.defaults;

export type IAudioParams = IToggleCheckParams;

export const audioDefinition = defineToggleCheck({
   id: 'audio',
   category: 'general',
   title: 'Audio Duration',
   description: 'For ranking purpose, check for audio duration.',
});

export type ICoverImageParams = IToggleCheckParams;

export const coverImageDefinition = defineToggleCheck({
   id: 'coverImage',
   category: 'general',
   title: 'Validate Cover Image',
   description: 'Validate cover image.',
});

export const mapSchemaDefinition = defineToggleCheck({
   id: 'mapSchema',
   category: 'general',
   title: 'Map data schema',
   description: 'Report schema errors found when Validate map data is enabled during loading.',
});

export type IPreviewTimeParams = IToggleCheckParams;

export const previewTimeDefinition = defineToggleCheck({
   id: 'previewTime',
   category: 'general',
   title: 'Preview Time',
   description: 'Warn default editor preview time.',
});

export const progressionDefinition = defineCheck({
   id: 'progression',
   version: 2,
   category: 'general',
   title: 'Difficulty Progression',
   description:
      'Check the numerical ScoreSaber difficulty spread requirements. Musical difficulty and the effective-BPM exception need manual review.',
   defaults: {
      enabled: false,
      songDuration: 0,
      ExpertPlus: true,
      Expert: true,
      Hard: true,
      Normal: true,
      Easy: true,
   } as const,
   controls: [
      toggleControl('enabled', 'Difficulty Progression', {
         description: 'Check the numerical ScoreSaber difficulty spread requirements.',
         container: 'block',
      }),
      controlList(
         toggleControl('ExpertPlus', 'Expert+', {
            description: 'Toggle check progression for Standard Expert+',
         }),
         toggleControl('Expert', 'Expert', {
            description: 'Toggle check progression for Standard Expert',
         }),
         toggleControl('Hard', 'Hard', {
            description: 'Toggle check progression for Standard Hard',
         }),
         toggleControl('Normal', 'Normal', {
            description: 'Toggle check progression for Standard Normal',
         }),
         toggleControl('Easy', 'Easy', {
            description: 'Toggle check progression for Standard Easy',
         }),
      ),
      numberControl('songDuration', 'Song length (s; 0 = audio)', {
         description:
            'Use the official song length, or the span from the first to last significant musical element when no official length is available.',
         min: 0,
         decimals: 2,
      }),
   ],
});

export type IProgressionParams = typeof progressionDefinition.defaults;

export type IZipParams = IToggleCheckParams;

export const zipDefinition = defineToggleCheck({
   id: 'zip',
   category: 'general',
   title: 'Beatmap ZIP',
   description: 'Entrypoint not in root directory.',
});

export default [
   aprilFoolsDefinition,
   audioDefinition,
   coverImageDefinition,
   mapSchemaDefinition,
   previewTimeDefinition,
   progressionDefinition,
   zipDefinition,
];
