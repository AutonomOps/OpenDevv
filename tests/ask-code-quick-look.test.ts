import assert from 'node:assert/strict'
import test from 'node:test'
import { STARTERS, exploreMore } from '../packages/renderer/src/app/views/askcodeModel'

const widget = (widgetId?: string) => ({ role: 'widget', widgetId })
const user = { role: 'user' }
const answer = { role: 'assistant' }
const [stats, subsystems, hubs, health] = STARTERS

test('Explore more offers the Quick Look views a conversation has not shown, in chip order', () => {
  assert.deepEqual(STARTERS, ['agent.graph-stats', 'arch.subsystems', 'arch.hubs', 'quality.health'])
  assert.deepEqual(exploreMore([widget(stats)], false), [subsystems, hubs, health])
  assert.deepEqual(exploreMore([widget(stats), widget(subsystems)], false), [hubs, health])
  assert.deepEqual(exploreMore([widget(health), widget(stats)], false), [subsystems, hubs])
  // A view shown earlier counts, whatever came between it and the latest result.
  assert.deepEqual(exploreMore([widget(hubs), user, answer, widget('arch.layers'), widget(subsystems)], false), [stats, health])
  assert.deepEqual(exploreMore(STARTERS.map(id => widget(id)), false), [])
})

test('Explore more follows only a Quick Look result that ends the conversation', () => {
  assert.deepEqual(exploreMore([], false), [])
  assert.deepEqual(exploreMore([user, answer], false), [])
  // A typed question or another widget after a result takes the row away from it.
  assert.deepEqual(exploreMore([widget(stats), user, answer], false), [])
  assert.deepEqual(exploreMore([widget(stats), user], false), [])
  assert.deepEqual(exploreMore([widget(stats), widget('arch.layers')], false), [])
  assert.deepEqual(exploreMore([widget(stats), widget()], false), [])
  assert.deepEqual(exploreMore([widget(stats), user, answer, widget(health)], false), [subsystems, hubs])
})

test('Explore more stays hidden while a request runs', () => {
  assert.deepEqual(exploreMore([widget(stats)], true), [])
  assert.deepEqual(exploreMore([user, answer, widget(hubs)], true), [])
})
