import { secToMmss } from 'bsmap';
import type { ICheckExecutor, ICheckResult } from '../../types/checks/contracts.ts';
import {
   audioDefinition,
   type IAudioParams,
   coverImageDefinition,
   type ICoverImageParams,
   previewTimeDefinition,
   type IPreviewTimeParams,
} from './checks.definition.ts';
import { textCheckResult } from '../textCheckResult.ts';

export const audioExecutor: ICheckExecutor<IAudioParams> = {
   id: audioDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (signal.aborted) return [];
      if (context.audioDuration && context.audioDuration < 20) {
         return [
            textCheckResult(audioDefinition.id, 'unrankable-length', 'rank', [
               'Unrankable audio length',
               `too short (${secToMmss(context.audioDuration)}s)`,
            ]),
         ];
      }
      if (!context.load.audio.loaded) {
         return [
            {
               id: 'audio.no-audio',
               checkId: audioDefinition.id,
               code: 'no-audio',
               message: [
                  { type: 'text', text: 'No audio' },
                  {
                     type: 'text',
                     text: context.load.audio.requested
                        ? 'could not be loaded or not found'
                        : 'no audio mode is enabled',
                  },
               ],
            },
         ];
      }
      return [];
   },
};

export const coverImageExecutor: ICheckExecutor<ICoverImageParams> = {
   id: coverImageDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (signal.aborted) return [];
      const cover = context.load.cover;
      if (!cover.loaded || cover.source === null) {
         return [
            {
               id: 'coverImage.no-cover',
               checkId: coverImageDefinition.id,
               code: 'no-cover',
               message: [
                  { type: 'text', text: 'No cover image' },
                  {
                     type: 'text',
                     text: cover.requested
                        ? 'could not be loaded or found'
                        : 'no cover image option is enabled',
                  },
               ],
            },
         ];
      }

      const results: ICheckResult[] = [];
      const dimensions = cover.decoded;
      if (!dimensions) return results;
      if (dimensions.width !== dimensions.height) {
         results.push(
            textCheckResult(coverImageDefinition.id, 'not-square', 'error', [
               'Cover image is not square',
               'resize to fit square',
            ]),
         );
      }
      if (signal.aborted) return [];
      if (dimensions.width < 256 || dimensions.height < 256) {
         results.push(
            textCheckResult(coverImageDefinition.id, 'too-small', 'error', [
               'Cover image is too small',
               'require at least 256x256',
            ]),
         );
      }
      return results;
   },
};

export const previewTimeExecutor: ICheckExecutor<IPreviewTimeParams> = {
   id: previewTimeDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (signal.aborted) return [];
      const { previewStartTime, previewDuration } = context.info.audio;
      return previewStartTime === 12 && previewDuration === 10
         ? [
              textCheckResult(previewTimeDefinition.id, 'default-preview', 'info', [
                 'Default preview time',
                 "strongly recommended to set for audience's 1st impression",
              ]),
           ]
         : [];
   },
};
