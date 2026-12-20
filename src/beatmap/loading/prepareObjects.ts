import {
   type ColorArray,
   colorFrom,
   degToRad,
   LINE_COUNT,
   lerp,
   mod,
   type ModRequirements,
   NoteColor,
   NoteDirection,
   radToDeg,
   resolveNoteAngle,
   type TimeProcessor,
   type Vector2,
   type Vector3,
   vectorMagnitude,
   vectorSub,
   type wrapper,
} from 'bsmap';
import { ObjectContainerType, type IChainLink, type IObjectContainer } from '../container.ts';
import { getArcPathSegments } from '../objects.ts';
import { SaberPositionIndex } from '../saberPositionIndex.ts';
import {
   PrecalculateKey,
   precalculated,
   resetPrecalculated,
   finishPrecalculated,
   type PreparedBeatmap,
   type PreparedChain,
   type PreparedArc,
   type PreparedColorNote,
   type PreparedBombNote,
   type PrecalculatedByKind,
   type IPrecalculatedDraft,
   type PreparedEventBoxGroup,
} from '../precalculate.ts';

interface IObjectSettings {
   readonly colorLeft: ColorArray;
   readonly colorRight: ColorArray;
   readonly mod: Partial<Record<ModRequirements, boolean>>;
}

export function getNoteContainer(
   { difficulty }: PreparedBeatmap,
   timeProcessor: TimeProcessor,
): IObjectContainer[] {
   const objects: IObjectContainer[] = [];
   for (const data of difficulty.colorNotes)
      objects.push({ data, type: ObjectContainerType.COLOR });
   for (const data of difficulty.bombNotes) objects.push({ data, type: ObjectContainerType.BOMB });
   for (const data of difficulty.chains) objects.push({ data, type: ObjectContainerType.CHAIN });
   for (const data of difficulty.arcs) objects.push({ data, type: ObjectContainerType.ARC });
   for (const chain of difficulty.chains) {
      for (const data of createChainLinks(chain, timeProcessor))
         objects.push({ data, type: ObjectContainerType.LINK });
   }
   return objects.sort((a, b) => a.data.time - b.data.time);
}

export function precalculateObjects(
   inputs: IObjectSettings,
   beatmap: wrapper.IWrapBeatmap,
   timeProcessor: TimeProcessor,
   version: number,
   prepare: typeof prepareObject,
) {
   const { source, analysis } = prepareDifficulty(
      inputs,
      beatmap.difficulty,
      timeProcessor,
      version,
      prepare,
   );
   const prepared: PreparedBeatmap = Object.assign(beatmap, {
      difficulty: source,
      lightshow: prepareLightshow(beatmap.lightshow, timeProcessor, prepare),
   });
   return { prepared, analysis };
}

type ArcNotesByPosition = SaberPositionIndex<PreparedColorNote[]>;
const MAX_ARC_ENDPOINT_SCAN = 32;

function indexArcNotes(candidates: PreparedColorNote[]): ArcNotesByPosition {
   const index: ArcNotesByPosition = new SaberPositionIndex();
   for (const note of candidates) {
      const [x, y] = precalculated(note)[PrecalculateKey.POSITION];
      const notes = index.get(note.color, x, y);
      if (notes) notes.push(note);
      else index.set(note.color, x, y, [note]);
   }
   return index;
}

