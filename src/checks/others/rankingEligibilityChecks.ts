import type { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import {
   rankabilityDefinition,
   type IRankabilityParams,
   difficultyLabelDefinition,
   DifficultyLabelRules,
   type IDifficultyLabelParams,
} from './checks.definition.ts';
import { textCheckResult } from '../textCheckResult';

function rankabilityResult(
   code: string,
   text: string,
   severity: 'rank' | 'warning' = 'rank',
): ICheckResult {
   return {
      id: `rankability.${code}`,
      checkId: rankabilityDefinition.id,
      code,
      severity,
      message: [{ type: 'text', text }],
   };
}

export const rankabilityExecutor: ICheckExecutor<IRankabilityParams> = {
   id: rankabilityDefinition.id,
   run(context, params, signal): ICheckResult[] {
      if (signal.aborted) return [];
      if (context.target !== 'difficulty')
         throw new Error('Ranking eligibility requires a difficulty beatmap.');
      const beatmap = context.beatmap;
      const results: ICheckResult[] = [];
      if (!params.allowRequiredMods) {
         const { requirements } = beatmap;
         if (requirements === null) {
            results.push(
               rankabilityResult(
                  'invalid-requirements',
                  'Review the malformed mod requirements.',
                  'warning',
               ),
            );
         } else if (requirements.length) {
            results.push(
               rankabilityResult(
                  'required-mods',
                  `Required mods are not allowed: ${requirements.join(', ')}.`,
               ),
            );
         }
      }

      if (params.characteristic && beatmap.info.characteristic !== params.characteristic)
         results.push(
            rankabilityResult('game-mode', `The required game mode is ${params.characteristic}.`),
         );
      if (
         params.maxFormatVersion > 0 &&
         (context.info.version > params.maxFormatVersion ||
            beatmap.rawVersion > params.maxFormatVersion)
      )
         results.push(
            rankabilityResult(
               'format',
               `Map file format exceeds version ${params.maxFormatVersion}.`,
            ),
         );
      const chains = beatmap.data.difficulty.chains;
      if (!params.allowChains && chains.length)
         results.push({
            ...rankabilityResult('chains', 'Chains are not allowed.'),
            locations: chains.map((chain, index) => ({
               source: 'chain',
               index,
               beat: chain.time,
            })),
         });
      if (params.minAudioDuration > 0 || params.maxAudioDuration > 0) {
         if (context.audioDuration === null) {
            results.push(
               rankabilityResult(
                  'unknown-audio-length',
                  'Load the audio to check its duration limits. Added silence still needs manual review.',
                  'warning',
               ),
            );
         } else if (
            params.minAudioDuration > 0 &&
            (params.minimumInclusive
               ? context.audioDuration < params.minAudioDuration
               : context.audioDuration <= params.minAudioDuration)
         ) {
            results.push(
               rankabilityResult(
                  'audio-too-short',
                  `Audio duration must be ${params.minimumInclusive ? 'at least' : 'more than'} ${params.minAudioDuration}s.`,
               ),
            );
         } else if (
            params.maxAudioDuration > 0 &&
            context.audioDuration > params.maxAudioDuration
         ) {
            results.push(
               rankabilityResult(
                  'audio-too-long',
                  `Audio duration cannot exceed ${params.maxAudioDuration}s.`,
               ),
            );
         }
      }
      return results;
   },
};

export const difficultyLabelExecutor: ICheckExecutor<IDifficultyLabelParams> = {
   id: difficultyLabelDefinition.id,
   run(context, params, signal): ICheckResult[] {
      if (signal.aborted) return [];
      if (context.target !== 'difficulty')
         throw new Error('Difficulty Label Check requires a difficulty beatmap.');
      if (params.rules === DifficultyLabelRules.BeatLeader) return [];
      const value = context.beatmap.info.customData._difficultyLabel;
      return value && value.length > params.maxCharacters
         ? [
              textCheckResult(difficultyLabelDefinition.id, 'too-long', 'rank', [
                 `Difficulty label is too long (${value.length} characters)`,
                 `Maximum: ${params.maxCharacters} characters.`,
              ]),
           ]
         : [];
   },
};
