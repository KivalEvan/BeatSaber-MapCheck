import { ICheckExecutor, ICheckResult } from '../../types/checks/contracts';
import { coverImageDefinition, type ICoverImageParams } from './coverImage.definition';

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
         results.push({
            id: 'coverImage.not-square',
            checkId: coverImageDefinition.id,
            code: 'not-square',
            severity: 'error',
            message: [
               { type: 'text', text: 'Cover image is not square' },
               { type: 'text', text: 'resize to fit square' },
            ],
         });
      }
      if (signal.aborted) return [];
      if (dimensions.width < 256 || dimensions.height < 256) {
         results.push({
            id: 'coverImage.too-small',
            checkId: coverImageDefinition.id,
            code: 'too-small',
            severity: 'error',
            message: [
               { type: 'text', text: 'Cover image is too small' },
               { type: 'text', text: 'require at least 256x256' },
            ],
         });
      }
      return results;
   },
};