function createArcNoteLookup(
   arcs: readonly wrapper.IWrapArc[],
   colorNotes: readonly PreparedColorNote[],
) {
   const notesByTime = new Map<number, PreparedColorNote[]>();
   for (const { time, tailTime } of arcs) {
      if (!notesByTime.has(time)) notesByTime.set(time, []);
      if (!notesByTime.has(tailTime)) notesByTime.set(tailTime, []);
   }
   if (notesByTime.size) {
      for (const note of colorNotes) notesByTime.get(note.time)?.push(note);
   }
   // Small beat buckets can be scanned directly. Only densely stacked beats need a spatial lookup.
   let denseBeats: Map<number, ArcNotesByPosition> | undefined;
   return function attachNotes(
      beat: number,
      color: number,
      position: Vector2,
      attached: PreparedColorNote[],
   ) {
      const candidates = notesByTime.get(beat);
      if (!candidates || Number.isNaN(beat)) return;
      if (candidates.length > MAX_ARC_ENDPOINT_SCAN) {
         denseBeats ??= new Map();
         let byPosition = denseBeats.get(beat);
         if (!byPosition) {
            byPosition = indexArcNotes(candidates);
            denseBeats.set(beat, byPosition);
         }
         const matches = byPosition.get(color, position[0], position[1]);
         if (matches) for (const note of matches) attached.push(note);
         return;
      }
      for (const note of candidates) {
         if (note.color !== color) continue;
         const notePosition = precalculated(note)[PrecalculateKey.POSITION];
         if (notePosition[0] === position[0] && notePosition[1] === position[1])
            attached.push(note);
      }
   };
}

// bsmap swing and parity routines read posX/posY directly. Only copy objects
// whose analysis coordinates differ. Keep the source and its metadata intact.
function analysisPositions<
   T extends PreparedColorNote | PreparedBombNote | PreparedArc | PreparedChain,
>(objects: T[]): T[] {
   let result: T[] | undefined;
   for (let i = 0; i < objects.length; i++) {
      const object = objects[i];
      const geometry = precalculated(object);
      const [posX, posY] = geometry[PrecalculateKey.POSITION];
      const sameHead = posX === object.posX && posY === object.posY;
      if (PrecalculateKey.TAIL_POSITION in geometry && 'tailPosX' in object) {
         const [tailPosX, tailPosY] = geometry[PrecalculateKey.TAIL_POSITION];
         if (sameHead && tailPosX === object.tailPosX && tailPosY === object.tailPosY) continue;
         result ??= objects.slice();
         result[i] = { ...object, posX, posY, tailPosX, tailPosY };
      } else if (!sameHead) {
         result ??= objects.slice();
         result[i] = { ...object, posX, posY };
      }
   }
   return result ?? objects;
}

function prepareDifficulty(
   inputs: IObjectSettings,
   difficulty: wrapper.IWrapBeatmap['difficulty'],
   timeProcessor: TimeProcessor,
   version: number,
   prepare: typeof prepareObject,
) {
   const mod = inputs.mod;
   const colorFor = colorForNote(inputs, version);
   const preparePosition = (object: wrapper.IWrapGridObject) => {
      const data = createTimeDraft(object, timeProcessor);
      applyPosition(data, object, mod, version);
      return data;
   };
   const prepareSaber = (
      object: wrapper.IWrapColorNote | wrapper.IWrapArc | wrapper.IWrapChain,
   ) => {
      const data = preparePosition(object);
      applyAngle(data, object, mod, version);
      data[PrecalculateKey.COLOR] = colorFor(object);
      return data;
   };
   const colorNotes = difficulty.colorNotes.map((note) =>
      prepare(note, 'note', prepareSaber(note)),
   );
   const bombNotes = difficulty.bombNotes.map((note) =>
      prepare(note, 'bomb', preparePosition(note)),
   );
   const obstacles = difficulty.obstacles.map((obstacle) =>
      prepare(obstacle, 'obstacle', preparePosition(obstacle)),
   );
   const extended = mod['Noodle Extensions'] || mod['Mapping Extensions'];
   const analysisNotes = extended ? analysisPositions(colorNotes) : colorNotes;
   const attachNotes = createArcNoteLookup(difficulty.arcs, analysisNotes);
   const arcs = difficulty.arcs.map((source) => {
      const data = prepareSaber(source);
      data[PrecalculateKey.HEAD_NOTES] = [];
      data[PrecalculateKey.TAIL_NOTES] = [];
      data[PrecalculateKey.BEZIER_PATH] = [];
      const arc = prepare(source, 'arc', data);
      if (!(arc.tailTime < arc.time)) {
         const geometry = precalculated(arc);
         attachNotes(
            arc.time,
            arc.color,
            geometry[PrecalculateKey.POSITION],
            geometry[PrecalculateKey.HEAD_NOTES],
         );
         attachNotes(
            arc.tailTime,
            arc.color,
            geometry[PrecalculateKey.TAIL_POSITION],
            geometry[PrecalculateKey.TAIL_NOTES],
         );
      }
      applyBezier(arc);
      return arc;
   });
   const chains = difficulty.chains.map((chain) => {
      const data = prepareSaber(chain);
      data[PrecalculateKey.CHAIN_LINKS] = [];
      return prepare(chain, 'chain', data);
   });
   const prepareEvent = <T extends wrapper.IWrapBaseObject>(event: T) =>
      prepare(event, 'event', createTimeDraft(event, timeProcessor));
   const source: PreparedBeatmap['difficulty'] = Object.assign(difficulty, {
      colorNotes,
      bombNotes,
      obstacles,
      arcs,
      chains,
      bpmEvents: difficulty.bpmEvents.map(prepareEvent),
      njsEvents: difficulty.njsEvents.map(prepareEvent),
      rotationEvents: difficulty.rotationEvents.map(prepareEvent),
   });
   const analysis = extended
      ? {
           ...source,
           colorNotes: analysisNotes,
           bombNotes: analysisPositions(bombNotes),
           arcs: analysisPositions(arcs),
           chains: analysisPositions(chains),
        }
      : source;
   return { source, analysis };
}

