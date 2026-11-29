import koffi from 'koffi'

// Remote control of the sim via window messages, layout from irsdk_defines.h
// (irsdk_BroadcastMsg). iRacing listens to a registered message sent to all windows.

const HWND_BROADCAST = 0xffff
const BROADCAST_CAM_SWITCH_NUM = 1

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

// Points the camera at a car. Camera 0 lets iRacing pick the camera within the group.
export function switchCameraToCar(carNumber: string, groupNum: number): boolean {
  const padded = padCarNumber(carNumber)
  if (padded === null) return false
  try {
    const { msgId, send } = broadcastApi()
    // lParam is signed, so the high word must not make it a huge positive number.
    const lParam = makeLong(groupNum, 0) | 0
    return send(HWND_BROADCAST, msgId, makeLong(BROADCAST_CAM_SWITCH_NUM, padded), lParam)
  } catch (err) {
    console.error('[iracing] camera switch failed:', err)
    return false
  }
}
