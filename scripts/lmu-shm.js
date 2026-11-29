// LMU shared memory access for the local dump scripts. Not part of the running app.
// LMU must run with "Settings > Gameplay > Enable Plugins" on.
const koffi = require('koffi')
const { LMU_SIZES } = require('../src/main/sim/lmu/lmuOffsets.ts')

const FILE_MAP_READ = 0x0004
const FILE_MAP_WRITE = 0x0002
const SYNCHRONIZE = 0x00100000
const EVENT_MODIFY_STATE = 0x0002
const WAIT_OBJECT_0 = 0

const k32 = koffi.load('kernel32.dll')
const OpenFileMappingA = k32.func('void* __stdcall OpenFileMappingA(uint32 access, bool inherit, str name)')
const MapViewOfFile = k32.func('void* __stdcall MapViewOfFile(void* h, uint32 access, uint32 hi, uint32 lo, size_t n)')
const OpenEventA = k32.func('void* __stdcall OpenEventA(uint32 access, bool inherit, str name)')
const WaitForSingleObject = k32.func('uint32 __stdcall WaitForSingleObject(void* h, uint32 ms)')
const SetEvent = k32.func('bool __stdcall SetEvent(void* h)')
const GetLastError = k32.func('uint32 __stdcall GetLastError()')

function mapView(name, size, access) {
  const h = OpenFileMappingA(access, false, name)
  if (!h) throw new Error(`OpenFileMapping(${name}) failed, error ${GetLastError()}. Is LMU running with plugins on?`)
  const ptr = MapViewOfFile(h, access, 0, 0, size)
  if (!ptr) throw new Error(`MapViewOfFile(${name}) failed, error ${GetLastError()}`)
  return koffi.view(ptr, size)
}

function openLmuSharedMemory() {
  const data = new Uint8Array(mapView('LMU_Data', LMU_SIZES.objectOut, FILE_MAP_READ))
  // LockData { LONG waiters; LONG busy; }, same protocol as SharedMemoryLock in the header.
  const lock = new Int32Array(mapView('LMU_SharedMemoryLockData', 8, FILE_MAP_READ | FILE_MAP_WRITE))
  const lockEvent = OpenEventA(EVENT_MODIFY_STATE | SYNCHRONIZE, false, 'LMU_SharedMemoryLockEvent')
  const holdEvent = OpenEventA(SYNCHRONIZE, false, 'LMU_Data_HoldEvent')
  const dataEvent = OpenEventA(SYNCHRONIZE, false, 'LMU_Data_DataEvent')

  // Copy of the whole block, or null if the lock is busy.
  function snapshot() {
    let locked = false
    for (let i = 0; i < 4000 && !locked; i++) locked = Atomics.compareExchange(lock, 1, 0, 1) === 0
    if (!locked) return null
    try {
      return Buffer.from(data)
    } finally {
      Atomics.store(lock, 1, 0)
      if (Atomics.load(lock, 0) > 0 && lockEvent) SetEvent(lockEvent)
    }
  }

  function waitForFrame(ms) {
    if (!holdEvent || !dataEvent) return false
    return WaitForSingleObject(holdEvent, ms) === WAIT_OBJECT_0 && WaitForSingleObject(dataEvent, ms) === WAIT_OBJECT_0
  }

  return { snapshot, waitForFrame, events: { hold: !!holdEvent, data: !!dataEvent, lock: !!lockEvent } }
}

function str(buf, off, len) {
  const bytes = buf.subarray(off, off + len)
  const end = bytes.indexOf(0)
  const raw = bytes.subarray(0, end === -1 ? len : end)
  const nonAscii = raw.some((b) => b > 0x7f)
  return nonAscii ? { utf8: raw.toString('utf8'), latin1: raw.toString('latin1') } : raw.toString('ascii')
}

const vec3 = (buf, off) => ({ x: buf.readDoubleLE(off), y: buf.readDoubleLE(off + 8), z: buf.readDoubleLE(off + 16) })

const REST_BASE = 'http://127.0.0.1:6397'

// Parsed JSON, the text for non-JSON answers, or { error } on failure.
async function rest(method, route, timeoutMs = 2000) {
  try {
    const res = await fetch(REST_BASE + route, { method, signal: AbortSignal.timeout(timeoutMs) })
    const text = await res.text()
    if (!res.ok) return { error: `HTTP ${res.status}`, body: text.slice(0, 300) }
    try {
      return JSON.parse(text)
    } catch {
      return text
    }
  } catch (err) {
    return { error: err.message }
  }
}

module.exports = { openLmuSharedMemory, str, vec3, rest, REST_BASE }
