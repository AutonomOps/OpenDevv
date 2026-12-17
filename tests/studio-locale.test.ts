import assert from 'node:assert/strict'
import test from 'node:test'
import { CREATE_STUDIOS } from '../packages/extras/src/studio/create'
import { splitVersions, textStats, versionsNote } from '../packages/extras/src/studio/text'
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

test('writing statistics preserve English counts and segment non-Latin prose', () => {
  const english = textStats("## Status\nWe can't ship the end-to-end flow until you run the final tests.\n\n`if (true)`")
  assert.deepEqual(english, { words: 13, sentences: 1, ease: 83, grade: 4.9, minutes: 1, tokens: 22, band: 'Very easy' })
  for (const sample of ['こんにちは、開発者の皆さん。', '你好世界', '오늘은 좋은 날입니다', 'أهلا وسهلا بالعالم', 'सभी का स्वागत है']) {
    const result = textStats(sample.repeat(20))
    assert.ok(result.words >= 12)
    assert.ok(result.minutes > 0)
    assert.ok(Number.isNaN(result.ease) && Number.isNaN(result.grade))
    assert.equal(result.band, '')
  }
  assert.equal(textStats('`你好`').words, 0)
})

test('three versions keep stable section markers around localized prose', () => {
  const studio = CREATE_STUDIOS.find(tool => tool.id === 'mind')!
  const system = studio.system({ language: 'es', format: 'message', tone: 'clear', audience: 'team' }, 'variants')
  const headings = ['Version 1', 'Version 2', 'Version 3', 'When to use each']
  for (const heading of headings) assert.ok(system.includes('"' + heading + '"'))
  const bodies = ['Uno', 'Dos', 'Tres', 'Según el contexto.']
  const answer = headings.map((heading, i) => '## ' + heading + '\n' + bodies[i]).join('\n')
  assert.deepEqual(splitVersions(answer).map(part => part.text), bodies.slice(0, 3))
  assert.equal(versionsNote(answer), '## When to use each\nSegún el contexto.')
})
