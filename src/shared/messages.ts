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
      'unknown-scope': 'This type of preset is not supported by this YAiRO version.'
    } as Record<PresetImportError, string>,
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
  }
} as const
