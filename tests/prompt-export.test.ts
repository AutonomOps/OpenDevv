import assert from 'node:assert/strict'
import test from 'node:test'
import { MillionController } from '../packages/extras/src/library/millionController'
import { promptAt, splitSystemUser } from '../packages/extras/src/library/million'

test('split export fills user context once and leaves the system instructions intact', () => {
  const controller = new MillionController(() => {})
  const prompt = promptAt(0)
  controller.open = prompt
  const copies: string[] = []
  controller.copy = async text => { copies.push(text ?? '') }
  const { system, user } = splitSystemUser(prompt)

  controller.values = {
    'project name': 'Atlas Alpha',
    'paste code, files or details': 'const keys = [project name]\n// $&',
    'current behaviour': '   ',
  }
  controller.exportAs('split')
  const expected = user.replace('[project name]', 'Atlas Alpha')
    .replace('[paste code, files or details]', () => 'const keys = [project name]\n// $&')
  assert.deepEqual(copies, [`SYSTEM:\n${system}\n\nUSER:\n${expected}`])

  controller.values = { 'current behaviour': 'Two requests' }
  controller.exportAs('split')
  assert.equal(copies[1], `SYSTEM:\n${system}\n\nUSER:\n${user.replace('[current behaviour]', 'Two requests')}`)
})
