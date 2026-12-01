import { secToMmss } from 'bsmap';
import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { audioDefinition, type IAudioParams } from './audio.definition';

export const audioExecutor: ICheckExecutor<IAudioParams> = {
   id: audioDefinition.id,
   run(context, _params, signal): ICheckResult[] {
      if (signal.aborted) return [];
      if (context.audioDuration && context.audioDuration < 20) {
         return [
            {
               id: 'audio.unrankable-length',
               checkId: audioDefinition.id,
               code: 'unrankable-length',
               severity: 'rank',
               message: [
                  { type: 'text', text: 'Unrankable audio length' },
                  { type: 'text', text: `too short (${secToMmss(context.audioDuration)}s)` },
               ],
            },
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
