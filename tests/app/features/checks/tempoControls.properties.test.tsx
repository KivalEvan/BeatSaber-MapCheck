// @vitest-environment jsdom

import { createSignal } from 'solid-js';
import { render } from 'solid-js/web';
import { expect, it, vi } from 'vitest';
import { CheckControl } from '../../../../src/app/features/checks/CheckControls.tsx';
import { inlineAngleDefinition } from '../../../../src/checks/notes/inlineAngle.definition.ts';
import { slowSliderDefinition } from '../../../../src/checks/notes/slowSlider.definition.ts';
import type { ITimeProcessorDto } from '../../../../src/beatmap/timeProcessor.ts';
import type { ICheckParameterSnapshot, JsonValue } from '../../../../src/types/checks/contracts.ts';

vi.mock('../../../../src/app/context.tsx', () => ({
   useApp: () => ({
      checkParameters: parameters,
      updateCheckParameter: (id: string, key: string, value: JsonValue) => {
         setParameters((previous) => ({ ...previous, [id]: { ...previous[id], [key]: value } }));
      },
      selection,
      session: () => ({
         kind: 'ready',
         map: { metadata: { beatmaps: [{ info: selection, timeProcessor: clock() }] } },
      }),
   }),
}));

const selection = { characteristic: 'Standard', difficulty: 'Expert' };
const [clock, setClock] = createSignal<ITimeProcessorDto>();
const [parameters, setParameters] = createSignal<ICheckParameterSnapshot>({});

function edit(input: HTMLInputElement, value: number) {
   input.value = String(value);
   input.dispatchEvent(new Event('change', { bubbles: true }));
}

it.each([60, 120, 240])(
   'converts tempo thresholds using base %s BPM and the control unit',
   (bpm) => {
      for (const offset of [-0.25, 0, 0.25]) {
         for (const changed of [bpm / 2, bpm * 2]) {
            setClock({
               bpm,
               _bpmChange: [],
               _timeScale: [{ time: 0, bpm: changed, scale: bpm / changed }],
               _offset: offset,
            });
            for (const [definition, key, reciprocal] of [
               [inlineAngleDefinition, 'maxTime', false],
               [slowSliderDefinition, 'minSpeed', true],
            ] as const) {
               setParameters({ [definition.id]: { enabled: true, [key]: 0.25 } });
               const control = definition.controls.find((candidate) => candidate.type === 'tempo')!;
               const host = document.createElement('div');
               const dispose = render(
                  () => <CheckControl definition={definition} control={control} />,
                  host,
               );
               try {
                  const [milliseconds, beats] = host.querySelectorAll('input');
                  expect(milliseconds.valueAsNumber).toBe(250);
                  const initialBeats = (bpm * 0.25) / 60;
                  expect(beats.valueAsNumber).toBe(reciprocal ? 1 / initialBeats : initialBeats);

                  edit(beats, 4);
                  const seconds = ((reciprocal ? 1 / 4 : 4) * 60) / bpm;
                  expect(parameters()[definition.id][key]).toBeCloseTo(seconds, 12);
                  expect(milliseconds.valueAsNumber).toBe(seconds * 1000);

                  edit(milliseconds, 500);
                  const laterBeats = (bpm * 0.5) / 60;
                  expect(parameters()[definition.id][key]).toBe(0.5);
                  expect(beats.valueAsNumber).toBe(reciprocal ? 1 / laterBeats : laterBeats);
               } finally {
                  dispose();
               }
            }
         }
      }
   },
);
