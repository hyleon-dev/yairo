import type { CSSProperties } from 'react'
import type { DirectorCar, DirectorFrame } from '../../../../shared/director'
import { formatGap, formatLapTime } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { manufacturerLogoDataUri } from '../../../overlay/src/manufacturerLogos/registry'
import { stagger } from '../anim'

const m = messages.broadcast

function byClassPosition(cars: DirectorCar[], classId: number): DirectorCar[] {
  return cars
    .filter((car) => car.classId === classId && car.classPosition > 0)
    .sort((a, b) => a.classPosition - b.classPosition)
}

// Race: lead over P2. Otherwise the best lap of the leader.
function leaderValue(leader: DirectorCar, second: DirectorCar | undefined, isRace: boolean): string {
  if (!isRace) return formatLapTime(leader.bestLapTime) || '–'
  if (!second) return m.towerLeader
  return formatGap(second.intervalSec, second.lapsDownToAhead) || m.towerLeader
}

export function ClassLeadersGraphic({ frame }: { frame: DirectorFrame }) {
  const { session } = frame
  return (
    <div className="bc-leaders">
      <div className="bc-battle-title">{m.leadersTitle}</div>
      <div className="bc-leaders-list bc-stagger">
        {frame.classes.map((info, index) => {
          const cars = byClassPosition(frame.cars, info.classId)
          const leader = cars[0]
          const fastest = frame.cars.find((car) => car.classId === info.classId && car.isClassFastestLap)
          const logo = leader ? manufacturerLogoDataUri(leader.manufacturerLogoKey) : null
          return (
            <div
              key={info.classId}
              className="bc-leaders-class"
              style={{ ...stagger(index), '--class-color': info.colorHex } as CSSProperties}
            >
              <div className="bc-leaders-head">
                <span className="bc-leaders-name">{info.className}</span>
                <span className="bc-leaders-meta">
                  {m.introCars(info.carCount)}
                  {info.strengthOfField !== null && ` · ${m.introSof} ${Math.round(info.strengthOfField)}`}
                </span>
              </div>
              {leader && (
                <div className="bc-leaders-row">
                  <span className="bc-leaders-pos">1</span>
                  <span className="bc-leaders-logo">{logo && <img src={logo} alt="" />}</span>
                  <span key={leader.carIdx} className="bc-leaders-driver bc-value-in">
                    <b>{leader.code}</b> {leader.name}
                  </span>
                  <span className="bc-leaders-value">{leaderValue(leader, cars[1], session.isRace)}</span>
                </div>
              )}
              {session.isRace && fastest && fastest.bestLapTime > 0 && (
                <div className="bc-leaders-fastest">
                  <span>{m.bannerTitles.fastestLap}</span>
                  <span>
                    {fastest.code} <b className="bc-tower-fastest">{formatLapTime(fastest.bestLapTime)}</b>
                  </span>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
