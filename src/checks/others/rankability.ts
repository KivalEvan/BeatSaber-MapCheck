import type { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { rankabilityDefinition, type IRankabilityParams } from './rankability.definition';

function result(code: string, text: string, severity: 'rank' | 'warning' = 'rank'): ICheckResult {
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
               result('invalid-requirements', 'Review the malformed mod requirements.', 'warning'),
            );
         } else if (requirements.length) {
            results.push(
               result(
                  'required-mods',
                  `Required mods are not allowed: ${requirements.join(', ')}.`,
               ),
            );
         }
      }

      if (params.characteristic && beatmap.info.characteristic !== params.characteristic)
         results.push(result('game-mode', `The required game mode is ${params.characteristic}.`));
      if (
         params.maxFormatVersion > 0 &&
         (context.info.version > params.maxFormatVersion ||
            beatmap.rawVersion > params.maxFormatVersion)
      )
         results.push(
            result('format', `Map file format exceeds version ${params.maxFormatVersion}.`),
         );
      const chains = beatmap.data.difficulty.chains;
      if (!params.allowChains && chains.length)
         results.push({
            ...result('chains', 'Chains are not allowed.'),
            locations: chains.map((chain, index) => ({
               source: 'chain',
               index,
               beat: chain.time,
            })),
         });
      if (params.minAudioDuration > 0 || params.maxAudioDuration > 0) {
         if (context.audioDuration === null) {
            results.push(
               result(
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
               result(
                  'audio-too-short',
                  `Audio duration must be ${params.minimumInclusive ? 'at least' : 'more than'} ${params.minAudioDuration}s.`,
               ),
            );
         } else if (
            params.maxAudioDuration > 0 &&
            context.audioDuration > params.maxAudioDuration
         ) {
            results.push(
               result(
                  'audio-too-long',
                  `Audio duration cannot exceed ${params.maxAudioDuration}s.`,
               ),
            );
         }
      }
      return results;
   },
};
