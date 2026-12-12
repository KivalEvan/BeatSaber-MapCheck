import { round } from 'bsmap/utils/math';
import type {
   ILoadedMapMetadata,
   ILoadSessionError,
   LoadSession,
   MapSource,
} from '../../core/load/contracts.ts';
import { BEATMAP_SCHEMA_ERROR } from '../../beatmap/loading/schemaError.ts';
import { createMemo, createSignal, Show } from 'solid-js';
import { isBeatSaverHash } from '../../core/load/beatsaver.ts';
import buttonsStyles from './Buttons.module.scss';
import headerStyles from './Header.module.scss';
import { useApp } from '../context.tsx';
import { Icon } from './Icon.tsx';

function TrackFact(props: { readonly value: string | number | undefined; readonly label: string }) {
   return (
      <span>
         <strong>{props.value}</strong> {props.label}
      </span>
   );
}

function secToMmssms(seconds: number) {
   const minutes = Math.floor(seconds / 60);
   const remaining = seconds - minutes * 60;
   return `${minutes}:${remaining.toFixed(3).padStart(6, '0')}`;
}

function imagePath(name: string) {
   return `${import.meta.env.BASE_URL}img/${name}`;
}

function parseMapInput(text: string): MapSource | undefined {
   const input = text.trim();
   if (!input) return;
   const id = input.match(/^(?:!bsr\s+)?([0-9a-f]{1,6})$/i)?.[1];
   if (id) return { kind: 'id', id };
   if (isBeatSaverHash(input)) return { kind: 'hash', hash: input };
   return { kind: 'url', url: input };
}

function loadErrorMessage(error: ILoadSessionError['error'], fileSource: boolean): string {
   const { message } = error;
   const sentence = /[.!?]$/.test(message) ? message : `${message}.`;
   if (error.code === BEATMAP_SCHEMA_ERROR) return sentence;
   if (/^invalid url$/i.test(message))
      return 'Invalid URL. Enter a BeatSaver URL, map ID, hash, or !bsr command.';
   if (/unsupported file format/i.test(message))
      return 'Unsupported file format. Choose a ZIP or BSL file.';
   const retry = fileSource
      ? 'Choose another ZIP or BSL file.'
      : 'Check the map source and try again.';
   return `${sentence} ${retry}`;
}

function describeLoadError(session: LoadSession) {
   if (session.kind !== 'error') return null;
   const fileSource = session.sourceKind === 'file' || session.sourceKind === 'arrayBuffer';
   return {
      id: fileSource ? 'input__file-error' : 'input__map-error',
      target: fileSource ? 'file' : 'map',
      message: loadErrorMessage(session.error, fileSource),
      schemaError: session.error.code === BEATMAP_SCHEMA_ERROR,
   } as const;
}

function loadWithFocusRecovery(app: ReturnType<typeof useApp>, source: MapSource) {
   const focusId = document.activeElement?.id;
   const recoverFocus =
      focusId === 'input__file' ||
      focusId === 'input__intro-map' ||
      focusId === 'input__search-button';
   const pending = app.load(source);
   const loadingSession = app.session();
   if (!recoverFocus || loadingSession.kind !== 'loading') return;
   const id = loadingSession.id;
   void pending.then(() => {
      const current = app.session();
      // Staged media can temporarily hide the source controls during loading.
      if (current.kind === 'error' && current.id === id && document.activeElement === document.body)
         document.getElementById(focusId)?.focus();
   });
}