function prepareLightshow(
   lightshow: wrapper.IWrapBeatmap['lightshow'],
   timeProcessor: TimeProcessor,
   prepare: typeof prepareObject,
): PreparedBeatmap['lightshow'] {
   const prepareEvent = <T extends wrapper.IWrapBaseObject>(event: T) =>
      prepare(event, 'event', createTimeDraft(event, timeProcessor));
   const prepareGroup = <T extends wrapper.IWrapEventBoxGroup>(
      group: T,
   ): PreparedEventBoxGroup<T> => {
      const boxes = group.boxes.map((box) =>
         Object.assign(box, {
            events: box.events.map((event) => {
               const beat = group.time + event.time;
               return prepare(event, 'event', {
                  [PrecalculateKey.SECOND_TIME]: timeProcessor.toRealTime(beat),
                  [PrecalculateKey.BEAT_TIME]: timeProcessor.adjustTime(beat),
               });
            }),
         }),
      );
      // The generic bsmap group constraint erases each box's specific event subtype.
      // Every original event has just been finalized without changing its subtype.
      return Object.assign(prepareEvent(group), { boxes }) as PreparedEventBoxGroup<T>;
   };
   return Object.assign(lightshow, {
      waypoints: lightshow.waypoints.map(prepareEvent),
      basicEvents: lightshow.basicEvents.map(prepareEvent),
      colorBoostEvents: lightshow.colorBoostEvents.map(prepareEvent),
      lightColorEventBoxGroups: lightshow.lightColorEventBoxGroups.map(prepareGroup),
      lightRotationEventBoxGroups: lightshow.lightRotationEventBoxGroups.map(prepareGroup),
      lightTranslationEventBoxGroups: lightshow.lightTranslationEventBoxGroups.map(prepareGroup),
      fxEventBoxGroups: lightshow.fxEventBoxGroups.map(prepareGroup),
   });
}

export function prepareObject<T extends object, K extends keyof PrecalculatedByKind>(
   object: T,
   kind: K,
   data: IPrecalculatedDraft,
) {
   // Callers supply a fresh draft; attach it without allocating and copying a second one.
   resetPrecalculated(object, data);
   finishPrecalculated(object, kind);
   return object;
}

export function prepareLoadedObject<T extends object, K extends keyof PrecalculatedByKind>(
   object: T,
   kind: K,
   data: IPrecalculatedDraft,
) {
   // Assignment creates the same own enumerable, writable and configurable property.
   if (
      Object.getPrototypeOf(object) === Object.prototype &&
      !('precalculated' in object) &&
      Object.isExtensible(object)
   ) {
      (object as T & { precalculated: IPrecalculatedDraft }).precalculated = data;
      finishPrecalculated(object, kind);
      return object;
   }
   return prepareObject(object, kind, data);
}

function decodeMappingCoordinate(position: number): number {
   if (position >= 1000) return position / 1000 - 1;
   if (position <= -1000) return position / 1000 + 1;
   return position;
}

