<img align="left" src="./public/img/icon-large.png" alt="" height="180" width="180">

# Beat Saber Map Check

Check Beat Saber maps for common mapping errors, review statistics, and
compare difficulties or revisions before modding and release.

by **@kivalevan**

## Usage

Open [Map Check](https://kivalevan.github.io/BeatSaber-MapCheck/). For a
local map, select **Choose ZIP or BSL** or drop the file there. Map Check
processes local files in your browser.

To fetch a map, enter a BeatSaver link, ID, or command such as `!bsr 53137`
in the **Beatmap** field and select **Fetch map**. For a specific revision,
enter its 40-character BeatSaver hash. Direct archive links go through the
BSMG CORS proxy, so use a local file if the link is private.

Choose a characteristic and difficulty, then open **Checks** to review
map-wide and difficulty-specific results. **Information** shows map metadata
and **Stats** breaks down gameplay and lighting for the selected difficulty.

See the [GitHub Wiki](https://github.com/KivalEvan/BeatSaber-MapCheck/wiki)
for more information and the [changelog](./CHANGELOG.md) for release notes.

### Check presets

In **Checks**, choose a preset. Use the **Settings** button beside **Preset**
to show the controls if they're hidden. Search under **All** or choose a
category to adjust individual checks and limits. Affected results refresh
automatically.

To save your own preset in this browser, select `Custom`, adjust the checks,
and select **Save**. **Reset** clears the saved preset when `Custom` is selected.

Both ranking presets check eligibility and variable note jump speed.
`ScoreSaber` also checks difficulty progression and arc connections.
`BeatLeader` includes checks for mapped duration, chains, lighting, and walls.

These checks cover parts of the ranking criteria. They cannot decide whether a
map is rankable. Review the notes below the results and the official
[ScoreSaber criteria](https://wiki.scoresaber.com/ranking/criteria) or
[BeatLeader criteria](https://beatleader.wiki/en/ranking/rules/criteria).
Check visibility and lighting in game. For example, **Unlit Bomb** asks
for manual review when the map uses light color event boxes.

To share a map with a preset, append `?id=53137&preset=BeatLeader` to the app
URL. Replace `id=53137` with `hash=<revision hash>` for a specific revision
or `url=<encoded URL>` for a URL-encoded map link.

The `preset` parameter also works on its own. It accepts
`Default`, `Beginner`, `ScoreSaber`, `BeatLeader`, and `Custom` in any letter case.
It applies only to the current session. A `Custom` link uses the recipient's
saved settings.

### Review check results

Select a check's title in the results to jump to its settings. If a check
fails to run, use the refresh button beside **Per Difficulty Results** or
**General results** to retry that group.

For difficulties that list Noodle Extensions or Mapping Extensions as
requirements, Map Check compares positions on a common grid. For example,
a note with custom coordinates can stack with a regular note in the same
lane and layer. If a Noodle Extensions position specifies only one axis,
the other keeps its original lane or layer.

To review flagged beats in the Official Editor, choose **Selected** under
**Export to Official Editor Bookmark**. Map Check reruns checks for the
selected difficulty and exports the available bookmark locations. If any
checks fail, the export still includes bookmarks from successful checks.
Copy the downloaded `.bookmarks.dat` file into the map's `Bookmarks` folder,
creating it if needed.

### Compare difficulties

Open **Compare** and select the original difficulty under **Before**.
Choose **Current map** to compare difficulties in the same map. To compare
revisions, select **Upload another map**, then **Choose map** to open a
second ZIP or BSL file. This keeps the first map and its check results open.
Select the difficulty under **After** to see changes grouped by beat.

Compare tracks notes, bombs, walls, arcs, chains, and variable NJS events.
Totals cover the whole comparison. The **Object type** and **Change type**
filters apply to the first 1,000 object changes shown.

### Settings and offline use

In **Settings**, choose Dark, Light, or Monochrome and set the default tab.
**Last Visited** reopens the tab you used last.

Map Check uses the cover image as a desktop backdrop and in the mobile
header. To skip loading it, turn off **Load cover image** under
**Beatmap loading** before opening the map. This also skips the cover
size and shape checks.

Before going offline, open **Settings → App and offline use** while connected.
Select **Prepare** if needed and wait for **Offline ready**. You can then open
local ZIP and BSL files and run checks offline. The app doesn't cache map
archives or BeatSaver responses, so downloads still need a connection.

Supported browsers let you install Map Check from Settings or the browser
menu. When an update is ready, select **Reload** to apply it.

### Map validation and archive limits

Under **Settings → Beatmap loading**, **Validate map data** is on by default.
The **Map data schema** check reports format issues under
**General results**. If a difficulty or lightshow fails to load, turn off
**Stop on load errors** and reopen the map. Other difficulties can still load
with validation enabled. Expand the map warnings to see what was skipped.

The **Archive safety checks** option is off by default. Enable it to verify
checksums for extracted files and check JSON value counts and nesting depth.
These extra checks can slow down large maps. Changes apply to the next map
or comparison upload.

ZIP and BSL files can be up to 100 MB (100,000,000 bytes). Even with optional
checks off, archives are limited to 256 entries and 256 MiB uncompressed.
Extracted byte counts must match the declared lengths and stay within the resource limits.
Map preparation allows up to 256 difficulty entries, 100,000 generated chain
links, and 24 hours of swing analysis across all difficulties combined.
See [resource limits](./src/beatmap/loading/resourceLimits.ts) for per-file limits.

## Development

Base new work on `dev`. CI uses Node.js 22.23.4. Run `npm ci`, then
`npm run dev` and open the URL Vite prints.

The app uses SolidJS 2 with `@solidjs/web` and `@solidjs/vite-plugin`, Sass 2
for styles, and `bsmap` 3.2 for beatmap data. Vite 8.4.4 declares Sass 1 as an
optional peer dependency. The npm override in `package.json` lets Vite use
the project's Sass 2 version. Recheck the peer range when upgrading Vite.

Pull requests to `dev` and `main` run the same checks you can run locally.

```sh
npm run check
npm run lint
npm test -- --run
npm run build
```

Use `npm run format` to apply Prettier. After building, run `npm run serve`
to preview the production app at <http://localhost:8080/BeatSaber-MapCheck/>.
Pushes to `main` deploy `dist/` to GitHub Pages.

### Source organization

`src/app/` renders the interface. `src/core/load/` resolves map sources and
coordinates downloads. The worker in `src/worker/` prepares maps with
`src/beatmap/loading/` and runs the checks in `src/checks/`.

Information and Checks ship with the page. The worker loads all checks
when the app opens so the first analysis can start without downloading
more check code. Stats, Compare, and Settings load on demand.

The build keeps check controls (`*.definition.ts`) out of the worker and
check implementations out of the page bundle. Offline preparation uses
the current build's `offline-worker-assets.json`.

### Contributing

Use camelCase filenames, PascalCase for components, and named top-level
function declarations. Keep CSS Modules beside their components and mirror
source folders in `tests/`. Put map fixtures in `tests/resources/`. Avoid
circular imports and unnecessary dependencies. Contribute shared beatmap
format changes to [Beat Saber JS Map](https://github.com/KivalEvan/BeatSaber-JSMap).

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