function MapSourceForm(props: {
   readonly hidden: boolean;
   readonly headingRef: (element: HTMLParagraphElement) => void;
}) {
   const app = useApp();
   const [mapInput, setMapInput] = createSignal('');
   const loading = () => app.session().kind === 'loading';
   const loadError = createMemo(() => describeLoadError(app.session()));
   const errorId = (target: 'file' | 'map') => {
      const error = loadError();
      return error?.target === target ? error.id : undefined;
   };
   const submit = () => {
      if (loading()) return;
      const source = parseMapInput(mapInput());
      if (source) loadWithFocusRecovery(app, source);
   };
   const loadFile = (file: File | null | undefined) => {
      if (file && !loading()) loadWithFocusRecovery(app, { kind: 'file', file });
   };

   return (
      <div
         class={`${headerStyles.header__intro} ${props.hidden ? headerStyles['header__intro--hidden'] : ''}`}
         aria-hidden={props.hidden ? 'true' : undefined}
      >
         <div class={headerStyles.intro__container}>
            <form
               class={headerStyles.intro__form}
               aria-label="Load beatmap by URL, BeatSaver ID, hash, or BSR command"
               onSubmit={(event) => {
                  event.preventDefault();
                  submit();
               }}
            >
               <p
                  class={headerStyles['track__empty-title']}
                  id="map-load-heading"
                  ref={props.headingRef}
                  tabIndex={-1}
               >
                  Beat Saber Map Check
               </p>
               <div class={headerStyles.intro__fields}>
                  <label for="input__intro-map">
                     Map URL, ID, hash, or !bsr
                     <input
                        id="input__intro-map"
                        type="text"
                        placeholder="https://beatsaver.com/maps/53137 or !bsr 53137"
                        value={mapInput()}
                        aria-invalid={errorId('map') ? 'true' : undefined}
                        aria-describedby={errorId('map')}
                        readOnly={loading()}
                        onInput={(event) => {
                           if (app.session().kind === 'error') app.reset();
                           setMapInput(event.currentTarget.value);
                        }}
                     />
                  </label>
                  <button
                     class={`${buttonsStyles['action-button']} ${buttonsStyles['action-button--primary']}`}
                     id="input__search-button"
                     type="submit"
                     aria-disabled={loading() || undefined}
                  >
                     Fetch map
                  </button>
               </div>
            </form>
            <div class={headerStyles.intro__drop}>
               <input
                  class={`visually-hidden ${headerStyles.input__file}`}
                  id="input__file"
                  type="file"
                  accept=".zip,.bsl"
                  aria-invalid={errorId('file') ? 'true' : undefined}
                  aria-describedby={errorId('file')}
                  aria-disabled={loading() || undefined}
                  onClick={(event) => {
                     if (loading()) event.preventDefault();
                  }}
                  onChange={(event) => {
                     loadFile(event.currentTarget.files?.[0]);
                     event.currentTarget.value = '';
                  }}
               />
               <label
                  class={headerStyles['input__file-zone']}
                  for="input__file"
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                     event.preventDefault();
                     loadFile(event.dataTransfer?.files[0]);
                  }}
               >
                  <span class={headerStyles['input__file-zone-span']}>
                     <Icon name="upload" />
                     <strong>Choose ZIP or BSL</strong>
                     <small>or drop a beatmap file here</small>
                  </span>
               </label>
            </div>
         </div>
         <div class={headerStyles.input__feedback}>
            <Show when={loadError()}>
               {(error) => (
                  <div
                     class={`${headerStyles.input__error} ${error().schemaError ? headerStyles['input__error--retry'] : ''}`}
                     id={error().id}
                     role="alert"
                     tabIndex={error().schemaError ? undefined : 0}
                  >
                     <Show when={error().schemaError} fallback={error().message}>
                        <div class={headerStyles['input__error-details']} tabIndex={0}>
                           {error().message}
                        </div>
                        <p class={headerStyles.input__retry}>
                           To retry, turn off Validate map data in Settings and load this map again.
                           Some checks may be incomplete.
                        </p>
                     </Show>
                  </div>
               )}
            </Show>
         </div>
      </div>
   );
}