function gridPosition(
   x: number,
   y: number,
   mapping: boolean | undefined,
   noodlePosition: unknown,
): Vector2 {
   const gridX = mapping ? decodeMappingCoordinate(x) : x;
   const gridY = mapping ? decodeMappingCoordinate(y) : y;
   if (!Array.isArray(noodlePosition)) return [gridX, gridY];
   const [startX, startY] = noodlePosition;
   // Noodle X is centered. Missing axes inherit their own lane or layer.
   if ((startX != null && !Number.isFinite(startX)) || (startY != null && !Number.isFinite(startY)))
      return [gridX, gridY];
   return [startX == null ? gridX : startX + LINE_COUNT / 2, startY ?? gridY];
}

function applyPosition(
   data: IPrecalculatedDraft,
   object: wrapper.IWrapGridObject & Partial<wrapper.IWrapBaseSlider>,
   mod: IObjectSettings['mod'],
   version: number,
) {
   const mapping = mod['Mapping Extensions'];
   const noodle = mod['Noodle Extensions'];
   const positionKey = version === 2 ? '_position' : version === 3 ? 'coordinates' : undefined;
   data[PrecalculateKey.POSITION] = gridPosition(
      object.posX,
      object.posY,
      mapping,
      noodle && positionKey ? object.customData[positionKey] : undefined,
   );
   if (typeof object.tailPosX === 'number' && typeof object.tailPosY === 'number') {
      data[PrecalculateKey.TAIL_POSITION] = gridPosition(
         object.tailPosX,
         object.tailPosY,
         mapping,
         noodle && version === 3 ? object.customData.tailCoordinates : undefined,
      );
   }
}

function cutAngle(direction: number, mapping: boolean | undefined, headOffset?: number): number {
   if (mapping && direction >= 1000 && direction <= 1360) return 1360 - direction;
   // Only the head recognizes the second Mapping Extensions angle range.
   if (mapping && headOffset !== undefined && direction >= 2000 && direction <= 2360)
      return 2360 - direction;
   let angle = resolveNoteAngle(direction);
   if (headOffset !== undefined) angle += -headOffset;
   return direction === NoteDirection.ANY ? angle + 180 : angle;
}

function applyAngle(
   data: IPrecalculatedDraft,
   object: wrapper.IWrapBaseNote & { angleOffset?: number } & Partial<wrapper.IWrapArc>,
   mod: IObjectSettings['mod'],
   version: number,
) {
   const mapping = mod['Mapping Extensions'];
   data[PrecalculateKey.ANGLE] = cutAngle(object.direction, mapping, object.angleOffset || 0);
   data[PrecalculateKey.SNAPPED] = false;
   if (mod['Noodle Extensions'] && version === 2 && object.customData._cutDirection) {
      data[PrecalculateKey.ANGLE] = object.customData._cutDirection;
   }
   if (typeof object.tailDirection === 'number') {
      data[PrecalculateKey.TAIL_ANGLE] = cutAngle(object.tailDirection, mapping);
   }
}

function createTimeDraft(
   object: wrapper.IWrapBaseObject,
   timeProcessor: TimeProcessor,
): IPrecalculatedDraft {
   const startSecondTime = timeProcessor.toRealTime(object.time);
   const data: IPrecalculatedDraft = {
      [PrecalculateKey.SECOND_TIME]: startSecondTime,
      [PrecalculateKey.BEAT_TIME]: timeProcessor.adjustTime(object.time),
   };
   if ('tailTime' in object) {
      data[PrecalculateKey.TAIL_SECOND_TIME] = timeProcessor.toRealTime(object.tailTime as number);
      data[PrecalculateKey.TAIL_BEAT_TIME] = timeProcessor.adjustTime(object.tailTime as number);
   }
   if ('duration' in object) {
      data[PrecalculateKey.DURATION_SECOND_TIME] =
         timeProcessor.toRealTime(object.time + (object.duration as number)) - startSecondTime;
      data[PrecalculateKey.DURATION_BEAT_TIME] = object.duration as number;
   }
   return data;
}

