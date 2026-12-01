<img align="left" src="./public/img/icon-large.png" height="180" width="180">

# Beat Saber Map Check

A small project to bring extensive overview of maps, aimed to reduce error
before modding & release.

by **@kivalevan**

## Usage

Visit the [github.io page](https://kivalevan.github.io/BeatSaber-MapCheck/),
more information in the
[GitHub Wiki](https://github.com/KivalEvan/BeatSaber-MapCheck/wiki).

### Archive safety checks

In Settings, **Archive safety checks** is off by default. Enable it to verify ZIP
checksums and scan JSON value counts and nesting limits. These checks slow down
large maps. Changes apply to the next map or comparison upload.

This option is separate from **Data check**, which controls beatmap schema
validation. Archive layout checks and decompression byte-size limits remain active.

## Development

### Installing

Clone or fork the project and install dependencies with `npm` or `yarn`.

### Deploying

Run the development server with `npm run dev`, the URL will be given in the CLI.

To run the app locally, `npm run build` for the first time setup, then
`npm run serve` to run the server.

Run `npm run check` and `npm test -- --run` before a production build. The
production build is a scoped PWA at `/BeatSaber-MapCheck/`: it precaches the app
shell and built assets for offline startup. Map archives and BeatSaver responses
are not runtime-cached. Users can install the app from the browser UI or Settings.
The app does not show an automatic installation offer. When a new version is ready,
the app asks before reload; accepting prevents mixed old/new chunks.

Offline preparation downloads the map-processing code listed in the current build's
`offline-worker-assets.json` file. Older cached versions do not count as ready.
Preparation reports a timeout if service-worker control or downloads take too long.

### Source organization

Source folders group code by responsibility. Components keep their CSS Modules beside
their TSX files. The worker client and message contracts stay separate from the worker
entry point so the interface does not load worker-only algorithms.

- `src/app/` contains the application shell, shared components, and feature panels.
- `src/beatmap/` contains beatmap models, prepared object data, object helpers, and timing.
  Its `loading/` folder handles archives, parsing, validation, and preparation.
- `src/core/load/` coordinates loading sessions, downloads, BeatSaver access, and media resources.
- `src/worker/` contains the worker entry point, client, message contracts, and processing functions.
- `src/checks/` contains check definitions, implementations, and analysis coordination.
- `src/styles/` contains global styles, theme tokens, and shared Sass helpers.

Tests follow the source folders they cover. Shared test helpers remain at the root of
`tests/`, and map fixtures remain in `tests/resources/`.

### Contributing

If you wish to contribute, do follow the guidelines. Make pull request for
feature addition/enhancement/fix or create an issue if you encounter
error/problem or want an improvement.

#### Guidelines

- File names shall use camel case.
- Use formatting standard given in prettier config.
- Top-level function must use regular function.
- Use `dev` branch as base for new development/branch.
- No other third-dependencies unless absolutely necessary.
- Avoid circular imports.

Any beatmap related has to be done in
[Beat Saber JS Map](https://github.com/KivalEvan/BeatSaber-JSMap) repository
instead.

## Planned

- Pre-render page for higher performance
- Rewrite swing detection
- Localization

## Note

Since this is my first ever (web) project, I'm open to feedback to further
improve skill and develop better stuff in the future. If you have any suggestion
or feedback, let me know on Discord@kivalevan

## Credits

- Uninstaller and Qwasyx (improving it) for note swing detection algorithm
- Top_Cat for math guidance
- BSMG Team for CORS proxy service
- Others for helpful feedback & indirect contribution
