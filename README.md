# YAiRO — Yet Another iRacing Overlay

Overlays for iRacing and Le Mans Ultimate that you place anywhere on your screen, for driving or for your stream. Every overlay also runs in a browser or as an OBS browser source.

Free and [open source](#license). No account, no cloud.

<!-- Title image: in-game screenshot with several overlays, 1600 × 900, e.g. media/hero.png (npm run dev:document hides real driver names) -->

## Download

Get the Windows installer (`yairo-<version>.exe`) from the [latest release](https://github.com/hyleon-dev/yairo/releases/latest) and run it. YAiRO starts with the Control Center, where you choose your simulator and switch overlays on and off.

## Supported simulators

| Simulator | Setup |
|---|---|
| [iRacing](https://www.iracing.com) | Nothing to do |
| [Le Mans Ultimate](https://www.lemansultimate.com) | In LMU: `Settings → Gameplay → Enable Plugins → ON`, then restart LMU completely. The Control Center shows a hint if this is missing. |

Choose your simulator with the switch at the top of the Control Center. Only the selected simulator is read, there is no auto-detection.

Every simulator keeps its own settings in [presets](#presets): overlay positions and sizes, enabled overlays, all overlay options (columns, scale, opacity, ...) and the target lap time. The accent color, the color correction filter and the [update mode](#update-mode) are global and apply to all simulators.

In LMU, all overlays hide automatically while you are in the main menu and come back as soon as you join a session.

## Features

Features that only exist in one simulator are marked **(iRacing only)** or **(LMU only)**. Everything else works in both.

All overlays can be scaled and their background opacity can be changed.

### Standings
<img src="media/standings.png" width="550" alt="Standings"/>

- Session info
  - Track, session type, remaining time, laps to go, air and track temperature
  - Track grip **(iRacing only)**
  - Real time clock (can be hidden)
- Multiclass support
  - Strength of field per class **(iRacing only)**
- Choose top cars to be displayed
- Choose cars around you to be displayed
- Car info:
  - Class position
  - Number
  - Country flag (can be hidden)
  - Manufacturer logo (can be hidden)
  - Name
  - iRating, estimated iRating change and Safety Rating (can be hidden) **(iRacing only)**
  - Current lap
  - [Stint laps](#stint-laps) (can be hidden)
  - Gap to leader
  - Average lap time (can be hidden)
  - Best lap time (can be hidden)
  - Last lap time (can be hidden)
  - Pit stops (can be hidden) **(LMU only)**
  - Penalty flag: a small black flag while a drive-through or stop-and-go penalty is outstanding (can be hidden). Track limit points don't count until they turn into a penalty.

### Relative
<img src="media/relative.png" width="550" alt="Relative"/>

- Multiclass support
- Choose cars around you to be displayed
- Car info:
  - Class position
  - Number
  - Name
  - iRating and Safety Rating (can be hidden) **(iRacing only)**
  - Current lap
  - [Stint laps](#stint-laps) (can be hidden)
  - Gap to you
  - Average lap time (can be hidden)
  - Last lap time (can be hidden)

### Telemetry
<img src="media/telemetry.png" width="550" alt="Telemetry"/>

- Rev bar
- RPM as number (can be hidden)
- Input bars for clutch, brake and throttle
- Speed
- Gear

In LMU, the rev bar's shift points are approximated from the car's rev limit, because LMU doesn't provide them.
While spectating, LMU also shows the inputs and rev bar of the car you are watching **(LMU only)**.

### Fuel
<img src="media/fuel.png" width="225" alt="Fuel"/>

- Current fuel
- Estimated laps remaining
- Fuel consumption per lap
  - Last lap
  - Average last 5 laps
- Consumption of each of the last 5 laps (can be hidden)
- Predictions
  - Lap to pit
  - Fuel left at pitting
  - Fuel to fill at the next stop, taken from the pit menu
  - Estimated pit stop time with the current pit menu settings **(LMU only)**
  - Stops until end of race
- Virtual Energy **(LMU only)**: for cars with Virtual Energy (Hypercar, LMGT3), everything is shown in % VE instead of liters, because VE limits the stint there.
- While spectating, LMU shows the fuel or VE level of the car you are watching **(LMU only)**.

Consumption values appear after the first full lap. A lap you joined in the middle of doesn't count.

### Lap timer
<img src="media/lap-timer.png" width="225" alt="Lap timer"/>

- Current lap
- Current lap time
- Delta to best lap or target lap (if set)
- Last lap time
- Best lap time
- Target lap time (only if set)
- Track limit points and the penalty limit of the server, e.g. `1.50 / 5`. Turns red one point before the limit **(LMU only)**.

### Incidents **(iRacing only)**
<img src="media/incidents.png" width="225" alt="Incidents"/>

- Incidents of current driver
- Team incidents
- Incident limit (next penalty at X incidents)

LMU has no incident system, so this overlay isn't available there.

### Trackmap
<img src="media/trackmap.png" width="550" alt="Trackmap"/>

- Multiclass support
- Cars on track
- Cars in pit
- Start/Finish line **(iRacing only)**
- Track direction **(iRacing only)**
- LMU: the official track map of the loaded layout, with the pit lane. Cars are placed by their real position on track, and the map is rotated to fill the overlay best **(LMU only)**.

### Tires
<img src="media/tires.png" width="225" alt="Tires"/>

- Tire wear
  - as graphic and number (can be hidden)
- Tire temperature

iRacing only updates tire data when you are pitting, so in iRacing the overlay is only visible in the pit lane.
LMU provides live tire data, so there the overlay is always visible while driving. While spectating it shows the watched car's tires, if LMU provides them (online, other drivers' tires are not available).

### Flags
<img src="media/flags.png" width="225" alt="Flags"/>

- Flags:
  - Black flag
  - Meatball flag **(iRacing only)**
  - Red flag
  - Checkered flag
  - Blue flag
  - Yellow flag (in LMU: yellow in your current or the next sector)
  - Red-Yellow (caution) flag (in LMU: Full Course Yellow / Safety Car)
  - White flag
  - Green flag

### Delta bar
<img src="media/delta-bar.png" width="550" alt="Delta bar"/>

- Delta to the best lap, or to the target lap if set
- The bar goes up to ±9.99 seconds
- Text can be hidden

### Damage **(LMU only)**
<img src="media/damage.png" width="225" alt="Damage"/>

- Car seen from above with 8 damage zones (none, light, heavy)
- Wheels: flat or lost
- Warnings for overheating and lost parts
- Only for your own car, empty while spectating

### Setup cover

An OBS browser source that covers your car setup for your viewers. You still see the setup on your own screen.

1. Open `Setup cover` in the Control Center and copy the URL
2. In OBS, add it as a browser source with the size of your canvas, e.g. 1920 × 1080
3. Put it above the game capture. Scale it down in OBS if you want to only cover the menu. The preview in the Control Center has a size slider to try this out.

- iRacing: covers the stream while the garage screen is open
- LMU: covers the stream in the whole garage menu, because LMU doesn't tell which page is open
- Use your own image (WebP, PNG or JPG, up to 20 MB) or the default one. Transparent parts of the image show the game. The image is always shown whole, so with another shape than the source the rest stays uncovered.
- The border around the image uses the accent color of the Control Center
- You can start YAiRO and OBS in any order, but the setup is only covered once YAiRO runs
- Keep `Shutdown source when not visible` off in the source properties
- If you close YAiRO while the setup is covered, it stays covered until YAiRO runs again

### TV Director

A broadcast mode for streams: TV style graphics that you add to OBS as browser sources, controlled from a separate director window.

- 26 graphics, e.g. battle with gap trend, driver gaps, head to head, lap times, driver lower third, class leaders, timing tower, event banner, race control feed, track map, session intro and grid / result
- Own accent color for the graphics, saved per director preset
- Ready-made 16:9 scenes with all graphics in one OBS source
- Click a driver to point the in-game camera at them
- Detects race events (fastest lap, overtakes, new leader, pit stops, flags, winner, retirements) and shows them in the banner automatically or on demand
- Multiclass support with own class order and class names
- Own presets, separate from the overlay presets
- Stream Deck / HTTP API, e.g. with Bitfocus Companion
- Works with iRacing and LMU, with a few differences

Open it with the **TV Director** button in the footer of the Control Center, or start YAiRO with `--director` (e.g. in a desktop shortcut) to open it right away. Full documentation: [TV Director](docs/tv-director/README.md)

### Presets

Save several setups per simulator, e.g. one for racing and one for streaming, and switch between them in the Control Center ("Preset" at the top).

- A preset holds everything that is stored per simulator: overlay positions and sizes, enabled overlays, all overlay options and the target lap time
- Every change is saved to the active preset right away, there is no save button. To try out a variant, duplicate the preset first.
- Create, duplicate, rename and delete presets. Deleted presets go to the recycle bin.
- Import and export presets to share them with others. Imported presets are checked, invalid values are corrected and unknown data is removed.
- Each preset is a file named `<name>.<simulator>.yairo`, e.g. `endurance.iracing.yairo`. The preset menu lists the file of each preset, "Open folder" in the same menu opens the preset folder in the Explorer. You can rename or copy the files there, YAiRO picks up the changes.
- When you start the new version for the first time, your current settings become the `Default` preset of each simulator

### HTTP API

The overlays can be controlled over HTTP, e.g. from a Stream Deck with [Bitfocus Companion](https://bitfocus.io/companion) ("Generic HTTP" module). Base URL: `http://127.0.0.1:4380/api/overlays`

| Request | Content |
|---|---|
| `GET` / `PATCH /<id>` | One overlay: `enabled` and all its options |
| `GET` / `PATCH` (base URL) | Several overlays at once. The body has the ids with their fields inside. |
| `GET /preset` | Presets of the active simulator and the active one |
| `POST /preset/<name>` | Switches the preset, name URL-encoded. Not possible in edit mode. |

- `<id>`: `standings`, `relative`, `telemetry`, `fuel`, `lap-timer`, `incidents` (iRacing), `trackmap`, `tires`, `flags`, `delta-bar`, `damage` (LMU)
- The JSON body of `PATCH` has only the fields that should change, everything else stays as it is. `GET` shows all fields of an overlay.
- Switches take `true`, `false` or `"toggle"`. `scale` goes from 0.5 to 2, `opacity` from 0 to 1.
- Example: `PATCH /relative` with `{"enabled": true, "driversAhead": 5}`
- A wrong field or value gives an error (`400`) and changes nothing.
- Changes are saved to the active preset. Position and size can only be changed in edit mode.
- Tools without `PATCH` can send the same body with `POST`.

The TV Director has [its own API](docs/tv-director/README.md#stream-deck--http-api).

### Options menu

The "Options" button in the footer of the Control Center opens the app-wide options:

- [Accent color](#accent-color)
- [Color correction filter](#color-correction-filter)
- [Update mode](#update-mode)
- Center overlays: moves all overlays to the center of the main screen, e.g. when an overlay got lost off screen. Hidden overlays are moved too, but stay hidden.

Overlays on a disconnected monitor are shown on the main screen automatically. Their saved position stays, so after a restart with the monitor connected again they are back in their old place.

### Accent color
<img src="media/control-center__accent-color-picker.png" width="550" alt="Accent color picker"/>

- Choose the color by
  - picker
  - hex value
  - RGB value
- Opens in place in the options, a preview of the Relative overlay shows the color
- Applies and saves right away. "Undo" goes back to the color from when the options were opened
- Reset to default orange
- Applies to all simulators

### Update mode

Drawing the overlays costs the simulator some fps. Choose under "Updates" how often they are drawn:

| Overlay | Normal | Performance |
|---|---|---|
| Telemetry, Lap timer, Delta bar | Every update of the simulator | 30 times per second |
| Relative, Trackmap | Every update of the simulator | 15 times per second |
| Standings, Fuel, Incidents, Tires, Damage | Every update of the simulator | 4 times per second |
| Flags | At once | At once |

- iRacing sends 60 updates per second, LMU 30
- Also applies to overlays in OBS or a browser, but not to the graphics of the TV Director
- Applies to all simulators

### Accessibility

#### Color correction filter

- Filters:
  - Protanopia
  - Deuteranopia
  - Tritanopia
- Applies to the Control Center and the overlay windows. Overlays opened by URL (e.g. in OBS) are not filtered.
- Applies to all simulators

I'm not colorblind and don't know anyone who is, so I can't test this feature properly and rely on your feedback. Any feedback on it is very welcome.

## Notes

### Stint laps
Neither iRacing nor LMU provide this info. YAiRO counts the laps itself.
If YAiRO is not running while the car pits (e.g. you turn off your PC during a 24h race), the stop is missed and the stint laps keep counting up after you start YAiRO again.

### Restart during a session
YAiRO saves the average lap times, the stint laps and your fuel use every 60 seconds and when you close it. Start it again in the same session and the overlays continue with this data. Laps and pit stops while YAiRO was not running are missing.

Data older than 26 hours is not used, and nothing is saved while a replay plays.

Overlays in OBS are hidden while YAiRO is not running and come back by themselves, you don't have to refresh the browser sources.

### Car numbers in LMU
In LMU the car number belongs to the livery. Online, several drivers often use the same official livery, so the same number can appear more than once in the standings. This is how LMU reports it.

## Planned features

- **More overlays**: weather, radar (as far as the sims allow), ...
- **More sims**: Assetto Corsa games, ...
- **More customization**: colors, fonts, column order, ...

## Requirements

- Windows
- [iRacing](https://www.iracing.com) or [Le Mans Ultimate](https://www.lemansultimate.com)
- For development: Node.js 18+

## Development and build

### Install dependencies

```bash
npm install
```

### Run the app

Run the app in normal mode:
```bash
npm run dev
```

Run the app and open the TV director right away:
```bash
npm run dev:director
```

Run the app with mock data (works for iRacing and LMU, depending on the selected simulator):
```bash
npm run dev:mock
```

Run the app with the screenshot function and random driver names:
```bash
npm run dev:document
```

Run the app with mock data, the screenshot function and the TV director (for the images in this README):
```bash
npm run dev:mock-document
```

### Utilities

Dump current iRacing SDK data into JSON:
```bash
npm run dump:iracing
```

Dump current LMU shared memory data into JSON (and the LMU track maps):
```bash
npm run dump:lmu
```

Regenerate the LMU shared memory offsets after an LMU update changed its headers (needs the MSVC Build Tools):
```bash
npm run build:lmu-offsets
```

### iRacing track maps

The iRacing track maps are part of the app. They come from the SVG files on
iRacing's public CDN, no login is needed. The app itself never downloads maps,
new tracks are shipped with an app update. The scripts are in
[`scripts/trackmaps`](scripts/trackmaps).

Update all track maps, e.g. after an iRacing season release:

1. Update iRacing, so the script finds the folder names of new tracks.
2. Run the pipeline:
   ```bash
   npm run build:iracing-trackmaps
   ```
3. Read `resources/trackmap-assets/report.md`. It lists new, changed and
   missing tracks and the ones to check.
4. Open `resources/trackmap-assets/preview.html` in a browser. The green dot
   must be on the start/finish line, the white dots must follow in driving
   direction.
5. If a track is missing, load it in iRacing, save it with the command below
   and run the pipeline again:
   ```bash
   npm run capture:iracing-track
   ```

What the pipeline does:

1. **Find tracks:** collects track IDs and CDN folders from two community
   indexes on GitHub, the local iRacing installation, a running iRacing and
   the hand-maintained list. It also tries free track IDs on the CDN.
2. **Download:** loads the SVG layers of each track (track, start/finish,
   turns) into the local cache `resources/trackmap-assets/` (not in Git).
3. **Build the lap line:** some tracks are not drawn as one simple lap. Tracks
   with a bridge (e.g. Suzuka) and Figure 8 tracks get a new line in the middle
   of the track.
4. **Calibrate:** measures where the start/finish line is on the path, and the
   driving direction from the arrow and the turn numbers. If the result is not
   clear, the track gets the status `review` and is not shipped. The overlay
   then shows a circle instead of the map.
5. **Fit:** enlarges and centers layouts that use only a small part of the map.
6. **Write:** updates
   [`data.json`](src/renderer/overlay/src/trackmaps/data.json) (used by the
   app) and [`tracks-manifest.json`](scripts/trackmaps/data/tracks-manifest.json)
   (source and status of each track). Do not edit these two files by hand.

Options, e.g. `npm run build:iracing-trackmaps -- --only=596,597 --dry-run`:

| Option | Effect |
|---|---|
| `--dry-run` | Write only the report, the preview and the cache |
| `--only=<ids>` | Process only these track IDs |
| `--offline` | Use only the local cache |
| `--refresh` | Check all cached files and failed searches again |
| `--no-probe` | Do not search for unknown track IDs |
| `--deep` | Search all free track IDs, not only the new ones |
| `--no-sdk` | Do not read the current track from a running iRacing |
| `--iracing-dir=<dir>` | iRacing installation, if it is not in the default folder |

The iRacing folder can also be set with the environment variable `IRACING_DIR`
or in `resources/trackmap-assets/local-config.json`
(`{ "iracingDir": "D:\\iRacing" }`).

Two files in [`scripts/trackmaps/data`](scripts/trackmaps/data) are maintained
by hand:

- `manual-tracks.json`: tracks that the script does not find (`tracks`),
  tracks to leave out (`exclude`), and beginnings of new folder names for the
  search (`hints`, e.g. `midohio-2026`).
- `calibration-overrides.json`: values for tracks that can't be measured
  (`direction`, `offset` or `sfPoint`, `customTrackPath`), or `confirmed` if
  the measured values of a `review` track are right. `pathHash` ties an entry
  to the current drawing. If iRacing changes the map, the entry no longer
  applies and the track must be checked again.

### Build the installer

```bash
npm run build:win
```

### Releases

Releases and pre-releases are built by GitHub Actions
([`release.yml`](.github/workflows/release.yml)), triggered by pushing a git
tag. The tag name decides what you get:

- `vX.Y.Z` (e.g. `v1.2.3`): a normal release.
- `vX.Y.Z-preN` (e.g. `v1.2.3-pre1`): a pre-release.

The workflow runs the typecheck and the tests, syncs the version in
`package.json` to the tag and builds the Windows installer. If a step fails,
nothing is published. The release contains the installer, its checksum
(`SHA256SUMS.txt`) and a changelog from the commit messages.

Every line of a commit message that starts with `- ` is one entry of the
changelog. The first word (`added`, `changed`, `fixed`, `removed`, ...) decides
the group. The title of a commit is only used if it has no such lines. Entries
about tests or documentation and commits that only change docs or tooling are
left out.

A normal release lists all changes since the last normal release. After it is
published, all pre-releases (release entry and git tag) are deleted.

To check that an installer was built by this workflow:

```bash
gh attestation verify yairo-1.2.3.exe --repo hyleon-dev/yairo
```

### Preset file format (`.yairo`)

Presets are plain JSON files with their own extension, stored in
`%APPDATA%\YAiRO\presets\` (the app's `userData` folder). The code is in
[`presetStore.ts`](src/main/presetStore.ts) (generic part: files, ids,
import) and [`overlayPresets.ts`](src/main/overlayPresets.ts) (overlay
content, defaults, validation). The generic part is meant to be reused for
other preset types later, which is why the field is called `scope` and not
`simulator`.

File name: `<name>.<scope>.yairo`, e.g. `endurance.iracing.yairo`. The scope
in the file name is only used to list a broken file under the right
simulator. For valid files the `scope` field inside the file counts.

Editors don't know the `.yairo` extension and show the files as plain text.
To get JSON highlighting and formatting in VS Code, add this to your user
settings (`Ctrl+Shift+P` → "Preferences: Open User Settings (JSON)"):

```json
"files.associations": {
  "*.yairo": "json"
}
```

```jsonc
{
  "format": "yairo-preset",   // fixed, identifies the file type
  "version": 1,               // format version, raise on breaking changes
  "id": "6f1c…",              // UUID, the identity of the preset
  "name": "Endurance",        // display name in the app
  "scope": "iracing",         // "iracing" | "lmu"
  "appVersion": "1.2.0",      // YAiRO version that wrote the file, info only
  "targetLapTimeSec": 0,
  "layout": [
    { "id": "standings", "enabled": true, "bounds": { "x": 40, "y": 40, "width": 520, "height": 400 } }
  ],
  "overlaySettings": {
    "standings": { "scale": 1, "driversAhead": 3 }
  }
}
```

Identity and file name:

- The `id` inside the file is the identity, not the file name. Users can
  rename files in the Explorer, the app keeps writing to the renamed file.
- The app creates file names from the display name: lower case, umlauts
  transliterated (`ä` → `ae`, `ß` → `ss`), invalid characters removed, `-2`,
  `-3`, … appended if the name is taken. Renaming in the app renames the file.
- A copied file has the same `id` as its original. On the next scan, the copy
  gets a new UUID (the active file, otherwise the oldest one, keeps its id).

Reading and writing:

- Every change is written to the active file right away. Writes are atomic
  (temp file, then rename), so a crash can't leave a half-written file.
- Files in the preset folder are read leniently: missing values fall back to
  the defaults, numbers out of range are clamped to the limits in
  `OVERLAY_SETTING_RANGES` ([`types.ts`](src/shared/types.ts)), the same limits
  the Control Center uses. Unknown fields are kept.
- Files that can't be read (no JSON, wrong `format`, unknown `scope`) show up
  as "invalid file" and are never overwritten.
- When the Control Center gets focus, the folder is scanned again, so changes
  made in the Explorer or a text editor are picked up.

Import is strict: files over 1 MB, non-JSON, a wrong `format`, a newer
`version` than the app knows, or an unknown `scope` are rejected. Unknown
fields are dropped, invalid values are corrected and the user is told how many.
If a preset with the same `id` exists, the user chooses between overwriting
it and importing it as a copy with a new id.

When adding a new overlay setting, its default goes into
`DEFAULT_OVERLAY_SETTINGS` and numeric limits into `OVERLAY_SETTING_RANGES`.
Older presets without the setting get the default automatically, so the
format `version` only needs to be raised for changes that older app versions
can't handle.

### News

The Control Center shows news on startup, independent of the installed
version (e.g. "v1.0.0 adds LMU support" for users still on an older version).
They live on the orphan branch [`news`](https://github.com/hyleon-dev/yairo/tree/news) (`index.json` plus one
Markdown file per news) and are loaded from `raw.githubusercontent.com`, so
publishing a news is just a push to that branch, no new release needed.
High-priority news open as a modal, others show as a banner. A news can link
to a release, e.g. to a pre-release first and to the final release
automatically once that is out. The fields and their behavior are described in
the [`news` branch README](https://github.com/hyleon-dev/yairo/blob/news/README.md).

## License

The code of YAiRO is licensed under the [GNU General Public License v3.0](LICENSE).
You can use, change and share it. If you share a changed version, you must
publish its source code under the same license.

The license does not cover content of others:

- Track maps of iRacing
- Logos of the car manufacturers
- Default image of the setup cover, a screenshot of Forza Horizon 6
- Names and trademarks, e.g. iRacing and Le Mans Ultimate

They belong to their owners. YAiRO is not affiliated with or endorsed by them.

Forza Horizon 6 © Microsoft Corporation. The setup cover image of YAiRO was
created under Microsoft's
["Game Content Usage Rules"](https://www.xbox.com/en-US/developers/rules) using
assets from Forza Horizon 6, and it is not endorsed by or affiliated with
Microsoft.
