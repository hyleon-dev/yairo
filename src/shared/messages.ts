import type { ColorCorrectionMode, OverlayId, PresetImportError, SetupCoverImageError, SimulatorId, UpdateMode } from './types'

// Without simulators the hint applies to every sim.
export interface Hint {
  text: string
  simulators?: readonly SimulatorId[]
}

const stintLapsHint = 'The sim does not provide this info. It is calculated internally from tracked laps. ' +
    'When the program is not running (e.g. in 24hr races when you turn off your pc) and in the meantime the car pits, ' +
    'it is not tracked and the stint laps won\'t be correct when you reconnect and start YAiRO until the car boxes.'

const driverCountText = (count: number) => `${count} ${count === 1 ? 'driver' : 'drivers'}`

export const messages = {
  control: {
    appTitle: 'YAiRO',
    loading: 'Loading configuration…',
    connected: (simName: string) => `${simName} connected`,
    disconnected: (simName: string) => `Waiting for ${simName}`,
    serverFailed: (port: number) =>
      `OBS and browser sources do not work, another program uses port ${port}. Close it and restart YAiRO`,
    simulatorHeading: 'Simulation',
    simulators: {
      iracing: { name: 'iRacing', setupHint: '' },
      lmu: {
        name: 'Le Mans Ultimate',
        setupHint: 'No data. Turn on "Settings > Gameplay > Enable Plugins" in LMU and restart LMU'
      }
    } as Record<SimulatorId, { name: string; setupHint: string }>,
    overlaysHeading: 'Overlays',
    // Info ('i') button next to the overlay name. Only shown if a hint applies to the active sim.
    overlayHints: {
      tires: [{ text: 'The data is only updated when pitting.', simulators: ['iracing'] }]
    } as Partial<Record<OverlayId, Hint[]>>,
    updateAvailable: (version: string) => `Version ${version} is available`,
    updateAvailableLink: 'View release',
    editModeExit: 'Exit edit mode',
    editModeEnter: 'Edit mode',
    editModeLockedHint: 'Edit mode is on. Drag the overlays into place, then exit edit mode to switch simulator or preset',
    versionLabel: (version: string) => `v${version}`,
    colorCorrectionOptions: {
      none: 'Off',
      protanopia: 'Protanopia',
      deuteranopia: 'Deuteranopia',
      tritanopia: 'Tritanopia'
    } as Record<ColorCorrectionMode, string>,
    targetTimeHeader: 'Target lap',
    copyUrl: 'Copy URL for OBS',
    copied: 'Copied',
    screenshot: 'Screenshot',
    screenshotSaved: 'Saved',
    screenshotFailed: 'Failed',
    previewLabel: 'Preview with sample data',
    previewZoom: (percent: number) => `Shown at ${percent}%`
  },
  setupCover: {
    name: 'Setup cover',
    tag: 'OBS',
    description:
      'OBS browser source that covers your car setup for viewers. You still see the setup yourself. ' +
      'Put it above the game capture, over the whole picture or just over the menu',
    hints: [
      { text: 'Covers the picture while the garage screen is open.', simulators: ['iracing'] },
      {
        text: 'Covers the picture in the whole garage menu. LMU does not tell which page is open.',
        simulators: ['lmu']
      }
    ] as Hint[],
    previewLabel: 'Preview of the setup cover',
    previewSize: 'Size in the preview',
    defaultImage: 'Default image',
    customImage: 'Your own image',
    imageHint: 'WebP, PNG or JPG, best in 2560 × 1440. Transparent parts show the game',
    chooseImage: 'Choose image…',
    useDefault: 'Use default',
    errors: {
      'too-large': 'The image is larger than 20 MB',
      'not-an-image': 'The file is not a WebP, PNG or JPG image',
      failed: 'The image could not be saved'
    } as Record<SetupCoverImageError, string>
  },
  options: {
    footerBtn: 'Options',
    title: 'Options',
    accentColor: 'Accent color',
    colorCorrection: 'Color correction',
    overlayPositions: 'Positions',
    groupAppearance: 'Appearance',
    groupOverlays: 'Overlays',
    colorCorrectionHint: 'Applies to the overlays and this window',
    updateMode: 'Updates',
    updateModeHint: 'Performance updates less often for more fps',
    updateModeOptions: { normal: 'Normal', performance: 'Performance' } as Record<UpdateMode, string>,
    close: 'Close'
  },
  news: {
    title: 'News',
    footerBtn: 'News',
    unread: 'Unread',
    read: 'Read',
    dismiss: 'Dismiss',
    close: 'Close',
    update: (version: string) => `Update to v${version}`
  },
  presets: {
    heading: 'Preset',
    menuLabel: 'Presets',
    listLabel: 'Choose preset',
    invalidFile: 'Invalid file',
    newItem: 'New…',
    duplicateItem: 'Duplicate…',
    renameItem: 'Rename…',
    deleteItem: 'Delete…',
    importItem: 'Import…',
    exportItem: 'Export…',
    openFolderItem: 'Open folder',
    newTitle: 'New preset',
    newHint: 'The new preset starts with default settings.',
    duplicateTitle: 'Duplicate preset',
    renameTitle: 'Rename preset',
    nameLabel: 'Name',
    copyName: (name: string) => `${name} copy`,
    create: 'Create',
    save: 'Save',
    cancel: 'Cancel',
    ok: 'OK',
    dismiss: 'Dismiss',
    deleteTitle: 'Delete preset',
    deleteConfirm: 'Delete',
    deleteMessage: (name: string) => `Delete the preset "${name}"? The file is moved to the recycle bin.`,
    deleteLastHint: 'This is the last preset for this simulator. A new "Default" preset will be created.',
    importConflictTitle: 'Preset already exists',
    importConflictMessage: (name: string, existingName: string) =>
      `The file "${name}" is a version of your preset "${existingName}". Overwrite your preset or import the file as a copy?`,
    overwrite: 'Overwrite',
    importAsCopy: 'Import as copy',
    importDoneTitle: 'Preset imported',
    importDone: (name: string) => `"${name}" was imported and is now active.`,
    importDoneOtherSim: (name: string, simName: string) =>
      `"${name}" was imported. It is a ${simName} preset, select ${simName} to use it.`,
    importCorrected: (count: number) =>
      count === 1 ? '1 invalid value was replaced.' : `${count} invalid values were replaced.`,
    importFailedTitle: 'Import failed',
    importErrors: {
      read: 'The file could not be read.',
      'too-large': 'The file is too large for a preset.',
      'not-json': 'The file is not a valid preset file.',
      'wrong-format': 'The file is not a YAiRO preset.',
      'too-new': 'The preset was made with a newer YAiRO version. Please update YAiRO.',
      'unknown-scope': 'This type of preset is not supported by this YAiRO version.',
      'wrong-kind': 'This is a preset of a different kind.'
    } as Record<PresetImportError, string>,
    // Per picker: the Control Center lists overlay presets, the TV director window its own presets.
    wrongKind: {
      overlay: 'This is a TV director preset. Import it in the TV director window.',
      director: 'This is an overlay preset. Import it in the Control Center.'
    },
    deleteLastHintDirector: 'This is the last TV director preset. A new "Default" preset will be created.',
    exportFailedTitle: 'Export failed',
    exportFailed: 'The preset could not be exported.',
    noticeFallback: (name: string) => `The active preset was not found or is invalid. Switched to "${name}".`,
    noticeDefaultCreated: 'No valid preset was found. A new "Default" preset was created.',
    centerBtn: 'Center overlays',
    centerTitle: 'Center all overlays',
    centerMessage:
      'Move all overlays to the center of the main screen? Hidden overlays are moved too, but stay hidden. ' +
      'This overwrites the positions in the active preset.',
    centerConfirm: 'Center'
  },
  accentColor: {
    title: 'Accent color',
    hexLabel: 'Hex',
    resetToDefault: 'Reset to default',
    undo: 'Undo'
  },
  standings: {
    columnPosition: 'P',
    columnNumber: '#',
    columnDriver: 'Driver',
    columnIRating: 'iR',
    columnSafetyRating: 'SR',
    columnLap: 'Lap',
    columnStint: 'Stint laps',
    columnGap: 'Gap',
    columnBest: 'Best',
    columnAvgLap: 'Avg',
    columnLast: 'Last',
    columnPitStops: 'Pit',
    leader: 'Leader',
    classMeta: (driverCount: number, strengthOfField: number | null) =>
      strengthOfField === null ? driverCountText(driverCount) : `${driverCountText(driverCount)} · SoF ${strengthOfField}`,
    gripLabel: 'Grip'
  },
  relative: {
    columnPosition: 'P',
    columnNumber: '#',
    columnDriver: 'Driver',
    columnIRating: 'iR',
    columnSafetyRating: 'SR',
    columnLap: 'Lap',
    columnStint: 'Stint laps',
    columnGap: 'Gap',
    columnAvgLap: 'Avg',
    columnLast: 'Last'
  },
  trackmap: {
    noMapAvailable: (trackName: string, trackId: number) =>
      `${trackName} (ID ${trackId}) - no track map found`
  },
  overlaySettings: {
    groupAppearance: 'Appearance',
    groupDrivers: 'Drivers',
    groupShow: 'Show',
    scale: 'Scale',
    scaleUnit: '%',
    opacity: 'Opacity',
    opacityUnit: '%',
    driversAhead: 'Ahead',
    driversBehind: 'Behind',
    topCount: 'Top positions',
    showIRating: 'iRating',
    showSafetyRating: 'Safety rating',
    showStint: 'Stint laps',
    showStintHints: [{ text: stintLapsHint }] as Hint[],
    showAvgLapTime: 'Average lap time',
    showBestLapTime: 'Best lap time',
    showNationFlag: 'Country flag',
    showManufacturerLogo: 'Manufacturer logo',
    showIRatingChange: 'iRating change',
    showWearPct: 'Wear in %',
    showRpmNumber: 'RPM number',
    showLabel: 'Flag name',
    targetTime: 'Target time',
    resetTargetTime: 'Reset target time',
    targetMinutes: 'Minutes',
    targetSeconds: 'Seconds',
    targetMillis: 'Milliseconds',
    targetUnset: 'Not set',
    showLastLapTime: 'Last lap time',
    showPitStops: 'Pit stops',
    showLapHistory: 'Usage of last laps',
    showPenalties: 'Penalty flag',
    showRealTime: 'Real time',
    showDeltaNumber: 'Delta number',
    barWidth: 'Bar width',
    barWidthUnit: 'px'
  },
  lapTimer: {
    lapLabel: 'Lap',
    lastLap: 'Last',
    bestLap: 'Best',
    targetLap: 'Target',
    trackLimits: 'Track limits',
    trackLimitsValue: (points: number, penaltyAt: number) => `${points.toFixed(2)} / ${penaltyAt.toFixed(0)}`
  },
  telemetry: {
    speedUnit: 'km/h',
    gearLabel: 'Gear',
    gearNeutral: 'N',
    gearReverse: 'R',
    throttle: 'Throttle',
    brake: 'Brake',
    clutch: 'Clutch',
    pitLimiterLabel: 'PIT',
    lowFuelLabel: 'FUEL'
  },
  fuel: {
    unit: 'l',
    unitVirtualEnergy: '% VE',
    lapsRemaining: (laps: number) => `~${laps.toFixed(1)} laps`,
    rangeUnknown: 'Range unknown',
    statLastConsumption: 'Last',
    statLast5Consumption: 'Last 5',
    statPitBy: 'Pit by',
    statRemaining: 'At finish',
    statNextFill: 'Next fill',
    statPitTime: 'Pit time',
    statStopsLeft: 'Stops',
    predictionsLabel: 'Predictions',
    consumptionLabel: 'Usage per lap',
    historyLabel: 'Last laps',
    historyLap: (lap: number) => `L${lap}`
  },
  incidents: {
    driver: 'Driver',
    team: 'Team',
    limit: 'Limit',
    unlimited: '∞'
  },
  tires: {
    tempUnit: '°C'
  },
  damage: {
    overheating: 'Overheating',
    partsDetached: 'Parts lost'
  },
  flags: {
    none: 'NO FLAG',
    green: 'GREEN',
    yellow: 'YELLOW',
    red: 'RED',
    white: 'WHITE',
    blue: 'BLUE',
    checkered: 'CHECKERED',
    black: 'BLACK',
    repair: 'REPAIR',
    caution: 'CAUTION'
  },
  director: {
    footerBtn: 'TV Director',
    activeHint: 'TV director is running',
    title: 'TV Director',
    closeHint: 'Closing this window ends the TV director mode.',
    graphicsHeading: 'Graphics',
    graphicsHint:
      'Add each graphic as its own browser source in OBS. Set the size in the source properties (width and height), ' +
      'not by dragging the source. The graphic scales itself to fit the source completely and stays sharp. ' +
      'The size shown is the best fit. Any size with the same aspect ratio works, e.g. half or double. ' +
      'A source with a different shape leaves free space, the graphic then sits there as set by the align buttons. ' +
      'In OBS keep "Page permissions" of the source on the default, because the video feed shows pages of other sites.',
    scenesHeading: 'Scenes',
    scenesHint:
      'Ready-made 16:9 layouts with all graphics at fixed places. Add one browser source in OBS ' +
      'with the size of your canvas, e.g. 1920 × 1080 or 3840 × 2160. On air is still switched per graphic in the on air list. ' +
      'The align setting of a graphic does not apply in a scene. ' +
      'In OBS keep "Page permissions" of the source on the default, because the video feed shows pages of other sites.',
    sizeHint: 'Best source size. Any size with the same aspect ratio works, the graphic fits itself in.',
    sizeCalcOpen: 'Size calculator for the OBS source',
    sizeCalcTitle: (name: string) => `${name}: OBS source size`,
    sizeCalcScale: 'Scale',
    sizeCalcHint:
      'Enter this width and height in the properties of the browser source in OBS. ' +
      'The scale is saved in the preset and only changes the size shown, not the graphic.',
    sizeCalcClose: 'Close',
    alignX: 'Horizontal position in the OBS source',
    alignY: 'Vertical position in the OBS source',
    alignXOptions: { left: 'Left', center: 'Center', right: 'Right' },
    alignYOptions: { top: 'Top', middle: 'Middle', bottom: 'Bottom' },
    onAir: 'On air',
    off: 'Off',
    onAirHeading: 'On air',
    onAirCount: (count: number) => (count === 0 ? 'Nothing on air' : `${count} on air`),
    onAirHint: 'Click a graphic to put it on air or take it off. Size, position and URL of each graphic are in Setup',
    tabLive: 'Live',
    tabGraphics: 'Graphics',
    tabSetup: 'Setup',
    cameraHeading: 'Camera',
    copyUrl: 'Copy URL',
    hideOverlays: 'Hide overlays',
    showOverlays: 'Show overlays',
    overlaysHint:
      'Hides all visible overlay windows and shows exactly these again later. Saved in the preset. ' +
      'Closing the TV director always shows the overlays again.',
    driversHeading: 'Drivers',
    noData: 'No data yet. Waiting for the simulator.',
    restored: (time: string) => `Restored data from ${time} (pit stops, laps, events, selection).`,
    restoredDiscard: 'Discard',
    restoredDiscardHint: 'Drops the restored data and starts fresh for this session.',
    restoredDismiss: 'Hide this notice',
    colPos: 'Pos',
    colClass: 'Class',
    colNumber: '#',
    colCode: 'Code',
    colName: 'Driver',
    colGap: 'Gap',
    colGapBest: 'Gap (best)',
    colInterval: 'Int',
    colLast: 'Last',
    colBest: 'Best',
    colPits: 'Pits',
    colIRating: 'iR',
    colSafetyRating: 'SR',
    colGained: '+/-',
    inPit: 'PIT',
    out: 'OUT',
    camera: 'Camera',
    cameraToCar: 'Point the camera at this car',
    cameraGroup: 'Camera',
    cameraUnknown: 'Unknown camera',
    cameraActive: (name: string) => `${name} active`,
    cameraActiveHint:
      'The simulator shows a camera that is not in the list, e.g. because the car is not on track. If you pick a car now, ' +
      'the default camera is set. Without a default camera it is the last one.',
    cameraTargets: { incident: 'Incident', leader: 'Leader', exciting: 'Most exciting' },
    cameraTargetHints: {
      incident: 'Camera to the last incident. The sim picks the car.',
      leader: 'Camera to the overall leader',
      exciting: 'Camera to the most exciting car. The sim picks it.'
    },
    defaultGroup: 'Default camera',
    defaultGroupNone: 'None',
    defaultGroupHint:
      'Set once at the director start and at each new session. After that the camera group you pick counts. ' +
      'Also set if you pick a car while the simulator shows a camera that is not in the list, e.g. Scenic. ' +
      'Saved in the preset, one per simulator.',
    simUiHide: (sim: string) => `Hide ${sim} UI`,
    simUiShow: (sim: string) => `Show ${sim} UI`,
    simUiHint: 'Clean feed: hides the overlays of the simulator itself (standings, chat, ...) in the game picture.',
    cameraHint: 'Click a driver to point the in-game camera at them. Works while spectating or in a replay.',
    colBattle: 'Battle',
    battleA: 'Battle: driver A',
    battleB: 'Battle: driver B',
    battleHeading: 'Battle',
    finderHeading: 'Close battles',
    finderHint:
      'Cars of the same class within the max gap, only while the race runs. Click a row to point the camera ' +
      'at the attacker. A train is several cars in a row, its buttons apply to the closest pair in it. ' +
      'The trend shows how the gap changes per lap, green = the car behind closes in.',
    finderMaxGap: 'Max gap (s)',
    finderLapped: 'Lapped cars',
    finderSortByGap: 'Sort by gap',
    finderEmpty: (maxGapSec: number) => `No close battles (< ${maxGapSec.toFixed(1)} s).`,
    finderTrain: (from: number, to: number, count: number) => `P${from}-P${to} · ${count} cars`,
    finderLead: 'Lead',
    finderCamera: 'Point the camera at the attacker',
    finderExpand: 'Show the single gaps',
    finderSetPair: 'Set as battle pair (A/B)',
    finderSetFocus: 'Driver gaps: show the cars around the attacker',
    battleHint: 'Pick two drivers with the A and B buttons in the driver list.',
    battleClear: 'Clear battle',
    measuring: 'measuring…',
    perLap: ' s/lap',
    lapsToCatch: (laps: number) => `catches up in ~${Math.ceil(laps)} ${Math.ceil(laps) === 1 ? 'lap' : 'laps'}`,
    history: 'Gap per lap',
    trendLaps: 'Trend over laps',
    lapTimesCount: 'Laps in the lap times graphic',
    trendShown: 'Trend on',
    trendHidden: 'Trend off',
    trendToggleHint: 'Shows or hides the trend line under the battle graphic.',
    gapsTrendToggleHint: 'Shows or hides the trend under the gaps in the driver gaps graphic.',
    gapsHeading: 'Driver gaps',
    gapsHint: 'Pick a driver with the target button in the driver list. Shows the car ahead and behind in the class.',
    gapsFocus: 'Driver gaps: show the cars around this driver',
    gapsClear: 'Clear driver',
    gapsLeader: 'Class leader',
    gapsLast: 'Last in class',
    cameraLockedHint: 'Camera control is not possible while you drive. Get out of the car to spectate.',
    towerHeading: 'Timing tower',
    towerMode: 'Value',
    towerModes: {
      interval: 'Interval',
      gap: 'Gap to leader',
      last: 'Last lap',
      best: 'Best lap',
      pits: 'Pit stops',
      positions: 'Positions gained',
      tires: 'Tires',
      p2p: 'Push-to-pass',
      energy: 'Energy and laps left (LMU)'
    },
    towerClass: 'Main class',
    towerClassView: 'Classes',
    towerClassViews: { mixed: 'Mixed', single: 'One class' },
    towerMaxRows: 'Rows',
    towerOtherClassCars: 'Cars per other class',
    towerRotation: 'Rotate through all classes',
    towerRotationSec: 'Seconds per class',
    towerSof: 'Strength of field',
    towerElapsed: 'Elapsed time (lap races)',
    towerLapsToGo: '"Laps to go" in the header',
    towerLapsToGoFrom: 'From laps left',
    towerLapFlyout: 'Lap time after each lap',
    towerTeamNames: 'Team names in team races',
    towerReplayBadge: '"Replay" when graphics follow a replay',
    towerHeader: 'Header (session, lap or time, flag)',
    towerLapFlyoutSec: 'Lap time seconds',
    classesHeading: 'Classes',
    classesHint:
      'Order and names of the classes in all graphics, e.g. for the timing tower and class leaders. ' +
      'Without an own order, the strongest class comes first. Saved in the preset by the class name of the sim, ' +
      'so it also applies to later sessions with the same classes. An empty name uses the sim name.',
    classesName: (simName: string) => `Shown name for ${simName}`,
    classesUp: 'Move up',
    classesDown: 'Move down',
    classesResetOrder: 'Reset order',
    favoriteHeading: 'Favorite car',
    favoriteHint:
      'Mark a car with the star button in the driver list. The camera button jumps to it, also via the API ' +
      '(POST /camera/favorite). Events of this car can always go into the banner, per type, even if the type ' +
      'is set to suggest or off or filtered out. The banner graphic must be on air.',
    favoritePick: 'Favorite: mark this car',
    favoriteClear: 'Clear favorite',
    favoriteCamera: 'Camera to favorite',
    favoriteNone: 'No favorite yet. Use the star button in the driver list.',
    favoriteTowerHighlight: 'Highlight in the timing tower (always shown)',
    favoriteAlwaysShow: 'Always show in the banner',
    favoriteGaps: 'Driver gaps follow the favorite while no focus driver is set',
    cameraReturnLabel: 'Camera back to the favorite after (0 = off, at least 5)',
    cameraHold: 'Hold',
    cameraHeld: 'Held',
    cameraReturnIn: (sec: number) => `Back in ${sec} s`,
    cameraHoldHint:
      'The camera goes back to the favorite after the set seconds on other cars. Hold keeps it where it is until you click again.',
    teamDriversHeading: 'Drivers of this car',
    teamDriversNone: 'No driver seen yet.',
    teamDriverDriving: 'driving',
    teamDriverManual: 'entered',
    teamDriverRemove: 'Remove name',
    teamDriverPlaceholder: 'Name as in the sim',
    teamDriverAdd: 'Add',
    lookHeading: 'Look',
    lookHint: 'Accent color of the OBS graphics. Saved in this preset, independent of the Control Center accent color.',
    imagesHeading: 'Car & helmet images',
    imagesHint:
      'iRacing renders every car with its paint (Trading Paints included) and every helmet. The director loads ' +
      'them over the local iRacing service and keeps them on disk for 30 days. A new paint downloaded during the ' +
      'session gives a new image within 30 seconds. Switch car and helmet on or off per graphic. Not available in LMU.',
    imagesCar: 'Car',
    imagesHelmet: 'Helmet',
    imagesLoaded: (loaded: number, total: number) => `Images for ${loaded} of ${total} cars`,
    imagesNone: 'No cars yet.',
    imagesLmu: 'LMU has no car images.',
    imagesOpenFolder: 'Open cache folder',
    imagesClear: 'Clear cache',
    imagesClearTitle: 'Clear image cache',
    imagesClearMessage:
      'Delete all saved car and helmet images? The images of the current session are loaded again, this needs iRacing. ' +
      'Until then the graphics show no images.',
    imagesClearConfirm: 'Delete',
    imagesClearCancel: 'Cancel',
    obsHeading: 'OBS',
    obsHint:
      'Switches OBS scenes over obs-websocket (built into OBS 28 and newer: Tools, WebSocket Server Settings). ' +
      'Connected while the director runs. Click a scene to put it on air. While a replay runs in the sim, the ' +
      'director switches to the replay scene and back afterwards, with the chosen transition (e.g. a stinger). If ' +
      'you switch OBS yourself during the replay, it stays there. The driving scene works the same way while you drive ' +
      'yourself. "Choose buttons" sets which scenes show as buttons. After the chequered flag it switches to the ' +
      'result scene (Auto) or lights up its button (Suggest). Scenes are saved in the director preset, the ' +
      'connection on this PC, the password encrypted.',
    obsStates: { off: 'Off', connecting: 'Connecting…', connected: 'Connected', error: 'Not connected' },
    obsStreaming: 'LIVE',
    obsRecording: 'REC',
    obsAutomation: 'Automatic switching',
    obsButtonsChoose: 'Choose buttons …',
    obsButtonsDone: 'Done',
    obsButtonsHint: 'Ticked scenes show as buttons and come first in the lists. Saved in the preset.',
    obsButtonsAll: 'Show all',
    obsNone: '(off)',
    obsReplayScene: 'Replay scene',
    obsReplayTransition: 'Transition to and from the replay',
    obsDrivingScene: 'Scene while you drive',
    obsAfterDrivingScene: 'Scene after your stint',
    obsPreviousScene: '(previous scene)',
    obsResultScene: 'Result scene after the flag',
    obsResultMode: 'Result scene',
    obsResultDelay: 'Seconds after the flag',
    obsResultSuggested: 'Race over: put the result scene on air?',
    obsResultButton: (scene: string) => `OBS: ${scene}`,
    obsDismiss: 'Not now',
    obsConnection: 'Connection',
    obsEnabled: 'Connect to OBS',
    obsHost: 'Host',
    obsPort: 'Port',
    obsPassword: 'Password',
    obsPasswordSaved: 'saved',
    obsPasswordNone: 'none',
    obsSave: 'Save connection',
    obsRemovePassword: 'Remove password',
    clockHeading: 'Race clock',
    clockHint:
      'Shown in the session bar. Races of at least the set hours show "HOUR 13 / 24" with the time left, shorter ' +
      'races the race time and the length, lap races the laps. A bar shows the progress. Right: time of day at the ' +
      'track with sun or moon. Sunrise and sunset (iRacing only) come from the track position and the date. iRacing ' +
      'gives no time zone, it is estimated from the longitude and can be off by an hour or more (summer time, Spain). ' +
      'Compare the times below with the sky and correct the time zone for this track if needed, it is saved in the ' +
      'preset. Without sun data, night is 20:00 to 07:00.',
    clockRace: 'Lap or race time in the session bar',
    clockTimeOfDay: 'Time of day in the session bar',
    clockSunTimes: '"SUNRISE IN" / "SUNSET IN" (iRacing)',
    clockHoursFrom: '"HOUR x / y" from a race length of (hours)',
    clockNow: (time: string) => `Time at the track: ${time}`,
    clockCorrection: 'Time zone correction for this track (hours)',
    clockSunInfo: (zone: string, sunrise: string, sunset: string) => `${zone}: sunrise ${sunrise}, sunset ${sunset}`,
    clockNoSun: 'No sun data for this track (LMU or no data yet). Night is 20:00 to 07:00.',
    rivalsHeading: 'Rivals',
    rivalsHint:
      'Up to three cars the favorite fights with, picked with the swords button in the driver list. The Rivals graphic ' +
      'shows their gap to the favorite (+ = behind), the change per lap, laps since the stop and stops. EFF counts the ' +
      'open stops in: a rival with one stop less still has to come in, so the pit loss is added (learned or entered in ' +
      'Pit window). Also via the API: POST /rival/<carIdx>, /rival/number/<nr>, /rival/clear.',
    rivalPick: 'Rival of the favorite',
    rivalsNoFavorite: 'Pick a favorite first.',
    rivalsNone: 'No rival yet. Use the swords button in the driver list.',
    rivalGone: 'Car left',
    rivalRemove: 'Remove rival',
    rivalsClear: 'Clear rivals',
    rivalEff: (gap: string) => `EFF ${gap}`,
    rivalsEffective: 'EFF column (gap with open stops)',
    pitWindowHeading: 'Pit window',
    pitWindowHint:
      'Where would the car rejoin in its class if it pitted now? Uses the pit loss learned from the stops of its ' +
      'class (pit entry to pit exit compared with a normal lap). Before the first stop of the class, enter a value ' +
      'per class, it is saved in the preset for this track. Only in races under green. Graphic "Pit Window", ' +
      'API POST /pitwindow/<carIdx>, /pitwindow/number/<nr> or /pitwindow/clear.',
    pitWindowCar: 'Car',
    pitWindowFavorite: (code: string | null) => (code ? `Favorite (${code})` : 'Favorite (none yet)'),
    historyHeading: 'History charts',
    historyHint:
      'Cars of the Position Chart and Stint Pace graphics, up to 6. The first car is the one of Stint Pace. ' +
      'Automatic: the favorite with its class neighbors, else the battle pair, else the top 5 of the tower class. ' +
      'Laps and conditions are recorded during races from the green flag. API POST /history/<carIdx,carIdx>, ' +
      '/history/number/<nr,nr> or /history/auto.',
    historyAuto: 'Automatic choice',
    historyManual: 'Picked by hand',
    historyNoCars: 'No cars yet.',
    historyAdd: 'Add a car …',
    historyAddLabel: 'Add car',
    historyRemove: 'Remove car',
    historyResetAuto: 'Back to automatic',
    historyAxis: 'Position chart axis',
    historyAxes: { laps: 'Laps', time: 'Race time' },
    stintsHeading: 'Stints',
    stintsHint:
      'Stints of one car for the "Stint History" graphic: a stint ends at the pit entry and the next starts at the ' +
      'pit exit, a driver change also starts a new one. Only in races, counted from the green flag. A stint that ' +
      'started before the director ran is marked as incomplete. API POST /stints/<carIdx>, /stints/number/<nr> ' +
      'or /stints/clear.',
    stintsCar: 'Car',
    stintsFavorite: (code: string | null) => (code ? `Favorite (${code})` : 'Favorite (none yet)'),
    stintsDriver: 'Driver',
    stintsLapsHeading: 'Laps',
    stintsTime: 'Time',
    stintsAvg: 'Avg',
    stintsBest: 'Best',
    stintsStop: 'Stop',
    stintsRunning: 'running',
    stintsStopValue: (laneSec: number, stallSec: number | null) =>
      stallSec !== null ? `${laneSec.toFixed(1)}s (${stallSec.toFixed(1)}s)` : `${laneSec.toFixed(1)}s`,
    stintsIncomplete: '(incomplete)',
    stintsMinDrive: 'Minimum drive time per driver (min, 0 = none)',
    stintsMaxDrive: 'Maximum drive time per driver (min, 0 = none)',
    stintsSimRules: (ruleSet: string, minDrivers: number, maxDrivers: number) =>
      `Sim rules: ${ruleSet || 'no drive time rule'}, ${minDrivers} to ${maxDrivers} drivers`,
    stintsRule: { toMin: (time: string) => `${time} to min`, left: (time: string) => `${time} left`, over: (time: string) => `${time} over max` },
    stintsNone: 'No stints yet. They start with the green flag of a race.',
    pitWindowLearned: (sec: number, stops: number) => `${sec.toFixed(1)} s from ${stops} ${stops === 1 ? 'stop' : 'stops'}`,
    pitWindowNoStop: 'no stop yet',
    pitWindowManual: (className: string) => `Manual pit loss for ${className} on this track (seconds, empty = none)`,
    pitWindowExtra: 'Extra seconds, e.g. for tyres',
    pitWindowGhost: 'Ghost dot on the track map graphic',
    pitWindowResult: (position: number) => `Rejoins P${position}`,
    pitWindowBehind: (gap: string, code: string) => `${gap} behind ${code}`,
    pitWindowAhead: (gap: string, code: string) => `${gap} ahead of ${code}`,
    pitWindowBase: (sec: number, learned: boolean) => `Based on ${sec.toFixed(1)} s (${learned ? 'learned' : 'manual'})`,
    pitWindowNoCar: 'No car. Pick one or mark a favorite.',
    pitWindowNoData: 'No prediction: needs a race under green, a lap of the car and a pit loss for its class.',
    trackMapHeading: 'Track map',
    trackMapHint: 'The checkered line on the "Track Map" graphic is start/finish. In LMU it appears once a car is on track.',
    trackMapArrows: 'Arrows for the driving direction',
    onboardHeading: 'Onboard',
    onboardHint:
      'Gear, speed and rpm bar of the camera car for the "Onboard" graphic. Throttle and brake only for ' +
      'your own car in iRacing and for every car in LMU. Values the sim does not send are hidden. iRacing sends ' +
      'no speed of other cars, YAiRO measures it from the movement (a little behind). Hidden during an online ' +
      'replay, the values would show the live race.',
    onboardSpeedUnit: 'Speed unit',
    onboardSpeedUnits: { kph: 'km/h', mph: 'mph' },
    videoFeedHeading: 'Video feed',
    videoFeedHint:
      'Webcam of the driver on camera for the "Video Feed" graphic, e.g. from vdo.ninja. Each driver gets the ' +
      'address of a web page. It changes with the camera and with driver changes. Drivers without an address and ' +
      'replays show nothing. Some sites do not allow to be shown inside other pages. Sound comes with the feed if ' +
      'it has any. iRacing drivers are found by their customer ID, LMU drivers by their name. The addresses are ' +
      'saved in this preset, so an exported preset file contains them.',
    videoFeedShowName: 'Show the driver name',
    videoFeedKeepConnected: 'Keep connected while hidden',
    videoFeedKeepConnectedHint:
      'The feed is sharp at once when it shows again, also after a short look at a driver without a feed. Until then ' +
      'it runs on in the background, sound included.',
    videoFeedNone: 'No feeds yet. Pick a driver or enter one.',
    videoFeedPick: 'Pick a driver',
    videoFeedManualId: 'or iRacing customer ID',
    videoFeedManualName: 'or name as in the sim',
    videoFeedAdd: 'Add',
    videoFeedRemove: 'Remove feed',
    videoFeedOpen: 'Open in the browser',
    videoFeedUnknown: 'Not seen yet',
    videoFeedId: (id: number) => `ID ${id}`,
    videoFeedLmu: 'LMU',
    videoFeedOnCamera: 'on camera',
    videoFeedNameLabel: 'Name in the graphic, empty = name of the sim',
    videoFeedNamePlaceholder: 'Name of the sim',
    videoFeedUrl: 'Address of the feed',
    videoFeedStatus: {
      checking: 'Checking the page',
      ok: 'The page can be shown',
      blocked: 'This site does not allow to be shown inside other pages, so the graphic cannot show it.',
      unreachable: 'The page did not answer. Check the address.',
      invalid: 'Not a web address, so it is not saved'
    },
    liveLapHeading: 'Live lap',
    liveLapHint:
      'Running lap of one car with sector times and the delta to the fastest lap of its class or its own best lap. ' +
      'Measured from the movement of the car, about 0.01 s exact. A reference lap only counts if the sim confirms ' +
      'it as best lap. Sectors: purple = best of the class, green = personal best, yellow = slower. ' +
      'Graphic "Live Lap", API POST /livelap/<carIdx>, /livelap/number/<nr> or /livelap/clear (camera car).',
    liveLapCar: 'Car',
    liveLapCamera: (code: string | null) => (code ? `Camera car (${code})` : 'Camera car'),
    liveLapReference: 'Delta to',
    liveLapReferences: { class: 'Fastest lap of the class', own: 'Own best lap' },
    liveLapHoldSec: 'Seconds the lap time stays after the line',
    liveLapNone: 'No timing data for this car yet. It needs a few seconds on the track.',
    liveLapIdeal: 'Ideal lap (best sectors)',
    liveLapProjected: (position: number) => `P${position}`,
    liveLapReferenceInfo: (lapTime: string, own: boolean) =>
      own ? `Delta to own best lap ${lapTime}` : `Delta to ${lapTime}, the fastest lap measured since the director runs`,
    liveLapNoReference: 'No delta yet: needs a lap the sim counts as best lap while the director runs.',
    lowerThirdHeading: 'Driver lower third',
    lowerThirdHint:
      'Pick a driver with the card button in the driver list, or let the graphic follow the camera. ' +
      '"Favorite driver change": when the favorite car changes its driver in a race, the lower third shows the ' +
      'new driver for the set seconds, then returns. This also applies when the camera shows another car, even with ' +
      '"Follow the camera". The camera does not change. Only while the lower third is on air.',
    lowerThirdPick: 'Lower third: show this driver',
    lowerThirdClear: 'Clear driver',
    lowerThirdFollow: 'Follow the camera',
    lowerThirdShowSec: 'Seconds after a camera change (0 = stays)',
    lowerThirdDriverChange: 'Favorite driver change',
    lowerThirdDriverChangeSec: 'Seconds for the new driver',
    apiHeading: 'Stream Deck / HTTP API',
    apiHint:
      'Control the director from a Stream Deck, e.g. with Bitfocus Companion ("Generic HTTP"). ' +
      'Actions use POST and only work while this window is open. GET …/state returns the current state as JSON.',
    apiEndpoints: 'Requests',
    apiFields: 'Body fields',
    apiFieldsHint: 'Send only the fields that should change. Everything else stays as it is.',
    eventsHeading: 'Events',
    eventsHint:
      'Detected race events, newest first. "Show" puts an event into the event banner graphic, ' +
      'which has to be on air. Events set to "Auto" show up there on their own.',
    eventsEmpty: 'No events yet.',
    eventsClear: 'Clear log',
    eventShow: 'Show in banner',
    eventSettings: 'Event settings',
    eventTypes: {
      fastestLap: 'Fastest lap',
      overtake: 'Overtake',
      leader: 'New leader',
      pit: 'Pit stop',
      incident: 'Incident',
      flag: 'Flag',
      lapsToGo: 'Laps to go',
      winner: 'Winner',
      retire: 'Retired',
      driverChange: 'Driver change',
      pace: 'Lucky dog, wave around, end of line'
    },
    bookmarkType: 'Mark',
    eventBookmark: (code: string | null) => (code ? `Marked scene with ${code}` : 'Marked scene'),
    eventReplay: 'Play as replay in the sim, then back to live',
    eventReplayUnavailable: 'Replay only for events of this session, not while driving',
    eventHighlight: 'Tick for "Play highlights"',
    replayMark: 'Mark',
    replayMarkHint: 'Adds a mark for the current moment and the car on camera to the event log, to replay it later.',
    replayHighlights: (count: number) => `Play highlights (${count})`,
    replayHighlightsHint: 'Plays all ticked events one after the other, oldest first, then goes back to live.',
    replayLive: (sec: number, queued: number) => `LIVE · replay ${sec}s${queued > 0 ? ` +${queued}` : ''}`,
    replayLiveHint: 'Stops the replay and goes back to live',
    replaySettings: 'Replay settings',
    replayPreRollSec: 'Seconds before the event',
    replayDurationSec: 'Replay length (seconds of race)',
    replaySlowMotion: 'Slow motion (half speed)',
    replayLowerThird: 'Lower third shows the event car',
    eventModes: { auto: 'Auto', suggest: 'Suggest', off: 'Off' },
    eventsOvertakeTopN: 'Overtakes up to position',
    eventsBannerSec: 'Banner seconds',
    eventsLapsToGoAt: 'Laps to go banner at',
    eventsLapsToGoEachLap: 'Laps to go also each lap after',
    eventsOvertakeCameraOnly: 'Overtakes only with the car on camera',
    eventsOvertakeCooldownSec: 'Seconds until the same two cars count again (0 = off)',
    eventFastestLap: (code: string, time: string, gain: string | null) =>
      gain ? `${code} ${time} (${gain})` : `${code} ${time}`,
    eventOvertake: (code: string, others: string[], position: number) => `${code} passes ${others.join(', ')} for P${position}`,
    eventLeader: (code: string, other: string) => `${code} takes the lead from ${other}`,
    eventPitIn: (code: string) => `${code} enters the pit lane`,
    eventPitOut: (
      code: string,
      position: number,
      laneSec: number | null,
      stallSec: number | null,
      fastest: boolean,
      tires: string | null
    ) => {
      const times = [
        laneSec !== null ? `${laneSec.toFixed(1)} s in the pit lane` : null,
        stallSec !== null ? `${stallSec.toFixed(1)} s stop` : null
      ].filter(Boolean)
      return `${code} leaves the pits in P${position}${times.length > 0 ? ` (${times.join(', ')})` : ''}${
        fastest ? ', fastest stop' : ''
      }${tires ? `, now on ${tires} tires` : ''}`
    },
    eventWinner: (code: string) => `${code} wins`,
    eventLapsToGo: (laps: number) => `${laps} laps to go`,
    eventRetire: (code: string) => `${code} is out`,
    eventDriverChange: (code: string, from: string, to: string) => `${code}: driver change ${from} → ${to}`,
    eventIncident: (kind: 'slow' | 'stopped' | 'offTrack', codes: string[], third: number) =>
      codes.length > 1
        ? `Incident: ${codes.join(', ')} in sector ${third}`
        : `${codes[0] ?? '???'} ${{ slow: 'is slow', stopped: 'has stopped', offTrack: 'is off the track' }[kind]} in sector ${third}`,
    incidentHint: { slow: 'Slow', stopped: 'Stopped', offTrack: 'Off the track' },
    eventFlags: {
      green: 'Green flag',
      caution: 'Caution',
      red: 'Red flag',
      white: 'Final lap',
      checkered: 'Chequered flag',
      oneToGo: 'One lap to the restart'
    },
    eventPace: (mark: 'freePass' | 'waveAround' | 'endOfLine', codes: string[]) =>
      ({ freePass: 'Lucky dog', waveAround: 'Wave around', endOfLine: 'End of line' })[mark] + `: ${codes.join(', ')}`,
  },
  broadcast: {
    battleTitle: 'Battle',
    battleMeasuring: 'Gap',
    battleClosing: (perLap: string) => `Closing ${perLap}s / lap`,
    battlePulling: (perLap: string) => `Pulling away ${perLap}s / lap`,
    gapsTitle: 'Gaps',
    perLap: 's / lap',
    battleClosingCatch: (perLap: string, laps: number) =>
      `Closing ${perLap}s / lap · catch in ~${laps} ${laps === 1 ? 'lap' : 'laps'}`,
    towerModes: {
      interval: 'Interval',
      gap: 'Gap to leader',
      last: 'Last lap',
      best: 'Best lap',
      pits: 'Pit stops',
      positions: 'Positions',
      tires: 'Tires',
      p2p: 'Push to pass',
      energy: 'Energy · laps left'
    },
    bannerTitles: {
      fastestLap: 'Fastest lap',
      overtake: 'Overtake',
      leader: 'New leader',
      pitIn: 'Pit stop',
      pitOut: 'Pit exit',
      fastestStop: 'Fastest stop',
      winner: 'Winner',
      retire: 'Retired',
      driverChange: 'Driver change',
      slow: 'Slow car',
      stopped: 'Stopped car',
      offTrack: 'Off track',
      incident: 'Incident'
    },
    bannerWith: (codes: string[]) => `With ${codes.join(' · ')}`,
    bannerAlso: (codes: string[]) => `Also ${codes.join(' · ')}`,
    bannerSector: (third: number) => `S${third}`,
    bannerPasses: (codes: string[]) => `Passes ${codes.join(' · ')}`,
    bannerPassesCount: (count: number) => `Passes ${count} cars`,
    bannerFrom: (code: string) => `From ${code}`,
    bannerInPit: 'In pit',
    bannerPitLane: 'Pit lane',
    bannerStop: (sec: number) => `Stop ${sec.toFixed(1)}s`,
    bannerTires: (name: string) => `on ${name}`,
    bannerOut: 'Out',
    bannerDriverChange: (from: string, to: string) => `${from} → ${to}`,
    bannerFirstTime: 'First time',
    lowerThirdPosition: (position: number) => `P${position}`,
    lowerThirdStarted: (position: number) => `Started P${position}`,
    replay: 'Replay',
    introLength: 'Length',
    introTurns: 'Turns',
    introLaps: 'Laps',
    introDuration: 'Duration',
    introAir: 'Air',
    introTrack: 'Track',
    introSkies: 'Sky',
    introRain: 'Rain',
    introWind: 'Wind',
    introSurface: 'Surface',
    introCars: (count: number) => `${count} ${count === 1 ? 'car' : 'cars'}`,
    introSof: 'SOF',
    skies: { clear: 'Clear', 'partly-cloudy': 'Partly cloudy', 'mostly-cloudy': 'Mostly cloudy', overcast: 'Overcast' },
    // Index = irsdk_TrackWetness.
    wetness: ['–', 'Dry', 'Mostly dry', 'Damp', 'Lightly wet', 'Wet', 'Very wet', 'Extremely wet'],
    classificationGrid: 'Starting grid',
    classificationResult: 'result',
    classificationStandings: 'Standings',
    colPos: 'Pos',
    colDriver: 'Driver',
    colTeam: 'Team',
    colCar: 'Car',
    colLaps: 'Laps',
    colGap: 'Gap',
    colBest: 'Best lap',
    colGained: '+/-',
    colPits: 'Pits',
    compareTitle: 'Head to head',
    compareBest: 'Best lap',
    compareLast: 'Last lap',
    compareAvg: 'Average lap',
    compareStint: 'Stint',
    energyLabel: 'Energy',
    energySub: (value: string) => `${value} energy`,
    energyLapsLeft: (laps: number) => `~${laps} ${laps === 1 ? 'lap' : 'laps'}`,
    compareStops: 'Pit stops',
    compareLaps: (laps: number) => `${laps} ${laps === 1 ? 'lap' : 'laps'}`,
    lapsTitle: 'Lap times',
    lapsLap: (lap: number) => `Lap ${lap}`,
    lapsPit: 'Pit',
    lapsEmpty: 'Waiting for laps',
    towerFinished: 'Finished',
    clockHour: (hour: number, total: string) => `Hour ${hour} / ${total}`,
    clockSunrise: (time: string) => `Sunrise in ~${time}`,
    clockSunset: (time: string) => `Sunset in ~${time}`,
    towerFinalLap: 'Final lap',
    towerToGo: (laps: number) => `${laps} to go`,
    towerSof: (sof: string) => `SOF ${sof}`,
    towerLeader: 'Leader',
    towerPit: 'Pit',
    towerOut: 'Out',
    towerCarFinished: 'Finished',
    towerLap: (lap: number, total: number | null) => (total ? `Lap ${lap} / ${total}` : `Lap ${lap}`),
    towerSession: { practice: 'Practice', qualify: 'Qualifying', race: 'Race', warmup: 'Warmup' },
    cameraTitle: 'On camera',
    teamCarTitle: 'Our car',
    teamCarPitIn: (laps: number) => `Pit in ~${laps} ${laps === 1 ? 'lap' : 'laps'}`,
    teamCarPitDue: 'Pit due',
    teamCarRejoins: (position: number) => `Rejoins P${position}`,
    rivalsTitle: 'Rivals',
    rivalsGap: 'Gap',
    rivalsTrend: 's / lap',
    rivalsEff: 'EFF',
    rivalsReference: 'REF',
    pitWindowTitle: (code: string) => `Pit window · ${code}`,
    liveLapSector: (index: number) => `S${index + 1}`,
    syncReplay: 'Replay',
    syncLive: 'Live',
    positionChartTitle: 'Positions',
    chartLaps: 'Lap',
    chartRaceTime: 'Race time (h:mm)',
    stintPaceTitle: (number: string, name: string) => `Stint pace · #${number} ${name}`,
    stintPaceStint: (n: number) => `Stint ${n}`,
    stintPaceNotCounted: 'Not in trend (pit, caution, traffic)',
    stintPaceTrend: (slope: number) => `${slope >= 0 ? '+' : '−'}${Math.abs(slope).toFixed(2)} s/lap`,
    conditionsTitle: 'Conditions',
    conditionsTrack: 'Track',
    conditionsAir: 'Air',
    conditionsCaution: 'Caution',
    conditionsWet: 'Wet',
    conditionsRain: 'Rain',
    conditionsStripHint: 'brighter = wetter',
    stintsTitle: (number: string, name: string) => `Stints · #${number} ${name}`,
    stintsLaps: (laps: number) => `${laps} L`,
    stintsStop: (sec: number) => `pit ${sec.toFixed(1)}s`,
    stintsRule: {
      toMin: (time: string) => `${time} to min`,
      left: (time: string) => `${time} left`,
      over: (time: string) => `+${time} over max`
    },
    onboardKph: 'km/h',
    onboardMph: 'mph',
    onboardRpm: (rpm: number) => `${rpm} RPM`,
    onboardP2p: (sec: number) => `P2P ${sec}s`,
    pitWindowBehind: (gap: string, code: string) => `${gap} behind ${code}`,
    pitWindowAhead: (gap: string, code: string) => `${gap} ahead of ${code}`,
    radioTitle: 'Radio',
    cameraAhead: 'Ahead',
    cameraBehind: 'Behind',
    leadersTitle: 'Class leaders',
    rcTitle: 'Race control',
    rcFastestLap: (code: string, time: string) => `Fastest lap ${code} ${time}`,
    rcOvertake: (code: string, others: string[], position: number) => `${code} passes ${others.join(', ')} for P${position}`,
    rcLeader: (code: string, className: string) => `${code} takes the lead${className ? ` in ${className}` : ''}`,
    rcPitIn: (code: string) => `${code} pits`,
    rcPitOut: (code: string, laneSec: number | null, stallSec: number | null, fastest: boolean, tires: string | null) =>
      [
        fastest ? `${code} fastest stop` : `${code} leaves the pits`,
        laneSec !== null ? `${laneSec.toFixed(1)}s` : null,
        stallSec !== null ? `stop ${stallSec.toFixed(1)}s` : null,
        tires ? `on ${tires}` : null
      ]
        .filter(Boolean)
        .join(' · '),
    rcWinner: (code: string, className: string) => `${code} wins${className ? ` in ${className}` : ''}`,
    rcRetire: (code: string) => `${code} retired`,
    rcDriverChange: (code: string, from: string, to: string) => `${code} driver change ${from} → ${to}`,
    rcIncident: (kind: 'slow' | 'stopped' | 'offTrack', codes: string[], third: number) =>
      codes.length > 1
        ? `Incident ${codes.join(', ')} · S${third}`
        : `${codes[0] ?? ''} ${{ slow: 'slow', stopped: 'stopped', offTrack: 'off track' }[kind]} · S${third}`,
    rcLapsToGo: (laps: number) => `${laps} laps to go`,
    towerFlags: {
      checkered: 'CHEQUERED FLAG',
      red: 'RED FLAG',
      caution: 'CAUTION',
      yellow: 'YELLOW FLAG',
      white: 'FINAL LAP',
      green: 'GREEN FLAG',
      oneToGo: 'ONE TO GO'
    },
    paceTitles: { freePass: 'Lucky dog', waveAround: 'Wave around', endOfLine: 'End of line' },
    paceValues: { freePass: '+1 lap', waveAround: '+1 lap', endOfLine: 'To the back' },
    paceMarks: { freePass: 'Free pass', waveAround: 'Waved around', endOfLine: 'End of line' },
    rcPace: (title: string, codes: string[]) => `${title}: ${codes.join(', ')}`,
    restartTitle: 'Restart order',
    startTitle: 'Starting order',
  }
} as const
