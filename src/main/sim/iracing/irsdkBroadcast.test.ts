import { describe, expect, it } from 'vitest'
import { BROADCAST_MSG, broadcastParams, padCarNumber, replayBroadcasts } from './irsdkBroadcast'

describe('broadcastParams', () => {
  it('packs two 16-bit values into lParam', () => {
    expect(broadcastParams(BROADCAST_MSG.camSwitchNum, 2007, 11, 0)).toEqual({ wParam: (2007 << 16) | 1, lParam: 11 })
    expect(broadcastParams(BROADCAST_MSG.replaySetPlaySpeed, 2, 1, 0)).toEqual({ wParam: (2 << 16) | 3, lParam: 1 })
  })

  it('keeps negative camera positions in 16 bit', () => {
    expect(broadcastParams(BROADCAST_MSG.camSwitchPos, -3, 4, 0).wParam).toBe(0xfffd0000)
  })

  it('passes a full 32-bit lParam without var3', () => {
    // 24 h in ms fits, and stays a positive int.
    expect(broadcastParams(BROADCAST_MSG.replaySearchSessionTime, 2, 86_400_000)).toEqual({
      wParam: (2 << 16) | 12,
      lParam: 86_400_000
    })
  })

  it('keeps lParam signed when the high word is set', () => {
    expect(broadcastParams(BROADCAST_MSG.camSwitchPos, 1, 0, 0xffff).lParam).toBeLessThan(0)
  })
})

describe('padCarNumber', () => {
  it('keeps numbers without leading zeros', () => {
    expect(padCarNumber('7')).toBe(7)
    expect(padCarNumber('123')).toBe(123)
  })

  it('encodes leading zeros like the iRacing SDK', () => {
    expect(padCarNumber('07')).toBe(2007)
    expect(padCarNumber('007')).toBe(3007)
    expect(padCarNumber('042')).toBe(3042)
  })

  it('rejects numbers with letters', () => {
    expect(padCarNumber('A1')).toBeNull()
  })
})

describe('replayBroadcasts', () => {
  it('seeks to the session time in ms', () => {
    expect(replayBroadcasts({ action: 'seek', sessionNum: 2, timeSec: 1234.5678 })).toEqual([
      { msg: BROADCAST_MSG.replaySearchSessionTime, var1: 2, var2: 1_234_568 }
    ])
  })

  it('never seeks before the session start', () => {
    expect(replayBroadcasts({ action: 'seek', sessionNum: 0, timeSec: -3 })[0].var2).toBe(0)
  })

  it('packs slow motion into the low word of lParam', () => {
    const [speed] = replayBroadcasts({ action: 'speed', speed: 1, slowMotion: true })
    expect(broadcastParams(speed.msg, speed.var1, speed.var2, speed.var3)).toEqual({ wParam: (1 << 16) | 3, lParam: 1 })
  })

  it('goes live with search to end and normal speed', () => {
    expect(replayBroadcasts({ action: 'live' })).toEqual([
      { msg: BROADCAST_MSG.replaySearch, var1: 1, var2: 0 },
      { msg: BROADCAST_MSG.replaySetPlaySpeed, var1: 1, var2: 0, var3: 0 }
    ])
  })

  it('never sends ReplaySetState', () => {
    const all = [
      { action: 'seek', sessionNum: 0, timeSec: 10 },
      { action: 'speed', speed: 1, slowMotion: false },
      { action: 'live' }
    ] as const
    for (const command of all) {
      expect(replayBroadcasts(command).some((entry) => entry.msg === BROADCAST_MSG.replaySetState)).toBe(false)
    }
  })
})
