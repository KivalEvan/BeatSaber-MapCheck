import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { coverImageDefinition, type ICoverImageParams } from './coverImage.definition';
import { textCheckResult } from '../textCheckResult';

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