function TrackDetails(props: {
   readonly metadata: ILoadedMapMetadata | null;
   readonly audioUrl: string | undefined;
   readonly ready: boolean;
   readonly onReset: () => void;
}) {
   const songSubtitle = () => {
      const subtitle = props.metadata?.info.song.subTitle;
      return typeof subtitle === 'string' ? subtitle.trim() : '';
   };
   const bpmLabel = () => {
      const bpm = props.metadata?.bpm;
      return bpm ? round(bpm.base, 2) : undefined;
   };
   const durationLabel = () => {
      const duration = props.metadata?.duration;
      return duration == null ? '-' : secToMmssms(duration);
   };
   const difficultyCount = () => props.metadata?.info.difficulties.length ?? 0;
   const characteristicCount = () =>
      new Set(props.metadata?.info.difficulties.map((difficulty) => difficulty.characteristic))
         .size;
   return (
      <div class={headerStyles.header__content}>
         <div class={headerStyles.track}>
            <div class={headerStyles.track__heading}>
               <h2>
                  {props.metadata?.info.song.title}
                  <Show when={songSubtitle()}>
                     {(subtitle) => (
                        <>
                           {' '}
                           <span class={headerStyles.track__subtitle}>{subtitle()}</span>
                        </>
                     )}
                  </Show>
               </h2>
               <p>{props.metadata?.info.song.author}</p>
            </div>
            <Show when={props.metadata}>
               <div class={headerStyles.track__meta} aria-label="Map metadata">
                  <TrackFact value={bpmLabel()} label="BPM" />
                  <TrackFact value={durationLabel()} label="length" />
                  <TrackFact value={difficultyCount()} label="difficulties" />
                  <TrackFact value={characteristicCount()} label="characteristics" />
               </div>
            </Show>
            <Show when={props.ready}>
               <div class={headerStyles['track__playback-actions']}>
                  <Show when={props.metadata?.source.mapLink}>
                     {(mapLink) => (
                        <a
                           class={headerStyles['icon-button']}
                           id="map-link"
                           href={mapLink()}
                           target="_blank"
                           rel="noreferrer"
                           aria-label={`Open ${props.metadata?.source.mapId ?? 'map'} download page`}
                           title="Open map page"
                        >
                           <Icon name="open-in-new" />
                        </a>
                     )}
                  </Show>
                  <button
                     class={`${headerStyles['reset-map']} ${buttonsStyles['action-button']}`}
                     id="input__reset-button"
                     type="button"
                     aria-label="Reset map"
                     title="Reset map"
                     onClick={props.onReset}
                  >
                     <Icon name="restart" />
                  </button>
               </div>
            </Show>
            <audio
               class={`${headerStyles.audio} ${headerStyles.header__audio}`}
               controls
               preload="auto"
               src={props.audioUrl ?? ''}
            >
               <p>
                  Your browser does not support HTML 5 audio. Audio player will not display here.
               </p>
            </audio>
         </div>
      </div>
   );
}

export function Header() {
   const app = useApp();
   let loadHeading: HTMLParagraphElement | undefined;
   const metadata = createMemo(() => {
      const session = app.session();
      if (session.kind === 'ready') return session.map.metadata;
      return session.kind === 'loading' ? (session.metadata ?? null) : null;
   });
   const media = createMemo(() => {
      const session = app.session();
      if (session.kind === 'ready') return session.map.media;
      const staged = app.stagedMedia();
      return session.kind === 'loading' && staged?.loadId === session.id ? staged : null;
   });
   const reset = () => {
      app.reset();
      queueMicrotask(() => loadHeading?.focus());
   };
   const showMetadata = () => metadata() !== null || media() !== null;
   return (
      <header
         class={`${headerStyles['map-header']} ${showMetadata() ? '' : headerStyles['map-header--empty']}`}
      >
         <h1 class="visually-hidden">Beat Saber Map Check</h1>
         <Show when={showMetadata()}>
            <div class={headerStyles['map-header__mobile-cover']} aria-hidden="true">
               <img src={media()?.coverUrl ?? imagePath('unknown.jpg')} alt="" />
            </div>
            <div class={headerStyles.cover}>
               <img
                  src={media()?.coverUrl ?? imagePath('unknown.jpg')}
                  alt={
                     metadata()
                        ? `Cover art for ${metadata()!.info.song.title}`
                        : 'Unknown cover art'
                  }
               />
            </div>
         </Show>
         <MapSourceForm hidden={showMetadata()} headingRef={(element) => (loadHeading = element)} />
         <Show when={showMetadata()}>
            <TrackDetails
               metadata={metadata()}
               audioUrl={media()?.audioUrl}
               ready={app.session().kind === 'ready'}
               onReset={reset}
            />
         </Show>
      </header>
   );
}
