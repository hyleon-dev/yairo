# TV Director

The TV director turns YAiRO into a small broadcast tool for streams. It adds TV style graphics (timing tower, battle, event banner, lower third, ...) that run as web pages, so you can add them to OBS as browser sources. A separate **TV Director window** controls which graphic is on air, points the in-game camera at a driver with one click and shows the race events it detects.

[← Back to the main README](../../README.md)

- [Getting started](#getting-started)
- [The director window](#the-director-window)
- [Graphics](#graphics)
- [Scenes](#scenes)
- [Adding graphics to OBS](#adding-graphics-to-obs)
- [Camera control](#camera-control)
- [Events and the event banner](#events-and-the-event-banner)
- [Instant replay](#instant-replay)
- [Close battles](#close-battles)
- [Timing tower](#timing-tower)
- [Classes](#classes)
- [Favorite car](#favorite-car)
- [Director presets](#director-presets)
- [Stream Deck / HTTP API](#stream-deck--http-api)
- [Differences between iRacing and LMU](#differences-between-iracing-and-lmu)
- [Saved session data](#saved-session-data)
- [Best practices](#best-practices)
- [Notes and limits](#notes-and-limits)

## Getting started

1. Start YAiRO and choose your simulator in the Control Center.
2. Click **TV Director** in the footer of the Control Center. The director window opens and the TV director mode is running (the button shows `TV Director ●`).
3. Add the graphics you want as browser sources in OBS. Every graphic has its own URL, see [Adding graphics to OBS](#adding-graphics-to-obs).
4. Switch graphics on air in the director window.

To open the director right at the start, start YAiRO with the parameter `--director`. In Windows: right-click a YAiRO shortcut → **Properties** → add ` --director` at the end of **Target**, after the closing quote. The Control Center opens too, closing it still quits YAiRO.

Closing the director window ends the TV director mode. All data for the graphics (gap measurements, pit stops, start positions, events) is only collected while the director window is open. If you open it in the middle of a race, things like the start positions are not known (LMU gives the grid itself, so there they are). The data is saved per session, so after a crash or a restart of YAiRO you continue where you were, see [Saved session data](#saved-session-data). Tips for long races, also when you drive yourself: [Best practices](#best-practices).

The graphics are meant for spectating, e.g. as a race broadcaster in iRacing or as a spectator in an LMU online session. They also work while you drive yourself, but then the camera control is locked (see [Camera control](#camera-control)).

## The director window

<img src="media/director-window.png" width="900" alt="Director window"/>

- **Top bar**: connection status, the active [director preset](#director-presets), a camera button for the [favorite car](#favorite-car), replay buttons and **Hide overlays / Show overlays**. This hides all visible overlay windows (standings, relative, ...) and later shows exactly these again, so they don't get in the way of the broadcast. The state is saved in the preset. Closing the director always shows the overlays again.
- **On air** (left): one switch per graphic. A red dot and frame mean the graphic is on air. Red is used only for this, for the camera car in the driver list and for the OBS live badge.
- **Tabs** (middle, next to the on air switches):
  - **Live**: Battle, Driver gaps, [Close battles](#close-battles), Live lap and Events
  - **Graphics**: the settings of single graphics (Timing tower, Driver lower third, Favorite car, Rivals, Race clock, Onboard, Video feed, Classes, and in races Pit window, History charts and Stints). Each panel folds open with a click on its title, the app remembers which ones are open.
  - **Setup**: default camera, the [look of the graphics](#look-of-the-graphics), the OBS sources of all graphics and [scenes](#scenes) (URL, best source size, size calculator, position inside the source), OBS, car and helmet images and the Stream Deck / HTTP API
- **Drivers** (right): all cars with position, class, number, code, name, gap, interval, last and best lap and pit stops. The row of the camera car is tinted red. Above the list are the camera targets and the camera group selection. Buttons per driver:
  - Click on the row: point the in-game camera at this car
  - **A** / **B**: pick the battle pair (battle, head to head and lap times graphics)
  - Target: driver for the driver gaps graphic
  - Card: driver for the lower third
  - Star: favorite car
  - Swords: rival of the favorite car

The ⓘ button of each panel explains it in short. Below 1280 px window width the on air switches move above the tabs and the driver list, below 960 px everything is in one column.

## Graphics

All graphics have a transparent background. They are built for the reference size shown here and scale themselves to any OBS source size with the same aspect ratio.

The order is the same as in the director window: graphics you switch often come first (driver related), then graphics that are usually on all the time, and at the end the ones you show once per session (intro, grid / result).

<table>
  <tr><th><img src="media/battle.png" width="410" alt="Battle"/><br/>Battle</th><th><img src="media/lower-third.png" width="354" alt="Driver Lower Third"/><br/>Driver Lower Third</th></tr>
  <tr><th><img src="media/head-to-head.png" width="386" alt="Head to Head"/><br/>Head to Head</th><th><img src="media/lap-times.png" width="381" alt="Lap Times"/><br/>Lap Times</th></tr>
  <tr><th><img src="media/camera-car.png" width="450" alt="Camera Car"/><br/>Camera Car</th><th><img src="media/live-lap.png" width="371" alt="Live Lap"/><br/>Live Lap</th></tr>
  <tr><th><img src="media/class-leaders.png" width="239" alt="Class Leaders"/><br/>Class Leaders</th><th><img src="media/race-control.png" width="251" alt="Race Control"/><br/>Race Control</th></tr>
  <tr><th><img src="media/onboard.png" width="262" alt="Onboard"/><br/>Onboard</th><th><img src="media/pit-window.png" width="135" alt="Pit Window"/><br/>Pit Window</th></tr>
  <tr><th><img src="media/rivals.png" width="318" alt="Rivals"/><br/>Rivals</th><th><img src="media/session-intro.png" width="470" alt="Session Intro"/><br/>Session Intro</th></tr>
  <tr><th colspan="2"><img src="media/position-chart.png" width="672" alt="Position Chart"/><br/>Position Chart</th></tr>
  <tr><th colspan="2"><img src="media/stint-pace.png" width="504" alt="Stint Pace"/><br/>Stint Pace</th></tr>
</table>

| Graphic | URL path | Reference size | Shows |
|---|---|---|---|
| Battle | `/director/battle` | 1000 × 200 | The A/B pair: class positions, manufacturer logos, helmets and cars (iRacing), codes, the gap and its trend ("closing 0.3 s / lap", laps until the gap is closed). The trend line can be switched off in the Battle panel. |
| Driver Gaps | `/director/gaps` | 1120 × 200 | The focus driver with the car ahead and behind in the class, gaps and trends. The trend shows how the gap changes per lap: `+0.250s / lap` = the gap grows, `-0.250s / lap` = it shrinks. No colors, because a growing gap is good to the car behind and bad to the car ahead. P1 only shows the car behind, the last car only the car ahead. The neighbors change with overtakes. |
| Head to Head | `/director/compare` | 1000 × 380 | The A/B pair: best, last and average lap (the better one green), stint length and pit stops |
| Lap Times | `/director/laps` | 1000 × 660 | The last laps of the A/B pair as bars (longer = faster), pit laps marked, difference per lap. Number of laps (2 to 10) in the Battle panel. |
| Driver Lower Third | `/director/lowerThird` | 900 × 160 | Position, number, flag, name, team, manufacturer logo, class (multiclass only), car, license and iRating (iRacing only). In races also the start position and the positions gained, e.g. "Started P8 · ▲ 3" |
| Camera Car | `/director/cameraCar` | 1080 × 160 | The car on camera with the gap ahead and behind, last and best lap, stint and pit stops. In races the positions gained since the start next to the position. LMU: energy left small below the last column. |
| Class Leaders | `/director/classLeaders` | 600 × 480 | The leader of each class with the gap to second, the fastest lap of the class and the strength of field |
| Timing Tower | `/director/tower` | 480 × 1080 | Classification like on TV, see [Timing tower](#timing-tower) |
| Event Banner | `/director/banner` | 900 × 160 | Race events, see [Events](#events-and-the-event-banner) |
| Session Bar | `/director/sessionBar` | 1100 × 80 | Session, track, race clock with progress, temperatures, weather, time of day and flag in one line (see [Race clock](#race-clock)). Always the same width, a long track name is shortened with "…" |
| Race Control | `/director/raceControl` | 600 × 380 | The last 6 events as a feed |
| Track Map | `/director/trackmap` | 800 × 450 | All cars on the track map. Battle pair, camera car and favorite are drawn larger with their code, cars in the pits are faded. A checkered line marks start/finish, with arrows for the driving direction next to it (**Graphics** tab, **Track map**, can be switched off). |
| Radio | `/director/radio` | 760 × 150 | Who is talking on the radio right now (iRacing only, see below) |
| Onboard | `/director/onboard` | 640 × 180 | Telemetry of the camera car: gear, speed, rpm bar, throttle and brake where available, P2P (see "Onboard") |
| Video Feed | `/director/videoFeed` | 640 × 360 | Webcam of the driver on camera, with a border in the accent color (see [Video feed](#video-feed)) |
| Live Lap | `/director/liveLap` | 900 × 180 | Running lap of the camera car (or a picked car): time, delta, sector boxes in purple/green/yellow and, outside of races, the projected class position (see "Live lap") |
| Position Chart | `/director/positionChart` | 1600 × 600 | Class position of the history cars lap by lap (or over the race time), P1 on top, pit laps as dots (see "History charts") |
| Stint Pace | `/director/stintPace` | 1200 × 500 | Lap times of the first history car in the running and the previous stint, with the trend per stint, e.g. "+0.08 s/lap" |
| Team Car | `/director/teamCar` | 1200 × 220 | Everything about the favorite car: position, gaps ahead and behind with trend, stint, stops, laps, the drivers of the car and the next stop (see [Favorite car](#favorite-car)) |
| Restart Order | `/director/restart` | 1000 × 600 | iRacing: the cars behind the pace car, under caution (Restart order) and before the start (Starting order, two rows when the grid has two). Free pass, Waved around and End of line next to the cars. Empty while nobody is behind the pace car. See [Restarts](#restarts-iracing). |
| Rivals | `/director/rivals` | 1000 × 320 | The favorite and up to three rivals: gap to the favorite, change per lap, laps since the stop, stops, optional EFF column |
| Conditions | `/director/conditions` | 1200 × 400 | Track and air temperature over the race, cautions as yellow bands, track wetness and rain as strips below |
| Stint History | `/director/stints` | 1600 × 160 | Time line of all stints of one car, one color per driver, with laps, average lap and standing time of the stops. Below the drive time of each driver (see "Stints") |
| Pit Window | `/director/pitWindow` | 800 × 200 | Where the pit window car would rejoin after a stop now: class position, gap to the car ahead and behind (see "Pit window") |
| Replay Badge | `/director/replay` | 240 × 80 | A "Replay" badge. Only visible while a replay plays, even when on air. |
| Session Intro | `/director/intro` | 1200 × 520 | Session type, track, layout, location, length, turns, laps or duration, temperatures, sky, rain, track state, wind, cars and strength of field per class |
| Grid / Result | `/director/classification` | 1920 × 1080 | Full screen. Before the start "Starting grid", after the chequered flag "Result", in between "Standings". The starting grid also shows the team, or the car in races without teams. Uses the main class of the tower. More than 20 cars are shown in two columns. |

Driver **codes** are three letters like on TV (usually from the last name) and stay the same for a driver during the session.

### Battle and trend

The battle pair is picked with **A** and **B** in the driver list. Which car is ahead comes from the track position, not from A or B. The gap is measured at 200 timing lines per lap, so it is updated all the time, not only at the finish line. Once per lap of the car behind, a gap sample is stored. The trend uses the last laps (1 to 10, default 3, set in the Battle panel) and shows how much the gap changes per lap and when the car behind will catch up. The panel also lists the gap per lap.

### Live race order

The sims update positions only at the start/finish line. During a race, the director keeps its own order from the timing lines, so positions in the tower, battle and gaps change right after an overtake. A position only changes when the attacker is clearly ahead (0.15 s) at a timing line, side by side is not yet an overtake. The order stays live until each car is at the finish: finished cars keep their place from the line, the cool-down lap does not count. In iRacing the official result takes over a few seconds after the end of the race, LMU has it right from the chequered flag. Before the start the positions of the sim are used.

## Scenes

Scenes are full 16:9 pages with all graphics at fixed places, for a single OBS source instead of one per graphic. On air is still switched per graphic. Graphics that are off take no space. The position setting of single graphics does not apply in scenes.

<table>
  <tr><th><img src="media/scene-race.png" width="800" alt="Race Broadcast scene"/><br/>Race Broadcast</th></tr>
</table>

| Scene | URL path | Layout |
|---|---|---|
| Race Broadcast | `/director/scene/race` | Tower left, banner top, battle, gaps and lower third bottom center, track map, video feed, replay badge and radio top right |
| Battle Focus | `/director/scene/duel` | For the A/B pair: big battle on top, head to head and lap times at the bottom, track map with the pair, session bar top left |
| Multiclass / Endurance | `/director/scene/endurance` | Tower, session bar, class leaders, track map, race control feed, battle, gaps, lower third and camera car |

In all scenes, the session intro and the grid / result graphic cover the whole page when they are on air.

## Adding graphics to OBS

All graphics are served by YAiRO itself at `http://127.0.0.1:4380`, for example `http://127.0.0.1:4380/director/tower`. The copy button of each graphic in Setup copies the URL.

1. In OBS add a **Browser** source with the URL of the graphic.
2. Enter the size in the **properties of the source** (width and height), do not resize the source by dragging it. The graphic fits itself completely into the source and stays sharp, because the page renders at the source size.
3. The size shown in Setup is the best fit. Any size with the same aspect ratio works, e.g. half or double. The **size calculator** next to it computes width and height for a scale in percent. The scale is saved in the preset and only changes the numbers shown, not the graphic.
4. If the source has a different shape, there is free space. The **align** buttons in Setup (left/center/right, top/middle/bottom) decide where the graphic sits in it. This applies immediately, without touching OBS.
5. Keep **Page permissions** in the source properties on the default (**Read access to OBS status information**). The [video feed](#video-feed) and all scenes show pages of other sites. With more rights such a page could switch your scenes or stop your stream.

For scenes, use one browser source with the size of your canvas, e.g. 1920 × 1080 or 3840 × 2160.

Graphics fade in and out on their own when you switch them on or off air. A graphic that is on air but has nothing to show (e.g. the battle graphic without a pair) stays empty. When YAiRO is started after OBS, the pages connect on their own.

## Camera control

The driver list shows iRating and safety rating of the current driver (iRacing only) and in races the positions gained since the start (+/-). Click a driver in the driver list to point the in-game camera at that car. The camera group (e.g. TV, cockpit, chase) can be switched above the driver list. The favorite button in the top bar and the API do the same.

- **iRacing**: all camera groups of the session except the scenic ones. iRacing switches to its scenic camera while the car is not on track. The list then keeps your camera and shows "Scenic active" next to it.
- **LMU**: Cockpit, Nosecam, Swingman and TV (trackside cameras).
- **While you drive yourself**, the camera can't be switched: the selection is disabled and all camera commands (also from the API) are ignored. The in-game camera stays on your driving camera. If a teammate drives your car, the camera is free.

- **Special cameras** next to the camera group: **Incident** (the car of the last incident, iRacing picks it), **Leader** (overall P1) and **Most exciting** (iRacing picks the car with the most action). LMU only has **Leader**.
- **Default camera**: a camera group that is set once when the director starts and at each new session, e.g. TV1. After that the group you pick counts. Saved in the preset, one per simulator. It is also set if you pick a car while the simulator shows a camera that is not in the list (e.g. Scenic). Without a default camera the last one is used.
- **Clean feed** (iRacing): the button **Hide iRacing UI** in the top bar hides iRacing's own overlays (standings, chat, ...) in the game picture. The button shows the real state, also if you switch it in iRacing.

The car on camera is highlighted in the timing tower and used by the lower third ("follow the camera"), the camera car graphic and the overtake filter.

## Events and the event banner

The director detects race events by itself:

| Event | When |
|---|---|
| Fastest lap | New fastest lap of a class (all sessions) |
| Overtake | Position gain in a race between cars on track. Not for P1 (that is "new leader"). If a car passes several cars at once (e.g. after an accident), they are stacked in one event: the banner shows "Passes ABC · DEF" and "+2", from 4 cars on "Passes 4 cars". The race control feed always lists all cars, its entries wrap onto more lines if needed. More passes of the same car within 3 seconds join this event, also while it is shown in the banner. |
| New leader | New class leader, whatever the reason. While the first car stands in the pits, the event waits until the leader is on track |
| Pit stop | A car enters the pit lane, and leaves it again with its time in the pit lane, its standing time in the pit stall and its new position. A pit lane time faster than all earlier stops of the class shows as **Fastest stop**. A change of the tire compound during the stop shows as e.g. **on Wet**. |
| Incident | A car on track is far slower than the cars of its class in the same part of the track (**Slow car**), stands still on the track (**Stopped car**) or is slow or stands off the track (**Off track**, iRacing only). More cars at the same place within 5 seconds join one event (**Incident** with all cars). The location is the third of the lap ("S2"), the sims give no sector or corner names. Races under green only: not under caution or red flag, not after the chequered flag, not in the pits. The track map graphic lets the car blink yellow, the driver list shows a warning sign. |
| Flag | Caution, red flag, final lap, chequered flag, **ONE TO GO** (one lap to the restart, iRacing). Green only at the race start and at a restart after a caution or red flag. Local yellows are not shown. |
| Laps to go | "5 laps to go" when the overall leader starts the lap with that many laps left. Number set in the event settings (2 to 20, default 5), optionally also at each lap after (4, 3, 2). The last lap is the final lap flag. Lap races only: iRacing gives no lap estimate in timed races. Only counts the director saw live, so it does not report old counts when started late. |
| Winner | The first car of its class finishes under the chequered flag |
| Retired | A car is out of the race |
| Driver change | Another driver drives the car, e.g. in a team race: "Driver change · Mueller → Schmidt". Races only. |
| Lucky dog, wave around, end of line | iRacing under caution: a car gets the free pass (**Lucky dog**), is waved around (**Wave around**) or has to go to the back (**End of line**). Cars with the same within 10 seconds join one event ("Also DEF · GHI"). Each car once per caution. |

Each event type has a mode in the event settings:

- **Auto**: goes into the event banner on its own
- **Suggest** (default): only listed in the event log of the director window, with a **Show** button that puts it into the banner
- **Off**: ignored

More settings: overtakes only up to a class position (default P10), overtakes only if the car on camera is involved, a cooldown per pair of cars (default 30 s, 0 = off: if the same two cars swap positions again within that time, in either direction, no new event is made, so a side-by-side fight does not flood the banner), and how many seconds an event stays in the banner (3 to 20, default 6). Events wait in a short queue (up to 5) if several come at once. Auto events and the Show button only work while the **Event Banner** graphic is on air. The log keeps the last 50 events, the Race Control graphic shows the last 6.

## Instant replay

In iRacing every event in the log has a **Replay** button. iRacing jumps a few seconds before the event, points the camera at the event car and plays the scene. Then it goes back to live by itself and the camera returns to the car and camera group from before the replay. The **Replay** graphic shows its badge during the replay on its own.

- While the replay plays, the header of the director window shows **LIVE** with the seconds left. Click it to go back to live at once.
- **Mark** (header) adds a mark to the event log for the current moment and the car on camera, e.g. for a spin that no detection finds. Marks never go into the banner or the Race Control graphic.
- **Highlights**: tick events in the log, then **Play highlights** plays them one after the other, oldest first, and goes back to live after the last one. Good for a caution or after the race.
- No live events cover the replay: the event banner waits and shows queued events after the replay.
- Replay settings (saved in the preset): seconds before the event (0 to 30, default 6), length of the replay in seconds of race (3 to 60, default 12), slow motion (half speed, the replay then takes twice as long) and **Lower third shows the event car** (on by default, only if the lower third is on air).
- Only events of the current session can be replayed, and not while you drive.
- If you go back to live in iRacing yourself, the director notices it and ends the replay.
- In online sessions the graphics follow the replay, see [Graphics follow the picture](#graphics-follow-the-picture).
- Replay files (iRacing offline replay): the data follows the replay. After each jump in the replay the director starts its gap measurements, pit stops and start positions again from that moment, and reports no events for the jump.

## Graphics follow the picture

iRacing only, while you watch (not while you drive). The broadcast graphics show the race at the moment of the picture:

- **Watching live**: iRacing's picture is about 1 second behind its data. The graphics wait for the picture, so the tower and the track map match what you see.
- **Replay** (instant replay of the director, or rewinding or pausing in iRacing): the graphics show the moment of the replay. The tower and the session bar show a **Replay** badge (setting "Replay" when graphics follow a replay in the tower settings). Graphics with data only the live moment has (live lap, onboard, pit window, driver gaps, lap times, head to head) hide during the replay. The battle graphic shows the gap of that moment, without the trend.
- **Older than the record**: the director records the race while it runs, every half second for the last 30 minutes and every 10 seconds before that, also in the [saved session data](#saved-session-data). For a moment before that, e.g. before the director was opened, the graphics about one moment hide (battle, driver gaps, head to head, lap times, camera car, class leaders, session bar, track map, pit window, live lap, onboard). The tower stays and shows the live race with a yellow **Live** badge. Lower third, event banner, race control, charts and the other graphics stay.
- The director window, the events and the HTTP API always use the live data.
- Only the broadcast graphics follow the picture, the normal overlays always show live data.

## Close battles

The **Close battles** panel lists all close fights in the field, so you find the action without searching the driver list. It only fills while a race runs.

- One row per battle: class color, class positions ("P4 / P5"), codes, the gap and its trend per lap (green = the car behind closes in, laps set in the Battle panel). The fight for the class lead is marked with **Lead**.
- Several cars in a row, each within the max gap, form a train: "P4-P7 · 4 cars". The arrow opens the single gaps. The codes, gap and buttons of a train are those of its closest pair.
- Click a row: camera to the attacker (the car behind). Swords button: set the pair as battle pair (A/B). Target button: driver gaps for the attacker.
- **Max gap** (0.2 to 3.0 s, default 1.0), **Lapped cars** (off by default) and **Sort by gap** (else class order, then position) are saved in the preset.
- Only cars of the same class count. A car of another class is traffic, not a battle. Cars in the pits are left out.
- The trend starts again when the car ahead changes, so right after an overtake it is empty for a few laps.

## Race clock

The session bar shows the race clock, set in the **Race clock** panel:

- Races of at least the set length (default 3 hours) show **Hour 13 / 24** with the time left, shorter timed races the race time and the length (**1:24:51 / 2:00:00**), lap races the laps. A thin bar below shows the progress. "5 to go", "Final lap" and "Finished" stay as before.
- The lap or race time with the bar can be switched off, e.g. when the timing tower shows it already.
- **Time of day** at the track with a sun or moon (can be switched off). It follows the game time, also when iRacing runs the time faster.
- **Sunrise in ~1:10 / Sunset in ~1:10** (iRacing, off by default, small below the time of day): from the position of the track and the date of the event. iRacing does not give the time zone, it is estimated from the longitude and can be off by an hour or more (summer time, Spain, Portugal). The panel shows the time zone used and the sunrise and sunset times; if they do not match the sky, correct the time zone for this track. The correction is saved in the preset per track.
- LMU and tracks without sun data: night is 20:00 to 07:00, no sunrise or sunset text.
- The race time comes from the clock of the sim. In iRacing it starts at the green flag, the session itself starts earlier.

## Restarts (iRacing)

For oval races with a pace car. The **Restart Order** graphic shows the order behind the pace car as iRacing reports it: from the caution on (single file, rows from 1), and before the start as the grid (two rows on a double file start). Cars in the pits are not in the line, iRacing gives them their place back at the green flag. Free pass, wave around and end of line come from iRacing too. The graphic hides while nobody is behind the pace car, so it can stay on air. It is a live graphic: in a replay it hides (see [Graphics follow the picture](#graphics-follow-the-picture)).

Checked live in a caution and at a start. Lucky dog and wave around were not in that race yet, they are checked against the iRacing documentation only.

## Timing tower

The tower shows the classification of a main class. Settings in the Timing tower panel:

- **Value**: interval, gap to leader, last lap, best lap, pit stops, positions gained since the start, tire compound or push-to-pass (seconds left, yellow while active; only in races of series with push-to-pass, e.g. IndyCar on road courses) or energy (LMU: virtual energy in % with a bar, liters for cars without it, and the laps left)
- **Main class**: which class is on top (default: strongest class)
- **Classes**: *Mixed* shows the main class plus the top cars of each other class (number per class set separately), *One class* shows only the main class
- **Rows**: total number of rows (5 to 26)
- **Rotate through all classes**: switches the main class every few seconds (5 to 120)
- **Lap time after each lap**: when a car crosses the line, its new lap time slides out to the right of its row for a few seconds (2 to 15, default 5). Purple = fastest lap of the class, green = personal best. Not in the pits. Fits into the 480 px of the tower source.
- **Header**: session, lap or time and the flag on top of the tower (on by default). Switch it off if the session bar shows the same. The Replay / Live badge and the flag of the tower go with it; the session bar has both too.
- **"Replay" when graphics follow a replay**: badge in the tower and session bar while they show a replay moment (on by default, see [Graphics follow the picture](#graphics-follow-the-picture)).
- **Team names in team races**: the team name replaces the driver code (off by default). The tower keeps its width, long team names are cut with "…". iRacing says if it is a team race, in LMU it shows as soon as a car had a driver change.
- **Strength of field**: "SOF 2.4k" below the header, or in each class header with more classes. From the iRating of the current drivers (in team races not the team average iRacing uses). Not in LMU.
- **Elapsed time (lap races)**: time since the green flag below "Lap x / y". Only if the director saw the start (or restored it from the saved session data).
- **"Laps to go" in the header** (default on): "5 to go" instead of "Lap 46 / 50", then "Final lap". Also in the session bar. **From laps left** sets when it starts (2 to 99, default 5), independent of the laps to go banner.

The header shows the session and "Lap x / y" in lap races or the remaining time in timed races, then "Final lap" and "Finished". A thin bar shows the current flag. Position changes move the rows smoothly and light up green or red.

After the chequered flag, each car that crosses the line shows a chequered flag instead of its value, also when it parks in the pits or leaves the server afterwards. Lapped cars that cross the line just before the leader still have to finish their next lap.

In qualifying the tower never shows **Pit** or **Out**, so the times and gaps of drivers who are done stay visible.

The car on camera and the favorite are highlighted and always visible: if they are further back than the rows shown, they replace the last row of their class.

## Classes

The Classes panel sets the order and the shown name of the classes for all graphics (tower, class leaders, ...). Without an own order the strongest class comes first. The settings are saved in the preset by the class name of the sim, so they also apply to later sessions with the same classes. Example: show "IMSA23" as "GT3", or put GTP before P217.

## Favorite car

Mark a car with the star button. Then:

- The camera button in the top bar (and `POST /camera/favorite`) jumps to it
- Per event type, events of this car can always go into the banner, even if the type is set to Suggest or Off or filtered out. This also counts if the favorite is the other car of an event (e.g. it gets overtaken).
- It is highlighted yellow in the timing tower and always visible there (can be switched off)
- It is drawn larger on the track map
- **Driver gaps follow the favorite** while no focus driver is set (on by default). A focus driver picked with the crosshair button wins.
- **Camera back to the favorite**: after the set seconds on other cars (0 = off, at least 5), the camera goes back to the favorite. Changing to the favorite yourself stops the countdown. The top bar shows the countdown and a **Hold** button that keeps the camera where it is until you click again (also `cameraHold` in the [HTTP API](#general-state)). No return during a replay or while you drive.

### Team Car graphic

Shows the favorite car with the team name on top: class position, gap ahead and behind (with the trend per lap from the driver gaps), laps and time in the stint, stops, last and best lap.

- **Drivers of the car**: all drivers seen in the car in this session with their drive time, the driver in the car highlighted. iRacing and LMU only give the driver in the car, not the whole entry list. Add the other names by hand in the Favorite car panel; they are saved in the director preset per car number and shown dimmed until they drive. The driver in the car is found by the name, so enter it as the sim shows it.
- **Energy 62% · ~7 laps** (LMU): energy left and laps until it is empty, at the bottom.
- **Pit in ~N laps**: in LMU the laps until the energy is empty. Otherwise (iRacing, or before LMU has a clean lap) the mean length of the full stints of this car so far minus the laps of the running stint. Only in races, and hidden when the car reaches the finish without the stop.
- **Rejoins P5**: when the pit window prediction runs for the favorite (see [Pit window](#pit-window)).

### Rivals

Pick up to three rivals with the swords button in the driver list (a fourth replaces the oldest). The Rivals panel lists them and removes them again. The **Rivals** graphic shows:

- the gap of each rival to the favorite, + = behind, - = ahead
- the change per lap from the view of the favorite: green = the rival drops back, red = it comes closer or pulls away
- laps since the last stop and the number of stops
- **EFF** (setting in the Rivals panel, off by default): the gap with the open stops counted in. A rival with one stop less still has to come in, so the pit loss is added to its gap. Uses the learned pit loss of the class, else the one entered in the Pit window panel. Shown only when a pit loss is known.

Rivals are drawn larger on the track map. Their events go into the banner as normal, not like the favorite's.

## Onboard

For onboard cameras: gear, speed and an rpm bar of the camera car, like on TV. Switch it on air yourself when you use an onboard camera.

- **iRacing, other cars**: gear and rpm come from the sim. The speed is measured from the movement of the car and is a little behind. No throttle and brake, iRacing only sends them for your own car.
- **iRacing, own car while you drive**: all values, including throttle and brake.
- **LMU**: gear, rpm, speed, throttle and brake.
- The rpm bar needs the highest rpm of the car. For other cars YAiRO learns it during the session, so the bar appears after about 10 seconds. Until then the graphic shows the rpm as number. YAiRO keeps the learned values with the session data, so after a restart the bar is there at once.
- Speed in km/h or mph (setting in the "Onboard" panel).
- When you watch in iRacing, the picture is about one second behind the live data. The graphic waits for the picture, so the values match what you see.
- During an online replay the graphic is hidden. iRacing keeps sending the live values then, they would not fit the picture.

## Video feed

Shows the webcam of the driver on camera. In a team race every driver shares a webcam over a site like [VDO.Ninja](https://vdo.ninja), and you enter the address of each feed once. The graphic then follows the camera and every driver change.

1. Open **Graphics**, **Video feed** and pick a driver from the list. The list has the current driver of every car and all drivers seen in the car of the stint history. Enter other drivers by their iRacing customer ID, e.g. teammates who have not driven yet.
2. Paste the address of the feed. YAiRO checks if the site allows to be shown inside another page.
3. Enter a name if the graphic should show a nickname. Empty = the name of the sim.
4. Add `/director/videoFeed` to OBS in any 16:9 size and switch **Video Feed** on air.

- iRacing drivers are found only by their customer ID. LMU has no driver IDs, there the name must match.
- **Show the driver name** puts the name into the lower left corner, with the class color. Off by default.
- **Keep connected while hidden** keeps the last feed running while the graphic is off air, a replay plays or a driver without a feed is on camera. It ends when a driver with another feed comes on camera. Without it the page connects again each time, and webcam sites often start with a low resolution then. Sound runs on too. Off by default.
- The graphic is hidden for drivers without a feed and during replays, because the webcam is always live.
- Any `http` or `https` page works, unless the site forbids to be shown inside other pages. Pop-ups and downloads of the page are blocked.
- Only the feed of the driver on camera is loaded, so it can take a moment to appear after a camera change.
- In OBS, switch off **Shutdown source when not visible** and **Refresh browser when scene becomes active** for this source. Both end the connection when OBS hides the source or changes the scene.
- Picture stays blurry: VDO.Ninja fits the resolution to the size of the graphic. Add `&scale=100` to the address.
- Sound comes with the feed if it has any. Mute it in the address of the feed (if the site can do that) or in OBS.
- The addresses are saved in the director preset. **An exported preset contains them**, and anyone with the address can usually watch the webcam.

## Live lap

Qualifying style timing for any car, not only your own: running lap time, sector times and the delta to a reference lap. The car is the camera car unless you pick one in the panel.

- **Sectors**: iRacing sends the sector borders of the track (2 to 4 sectors). LMU uses thirds of the lap for now.
- **Colors**: purple = best sector of the class, green = personal best, yellow = slower.
- **Delta**: to the fastest lap of the class or to the car's own best lap (setting). A lap only becomes a reference if the sim counts it as new best lap, so invalid laps are left out. YAiRO needs the whole lap measured, so "fastest lap of the class" means the fastest lap since the director runs. The panel shows the reference lap time. Before there is a reference, the graphic shows no delta.
- **Projected position** (practice and qualifying only): where the lap would put the car in its class, from the best laps of the other cars. In races the order comes from the positions, so it is left out.
- After the line the lap time stays for a few seconds (setting), then the new lap starts.
- **Ideal lap**: the panel shows the sum of the best sectors per class.
- All times come from the movement of the cars, about 0.01 s exact. They can differ a little from the sim's own times.

## Pit window

Shows where a car would rejoin in its class if it pitted now, e.g. "P5, 2.3 s behind DEF, 1.1 s ahead of GHI". The car is the favorite unless you pick another one in the panel.

- **Pit loss**: learned from the stops of each class during the race. YAiRO compares the time from shortly before the pit entry to shortly after the pit exit with the same stretch one lap earlier. The value comes from the faster ones of the last 10 stops, because a full pit lane only makes stops longer. Stops under caution are left out, and so are stops that take far longer than usual (repairs, penalties).
- **Before the first stop** of a class, enter the pit loss by hand in the panel. It is saved in the director preset per track and class, so it is there again on the next visit to the track. A learned value replaces it.
- **Extra seconds** add time to the pit loss, e.g. for a stop with tyres.
- **Track map**: the track map graphic shows a dashed ghost dot where the car would be after the stop (iRacing only, can be switched off).
- Only in races under green. The prediction is for a normal stop, without traffic in the pit lane or cold tyres.

## Stints

A stint is the time on track between two pit visits. The **Stints** panel (races only) lists the stints of one car: driver, laps, time, average lap (without the first lap of the stint), best lap and the stop after it (time in the pit lane, standing time in brackets). Below it the drive time of each driver, the running stint included. The car is the favorite unless you pick another one in the panel. The **Stint History** graphic shows the same car.

- Stints count from the green flag. If the director starts later, the first stint of each car is marked as incomplete.
- A stint ends at the pit entry, the next starts at the pit exit. A driver change without a seen pit visit (e.g. while the director was closed) also starts a new stint.
- iRacing can report the new driver a moment after the pit exit. Within a minute after the exit this still counts for the new stint.
- **Lower third after a driver change**: in the lower third settings, "Favorite driver change" shows the new driver of the favorite car for a few seconds (3 to 30, default 8), then the lower third returns to its normal driver. This also happens when the camera shows another car and "Follow the camera" is on: for these seconds the lower third names the favorite's new driver, not the car in the picture. Useful when the stream follows one team. The camera does not change, and the lower third has to be on air.
- **Drive time rules**: set a minimum and maximum drive time per driver in the panel (minutes, 0 = none, saved in the director preset). The panel and the graphic then show per driver e.g. "0:42:10 to min", "1:12:00 left" or "+0:03:20 over max". In iRacing team races the panel also shows the rules of the session (rule set, minimum and maximum number of drivers), but YAiRO does not use them, set the times by hand.
- Stints are part of the [saved session data](#saved-session-data).

## History charts

During races the director records every lap of every car (class position, lap time, pit lap, caution) and the conditions once per minute (temperatures, track wetness, rain, caution), from the green flag to the end of the race. Three graphics show it:

- **Position Chart**: one line per car, P1 on top, pit laps as dots, the code at the end of each line. The favorite has a thicker line. The x axis shows laps, or the race time (setting "Position chart axis" in the **History charts** panel, saved in the preset).
- **Stint Pace**: lap times of one car in the running and the previous stint, with a trend line per stint ("+0.08 s/lap" = the car gets slower by 0.08 s each lap, e.g. from tire wear). Pit laps, caution laps and laps clearly slower than usual (traffic, mistakes) are hollow and not in the trend.
- **Conditions**: track and air temperature, cautions as yellow bands. Below it a strip for the track wetness (iRacing only) and one for rain, brighter = wetter.

The **History charts** panel (races only) picks the cars of the Position Chart and Stint Pace, up to 6. The first car is the Stint Pace car. Without a choice the director takes the favorite with its class neighbors, else the battle pair, else the top 5 of the tower class. Add cars with the dropdown and remove them with ×, **Back to automatic** drops the choice.

- The charts update at most every 5 seconds.
- The history is part of the [saved session data](#saved-session-data). Laps while the director was closed are missing.

## Director presets

The director has its own presets, separate from the overlay presets and the same for all simulators. They work like the overlay presets: switch, create, duplicate, rename, delete, import and export in the top bar of the director window. Every change is saved at once.

A director preset holds:

- which graphics are on air and whether the overlays are hidden
- the position of each graphic in its OBS source and the size calculator scales
- battle trend laps and the number of laps in the lap times graphic
- all timing tower settings
- the lower third settings (follow camera, seconds after a camera change, new driver after a driver change)
- the axis of the position chart (laps or race time)
- the race clock settings and the time zone correction per track
- car and helmet image on/off per graphic
- the OBS scenes (button scenes, replay scene, transition, scenes for and after your stint, result scene and its mode). The OBS connection itself belongs to this PC and is not in the preset.
- favorite settings (with camera return and driver gaps follow the favorite), the EFF column of the rivals and all event settings
- the drivers entered by hand per car number
- the class order and class names

The battle pair, the focus driver, the lower third driver, the favorite car and the rivals are **not** saved, they belong to the current session.

Files are named `<name>.tv-director.yairo` and are stored next to the overlay presets in `%APPDATA%\YAiRO\presets\`. Director presets can only be imported in the director window, overlay presets only in the Control Center.

## Look of the graphics

The panel **Look** in the Setup tab sets the accent color of all OBS graphics: title tabs, the camera car in the timing tower, the session type, the race progress and the first car in the lap times graphic. The default is petrol `#2EC4B6`. The color is saved in the director preset, so each league can have its own. It is independent of the accent color of the Control Center. Text on the accent switches between dark and white by itself, so every color stays readable. Red, yellow, green and purple keep their meaning (flags, gained or lost positions, fastest lap).

## Car and helmet images (iRacing)

iRacing renders every car with its paint and every helmet itself. The director loads these images from the local iRacing service while iRacing runs, so they look exactly like in the sim. Paints from Trading Paints are used as soon as Trading Paints has downloaded them (folder `Documents\iRacing\paint`). A paint that arrives during the session shows within 30 seconds.

The images appear in these graphics:

| Graphic | Car | Helmet |
|---|---|---|
| Driver Lower Third | on the right (the graphic is then always 860 px wide, long names are cut with "…") | next to the name |
| Battle | in each card next to the code, towards the gap (the graphic is then always 994 px wide, source 1000×200) | next to the code |
| Head to Head | next to the name | next to the logo |
| Camera Car | next to the name | next to the logo |
| Onboard | next to the speed | next to the code |
| Grid / Result | small in each row, instead of the make logo | small in each row |

In the panel **Car & helmet images** you switch car and helmet on or off per graphic. It also shows for how many cars the images are loaded. Images are kept in `%APPDATA%\YAiRO\director-cache` and deleted after 30 days without use. **Open cache folder** opens this folder. **Clear cache** deletes all images, the ones of the current session are loaded again.

The file names show who an image belongs to: `<userID>_<type>_<hash>.png`, or `team_<teamID>_<type>_<hash>.png` for a car with a team paint. The user ID is the iRacing customer ID, the type is `CAR` or `HELMET`. The hash changes with the paint, the design or the car number, then the image is loaded again. LMU has no car images.

## OBS control

The director can switch OBS scenes itself, so you do not have to change between two programs. OBS 28 and newer have the needed obs-websocket built in: in OBS open **Tools → WebSocket Server Settings**, switch the server on and note port and password.

In the **OBS** panel of the director window:

- **Connection**: switch on **Connect to OBS**, enter host (`127.0.0.1` if OBS runs on this PC), port (default 4455) and password, **Save connection**. The connection is saved on this PC, the password encrypted with Windows, and it never goes to the window or the API. The director connects while it runs and tries again every 5 seconds if OBS is not there.
- **Scenes**: OBS scenes as buttons, the scene on air is marked. LIVE and REC show when OBS streams or records. With **Choose buttons …** you tick the scenes you want as buttons (e.g. only your `[S]` scenes, without nested sources). Ticked scenes also come first in the scene lists below. **Show all** goes back to all scenes.
- **Replay scene**: while a replay runs in the sim (from the event log, a mark or the sim itself), the director switches to this scene and back to the previous one afterwards. If you switch OBS yourself during the replay, the director leaves it there.
- **Transition to and from the replay**, e.g. a stinger: used for these two switches only, afterwards OBS has its previous transition again.
- **Scene while you drive**: when you get into your car, the director switches to this scene. When you get out, it switches to the **Scene after your stint**, or without one back to the previous scene. If you switch OBS yourself during the stint, the director leaves it there. Every time you leave the car counts, also a visit to the garage. Off by default.
- **Result scene after the flag**: some seconds after the chequered flag (default 10) the director switches to it (**Auto**), or the button lights up in the panel and in the top bar (**Suggest**, default), or nothing happens (**Off**). Once per session.

Scene choices are saved in the director preset. Scene buttons can also go on a Stream Deck, see `POST /obs/scene/<name>` below.

## Stream Deck / HTTP API

The director can be controlled over HTTP, e.g. from a Stream Deck with [Bitfocus Companion](https://bitfocus.io/companion) ("Generic HTTP" module). Base URL: `http://127.0.0.1:4380/api/director`

- `GET` reads values.
- `PATCH` changes values. The JSON body has only the fields that should change, everything else stays as it is. An empty body changes nothing.
- `POST` runs an action, e.g. a replay.

Requests only work while the director window is open (otherwise `409`), except `GET /state`, which always works. Requests from other web pages in a browser are rejected (`403`).

| Request | Content |
|---|---|
| `GET` / `PATCH /graphic/<id>` | [One graphic](#graphics-fields): on air and all its settings |
| `GET` / `PATCH /graphic` | Several graphics at once. The body has the ids with their fields inside. |
| `GET` / `PATCH /settings` | [Settings that belong to no single graphic](#general-settings) |
| `GET /state` | Current state: graphics on air, general state, camera car, banner, replay, OBS, pit window and live lap data |
| `PATCH /state` | [Favorite, rivals and general switches](#general-state) |
| `GET /cars` | Cars and classes with `carIdx` and `classId` |
| `GET /events` | Event log, newest first |
| `GET /preset` | Director presets and the active one |
| `POST /preset/<name>` | Switches the director preset, name URL-encoded. If two presets have the same name, use the `id` from `GET /preset`. |
| `POST /camera` | [Camera](#camera) to a car or a special target |
| `POST /event/latest/show` | Newest event into the banner |
| `POST /replay/event/<id>` | Event as instant replay (iRacing), `<id>` from `GET /events` |
| `POST /replay/latest` | Newest event that can be replayed |
| `POST /replay/highlights` | Plays all ticked events one after the other |
| `POST /replay/mark` | Mark for the current moment and the car on camera |
| `POST /replay/live` | Stops the replay, back to live |
| `POST /obs/scene/<name>` | OBS scene on air, name URL-encoded (`Race%20Cam`). Error 409 if OBS is not connected or has no such scene. `GET /state` lists the scenes under `obs`. |

The normal overlays have [their own API](../../README.md#http-api).

### Examples

| Goal | Request | Body |
|---|---|---|
| Tower on air with gaps and 15 rows | `PATCH /graphic/tower` | `{"onAir": true, "mode": "gap", "maxRows": 15}` |
| One button for on and off | `PATCH /graphic/battle` | `{"onAir": "toggle"}` |
| Next tower value | `PATCH /graphic/tower` | `{"mode": "next"}` |
| Closest battle on air, lower third off | `PATCH /graphic` | `{"battle": {"cars": "closest", "onAir": true}, "lowerThird": {"onAir": false}}` |
| Live lap of car 7, then back to the camera car | `PATCH /graphic/liveLap` | `{"car": "7"}`, then `{"car": null}` |
| Hide or show the normal overlays | `PATCH /state` | `{"overlaysHidden": "toggle"}` |
| Banner for 8 seconds | `PATCH /settings` | `{"events": {"bannerSec": 8}}` |
| Camera to the closest battle | `POST /camera` | `{"target": "closestBattle"}` |

### Values

- **Switches** take `true`, `false` or `"toggle"`.
- **Choices** take one of their values or `"next"`.
- **Cars** are car numbers as text, e.g. `"7"`. If two cars have the same number, use `{"carIdx": 3}` with the `carIdx` from `GET /cars`.
- `null` clears a car or sets it back to automatic.
- **A wrong field or value** gives an error (`400`, unknown car `404`) that names the problem. Then nothing of the body is changed.
- The answer has the names of the changed fields under `changed` and the values after it under `current`.
- Changes are saved in the active director preset, like in the director window. Cars, trend lines, the main class, `extraSec` and the general state except `overlaysHidden` are not part of the preset.
- Tools without `PATCH` can send the same body with `POST`.

### Graphics fields

Every graphic has `onAir`, `alignX` (`left`, `center`, `right`) and `alignY` (`top`, `middle`, `bottom`). `lowerThird`, `battle`, `compare`, `cameraCar`, `onboard` and `classification` also have the switches `carImage` and `helmetImage`. The director window lists all fields with their allowed values under **Setup**.

| `<id>` | More fields |
|---|---|
| `battle` | `cars` (two cars, `"closest"` or `null`), `trend`, `trendLaps` |
| `compare` | `cars` as in `battle` |
| `laps` | `cars` as in `battle`, `lapCount` |
| `gaps` | `car`, `trend`, `followFavorite`, `trendLaps` |
| `lowerThird` | `car` (not used with `followCamera`), `followCamera`, `showSec`, `showDriverChange`, `driverChangeSec` |
| `tower` | `mode` (`interval`, `gap`, `last`, `best`, `pits`, `positions`, `tires`, `p2p`, `energy`), `classId` (main class, `"next"`, `null` = strongest), `classView` (`mixed`, `single`), `maxRows`, `otherClassCars`, `classRotation`, `classRotationSec`, `sof`, `elapsed`, `lapsToGo`, `lapsToGoFrom`, `lapFlyout`, `lapFlyoutSec`, `teamNames`, `replayBadge`, `header` |
| `sessionBar` | `raceClock`, `timeOfDay`, `sunTimes`, `hoursFrom`, `lapsToGo`, `lapsToGoFrom`, `replayBadge` |
| `trackmap` | `directionArrows`, `pitGhost` |
| `pitWindow` | `car` (`null` = favorite), `extraSec` |
| `liveLap` | `car` (`null` = camera car), `reference` (`class`, `own`), `holdSec` |
| `onboard` | `speedUnit` (`kph`, `mph`) |
| `videoFeed` | `showName`, `keepConnected` |
| `stints` | `car` (`null` = favorite), `minDriveMin`, `maxDriveMin` |
| `positionChart` | `cars` (up to 6, `null` = automatic), `axis` (`laps`, `time`) |
| `stintPace` | `cars` as in `positionChart`, the first is the Stint Pace car |
| `rivals` | `effectiveGap` |
| `cameraCar`, `classLeaders`, `banner`, `raceControl`, `radio`, `conditions`, `teamCar`, `restart`, `replay`, `intro`, `classification` | None |

Some values belong to several graphics and change for all of them: the battle pair (`battle`, `compare`, `laps`), the history cars (`positionChart`, `stintPace`), `trendLaps` (`battle`, `gaps`), `lapsToGo`, `lapsToGoFrom` and `replayBadge` (`tower`, `sessionBar`). One request can't set them to different values.

`"closest"` looks in the main class of the tower if it has one, else in the whole field. The max gap and lapped cars setting of the [Close battles](#close-battles) panel apply.

### General state

| Field | Meaning |
|---|---|
| `favorite` | Favorite car, `null` = none |
| `rivals` | Rivals of the favorite, up to 3, `[]` = none. The list replaces the old one. |
| `cameraHold` | Holds the camera, no return to the favorite |
| `overlaysHidden` | Hides the normal overlays |
| `simUiHidden` | Hides iRacing's own UI (clean feed), iRacing only |

### Camera

The body has either a car, `{"car": "7"}`, or a target, `{"target": "favorite"}`.

| `target` | Camera to |
|---|---|
| `favorite` | Favorite car |
| `closestBattle` | Attacker of the closest battle |
| `leader` | Leader |
| `incident`, `exciting` | Incident, most exciting car (iRacing only) |

### General settings

The body has groups with their settings inside, e.g. `{"events": {"pit": "auto"}, "graphics": {"accentColor": "#2ec4b6"}}`. `GET /settings` shows all of them with the current values.

| Group | Settings |
|---|---|
| `graphics` | Accent color of the graphics |
| `camera` | Default camera group per simulator |
| `battleFinder` | Close battles list |
| `favorite` | Events of the favorite, tower highlight, camera return |
| `events` | Mode of each event type (`auto`, `suggest`, `off`), filters, banner time |
| `replay` | Length, slow motion and lower third of instant replays |
| `obs` | Scenes the director switches |

## Differences between iRacing and LMU

| | iRacing | LMU |
|---|---|---|
| Camera groups | All groups of the session (without scenic) | Cockpit, Nosecam, Swingman, TV |
| Lower third | With license and iRating | Without ratings. LMU does not provide driver or safety rank locally. |
| Radio graphic | Shows who is talking | Never shown, LMU provides no radio data |
| Race clock | Length and time from the sim | Length = race time plus time left. Time of day works, no sunrise or sunset. |
| Graphics follow the picture (live delay, replays) | Supported | Not available. LMU gives no time of the picture. |
| Replay badge | Only in real replays (not while watching live) | Works. In a replay the data of LMU stands still, so the tower and other graphics show the state from before the replay. In a loaded replay file that is the state before the start. |
| Instant replay, marks, highlights | Supported | Not available yet |
| Onboard throttle and brake | Own car only | All cars |
| Video feed | Drivers found by customer ID | Drivers found by name |
| Live lap sectors | Sector borders of the track | Thirds of the lap |
| Pit window ghost on the track map | Supported | Not available yet (the LMU map has no lap position) |
| Incident "off track" | Supported | Not available, LMU reports no off-track state. Slow and stopped cars work. |
| Saved session data | Found by the session ID in online sessions | LMU has no session ID. A new event with the same track and settings looks like the old session. If you open the director there later than the saved time, the old data comes back, use **Discard**. |
| Track map | Bundled iRacing track maps | Track outline from LMU itself. The start/finish line appears once a car is on track. |
| Special cameras | Incident, Leader, Most exciting | Leader only |
| Clean feed | Hides iRacing's UI | Not available |
| Tire compound | Names from the session's tire list. Not shown in offline replays, iRacing does not store the compound there. | Front compound name of each car |
| Push-to-pass | Seconds left and active state of each car, in races of series with push-to-pass | Not available |
| Energy and laps left | Not available, iRacing gives fuel only for your own car | Virtual energy or fuel of each car. Use per lap is the mean of the last 3 laps without stop, refill or yellow. Checked offline against AI, online not yet. |
| Session intro | Track layout, location and turns included | Without layout, location and turns |
| Driver change | Driver change of the car in the session info | Name change of the car's driver. Not checked yet in an online team race. |
| Lap races / full course yellow | Supported | LMU only has timed races and no full course yellow or safety car right now |
| Restart order, lucky dog, wave around | Supported | Not available (no safety car) |

## Saved session data

While the director runs, YAiRO saves its data every 60 seconds, at a session change and when you close the director window: pit stops, start positions, the last laps per car, average lap times, stints, the lap history of the history charts, the record of the race for replays (every 10 seconds), the event log and your selection (battle pair, driver gaps driver, lower third, favorite car, rivals, tower class). When you open the director again in the same session, the data comes back automatically. A notice at the top of the director window shows the time of the saved data. **Discard** drops it and starts fresh for this session.

- Gap measurements are not saved. They build up again within a few laps.
- What happens while YAiRO or the director is not running is missing, e.g. pit stops in that time.
- Nothing is saved or restored while a replay plays.
- Saved data older than 26 hours is not restored. Files older than 7 days are deleted at the start of YAiRO.
- A restarted session starts fresh.

## Best practices

### Before the race

- Open the director before the race starts and check that the timing tower shows the cars. Start positions, stints and the history charts are then complete from the green flag.
- Set up and test everything in practice or qualifying: graphics, OBS sources, scenes, camera groups and Stream Deck buttons.
- Prepare the preset: class names and order, the drivers of your car, drive time rules, and the pit loss per class for the time before the first stop.
- Export the finished preset as a backup, or to share it with a co-streamer.
- In OBS, capture the game with **Game Capture**, not the whole screen. Your normal overlays and the director window then stay out of the stream.

### Long races where you also drive

**Keep the director window open for the whole race, also during your own stints.** Only then the data has no gaps: pit stops, stints, drive times, lap history, pit loss and events. Do not close the director to get your driving overlays back, show and hide them from the director instead:

1. **Before your stint**: click **Show overlays** in the top bar. If you use the clean feed, also click **Show iRacing UI**. This button does not work while you drive.
2. **During your stint**: leave the director open, minimized is fine. It keeps collecting data and the graphics in OBS keep running.
3. **After your stint**: click **Hide overlays** and, for the clean feed, **Hide iRacing UI**. The camera is free again.

More tips for these races:

- **Two director presets**, e.g. "Spectating" and "Driving": each one saves which graphics are on air and if the overlays are hidden, so one preset switch changes both. Finish the setup first and then duplicate the preset, because later changes (e.g. driver names or the pit loss) only go into the active one. A preset switch does not delete collected data.
- **Show your viewers your own overlays while you drive.** Add the normal overlays to OBS as browser sources too (`http://127.0.0.1:4380/overlays/<id>`). During your stint the viewers then see what you see as the driver, and between your stints the TV director graphics make the broadcast better. **Hide overlays** only hides the windows on your screen, not these browser sources. There are two ways to switch in OBS:
  - **Two scenes**, e.g. "Driving" with the normal overlays and "TV Director" with the director graphics. The director changes the scene for you: pick them as **Scene while you drive** and **Scene after your stint** in the [OBS panel](#obs-control). The scene buttons there and the Stream Deck also work. With two director presets, pick the same scenes in both.
  - **One scene with two groups**: select the browser sources in OBS, right-click → **Group Selected Items**. Make one group for the TV director graphics and one for the normal overlays, then show one and hide the other with the eye icon.
- **Let the banner run by itself** while you drive: set the important event types to **Auto**, because nobody clicks **Show** then.
- **Mark your car as favorite**: Team Car, Stint History, Pit Window and Rivals then follow it, and its events can always go into the banner.
- **Mark scenes from the car**: the **Mark** button is hidden while you drive, but `POST /replay/mark` on a Stream Deck works. Play the scene as a replay after your stint (iRacing). The log keeps the last 50 events, so do not wait too long.
- **Stay connected to the session between your stints.** While the simulator is closed or you are not in the session, YAiRO gets no data.
- **Use the same PC for the whole race.** Every PC collects its own data. If several team members stream, each of them needs the director open from the start.
- **Do not close the Control Center**, minimize it. Closing it quits YAiRO and the director with it.
- Switch off sleep mode and pause Windows updates for the time of the race.

### During the broadcast

- Do not show too much at once. Tower and session bar can stay on air, show battle, head to head or charts only when they fit the picture.
- Put the actions you need often on a Stream Deck: overlays, camera to the favorite, closest battle, newest event into the banner, back to live.
- Use quiet phases and cautions for highlights, the position chart, stint pace or conditions.
- Use **Hold** when the camera should stay on a fight and the return to the favorite is on.

### After a crash or restart

- Start YAiRO and open the director again as soon as possible, in the same session. The data comes back automatically, only the time in between is missing. The OBS sources connect again by themselves.
- Click **Discard** only if the restored data belongs to another race. It deletes the saved data of this session.

## Notes and limits

- Data like gap measurements, pit stops and start positions are only collected while the director window is open. In iRacing, start the director before the race starts if you want the starting grid and positions gained. After a crash or restart the data comes back, see [Saved session data](#saved-session-data).
- Pit stops after the chequered flag (cars parking in the pits) are not counted.
- The radio graphic only shows what you hear yourself. In iRacing only the car is known: for teams it shows the current driver, even if a teammate or spotter is talking. Speakers without a car (spectators, race control) are not shown.
- An automatic camera director (picks cameras by itself) is not part of YAiRO yet.
- Incidents are found from the movement of the cars, the sims report no incidents of other drivers. A spin with a quick recovery can stay unnoticed, a slow zone or heavy rain can give false alarms.
