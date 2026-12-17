import assert from 'node:assert/strict'
import test from 'node:test'
import { CREATE_STUDIOS } from '../packages/extras/src/studio/create'
import { HOUSE_RULES } from '../packages/extras/src/studio/types'

for (const id of ['mind', 'docforge']) {
  test(id + ' uses the chosen language throughout its writing instructions', () => {
    const studio = CREATE_STUDIOS.find(tool => tool.id === id)!
    const defaults = Object.fromEntries(studio.options.map(option => [option.id, option.default]))
    const languages = studio.options.find(option => option.id === 'language')!.choices
    for (const action of studio.actions) {
      const standard = studio.system(defaults, action.id)
      assert.ok(standard.endsWith(HOUSE_RULES))
      for (const choice of languages) {
        const system = studio.system({ ...defaults, language: choice.id }, action.id)
        const expected = choice.id === 'zh' ? 'Simplified Chinese' : choice.label
        assert.ok(system.includes('Write in clear, direct ' + expected + '.'))
        assert.equal(system.includes('Write in clear, direct English.'), choice.id === 'en')
        if (id === 'docforge' && choice.id !== 'en') {
          assert.match(system, /keep code, commands and identifiers as they are/i)
        }
      }
      for (const language of ['unknown', '__proto__', 'constructor']) {
        assert.equal(studio.system({ ...defaults, language }, action.id), standard)
      }
    }
  })
}
