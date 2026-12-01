import {
   degToRad,
   EnvironmentName,
   EventKind,
   lowestDifferenceMod,
   nearEqual,
   NoteDirection,
   resolveNoteAngle,
   SliderMidAnchorMode,
   Vector2,
   Vector3,
   vectorAdd,
   vectorMul,
   vectorSub,
   type wrapper,
} from 'bsmap';
import { BasicTrackDefinitions } from 'bsmap/environment';
import {
   PrecalculateKey,
   precalculated,
   type PositionedObject,
   type DirectedObject,
   type PreparedArc,
} from './precalculate';
import { vectorRotate } from '../utils/vector';

/** Returns Euclidean distance in prepared grid units; accepts synthetic position-only geometry. */
export function noteDistance(note: PositionedObject, target: PositionedObject): number {
   const [pX, pY] = precalculated(note)[PrecalculateKey.POSITION];
   const [qX, qY] = precalculated(target)[PrecalculateKey.POSITION];
   return Math.sqrt(Math.pow(qX - pX, 2) + Math.pow(qY - pY, 2));
}

/** Tests prepared direction toward a position, with an angular tolerance in degrees. */
export function isNotePointing(
   note: DirectedObject,
   target: PositionedObject,
   angleTolerance: number,
): boolean {
   const [pX, pY] = precalculated(note)[PrecalculateKey.POSITION];
   const [qX, qY] = precalculated(target)[PrecalculateKey.POSITION];
   const pA = precalculated(note)[PrecalculateKey.ANGLE];
   const pqA = (Math.atan2(qY - pY, qX - pX) * 180) / Math.PI + 90;
   return lowestDifferenceMod(pA, pqA, 360) <= angleTolerance;
}

/** Tests whether either prepared direction points toward the other, within degrees of tolerance. */
export function isNoteSwingable(
   noteA: DirectedObject,
   noteB: DirectedObject,
   angleTolerance: number,
): boolean {
   return (
      isNotePointing(noteA, noteB, angleTolerance) || isNotePointing(noteB, noteA, angleTolerance)
   );
}

export function isNotePointingRaw(
   note: Pick<wrapper.IWrapColorNote, 'posX' | 'posY' | 'direction'> & {
      angleOffset?: number;
   },
   target: Pick<wrapper.IWrapColorNote, 'posX' | 'posY'> & {
      angleOffset?: number;
   },
   angleTolerance: number,
): boolean {
   const [pX, pY] = [note.posX, note.posY];
   const [qX, qY] = [target.posX, target.posY];
   const pA = resolveNoteAngle(note.direction);
   const pqA = (Math.atan2(qY - pY, qX - pX) * 180) / Math.PI + 90;
   return lowestDifferenceMod(pA, pqA, 360) <= angleTolerance;
}

export function isNoteSwingableRaw(
   noteA: Pick<wrapper.IWrapColorNote, 'posX' | 'posY' | 'direction' | 'customData'> & {
      angleOffset?: number;
   },
   noteB: Pick<wrapper.IWrapColorNote, 'posX' | 'posY' | 'direction' | 'customData'> & {
      angleOffset?: number;
   },
   angleTolerance: number,
): boolean {
   return (
      isNotePointingRaw(noteA, noteB, angleTolerance) ||
      isNotePointingRaw(noteB, noteA, angleTolerance)
   );
}

type ArcPathSegment = readonly [Vector3, Vector3, Vector3, Vector3];

