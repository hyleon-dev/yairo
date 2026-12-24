import { describe, expect, it } from 'vitest'
import { DEFAULT_DIRECTOR_SETTINGS, type DirectorFrame } from '../../shared/director'
import { DirectorService, type DirectorHost } from './directorService'

const HOST = {
  loadOverlaysHidden: () => false,
  loadOnAir: () => ({}),
  loadTeamDrivers: () => [],
  loadGapsSettings: () => DEFAULT_DIRECTOR_SETTINGS.gaps,
  loadEventSettings: () => DEFAULT_DIRECTOR_SETTINGS.events,
  loadFavoriteSettings: () => DEFAULT_DIRECTOR_SETTINGS.favorite,
  loadReplaySettings: () => DEFAULT_DIRECTOR_SETTINGS.replay,
  loadLowerThirdSettings: () => DEFAULT_DIRECTOR_SETTINGS.lowerThird
}

// Every other host call does nothing.
const host = new Proxy(HOST, {
  get: (target, name) => Reflect.get(target, name) ?? (() => undefined)
}) as unknown as DirectorHost

const frame = (eventKey: string, sessionNum: number, timeSec: number): DirectorFrame =>
  ({
    sim: 'iracing',
    isReplay: false,
    session: { eventKey, sessionNum, sessionKey: `${eventKey}|${sessionNum}`, timeSec, flags: 0, lapsToGo: null },
    cars: [{ carIdx: 1, carNumber: '1', classId: 1, bestLapTime: 0 }],
    classes: []
  }) as unknown as DirectorFrame

function serviceWithBookmark(): DirectorService {
  const service = new DirectorService(host)
  service.start()
  service.handleFrame(frame('a', 1, 100))
  expect(service.mark()).toBeNull()
  return service
}

describe('event log', () => {
  it('stays from qualifying to the race and is empty in the next event', () => {
    const service = serviceWithBookmark()
    service.handleFrame(frame('a', 2, 0))
    expect(service.getEvents()).toHaveLength(1)
    service.handleFrame(frame('b', 2, 50))
    expect(service.getEvents()).toEqual([])
  })

  it('keeps the restored log of another event', () => {
    const service = serviceWithBookmark()
    const saved = service.exportMain()
    const next = frame('b', 2, 50)
    service.restore({ ...saved, log: [...saved.log, ...saved.log] }, 0, next)
    service.handleFrame(next)
    expect(service.getEvents()).toHaveLength(2)
  })
})
