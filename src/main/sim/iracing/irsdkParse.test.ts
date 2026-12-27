import { describe, expect, it } from 'vitest'
import { parseSessionYaml } from './irsdkParse'

const driver = (encoding: 'ISO_8859_1' | 'UTF8', teamName: string) => {
  const text = `WeekendInfo:\n Encoding: ${encoding}\nDriverInfo:\n Drivers:\n - CarIdx: 0\n   TeamName: ${teamName}\n   CarNumber: "007"\n`
  const session = parseSessionYaml(text) as { DriverInfo: { Drivers: { TeamName: unknown; CarNumber: unknown }[] } }
  return session.DriverInfo.Drivers[0]
}

describe('parseSessionYaml', () => {
  it.each([
    '"A" vs "B"', '"Best" Team "X"', '"end\\"', 'My "Best" Team', '"Best"', '"',
    "The 'Best' Team", `"The 'Best' Team"`, "'Best' Team", "'Best'", "'",
    'Team: 1', "It's #1", 'C:\\Racing', '- [x] {y}', '123', ''
  ])('keeps the team name %s of the ISO-8859-1 mode', (name) => {
    expect(driver('ISO_8859_1', name)).toEqual({ CarIdx: 0, TeamName: name, CarNumber: '007' })
  })

  it('takes off the quotes that iRacing adds in the UTF-8 mode', () => {
    expect(driver('UTF8', '"The \'Best\' Team"').TeamName).toBe("The 'Best' Team")
    expect(driver('UTF8', '"My \\"Best\\" Team"').TeamName).toBe('My "Best" Team')
  })
})
