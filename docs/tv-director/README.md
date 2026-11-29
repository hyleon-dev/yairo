# 🎬 TV Director

The TV director turns YAiRO into a small broadcast tool for streams. It adds TV style graphics inspired by Formula 1 broadcasts (timing tower, battle, event banner, lower third, ...) that run as web pages, so you can add them to OBS as browser sources. A separate **TV Director window** controls which graphic is on air, points the in-game camera at a driver with one click and shows the race events it detects.

[← Back to the main README](../../README.md)

- [Getting started](#getting-started)
- [The director window](#the-director-window)
- [Graphics](#graphics)
- [Scenes](#scenes)
- [Adding graphics to OBS](#adding-graphics-to-obs)
- [Camera control](#camera-control)
- [Events and the event banner](#events-and-the-event-banner)
- [Timing tower](#timing-tower)
- [Classes](#classes)
- [Favorite car](#favorite-car)
- [Director presets](#director-presets)
- [Stream Deck / HTTP API](#stream-deck--http-api)
- [Differences between iRacing and LMU](#differences-between-iracing-and-lmu)
- [Notes and limits](#notes-and-limits)

## Getting started

1. Start YAiRO and choose your simulator in the Control Center.
2. Click **TV Director** in the footer of the Control Center. The director window opens and the TV director mode is running (the button shows `TV Director ●`).
3. Add the graphics you want as browser sources in OBS. Every graphic has its own URL, see [Adding graphics to OBS](#adding-graphics-to-obs).
4. Switch graphics on air in the director window.

Closing the director window ends the TV director mode. All data for the graphics (gap measurements, pit stops, start positions, events) is only collected while the director window is open. If you open it in the middle of a race, things like the start positions are not known.

The graphics are meant for spectating, e.g. as a race broadcaster in iRacing or as a spectator in an LMU online session. They also work while you drive yourself, but then the camera control is locked (see [Camera control](#camera-control)).

## The director window

From top to bottom:

- **Top bar**: connection status, the active [director preset](#director-presets), a camera button for the [favorite car](#favorite-car) and **Hide overlays / Show overlays**. This hides all visible overlay windows (standings, relative, ...) and later shows exactly these again, so they don't get in the way of the broadcast. The state is saved in the preset. Closing the director always shows the overlays again.
- **Graphics**: one tile per graphic with its on air switch, the URL for OBS, the best source size, a size calculator and the position of the graphic inside its OBS source.
- **Scenes**: ready-made 16:9 layouts, see [Scenes](#scenes).
- **Drivers**: all cars with position, class, number, code, name, gap, interval, last and best lap and pit stops. Above the list is the camera group selection. Buttons per driver:
  - Click on the row: point the in-game camera at this car
  - **A** / **B**: pick the battle pair (battle, head to head and lap times graphics)
  - Target: driver for the driver gaps graphic
  - Card: driver for the lower third
  - Star: favorite car
- **Panels** on the right: Battle, Driver gaps, Timing tower, Driver lower third, Classes, Favorite car, Events and the Stream Deck / HTTP API. The ⓘ button of each panel explains it in short.

Below 1100 px window width all panels are in one column.

## Graphics

All graphics have a transparent background. They are built for the reference size shown here and scale themselves to any OBS source size with the same aspect ratio.

The order is the same as in the director window: graphics you switch often come first (driver related), then graphics that are usually on all the time, and at the end the ones you show once per session (intro, grid / result).

| Graphic | URL path | Reference size | Shows |
|---|---|---|---|
| Battle | `/director/battle` | 760 × 200 | The A/B pair: class positions, manufacturer logos, codes, the gap and its trend ("closing 0.3 s / lap", laps until the gap is closed). The trend line can be switched off in the Battle panel. |
| Driver Gaps | `/director/gaps` | 1120 × 200 | The focus driver with the car ahead and behind in the class, gaps and trends. The trend shows how the gap changes per lap: `+0.250s / LAP` = the gap grows, `-0.250s / LAP` = it shrinks. No colors, because a growing gap is good to the car behind and bad to the car ahead. P1 only shows the car behind, the last car only the car ahead. The neighbors change with overtakes. |
| Head to Head | `/director/compare` | 1000 × 380 | The A/B pair: best, last and average lap (the better one green), stint length and pit stops |
| Lap Times | `/director/laps` | 1000 × 660 | The last laps of the A/B pair as bars (longer = faster), pit laps marked, difference per lap. Number of laps (2 to 10) in the Battle panel. |
| Driver Lower Third | `/director/lowerThird` | 900 × 160 | Position, number, flag, name, team, manufacturer logo, class (multiclass only), car, license and iRating (iRacing only) |
| Camera Car | `/director/cameraCar` | 1080 × 160 | The car on camera with the gap ahead and behind, last and best lap, stint and pit stops |
| Class Leaders | `/director/classLeaders` | 600 × 480 | The leader of each class with the gap to second, the fastest lap of the class and the strength of field |
| Timing Tower | `/director/tower` | 480 × 1080 | Classification in the F1 style, see [Timing tower](#timing-tower) |
| Event Banner | `/director/banner` | 900 × 160 | Race events, see [Events](#events-and-the-event-banner) |
| Session Bar | `/director/sessionBar` | 1100 × 80 | Session, track, lap or remaining time, temperatures, weather and flag in one line |
| Race Control | `/director/raceControl` | 600 × 380 | The last 6 events as a feed |
| Track Map | `/director/trackmap` | 800 × 450 | All cars on the track map. Battle pair, camera car and favorite are drawn larger with their code, cars in the pits are faded. |
| Radio | `/director/radio` | 760 × 150 | Who is talking on the radio right now (iRacing only, see below) |
| Replay Badge | `/director/replay` | 240 × 80 | A "REPLAY" badge. Only visible while a replay plays, even when on air. |
| Session Intro | `/director/intro` | 1200 × 520 | Session type, track, layout, location, length, turns, laps or duration, temperatures, sky, rain, track state, wind, cars and strength of field per class |
| Grid / Result | `/director/classification` | 1920 × 1080 | Full screen. Before the start "STARTING GRID", after the chequered flag "RESULT", in between "STANDINGS". Uses the main class of the tower. More than 20 cars are shown in two columns. |

Driver **codes** are three letters like on TV (usually from the last name) and stay the same for a driver during the session.

### Battle and trend

The battle pair is picked with **A** and **B** in the driver list. Which car is ahead comes from the track position, not from A or B. The gap is measured at 200 timing lines per lap, so it is updated all the time, not only at the finish line. Once per lap of the car behind, a gap sample is stored. The trend uses the last laps (1 to 10, default 3, set in the Battle panel) and shows how much the gap changes per lap and when the car behind will catch up. The panel also lists the gap per lap.

### Live race order

The sims update positions only at the start/finish line. During a race, the director keeps its own order from the timing lines, so positions in the tower, battle and gaps change right after an overtake. A position only changes when the attacker is clearly ahead (0.15 s) at a timing line, side by side is not yet an overtake. Before the start and after the chequered flag, the official positions of the sim are used.

## Scenes

Scenes are full 16:9 pages with all graphics at fixed places, for a single OBS source instead of one per graphic. On air is still switched per graphic. Graphics that are off take no space. The position setting of single graphics does not apply in scenes.

| Scene | URL path | Layout |
|---|---|---|
| Race Broadcast | `/director/scene/race` | Tower left, banner top, battle, gaps and lower third bottom center, track map, replay badge and radio top right |
| Battle Focus | `/director/scene/duel` | For the A/B pair: big battle on top, head to head and lap times at the bottom, track map with the pair, session bar top left |
| Multiclass / Endurance | `/director/scene/endurance` | Tower, session bar, class leaders, track map, race control feed, battle, gaps, lower third and camera car |

In all scenes, the session intro and the grid / result graphic cover the whole page when they are on air.

## Adding graphics to OBS

All graphics are served by YAiRO itself at `http://127.0.0.1:4380`, for example `http://127.0.0.1:4380/director/tower`. The copy button on each tile copies the URL.

1. In OBS add a **Browser** source with the URL of the graphic.
2. Enter the size in the **properties of the source** (width and height), do not resize the source by dragging it. The graphic fits itself completely into the source and stays sharp, because the page renders at the source size.
3. The size shown on the tile is the best fit. Any size with the same aspect ratio works, e.g. half or double. The **size calculator** on the tile computes width and height for a scale in percent. The scale is saved in the preset and only changes the numbers shown, not the graphic.
4. If the source has a different shape, there is free space. The **align** buttons on the tile (left/center/right, top/middle/bottom) decide where the graphic sits in it. This applies immediately, without touching OBS.

For scenes, use one browser source with the size of your canvas, e.g. 1920 × 1080 or 3840 × 2160.

Graphics fade in and out on their own when you switch them on or off air. A graphic that is on air but has nothing to show (e.g. the battle graphic without a pair) stays empty. When YAiRO is started after OBS, the pages connect on their own.

## Camera control

Click a driver in the driver list to point the in-game camera at that car. The camera group (e.g. TV, cockpit, chase) can be switched above the driver list. The favorite button in the top bar and the API do the same.

- **iRacing**: all camera groups of the session except the scenic ones.
- **LMU**: Cockpit, Nosecam, Swingman and TV (trackside cameras).
- **While you drive yourself**, the camera can't be switched: the selection is disabled and all camera commands (also from the API) are ignored. The in-game camera stays on your driving camera. If a teammate drives your car, the camera is free.

The car on camera is highlighted in the timing tower and used by the lower third ("follow the camera"), the camera car graphic and the overtake filter.

## Events and the event banner

The director detects race events by itself:

| Event | When |
|---|---|
| Fastest lap | New fastest lap of a class (all sessions) |
| Overtake | Position gain in a race between cars on track. Not for P1 (that is "new leader"). If a car passes several cars at once (e.g. after an accident), they are stacked in one event: the banner shows "PASSES ABC · DEF" and "+2", from 4 cars on "PASSES 4 CARS". The race control feed always lists all cars, its entries wrap onto more lines if needed. More passes of the same car within 3 seconds join this event, also while it is shown in the banner. |
| New leader | New class leader, whatever the reason |
| Pit stop | A car enters the pit lane, and leaves it again with its time in the pit lane and its new position |
| Flag | Caution, red flag, final lap, chequered flag. Green only at the race start and at a restart after a caution or red flag. Local yellows are not shown. |
| Winner | The class leader finishes under the chequered flag |
| Retired | A car is out of the race |

Each event type has a mode in the event settings:

- **Auto**: goes into the event banner on its own
- **Suggest** (default): only listed in the event log of the director window, with a **Show** button that puts it into the banner
- **Off**: ignored

More settings: overtakes only up to a class position (default P10), overtakes only if the car on camera is involved, a cooldown per pair of cars (default 30 s, 0 = off: if the same two cars swap positions again within that time, in either direction, no new event is made, so a side-by-side fight does not flood the banner), and how many seconds an event stays in the banner (3 to 20, default 6). Events wait in a short queue (up to 5) if several come at once. Auto events and the Show button only work while the **Event Banner** graphic is on air. The log keeps the last 50 events, the Race Control graphic shows the last 6.

## Timing tower

The tower shows the classification of a main class. Settings in the Timing tower panel:

- **Value**: interval, gap to leader, last lap, best lap, pit stops or positions gained since the start
- **Main class**: which class is on top (default: strongest class)
- **Classes**: *Mixed* shows the main class plus the top cars of each other class (number per class set separately), *One class* shows only the main class
- **Rows**: total number of rows (5 to 26)
- **Rotate through all classes**: switches the main class every few seconds (5 to 120)

The header shows the session and "LAP x / y" in lap races or the remaining time in timed races, then "FINAL LAP" and "FINISHED". A thin bar shows the current flag. Position changes move the rows smoothly and light up green or red.

The car on camera and the favorite are highlighted and always visible: if they are further back than the rows shown, they replace the last row of their class.

## Classes

The Classes panel sets the order and the shown name of the classes for all graphics (tower, class leaders, ...). Without an own order the strongest class comes first. The settings are saved in the preset by the class name of the sim, so they also apply to later sessions with the same classes. Example: show "IMSA23" as "GT3", or put GTP before P217.

## Favorite car

Mark a car with the star button. Then:

- The camera button in the top bar (and `POST /camera/favorite`) jumps to it
- Per event type, events of this car can always go into the banner, even if the type is set to Suggest or Off or filtered out. This also counts if the favorite is the other car of an event (e.g. it gets overtaken).
- It is highlighted yellow in the timing tower and always visible there (can be switched off)
- It is drawn larger on the track map

## Director presets

The director has its own presets, separate from the overlay presets and the same for all simulators. They work like the overlay presets: switch, create, duplicate, rename, delete, import and export in the top bar of the director window. Every change is saved at once.

A director preset holds:

- which graphics are on air and whether the overlays are hidden
- the position of each graphic in its OBS source and the size calculator scales
- battle trend laps and the number of laps in the lap times graphic
- all timing tower settings
- the lower third settings (follow camera, seconds after a camera change)
- favorite settings and all event settings
- the class order and class names

The battle pair, the focus driver, the lower third driver and the favorite car are **not** saved, they belong to the current session.

Files are named `<name>.tv-director.yairo` and are stored next to the overlay presets in `%APPDATA%\YAiRO\presets\`. Director presets can only be imported in the director window, overlay presets only in the Control Center.

## Stream Deck / HTTP API

The director can be controlled over HTTP, e.g. from a Stream Deck with [Bitfocus Companion](https://bitfocus.io/companion) ("Generic HTTP" module). Base URL: `http://127.0.0.1:4380/api/director`

Actions use `POST` and only work while the director window is open (otherwise `409`). `GET /state` always works and returns the current state, cars and classes as JSON. Requests from other web pages in a browser are rejected (`403`).

| Request | Action |
|---|---|
| `GET /state` | State, cars and classes as JSON |
| `POST /graphic/<id>/<on\|off\|toggle>` | Graphic on or off air. `<id>`: `battle`, `gaps`, `compare`, `laps`, `lowerThird`, `cameraCar`, `classLeaders`, `tower`, `banner`, `sessionBar`, `raceControl`, `trackmap`, `radio`, `replay`, `intro`, `classification` |
| `POST /camera/<carIdx>` | Camera to a car |
| `POST /camera/number/<number>` | Camera to a car number |
| `POST /camera/favorite` | Camera to the favorite car |
| `POST /battle?a=<carIdx>&b=<carIdx>` | Battle pair, or `?aNumber=<number>&bNumber=<number>` |
| `POST /battle/clear` | Clear the battle pair |
| `POST /focus/<carIdx>`, `/focus/number/<number>`, `/focus/clear` | Driver for the driver gaps graphic |
| `POST /favorite/<carIdx>`, `/favorite/number/<number>`, `/favorite/clear` | Favorite car |
| `POST /lowerthird/<carIdx>`, `/lowerthird/number/<number>`, `/lowerthird/clear` | Driver of the lower third |
| `POST /event/latest/show` | Newest event into the banner |
| `POST /overlays/<show\|hide\|toggle>` | Normal overlays |
| `POST /tower/mode/<next\|interval\|gap\|last\|best\|pits\|positions>` | Tower value |
| `POST /tower/class/<next\|classId>` | Tower main class |

`carIdx` and `classId` are listed in `GET /state`. With car numbers you don't need them.

## Differences between iRacing and LMU

| | iRacing | LMU |
|---|---|---|
| Camera groups | All groups of the session (without scenic) | Cockpit, Nosecam, Swingman, TV |
| Lower third | With license and iRating | Without ratings. LMU does not provide driver or safety rank locally. |
| Radio graphic | Shows who is talking | Never shown, LMU provides no radio data |
| Replay badge | Only in real replays (not while watching live) | Works. In an offline replay the data of LMU stands still, so the tower and other graphics show the state from before the replay. |
| Track map | Bundled iRacing track maps | Track outline from LMU itself |
| Session intro | Track layout, location and turns included | Without layout, location and turns |
| Lap races / full course yellow | Supported | LMU only has timed races and no full course yellow or safety car right now |

## Notes and limits

- Data like gap measurements, pit stops and start positions are only collected while the director window is open. Start the director before the race starts if you want the starting grid and positions gained.
- Pit stops after the chequered flag (cars parking in the pits) are not counted.
- The radio graphic only shows what you hear yourself. In iRacing only the car is known: for teams it shows the current driver, even if a teammate or spotter is talking. Speakers without a car (spectators, race control) are not shown.
- An automatic camera director (picks cameras by itself) is not part of YAiRO yet.