function colorForNote({ colorLeft, colorRight }: IObjectSettings, version: number) {
   const key = version === 2 ? '_color' : version === 3 ? 'color' : undefined;
   return function (object: wrapper.IWrapBaseNote) {
      const color = key ? object.customData[key] : undefined;
      if (color != null) return colorFrom(color);
      return object.color === NoteColor.RED ? colorLeft : colorRight;
   };
}

function cubicCoordinate(start: number, first: number, second: number, end: number, t: number) {
   const initial = lerp(t, start, first);
   const middle = lerp(t, first, second);
   const final = lerp(t, second, end);
   return lerp(t, lerp(t, initial, middle), lerp(t, middle, final));
}

function applyBezier(arc: PreparedArc) {
   const RESOLUTION = 15;
   const result: Vector3[] = Array(RESOLUTION + 1);
   const data = precalculated(arc);
   const startTime = data[PrecalculateKey.SECOND_TIME];
   const segments = getArcPathSegments(arc);
   const segmentSize = Math.ceil(RESOLUTION / segments.length);
   for (const [segmentIndex, [start, first, second, end]] of segments.entries()) {
      for (let i = 0; i < segmentSize; i++) {
         const t = i / segmentSize;
         result[segmentIndex * segmentSize + i] = [
            cubicCoordinate(start[0], first[0], second[0], end[0], t),
            cubicCoordinate(start[1], first[1], second[1], end[1], t),
            cubicCoordinate(start[2], first[2], second[2], end[2], t) + startTime,
         ];
      }
   }
   const end = segments.at(-1)![3];
   result[RESOLUTION] = [end[0], end[1], end[2] + startTime];

   data[PrecalculateKey.BEZIER_PATH] = result;
}

/**
 * Creates fresh prepared links for a prepared chain and replaces its cached link array.
 * Links retain their parent chain, own their metadata, and have empty customData.
 * Times use real seconds and adjusted beats, as defined by the supplied time processor.
 */
export function createChainLinks(chain: PreparedChain, timeProcessor: TimeProcessor): IChainLink[] {
   // The quadratic curve is relative to the head. Squish affects position, not link timing.
   const geometry = precalculated(chain);
   const head = geometry[PrecalculateKey.POSITION];
   const tailOffset = vectorSub(geometry[PrecalculateKey.TAIL_POSITION], head);
   const length = vectorMagnitude(tailOffset);
   const angle = degToRad(geometry[PrecalculateKey.ANGLE] - 90);
   const control: Vector2 = [Math.cos(angle) * length * 0.5, Math.sin(angle) * length * 0.5];

   const result: IChainLink[] = [];
   for (let index = 1; index < chain.sliceCount; index++) {
      const alpha = index / (chain.sliceCount - 1);
      const t = alpha * chain.squish;
      const n = 1 - t;
      const pos: Vector2 = [
         head[0] + 2 * n * t * control[0] + t * t * tailOffset[0],
         head[1] + 2 * n * t * control[1] + t * t * tailOffset[1],
      ];
      const tangent: Vector2 = [
         2 * n * control[0] + 2 * t * (tailOffset[0] - control[0]),
         2 * n * control[1] + 2 * t * (tailOffset[1] - control[1]),
      ];
      const linkTime = lerp(alpha, chain.time, chain.tailTime);
      const link = {
         time: linkTime,
         color: chain.color,
         posX: pos[0],
         posY: pos[1],
         direction: chain.direction,
         laneRotation: chain.laneRotation,
         chain,
         customData: {},
      };
      const data: IPrecalculatedDraft = {
         [PrecalculateKey.SECOND_TIME]: timeProcessor.toRealTime(linkTime),
         [PrecalculateKey.BEAT_TIME]: timeProcessor.adjustTime(linkTime),
         [PrecalculateKey.POSITION]: pos,
         [PrecalculateKey.ANGLE]: mod(radToDeg(Math.atan2(tangent[1], tangent[0])), 360),
      };
      result.push(prepareObject(link, 'link', data));
   }
   geometry[PrecalculateKey.CHAIN_LINKS] = result;
   return result;
}
