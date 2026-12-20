// @vitest-environment jsdom

import { createInfo, type wrapper } from 'bsmap';
import { serializeInfo as serializeV2Info } from 'bsmap/schema/v2';
import { serializeInfo as serializeV4Info } from 'bsmap/schema/v4';
import { strToU8, zipSync } from 'fflate';
import { render } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';
import { expect, it, vi } from 'vitest';
import { Header } from '../../../src/app/components/Header.tsx';
import { extractInfo } from '../../../src/beatmap/loading';
import { loadArchive } from '../../../src/beatmap/loading/archive';

vi.mock('../../../src/app/context.tsx', () => ({
   useApp: () => ({
      session: () => {
         const current = info();
         return current
            ? { kind: 'ready', map: { metadata: { info: current, source: {} } } }
            : { kind: 'idle' };
      },
      stagedMedia: () => null,
   }),
}));

const [info, setInfo] = createSignal<wrapper.IWrapInfo>();
const infoDefaults = createInfo({ audio: { bpm: 120 } });
const parse = { sorting: false, dataCheck: false, dataError: false };

async function readInfo(legacy: boolean, title: string, author: string, subtitle: unknown) {
   const raw = legacy
      ? {
           ...serializeV2Info(infoDefaults),
           _songName: title,
           _songAuthorName: author,
           _songSubName: subtitle,
           _songSubname: 'Legacy decoy',
        }
      : {
           ...serializeV4Info(infoDefaults),
           _songSubName: 'Legacy decoy',
           song: { title, author, subTitle: subtitle, subtitle: 'Modern decoy' },
        };
   const bytes = zipSync({ 'Info.dat': strToU8(JSON.stringify(raw)) });
   return extractInfo(loadArchive(bytes.slice().buffer as ArrayBuffer), '', parse);
}

it.each([true, false])('renders the exact song subtitle field (legacy: %s)', async (legacy) => {
   const host = document.createElement('div');
   const dispose = render(() => <Header />, host);
   try {
      for (const suffix of ['First', 'Second']) {
         const title = 'Title ' + suffix;
         const author = 'Artist ' + suffix;
         for (const subtitle of ['  Mix ' + suffix + '  ', '   ', undefined]) {
            setInfo(await readInfo(legacy, title, author, subtitle));
            flush();
            const heading = host.querySelector('h2');
            expect(heading?.textContent).toBe(
               subtitle?.trim() ? title + ' ' + subtitle.trim() : title,
            );
            expect(heading?.querySelector('span')?.textContent).toBe(subtitle?.trim() || undefined);
            expect(heading?.nextElementSibling?.textContent).toBe(author);
         }
      }
   } finally {
      dispose();
      setInfo(undefined);
   }
});

it.each([true, false])(
   'keeps title available when a relaxed subtitle is not a string (legacy: %s)',
   async (legacy) => {
      const host = document.createElement('div');
      const dispose = render(() => <Header />, host);
      try {
         for (const subtitle of [23, false, {}, []]) {
            setInfo(await readInfo(legacy, 'Valid title', 'Valid artist', subtitle));
            flush();
            expect(host.querySelector('h2')?.textContent).toBe('Valid title');
            expect(host.querySelector('h2 + p')?.textContent).toBe('Valid artist');
         }
      } finally {
         dispose();
         setInfo(undefined);
      }
   },
);
