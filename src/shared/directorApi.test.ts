import { describe, expect, it } from 'vitest'
import { DEFAULT_DIRECTOR_SETTINGS } from './director'
import { defaultSetting, GRAPHIC_API_FIELDS, SETTINGS_API_FIELDS } from './directorApi'

// onAir and overlays.hidden are state fields. sourceScale only changes the size shown in the director window.
const NOT_A_SETTING_FIELD = ['onAir', 'overlays', 'sourceScale']

describe('director API fields', () => {
  const fields = [...Object.values(GRAPHIC_API_FIELDS), SETTINGS_API_FIELDS].flatMap((entry) => Object.values(entry))
  const reachable = new Set(fields.flatMap((field) => ('group' in field ? [`${field.group}.${field.key}`] : [])))

  it('covers every director setting', () => {
    const all = Object.entries(DEFAULT_DIRECTOR_SETTINGS)
      .filter(([group]) => !NOT_A_SETTING_FIELD.includes(group))
      .flatMap(([group, values]) => Object.keys(values).map((key) => `${group}.${key}`))
    expect(all.filter((name) => !reachable.has(name))).toEqual([])
  })

  it('points only to settings that exist', () => {
    for (const field of fields) if ('group' in field) expect(defaultSetting(field.group, field.key)).toBeDefined()
  })
})
