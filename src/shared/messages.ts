import type { ColorCorrectionMode, OverlayId, PresetImportError, SimulatorId } from './types'

// Without simulators the hint applies to every sim.
export interface Hint {
  text: string
  simulators?: readonly SimulatorId[]
}

const stintLapsHint = 'The sim does not provide this info. It is calculated internally from tracked laps. ' +
    'When the program is not running (e.g. in 24hr races when you turn off your pc) and in the meantime the car pits, ' +
    'it is not tracked and the stint laps won\'t be correct when you reconnect and start YAiRO until the car boxes.'

export const messages = {
  control: {
    appTitle: 'YAiRO',
    loading: 'Loading configuration…',
    connected: (simName: string) => `● ${simName} connected`,
    disconnected: (simName: string) => `○ ${simName} not active`,
    simulatorHeading: 'Simulation',
    simulators: {
      iracing: { name: 'iRacing', mark: 'iR', setupHint: '' },
      lmu: {
        name: 'Le Mans Ultimate',
        mark: 'LMU',
        setupHint: 'No data. Turn on "Settings > Gameplay > Enable Plugins" in LMU and restart LMU.'
      }
    } as Record<SimulatorId, { name: string; mark: string; setupHint: string }>,
    simulatorConnected: 'connected',
    simulatorWaiting: 'waiting for sim',
    simulatorInactive: 'inactive',
    overlaysHeading: 'Overlays',
    // Info ('i') button next to the overlay name. Only shown if a hint applies to the active sim.
    overlayHints: {
      tires: [{ text: 'The data is only updated when pitting.', simulators: ['iracing'] }]
    } as Partial<Record<OverlayId, Hint[]>>,
    updateAvailable: (version: string) => `A new version (${version}) is available.`,
    updateAvailableLink: 'View release',
    positioningHeading: 'Positioning',
    editModeExit: 'Exit edit mode',
    editModeEnter: 'Edit mode',
    editModeLockedHint: 'Exit edit mode to switch the simulator or preset.',
    editModeHint: 'In edit mode the overlays are clickable and can be dragged around. Turn it back off afterwards so they stay click-through in the game.',
    versionLabel: (version: string) => `v${version}`,
    colorCorrectionOptions: {
      none: 'Off',
      protanopia: 'Protanopia',
      deuteranopia: 'Deuteranopia',
      tritanopia: 'Tritanopia'
    } as Record<ColorCorrectionMode, string>,
    targetTimeHeader: 'Target Time'
  },
  options: {
    footerBtn: 'Options',
    title: 'Options',
    accentColor: 'Accent color',
    colorCorrection: 'Color correction',
    overlayPositions: 'Overlay positions',
    close: 'Close'
  },
  news: {
    footerBtn: 'News',
    read: 'Read',
    dismiss: 'Dismiss',
    close: 'Close',
    update: (version: string) => `Update to v${version}`
  },
  presets: {
    heading: 'Preset',
    selectLabel: 'Active preset',
    invalidFile: (fileStem: string) => `${fileStem} (invalid file)`,
    newBtn: 'New preset',
    duplicateBtn: 'Duplicate preset',
    renameBtn: 'Rename preset',
    deleteBtn: 'Delete preset',
    importBtn: 'Import preset',
    exportBtn: 'Export preset',
    openFolderBtn: 'Open preset folder',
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
    cancel: 'Cancel',
    save: 'Save'
  },
  standings: {
    columnPosition: 'P',
    columnNumber: '#',
    columnDriver: 'Driver',
    columnIRating: 'iR',
    columnSafetyRating: 'SR',
    columnLap: 'Lap',
    columnStint: 'Stint Laps',
    columnGap: 'Gap',
    columnBest: 'Best',
    columnAvgLap: 'Avg',
    columnLast: 'Last',
    columnPitStops: 'Pit',
    leader: 'LEADER',
    classMeta: (driverCount: number, strengthOfField: number | null) =>
      strengthOfField === null ? `${driverCount} Driver` : `${driverCount} Driver · SoF ${strengthOfField}`,
    gripLabel: 'GRIP'
  },
  relative: {
    columnPosition: 'P',
    columnNumber: '#',
    columnDriver: 'Driver',
    columnIRating: 'iR',
    columnSafetyRating: 'SR',
    columnLap: 'Lap',
    columnStint: 'Stint Laps',
    columnGap: 'Gap',
    columnAvgLap: 'Avg',
    columnLast: 'Last'
  },
  trackmap: {
    noMapAvailable: (trackName: string, trackId: number) =>
      `${trackName} (ID ${trackId}) - no track map found`
  },
  overlaySettings: {
    scale: 'Scale',
    scaleUnit: '%',
    opacity: 'Opacity',
    opacityUnit: '%',
    driversAhead: 'Drivers ahead',
    driversBehind: 'Drivers behind',
    topCount: 'Top Drivers',
    showIRating: 'Show iRating',
    showSafetyRating: 'Show Safety Rating',
    showStint: 'Show stint laps',
    showStintHints: [{ text: stintLapsHint }] as Hint[],
    showAvgLapTime: 'Show average lap time',
    showBestLapTime: 'Show best lap time',
    showNationFlag: 'Show country flag',
    showManufacturerLogo: 'Show manufacturer logo',
    showIRatingChange: 'Show iRating change',
    showWearPct: 'Show wear %',
    showRpmNumber: 'Show RPM number',
    showLabel: 'Show flag name',
    targetTime: 'Target time',
    resetTargetTime: 'Reset target time',
    resetTargetTime_short: 'Reset',
    showLastLapTime: 'Show last lap time',
    showPitStops: 'Show pit stops',
    showLapHistory: 'Show usage of last laps',
    showPenalties: 'Show penalty flag',
    showRealTime: 'Show real time',
    showDeltaNumber: 'Show delta number',
    barWidth: 'Bar width',
    barWidthUnit: 'px'
  },
  lapTimer: {
    lapLabel: 'LAP',
    lastLap: 'Last',
    bestLap: 'Best',
    targetLap: 'Target',
    trackLimits: 'Track Limits',
    trackLimitsValue: (points: number, penaltyAt: number) => `${points.toFixed(2)} / ${penaltyAt.toFixed(0)}`
  },
  telemetry: {
    speedUnit: 'km/h',
    rpmLabel: 'RPM',
    gearLabel: 'Gear:',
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
    lapsRemaining: (laps: number) => `~${laps.toFixed(1)} LAPS`,
    rangeUnknown: 'Range: –',
    statLastConsumption: 'LAST',
    statLast5Consumption: 'LAST 5',
    statPitBy: 'PIT BY',
    statRemaining: '@END',
    statNextFill: 'NEXT FILL',
    statPitTime: 'PIT TIME',
    statStopsLeft: 'Stops',
    predictionsLabel: 'Predictions',
    consumptionLabel: 'Usage /Lap',
    historyLabel: 'Last Laps',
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
    overheating: 'OVERHEATING',
    partsDetached: 'PARTS LOST'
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
    footerBtnActive: 'TV Director ●',
    title: 'TV Director',
    closeHint: 'Closing this window ends the TV director mode.',
    graphicsHeading: 'Graphics',
    graphicsHint:
      'Add each graphic as its own browser source in OBS. Set the size in the source properties (width and height), ' +
      'not by dragging the source. The graphic scales itself to fit the source completely and stays sharp. ' +
      'The size shown is the best fit. Any size with the same aspect ratio works, e.g. half or double. ' +
      'A source with a different shape leaves free space, the graphic then sits there as set by the align buttons.',
    scenesHeading: 'Scenes',
    scenesHint:
      'Ready-made 16:9 layouts with all graphics at fixed places. Add one browser source in OBS ' +
      'with the size of your canvas, e.g. 1920 × 1080 or 3840 × 2160. On air is still switched per graphic above. ' +
      'The align setting of a graphic does not apply in a scene.',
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
    onAir: 'ON AIR',
    off: 'Off',
    copyUrl: 'Copy URL',
    hideOverlays: 'Hide overlays',
    showOverlays: 'Show overlays',
    overlaysHint:
      'Hides all visible overlay windows and shows exactly these again later. Saved in the preset. ' +
      'Closing the TV director always shows the overlays again.',
    driversHeading: 'Drivers',
    noData: 'No data yet. Waiting for the simulator.',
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
    inPit: 'PIT',
    out: 'OUT',
    camera: 'Camera',
    cameraToCar: 'Point the camera at this car',
    cameraGroup: 'Camera',
    cameraHint: 'Click a driver to point the in-game camera at them. Works while spectating or in a replay.',
    colBattle: 'Battle',
    battleA: 'Battle: driver A',
    battleB: 'Battle: driver B',
    battleHeading: 'Battle',
    battleHint: 'Pick two drivers with the A and B buttons in the driver list.',
    battleClear: 'Clear battle',
    measuring: 'measuring…',
    perLap: ' s/lap',
    lapsToCatch: (laps: number) => `catches up in ~${Math.ceil(laps)} ${Math.ceil(laps) === 1 ? 'lap' : 'laps'}`,
    history: 'Gap per lap',
    trendLaps: 'Trend over laps',
    lapTimesCount: 'Laps in the lap times graphic',
    trendShown: 'TREND ON',
    trendHidden: 'TREND OFF',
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
      positions: 'Positions gained'
    },
    towerClass: 'Main class',
    towerClassView: 'Classes',
    towerClassViews: { mixed: 'Mixed', single: 'One class' },
    towerMaxRows: 'Rows',
    towerOtherClassCars: 'Cars per other class',
    towerRotation: 'Rotate through all classes',
    towerRotationSec: 'Seconds per class',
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
    lowerThirdHeading: 'Driver lower third',
    lowerThirdHint: 'Pick a driver with the card button in the driver list, or let the graphic follow the camera.',
    lowerThirdPick: 'Lower third: show this driver',
    lowerThirdClear: 'Clear driver',
    lowerThirdFollow: 'Follow the camera',
    lowerThirdShowSec: 'Seconds after a camera change (0 = stays)',
    apiHeading: 'Stream Deck / HTTP API',
    apiHint:
      'Control the director from a Stream Deck, e.g. with Bitfocus Companion ("Generic HTTP"). ' +
      'Actions use POST and only work while this window is open. GET …/state returns the current state as JSON.',
    apiEndpoints: 'Available actions',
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
      flag: 'Flag',
      winner: 'Winner',
      retire: 'Retired'
    },
    eventModes: { auto: 'Auto', suggest: 'Suggest', off: 'Off' },
    eventsOvertakeTopN: 'Overtakes up to position',
    eventsBannerSec: 'Banner seconds',
    eventsOvertakeCameraOnly: 'Overtakes only with the car on camera',
    eventsOvertakeCooldownSec: 'Seconds until the same two cars count again (0 = off)',
    eventFastestLap: (code: string, time: string, gain: string | null) =>
      gain ? `${code} ${time} (${gain})` : `${code} ${time}`,
    eventOvertake: (code: string, others: string[], position: number) => `${code} passes ${others.join(', ')} for P${position}`,
    eventLeader: (code: string, other: string) => `${code} takes the lead from ${other}`,
    eventPitIn: (code: string) => `${code} enters the pit lane`,
    eventPitOut: (code: string, position: number, time: string | null) =>
      time ? `${code} leaves the pits in P${position} (${time} s in the pit lane)` : `${code} leaves the pits in P${position}`,
    eventWinner: (code: string) => `${code} wins`,
    eventRetire: (code: string) => `${code} is out`,
    eventFlags: { green: 'Green flag', caution: 'Caution', red: 'Red flag', white: 'Final lap', checkered: 'Chequered flag' }
  },
  broadcast: {
    battleTitle: 'Battle',
    battleMeasuring: 'GAP',
    battleClosing: (perLap: string) => `CLOSING ${perLap}s / LAP`,
    battlePulling: (perLap: string) => `PULLING AWAY ${perLap}s / LAP`,
    gapsTitle: 'Gaps',
    perLap: 's / LAP',
    battleClosingCatch: (perLap: string, laps: number) =>
      `CLOSING ${perLap}s / LAP · CATCH IN ~${laps} ${laps === 1 ? 'LAP' : 'LAPS'}`,
    towerModes: {
      interval: 'INTERVAL',
      gap: 'GAP TO LEADER',
      last: 'LAST LAP',
      best: 'BEST LAP',
      pits: 'PIT STOPS',
      positions: 'POSITIONS'
    },
    bannerTitles: {
      fastestLap: 'FASTEST LAP',
      overtake: 'OVERTAKE',
      leader: 'NEW LEADER',
      pitIn: 'PIT STOP',
      pitOut: 'PIT EXIT',
      winner: 'WINNER',
      retire: 'RETIRED'
    },
    bannerPasses: (codes: string[]) => `PASSES ${codes.join(' · ')}`,
    bannerPassesCount: (count: number) => `PASSES ${count} CARS`,
    bannerFrom: (code: string) => `FROM ${code}`,
    bannerInPit: 'IN PIT',
    bannerPitLane: 'PIT LANE',
    bannerOut: 'OUT',
    bannerFirstTime: 'FIRST TIME',
    lowerThirdPosition: (position: number) => `P${position}`,
    replay: 'REPLAY',
    introLength: 'LENGTH',
    introTurns: 'TURNS',
    introLaps: 'LAPS',
    introDuration: 'DURATION',
    introAir: 'AIR',
    introTrack: 'TRACK',
    introSkies: 'SKY',
    introRain: 'RAIN',
    introWind: 'WIND',
    introSurface: 'SURFACE',
    introCars: (count: number) => `${count} ${count === 1 ? 'CAR' : 'CARS'}`,
    introSof: 'SOF',
    skies: { clear: 'CLEAR', 'partly-cloudy': 'PARTLY CLOUDY', 'mostly-cloudy': 'MOSTLY CLOUDY', overcast: 'OVERCAST' },
    // Index = irsdk_TrackWetness.
    wetness: ['–', 'DRY', 'MOSTLY DRY', 'DAMP', 'LIGHTLY WET', 'WET', 'VERY WET', 'EXTREMELY WET'],
    classificationGrid: 'STARTING GRID',
    classificationResult: 'RESULT',
    classificationStandings: 'STANDINGS',
    colPos: 'POS',
    colDriver: 'DRIVER',
    colTeam: 'TEAM',
    colLaps: 'LAPS',
    colGap: 'GAP',
    colBest: 'BEST LAP',
    colGained: '+/-',
    colPits: 'PITS',
    compareTitle: 'HEAD TO HEAD',
    compareBest: 'BEST LAP',
    compareLast: 'LAST LAP',
    compareAvg: 'AVERAGE LAP',
    compareStint: 'STINT',
    compareStops: 'PIT STOPS',
    compareLaps: (laps: number) => `${laps} ${laps === 1 ? 'LAP' : 'LAPS'}`,
    lapsTitle: 'LAP TIMES',
    lapsLap: (lap: number) => `LAP ${lap}`,
    lapsPit: 'PIT',
    lapsEmpty: 'WAITING FOR LAPS',
    towerFinished: 'FINISHED',
    towerFinalLap: 'FINAL LAP',
    towerLeader: 'LEADER',
    towerPit: 'PIT',
    towerOut: 'OUT',
    towerLap: (lap: number, total: number | null) => (total ? `LAP ${lap} / ${total}` : `LAP ${lap}`),
    towerSession: { practice: 'PRACTICE', qualify: 'QUALIFYING', race: 'RACE', warmup: 'WARMUP' },
    cameraTitle: 'ON CAMERA',
    radioTitle: 'RADIO',
    cameraAhead: 'AHEAD',
    cameraBehind: 'BEHIND',
    leadersTitle: 'CLASS LEADERS',
    rcTitle: 'RACE CONTROL',
    rcFastestLap: (code: string, time: string) => `FASTEST LAP ${code} ${time}`,
    rcOvertake: (code: string, others: string[], position: number) => `${code} PASSES ${others.join(', ')} FOR P${position}`,
    rcLeader: (code: string, className: string) => `${code} TAKES THE LEAD${className ? ` IN ${className}` : ''}`,
    rcPitIn: (code: string) => `${code} PITS`,
    rcPitOut: (code: string, laneSec: number | null) =>
      laneSec !== null ? `${code} LEAVES THE PITS · ${laneSec.toFixed(1)}s` : `${code} LEAVES THE PITS`,
    rcWinner: (code: string, className: string) => `${code} WINS${className ? ` IN ${className}` : ''}`,
    rcRetire: (code: string) => `${code} RETIRED`,
    towerFlags: {
      checkered: 'CHEQUERED FLAG',
      red: 'RED FLAG',
      caution: 'CAUTION',
      yellow: 'YELLOW FLAG',
      white: 'FINAL LAP',
      green: 'GREEN FLAG'
    }
  }
} as const
