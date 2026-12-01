import { ObjectContainerType } from '../../beatmap/container';
import type { PreparedColorNote } from '../../beatmap/precalculate';
import { isNotePointing, noteDistance } from '../../beatmap/objects';
import { NoteDirection } from 'bsmap';
import { createTimedNoteExecutor } from './transitionalNoteResults';
import { hitboxPathDefinition } from './hitboxPath.definition';
import { nearbyNoteMatches, type HitboxObject } from './nearbyNoteMatches';

function matchesHitboxPath(current: PreparedColorNote, target: HitboxObject): boolean {
   const { type, data: other } = target;
   if (type === ObjectContainerType.COLOR && current.color === other.color) return false;
   return (
      noteDistance(current, other) <= 2 &&
      (!isNotePointing(current, other, 150) ||
         (type === ObjectContainerType.COLOR &&
            other.direction !== NoteDirection.ANY &&
            !isNotePointing(other, current, 150)))
   );
}

export const hitboxPathExecutor = createTimedNoteExecutor(
   hitboxPathDefinition,
   'error',
   'hitbox-path',
   'Hitbox path',
   (args, signal) => nearbyNoteMatches(args.beatmap.noteContainer, signal, matchesHitboxPath),
);
