import type { ICheckResult } from '../../../types/checks/contracts.ts';

export interface IBookmarkElementDto {
   readonly beat: number;
   readonly label: string;
   readonly text: '';
}

export interface IBookmarkSetDto {
   readonly name: 'Map Check Auto-generated';
   readonly difficulty: string;
   readonly characteristic: string;
   readonly color: string;
   readonly bookmarks: readonly IBookmarkElementDto[];
}

export function createBookmarkSet(
   results: readonly ICheckResult[],
   characteristic: string,
   difficulty: string,
   color: string,
): IBookmarkSetDto {
   return {
      name: 'Map Check Auto-generated',
      difficulty,
      characteristic,
      color,
      bookmarks: results
         .flatMap((result) =>
            (result.locations ?? [])
               .filter((location) => location.bookmark !== false)
               .map((location) => ({
                  beat: location.beat,
                  label: richTextLabel(result) || result.checkId,
                  text: '' as const,
               })),
         )
         .toSorted((left, right) => left.beat - right.beat),
   };
}

export function richTextLabel(result: ICheckResult): string {
   return result.message
      .map((part) => part.text)
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
}

export function randomBookmarkColor(): string {
   const hue = Math.random() * 360;
   const saturation = 0.6 + Math.random() * 0.2;
   const value = 0.75 + Math.random() * 0.125;
   const chroma = value * saturation;
   const segment = hue / 60;
   const secondary = chroma * (1 - Math.abs((segment % 2) - 1));
   const [red, green, blue] =
      segment < 1
         ? [chroma, secondary, 0]
         : segment < 2
           ? [secondary, chroma, 0]
           : segment < 3
             ? [0, chroma, secondary]
             : segment < 4
               ? [0, secondary, chroma]
               : segment < 5
                 ? [secondary, 0, chroma]
                 : [chroma, 0, secondary];
   const offset = value - chroma;
   return [red, green, blue]
      .map((component) =>
         Math.round((component + offset) * 255)
            .toString(16)
            .padStart(2, '0'),
      )
      .join('')
      .toUpperCase();
}

export function downloadBookmarkSet(bookmarks: IBookmarkSetDto): void {
   const blob = new Blob([JSON.stringify(bookmarks, null, 2)], { type: 'application/json' });
   const url = URL.createObjectURL(blob);
   const anchor = document.createElement('a');
   anchor.href = url;
   anchor.download = `MC.${bookmarks.characteristic}.${bookmarks.difficulty}.bookmarks.dat`;
   document.body.append(anchor);
   anchor.click();
   anchor.remove();
   URL.revokeObjectURL(url);
}
