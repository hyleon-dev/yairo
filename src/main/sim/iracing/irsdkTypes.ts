// Own types for the iRacing SDK data. Only the fields this app reads.
// Telemetry names and units: irsdk_defines.h and the var headers at runtime.

export const VAR_TYPE = { char: 0, bool: 1, int: 2, bitField: 3, float: 4, double: 5 } as const
export type VarType = (typeof VAR_TYPE)[keyof typeof VAR_TYPE]

export interface TelemetryVariable<T extends number | boolean = number> {
  name: string
  description: string
  unit: string
  countAsTime: boolean
  length: number
  varType: VarType
  value: T[]
}

type BoolVarName = 'IsOnTrack' | 'IsGarageVisible' | 'WeatherDeclaredWet' | 'IsReplayPlaying' | 'OnPitRoad' | 'LapDeltaToSessionBestLap_OK' | 'CarIdxOnPitRoad' | 'CarIdxP2P_Status'

type NumberVarName =
  | 'AirTemp'
  | 'Brake'
  | 'CamCarIdx'
  | 'ReplayFrameNum'
  | 'ReplayFrameNumEnd'
  | 'ReplaySessionNum'
  | 'ReplaySessionTime'
  | 'RadioTransmitCarIdx'
  | 'Skies'
  | 'Precipitation'
  | 'WindVel'
  | 'TrackWetness'
  | 'CamGroupNumber'
  | 'CamCameraState'
  | 'CarIdxBestLapTime'
  | 'CarIdxEstTime'
  | 'CarIdxF2Time'
  | 'CarIdxGear'
  | 'CarIdxLap'
  | 'CarIdxLapCompleted'
  | 'CarIdxLapDistPct'
  | 'CarIdxLastLapTime'
  | 'CarIdxP2P_Count'
  | 'CarIdxPaceFlags'
  | 'CarIdxPaceLine'
  | 'CarIdxPaceRow'
  | 'CarIdxPosition'
  | 'CarIdxRPM'
  | 'CarIdxSessionFlags'
  | 'CarIdxSteer'
  | 'CarIdxTireCompound'
  | 'CarIdxTrackSurface'
  | 'Clutch'
  | 'EngineWarnings'
  | 'FuelLevel'
  | 'FuelLevelPct'
  | 'Gear'
  | 'Lap'
  | 'LapBestLapTime'
  | 'LapCurrentLapTime'
  | 'LapDeltaToSessionBestLap'
  | 'LapDistPct'
  | 'LapLastLapTime'
  | 'PaceMode'
  | 'PitSvFuel'
  | 'PlayerCarDriverIncidentCount'
  | 'PlayerCarIdx'
  | 'PlayerCarMyIncidentCount'
  | 'PlayerCarPosition'
  | 'PlayerCarTeamIncidentCount'
  | 'RPM'
  | 'SessionFlags'
  | 'SessionLapsRemainEx'
  | 'SessionLapsTotal'
  | 'SessionNum'
  | 'SessionState'
  | 'SessionTick'
  | 'SessionTime'
  | 'SessionTimeRemain'
  | 'SessionTimeTotal'
  | 'SessionTimeOfDay'
  | 'Speed'
  | 'Throttle'
  | 'TrackTempCrew'
  | `${'LF' | 'RF' | 'LR' | 'RR'}${'wearL' | 'wearM' | 'wearR' | 'tempCL' | 'tempCM' | 'tempCR'}`

// Optional: which variables exist depends on car and session.
export type TelemetryVarList = { [K in BoolVarName]?: TelemetryVariable<boolean> } & {
  [K in NumberVarName]?: TelemetryVariable<number>
}

// Session YAML. Types say what the YAML parser can really return, not what iRacing means.

export interface Driver {
  CarIdx: number
  UserName: string
  UserID: number
  TeamName: string
  CarNumber: string
  CarID: number
  CarScreenName: string
  CarClassID: number
  CarClassShortName: string
  CarClassColor: number
  CarClassEstLapTime: number
  CarIsPaceCar: number
  IsSpectator: number
  IRating: number
  LicString: string
  LicColor: number
  CurDriverIncidentCount: number
  FlairName?: string
  TeamID?: number
  CarPath?: string
  // Look of car, number and helmet, e.g. "9,ff2929,000000,000000". Not in STRING_FIELDS, so read with String().
  CarDesignStr?: unknown
  CarNumberDesignStr?: unknown
  HelmetDesignStr?: unknown
  CarNumberRaw?: number
  CarSponsor_1?: number
  CarSponsor_2?: number
}

export interface DriverInfo {
  DriverCarIdx: number
  DriverCarIdleRPM: number
  DriverCarSLFirstRPM: number
  DriverCarSLShiftRPM: number
  DriverCarSLLastRPM: number
  DriverCarSLBlinkRPM: number
  DriverCarFuelMaxLtr: number
  DriverCarMaxFuelPct: number
  // Compounds by CarIdxTireCompound index. Also there for spectators, the same list for all classes (live check).
  DriverTires?: { TireIndex: number; TireCompoundType: string }[]
  Drivers: Driver[]
}

export interface WeekendInfo {
  // 0 offline.
  SubSessionID?: number
  // "full" live, "replay" for a replay file.
  SimMode?: string
  // 1 = team race.
  TeamRacing?: number
  // e.g. "DriveFairShare_AllMustDrive", "None" without rules.
  DCRuleSet?: string
  MinDrivers?: number
  MaxDrivers?: number
  TrackID: number
  // Path in the track folder with spaces, e.g. "lemans full".
  TrackName: string
  TrackDisplayName: string
  TrackConfigName?: string
  TrackCity?: string
  TrackCountry?: string
  TrackNumTurns?: number
  // e.g. "5.79 km"
  TrackLength: string
  // Degrees, but as text with the unit "m", e.g. "27.450203 m" (live check 29.11.2026).
  TrackLatitude?: string | number
  TrackLongitude?: string | number
  WeekendOptions?: {
    // e.g. "17x" or "unlimited". A bare number comes back as number.
    IncidentLimit?: string | number
    // Day of the event, ISO text. The YAML parser can turn it into a Date.
    Date?: string | Date
  }
}

export interface SessionResultsPosition {
  CarIdx: number
  Position: number
  LapsComplete: number
  FastestTime: number
  LastTime: number
  // Race: deficit to the overall leader, updated at each line crossing. Otherwise the best lap time.
  Time: number
}

export interface SessionInfo {
  SessionNum: number
  SessionType: string
  SessionTrackRubberState?: string
  ResultsPositions?: SessionResultsPosition[] | null
}

export interface CameraGroup {
  GroupNum: number
  GroupName: string
  // Scenic cameras do not follow a car.
  IsScenic?: boolean
}

export interface CameraInfo {
  Groups: CameraGroup[]
}

export interface SplitTimeInfo {
  Sectors?: { SectorNum: number; SectorStartPct: number }[]
}

export interface SessionList {
  Sessions: SessionInfo[]
}