/** Returns cubic segments in prepared grid coordinates and relative seconds. */
export function getArcPathSegments(arc: PreparedArc): ArcPathSegment[] {
   const controlPointDistancePerSqrtNotesDistance = 3.5;
   const midAnchorOffset = 3.5;
   const midControlPointZModifier = 0.15;
   const midControlPointYModifier = 0.25;
   const midControlPointXModifier = 0.25;
   const noteSize = 0.5;

   const data = precalculated(arc);
   const size = 0.45 * noteSize * 0.5;
   const zTime = data[PrecalculateKey.TAIL_SECOND_TIME] - data[PrecalculateKey.SECOND_TIME];
   const f = degToRad(data[PrecalculateKey.ANGLE]);
   const f2 = degToRad(data[PrecalculateKey.TAIL_ANGLE]);
   const headDirection: Vector2 = [Math.sin(f), 0 - Math.cos(f)];
   const tailDirection: Vector2 = [Math.sin(f2), 0 - Math.cos(f2)];
   let initialAnchor: Vector2 = vectorMul(headDirection, size);
   let endAnchor: Vector2 = vectorMul(vectorMul(tailDirection, size), -1);
   if (!data[PrecalculateKey.HEAD_NOTES].length) {
      initialAnchor = vectorMul(initialAnchor, 0.1);
   }
   if (!data[PrecalculateKey.TAIL_NOTES].length) {
      endAnchor = vectorMul(endAnchor, 0.1);
   }

   const initialPoint: Vector3 = [
      data[PrecalculateKey.POSITION][0] + initialAnchor[0],
      data[PrecalculateKey.POSITION][1] + initialAnchor[1],
      size,
   ];
   const endPoint: Vector3 = [
      data[PrecalculateKey.TAIL_POSITION][0] + endAnchor[0],
      data[PrecalculateKey.TAIL_POSITION][1] + endAnchor[1],
      zTime + size,
   ];

   const initialDirection: Vector3 = vectorMul(
      cutDirectionToControlPointPosition(arc.direction, data[PrecalculateKey.ANGLE]),
      controlPointDistancePerSqrtNotesDistance * arc.lengthMultiplier,
   );
   const endDirection: Vector3 = vectorMul(
      vectorMul(
         cutDirectionToControlPointPosition(arc.tailDirection, data[PrecalculateKey.TAIL_ANGLE]),
         controlPointDistancePerSqrtNotesDistance * arc.tailLengthMultiplier,
      ),
      -1,
   );
   const initialVector: Vector3 = vectorAdd(initialPoint, initialDirection);
   const endVector: Vector3 = vectorAdd(endPoint, endDirection);
   const allowMidAnchor =
      (arc.midAnchor == SliderMidAnchorMode.CLOCKWISE ||
         arc.midAnchor == SliderMidAnchorMode.COUNTER_CLOCKWISE) &&
      data[PrecalculateKey.POSITION][0] === data[PrecalculateKey.TAIL_POSITION][0] &&
      nearEqual(
         lowestDifferenceMod(data[PrecalculateKey.ANGLE], data[PrecalculateKey.TAIL_ANGLE], 180),
         0,
      );
   if (!allowMidAnchor) return [[initialPoint, initialVector, endVector, endPoint]];

   const rotation = arc.midAnchor == SliderMidAnchorMode.CLOCKWISE ? -Math.PI / 2 : Math.PI / 2;
   const midAnchor: Vector3 = [...vectorRotate(headDirection, rotation), 0];
   const midPoint = vectorAdd(
      vectorMul(vectorAdd(initialPoint, endPoint), 0.5),
      vectorMul(midAnchor, midAnchorOffset),
   );
   const midPoint1: Vector3 = vectorSub(initialVector, midPoint);
   const midPoint2: Vector3 = vectorSub(endVector, midPoint);
   const zOffset = (Math.abs(midPoint1[2]) + Math.abs(midPoint2[2])) * midControlPointZModifier;
   const yOffset = (Math.abs(midPoint1[1]) + Math.abs(midPoint2[1])) * midControlPointYModifier;
   const xOffset = (Math.abs(midPoint1[0]) + Math.abs(midPoint2[0])) * midControlPointXModifier;
   let yStart = yOffset;
   let yEnd = 0 - yOffset;
   if (initialVector[1] < endVector[1]) {
      yStart = 0 - yStart;
      yEnd = 0 - yEnd;
   }
   if (nearEqual(initialVector[1], endVector[1])) {
      yStart = 0;
      yEnd = 0;
   }
   let xStart = xOffset;
   let xEnd = 0 - xOffset;
   if (initialVector[0] < endVector[0]) {
      xStart = 0 - xStart;
      xEnd = 0 - xEnd;
   }
   if (nearEqual(initialVector[0], endVector[0])) {
      xStart = 0;
      xEnd = 0;
   }
   const midVector1: Vector3 = vectorAdd(midPoint, [xStart, yStart, 0 - zOffset]);
   const midVector2: Vector3 = vectorAdd(midPoint, [xEnd, yEnd, zOffset]);

   return [
      [initialPoint, initialVector, midVector1, midPoint],
      [midPoint, midVector2, endVector, endPoint],
   ];
}

export function cutDirectionToControlPointPosition(cutDirection: number, angle: number): Vector3 {
   if (cutDirection === NoteDirection.ANY) {
      return [0, 0, 0];
   }
   return [Math.sin(degToRad(angle)), 0 - Math.cos(degToRad(angle)), -0.00001];
}

export function isLightEvent(type: number, environment: EnvironmentName): boolean {
   const e = BasicTrackDefinitions[environment]?.[type];
   return e ? e.type === EventKind.Light : true;
}
