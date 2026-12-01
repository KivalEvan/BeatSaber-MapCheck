import type { MapSource } from '../../core/load/contracts.ts';
import { BEATMAP_SCHEMA_ERROR } from '../../beatmap/loading/schemaError.ts';
import { createMemo, createSignal, Show } from 'solid-js';
import audioStyles from './Audio.module.scss';
import buttonsStyles from './Buttons.module.scss';
import headerStyles from './Header.module.scss';
import { useApp } from '../context.tsx';
import { Icon } from './Icon.tsx';

function Cover(props: { readonly class: string; readonly src: string; readonly alt: string }) {
   return (
      <div class={`${headerStyles.cover} ${props.class}`}>
         <img class={headerStyles.cover__image} src={props.src} alt={props.alt} />
      </div>
   );
}

const round = (value: number, decimals: number) => {
   const factor = 10 ** decimals;
   return Math.round(value * factor) / factor;
};
const secToMmssms = (seconds: number) => {
   const minutes = Math.floor(seconds / 60);
   const remaining = seconds - minutes * 60;
   return `${minutes}:${remaining.toFixed(3).padStart(6, '0')}`;
};

const imagePath = (name: string) => `${import.meta.env.BASE_URL}img/${name}`;

export function Header() {
   const app = useApp();
   const [mapInput, setMapInput] = createSignal('');
   const loading = () => app.session().kind === 'loading';
   let loadHeading: HTMLParagraphElement | undefined;
   const metadata = createMemo(() => {
      const session = app.session();
      return session.kind === 'ready'
         ? session.map.metadata
         : session.kind === 'loading'
           ? (session.metadata ?? null)
           : null;
   });
   const media = createMemo(() => {
      const session = app.session();
      if (session.kind === 'ready') return session.map.media;
      const staged = app.stagedMedia();
      return session.kind === 'loading' && staged?.loadId === session.id ? staged : null;
   });
   const loadError = createMemo(() => {
      const session = app.session();
      if (session.kind !== 'error') return null;
      const fileSource = session.sourceKind === 'file' || session.sourceKind === 'arrayBuffer';
      const rawMessage = session.error.message;
      const errorSentence = /[.!?]$/.test(rawMessage) ? rawMessage : `${rawMessage}.`;
      const schemaError = session.error.code === BEATMAP_SCHEMA_ERROR;
      const message = schemaError
         ? errorSentence
         : /^invalid url$/i.test(rawMessage)
           ? 'Invalid URL. Enter a BeatSaver URL, map ID, hash, or !bsr command.'
           : /unsupported file format/i.test(rawMessage)
             ? 'Unsupported file format. Choose a ZIP or BSL file.'
             : `${errorSentence} ${
                  fileSource
                     ? 'Choose another ZIP or BSL file.'
                     : 'Check the map source and try again.'
               }`;
      return {
         id: fileSource ? 'input__file-error' : 'input__map-error',
         target: fileSource ? ('file' as const) : ('map' as const),
         message,
         schemaError,
      };
   });
   const load = (source: MapSource) => {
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
         if (
            current.kind === 'error' &&
            current.id === id &&
            document.activeElement === document.body
         )
            document.getElementById(focusId)?.focus();
      });
   };
   const fetch = () => {
      if (loading()) return;
      const input = mapInput().trim();
      if (!input) return;
      const beatSaverId = input.match(/^(?:!bsr\s+)?([0-9a-f]{1,6})$/i)?.[1];
      if (beatSaverId) return load({ kind: 'id', id: beatSaverId });
      if (/^[0-9a-f]{40}$/i.test(input)) return load({ kind: 'hash', hash: input });
      return load({ kind: 'url', url: input });
   };
   const loadFile = (file: File | null | undefined) => {
      if (file && !loading()) load({ kind: 'file', file });
   };
   const reset = () => {
      app.reset();
      queueMicrotask(() => loadHeading?.focus());
   };
   const showMetadata = () => metadata() !== null || media() !== null;
   const songSubtitle = () => {
      const subtitle = metadata()?.info.song.subTitle;
      return typeof subtitle === 'string' ? subtitle.trim() : '';
   };
   const bpm = () => metadata()?.bpm;
   const difficultyCount = () => metadata()?.info.difficulties.length ?? 0;
   const characteristicCount = () =>
      new Set(metadata()?.info.difficulties.map((difficulty) => difficulty.characteristic)).size;
   return (
      <header
         class={`${headerStyles['map-header']} ${showMetadata() ? '' : headerStyles['map-header--empty']}`}
      >
         <h1 class="visually-hidden">Beat Saber Map Check</h1>
         <Show when={showMetadata()}>
            <div class={headerStyles['map-header__mobile-cover']} aria-hidden="true">
               <img src={media()?.coverUrl ?? imagePath('unknown.jpg')} alt="" />
            </div>
            <Cover
               class={headerStyles['cover--desktop']}
               src={media()?.coverUrl ?? imagePath('unknown.jpg')}
               alt={
                  metadata() ? `Cover art for ${metadata()!.info.song.title}` : 'Unknown cover art'
               }
            />
         </Show>
         <div class={headerStyles.header__content}>
            <Show
               when={showMetadata()}
               fallback={
                  <div class={headerStyles.intro}>
                     <div class={headerStyles.intro__container}>
                        <form
                           class={headerStyles.intro__form}
                           aria-label="Load beatmap by URL, BeatSaver ID, hash, or BSR command"
                           onSubmit={(event) => {
                              event.preventDefault();
                              fetch();
                           }}
                        >
                           <div class={headerStyles.intro__heading}>
                              <p
                                 class={headerStyles['track__empty-title']}
                                 id="map-load-heading"
                                 ref={loadHeading}
                                 tabIndex={-1}
                              >
                                 Beat Saber Map Check
                              </p>
                           </div>
                           <div class={headerStyles.intro__fields}>
                              <label for="input__intro-map">
                                 Map URL, ID, hash, or !bsr
                                 <input
                                    id="input__intro-map"
                                    type="text"
                                    placeholder="https://beatsaver.com/maps/53137 or !bsr 53137"
                                    value={mapInput()}
                                    aria-invalid={
                                       loadError()?.target === 'map' ? 'true' : undefined
                                    }
                                    aria-describedby={
                                       loadError()?.target === 'map' ? loadError()!.id : undefined
                                    }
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
                              class={headerStyles.input__file}
                              id="input__file"
                              type="file"
                              accept=".zip,.bsl"
                              aria-invalid={loadError()?.target === 'file' ? 'true' : undefined}
                              aria-describedby={
                                 loadError()?.target === 'file' ? loadError()!.id : undefined
                              }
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
                  </div>
               }
            >
               <div class={headerStyles.track}>
                  <div class={headerStyles.track__heading}>
                     <div>
                        <h2>
                           {metadata()?.info.song.title}
                           <Show when={songSubtitle()}>
                              {(subtitle) => (
                                 <>
                                    {' '}
                                    <span class={headerStyles.track__subtitle}>{subtitle()}</span>
                                 </>
                              )}
                           </Show>
                        </h2>
                        <p>{metadata()?.info.song.author}</p>
                     </div>
                  </div>
                  <Show when={metadata()}>
                     <div class={headerStyles.track__meta} aria-label="Map metadata">
                        <span>
                           <strong>
                              <Show when={bpm()}>{(value) => round(value().base, 2)}</Show>
                           </strong>{' '}
                           BPM
                        </span>
                        <span>
                           <strong>
                              {metadata()?.duration == null
                                 ? '-'
                                 : secToMmssms(metadata()!.duration!)}
                           </strong>{' '}
                           length
                        </span>
                        <span>
                           <strong>{difficultyCount()}</strong> difficulties
                        </span>
                        <span>
                           <strong>{characteristicCount()}</strong> characteristics
                        </span>
                     </div>
                  </Show>
                  <Show when={app.session().kind === 'ready'}>
                     <div class={headerStyles['track__playback-actions']}>
                        <Show when={metadata()?.source.mapLink}>
                           {(mapLink) => (
                              <a
                                 class={headerStyles['icon-button']}
                                 id="map-link"
                                 href={mapLink()}
                                 target="_blank"
                                 rel="noreferrer"
                                 aria-label={`Open ${metadata()?.source.mapId ?? 'map'} download page`}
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
                           onClick={reset}
                        >
                           <Icon name="restart" />
                        </button>
                     </div>
                  </Show>
                  <audio
                     class={`${audioStyles.audio} ${headerStyles.header__audio}`}
                     controls
                     preload="auto"
                     src={media()?.audioUrl ?? ''}
                  >
                     <p>
                        Your browser does not support HTML 5 audio. Audio player will not display
                        here.
                     </p>
                  </audio>
               </div>
            </Show>
            <Show when={!showMetadata()}>
               <div class={headerStyles.input__feedback}>
                  <Show when={loadError()}>
                     {(error) => (
                        <div
                           class={`${headerStyles.input__error} ${error().schemaError ? headerStyles['input__error--retry'] : ''}`}
                           id={error().id}
                           role="alert"
                           tabIndex={0}
                        >
                           <Show when={error().schemaError} fallback={error().message}>
                              <div class={headerStyles['input__error-details']} tabIndex={0}>
                                 {error().message}
                              </div>
                              <p class={headerStyles.input__retry}>
                                 To retry, turn off Stop on data errors in Settings and load this
                                 map again. Some checks may be incomplete.
                              </p>
                           </Show>
                        </div>
                     )}
                  </Show>
               </div>
            </Show>
         </div>
      </header>
   );
}
