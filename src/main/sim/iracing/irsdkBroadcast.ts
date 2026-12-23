import koffi from 'koffi'
import type { SimReplayCommand } from '../snapshot'

// Remote control of the sim via window messages, layout from irsdk_defines.h
// (irsdk_BroadcastMsg). iRacing listens to a registered message sent to all windows.

const HWND_BROADCAST = 0xffff

export const BROADCAST_MSG = {
  camSwitchPos: 0,
  camSwitchNum: 1,
  camSetState: 2,
  replaySetPlaySpeed: 3,
  replaySetPlayPosition: 4,
  replaySearch: 5,
  replaySetState: 6,
  replaySearchSessionTime: 12
} as const

let api: { msgId: number; send: (hwnd: number, msg: number, wParam: number, lParam: number) => boolean } | null =
  null

function broadcastApi() {
  if (api) return api
  const user32 = koffi.load('user32.dll')
  const RegisterWindowMessageA = user32.func('uint32 __stdcall RegisterWindowMessageA(str name)')
  const SendNotifyMessageA = user32.func(
    'bool __stdcall SendNotifyMessageA(intptr hWnd, uint32 msg, uintptr wParam, intptr lParam)'
  )
  api = { msgId: RegisterWindowMessageA('IRSDK_BROADCASTMSG'), send: SendNotifyMessageA }
  return api
}

function makeLong(low: number, high: number): number {
  return ((low & 0xffff) | ((high & 0xffff) << 16)) >>> 0
}

// wParam = MAKELONG(msg, var1). lParam is var2 as full int, or MAKELONG(var2, var3) with var3.
// lParam is signed, so the high word must not make it a huge positive number.
export function broadcastParams(msg: number, var1: number, var2 = 0, var3?: number): { wParam: number; lParam: number } {
  return { wParam: makeLong(msg, var1), lParam: (var3 === undefined ? var2 : makeLong(var2, var3)) | 0 }
}

export function sendBroadcast(msg: number, var1: number, var2 = 0, var3?: number): boolean {
  // Mode 0 (EraseTape) deletes the replay. Never needed.
  if (msg === BROADCAST_MSG.replaySetState) throw new Error('ReplaySetState is blocked')
  const { msgId, send } = broadcastApi()
  const { wParam, lParam } = broadcastParams(msg, var1, var2, var3)
  return send(HWND_BROADCAST, msgId, wParam, lParam)
}

// Car numbers with leading zeros are encoded (padCarNum in irsdk_utils.cpp), e.g. "07" -> 2007.
export function padCarNumber(carNumber: string): number | null {
  const trimmed = carNumber.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const num = parseInt(trimmed, 10)
  const zeros = trimmed.length - String(num).length
  if (zeros <= 0) return num
  const places = (num > 99 ? 3 : num > 9 ? 2 : 1) + zeros
  return num + 1000 * places
}

// irsdk_CameraState bit. Only this bit is changed, the others are iRacing's own camera tool settings.
export const CAMERA_STATE_UI_HIDDEN = 0x08

// irsdk_csMode: positions instead of a car number in CamSwitchPos.
// -1 is named FocusAtExiting in the header, but iRacing uses it as "Most Exciting" (live check).
const CAMERA_TARGET_POS = { incident: -3, leader: -2, exciting: -1 } as const

export function switchCameraToTarget(target: keyof typeof CAMERA_TARGET_POS, groupNum: number): boolean {
  try {
    return sendBroadcast(BROADCAST_MSG.camSwitchPos, CAMERA_TARGET_POS[target], groupNum, 0)
  } catch (err) {
    console.error('[iracing] camera switch failed:', err)
    return false
  }
}

export function setCameraState(state: number): boolean {
  try {
    return sendBroadcast(BROADCAST_MSG.camSetState, state)
  } catch (err) {
    console.error('[iracing] camera state failed:', err)
    return false
  }
}

// Points the camera at a car. Camera 0 lets iRacing pick the camera within the group.
export function switchCameraToCar(carNumber: string, groupNum: number): boolean {
  const padded = padCarNumber(carNumber)
  if (padded === null) return false
  try {
    return sendBroadcast(BROADCAST_MSG.camSwitchNum, padded, groupNum, 0)
  } catch (err) {
    console.error('[iracing] camera switch failed:', err)
    return false
  }
}

// irsdk_RpySrchMode
const REPLAY_SEARCH_TO_END = 1

export interface BroadcastArgs {
  msg: number
  var1: number
  var2: number
  var3?: number
}

// Messages for one replay command. Speed N with slow motion plays at 1/(N+1) (live check).
export function replayBroadcasts(command: SimReplayCommand): BroadcastArgs[] {
  switch (command.action) {
    case 'seek':
      return [
        {
          msg: BROADCAST_MSG.replaySearchSessionTime,
          var1: command.sessionNum,
          var2: Math.max(0, Math.round(command.timeSec * 1000))
        }
      ]
    case 'speed':
      return [{ msg: BROADCAST_MSG.replaySetPlaySpeed, var1: command.speed, var2: command.slowMotion ? 1 : 0, var3: 0 }]
    case 'live':
      return [
        { msg: BROADCAST_MSG.replaySearch, var1: REPLAY_SEARCH_TO_END, var2: 0 },
        { msg: BROADCAST_MSG.replaySetPlaySpeed, var1: 1, var2: 0, var3: 0 }
      ]
  }
}

export function sendReplayCommand(command: SimReplayCommand): boolean {
  try {
    return replayBroadcasts(command).every(({ msg, var1, var2, var3 }) => sendBroadcast(msg, var1, var2, var3))
  } catch (err) {
    console.error('[iracing] replay command failed:', err)
    return false
  }
}
