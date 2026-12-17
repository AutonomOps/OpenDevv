import { exercise } from './assertions.mjs'
import { STUDIOS, StudioController } from '../../packages/extras/src/studio'
import { studioPower } from '../../packages/extras/src/studio/power'
import { studioExtra } from '../../packages/extras/src/studio/extra'
import { ribbonView } from '../../packages/extras/src/studio/ribbon'
import { textStats, fillPlaceholders, placeholdersOf } from '../../packages/extras/src/studio/text'
import { mailtoUrl, issueUrl } from '../../packages/extras/src/studio/guard'
import { openUrl } from '../../packages/extras/src/studio/openIn'

const cfg = STUDIOS.mind
const variants = '## Version 1\nStart now\n## Version 2\nShip now\n## Version 3\nReady by Friday\n## When to use each\nPick by deadline.'
const options = 'Subject options:\n1. Release & QA\n2. Release status\n3. This week\n\nHi team.'
const prose = 'We ship the fix on time. We run the test in full.'

// The controller handles edits and revisions. Keep the model and external
// applications disconnected and inspect outgoing instructions or URLs locally.
function writing(text = '', opts = {}) {
  return Object.assign(Object.create(StudioController.prototype), {
    cfg, featureId: cfg.id, input: '', opts, output: { text, action: 'transform', opts: { language: 'en' } },
    history: [], historyQuery: '', proj: { files: [] }, suite: { docs: [] }, versions: [], vIndex: -1, ask: '',
    changed() {}, saveDraft() {}, save() {},
  })
}

export async function run() {
  return exercise([
    ['Writing audience tips follow the chosen preset', audience => {
      const ctl = writing('', { audience })
      return [studioExtra(ctl).optionTips.map(t => t.key), cfg.system(ctl.opts, 'transform').includes('audience: exec')]
    }, 'exec', '', [['audience'], true], [[], false]],
    ['Writing versions omit the closing guidance', text => {
      const ctl = writing(text)
      ctl.output.action = 'variants'
      const v = studioPower(ctl)
      return [v.showVariants, v.variantCards.map(c => c.text)]
    }, variants, 'Version 1\nOnly one', [true, ['Start now', 'Ship now', 'Ready by Friday']], [false, []]],
    ['Writing recent results match action and title', q => {
      const ctl = writing()
      ctl.history = [{ id: 'prev', title: 'Launch', data: { action: 'variants' }, at: Date.now() }]
      studioPower(ctl).onHistoryQuery({ target: { value: q } })
      const v = studioExtra(ctl)
      return [v.historyEmpty, v.history.map(h => h.key)]
    }, 'LAUNCH THREE', 'Launch missing', [false, ['prev']], [true, []]],
    ['Writing template preview and applied fields agree', value => {
      const ctl = writing()
      ctl.pickTemplate('standup')
      const form = studioPower(ctl)
      form.tplFields[0].onInput({ target: { value } })
      const preview = studioPower(ctl).tplPreview
      ctl.applyTemplate()
      return [preview === ctl.input, ctl.input.split('\n')[0]]
    }, '  Tests  ', '', [true, 'yesterday: Tests'], [true, 'yesterday: [What you finished]']],
    ['Writing revision chips restore an earlier draft', i => {
      const ctl = writing()
      ctl.addVersion('Initial', 'Draft')
      ctl.addVersion('Short', 'Revision')
      studioPower(ctl).versionChips[i]?.onClick()
      return [ctl.output.text, ctl.versions.length]
    }, 0, 3, ['Initial', 2], ['Short', 2]],
    ['Writing reading ease requires enough prose', text => {
      const s = textStats(text)
      return [s.words, s.sentences, s.band, Number.isFinite(s.ease)]
    }, prose, 'Short.', [12, 2, 'Very easy', true], [1, 1, '', false]],
    ['Writing tone and word budget reach the prompt', opts => {
      const system = cfg.system(opts, 'transform')
      return [system.includes('formal tone'), system.includes('about 50 words')]
    }, { tone: 'formal', length: 'short' }, { tone: 'clear', length: 'any' }, [true, true], [false, false]],
    ['Writing translation appears only for a changed language', language => {
      const ctl = writing('Ready', { language })
      let result = []
      ctl.refine = (ask, label) => { result = [label, ask.includes('into Spanish')] }
      studioExtra(ctl).refineChips.find(c => c.key === 'translate')?.onClick()
      return result
    }, 'es', 'en', ['Translate to Spanish', true], []],
    ['Writing mail uses the first suggested subject and strips alternatives', text => {
      const fields = new URL(mailtoUrl(text)).searchParams
      return [fields.get('subject'), fields.get('body')]
    }, options, 'Hi team.', ['Release & QA', 'Hi team.'], ['', 'Hi team.']],
    ['Writing retains a greeting after compact subject choices', text => {
      const fields = new URL(mailtoUrl(text)).searchParams
      return [fields.get('subject'), fields.get('body')]
    }, '## Subject options\n1.Launch\n2.Next\n\n**Hi team,**\nDetails',
    '**Subject options:**\r\n- Status\r\n- News\r\n**Hi,**\r\n- Update',
    ['Launch', 'Hi team,\nDetails'], ['Status', 'Hi,\n- Update']],
    ['Writing separates loose subject choices from a new task list', text => {
      const fields = new URL(mailtoUrl(text)).searchParams
      return [fields.get('subject'), fields.get('body')]
    }, '## Subject options\n1. Launch\n\n2. Plan B\n\n3. Plan C\n\nHi team',
    '## Subject options\n1. Launch\n2. Update\n\n1. Check the build\n2. Deploy',
    ['Launch', 'Hi team'], ['Launch', '1. Check the build\n2. Deploy']],
    ['Writing removes consecutive labelled alternatives only', text => {
      const fields = new URL(mailtoUrl(text)).searchParams
      return [fields.get('subject'), fields.get('body')]
    }, 'Subject: Launch\nSubject: Second option\n\nHi team',
    'Subject: Launch\nHi team\nSubject: Previous message',
    ['Launch', 'Hi team'], ['Launch', 'Hi team\nSubject: Previous message']],
    ['Writing social limits exclude edit notes', n => {
      const ctl = writing('A'.repeat(n) + '\n## What I changed\nUpdated the draft.', { format: 'post' })
      const line = studioExtra(ctl).statsLine
      return [line.includes('X 281/280 (too long)'), line.includes('LinkedIn 281/3,000')]
    }, 281, 0, [true, true], [false, false]],
    ['Writing task spec opens a prefilled issue URL only for valid projects', project => {
      const url = issueUrl(project, '# Fix retries\nAdd a test.')
      if (!url) return []
      const target = new URL(url)
      return [target.pathname, target.searchParams.get('title'), target.searchParams.get('body')]
    }, 'team/app', 'team', ['/team/app/issues/new', 'Fix retries', '# Fix retries\nAdd a test.'], []],
    ['Writing redaction keeps the original as a separate version', text => {
      const ctl = writing()
      ctl.addVersion(text, 'Draft')
      const view = studioExtra(ctl)
      if (view.hasRedact) view.onRedact()
      return ctl.versions.map(v => v.text)
    }, 'qa@example.org 555-0100', 'Team', ['qa@example.org 555-0100', '[email] [phone]'], ['Team']],
    ['Writing weekly stats omit expired runs', recent => {
      const ctl = writing()
      ctl.history = [{ id: 'h', title: 'Run', at: recent ? Date.now() : 1, data: { action: 'transform', output: 'Ready now' } }]
      return studioExtra(ctl).weekLine
    }, true, false, 'This week: 1 run · 2 words written', ''],
    ['Writing social tags only appear on post format', format =>
      ribbonView(writing('', { format })).restOptions.some(o => o.key === 'hashtags'), 'post', 'email', true, false],
    ['Writing missing template values stay visible', value =>
      fillPlaceholders('[Owner] and [Owner]', { Owner: value }), 'QA', ' ', 'QA and QA', '[Owner] and [Owner]'],
    ['Writing fields appear once in their first order', placeholdersOf, '[B] [A] [B]', '[', ['B', 'A'], []],
    ['Writing prefill respects the outgoing text limit', length =>
      openUrl('chatgpt', 'a'.repeat(length)).prefilled, 12000, 12001, true, false],
    ['Writing input counters reflect whitespace and token estimates', input => {
      const ctl = writing()
      ctl.input = input
      return studioExtra(ctl).inputStats
    }, 'Go now', '', '6 characters · 2 words · about 2 tokens', ''],
    ['Writing style notes ignore inline code', text =>
      studioExtra(writing(text)).statsLine.includes('1 passive · 1 filler word (really)'), 'It was really done.', '`It was really done.`', true, false],
    ['Writing hidden controls during streaming', busy => {
      const ctl = writing('Show this')
      ctl.busy = busy
      return studioPower(ctl).canRefine
    }, false, true, true, false],
    ['Writing suggested terms preserve the original phrasing', wording =>
      cfg.system({ wording }, 'transform').includes('own words and phrases'), 'keep', 'polish', true, false],
    ['Writing separates version guidance from card copy', text => {
      const ctl = writing(text)
      ctl.output.action = 'variants'
      return studioPower(ctl).variantsNote
    }, variants, '', '## When to use each\nPick by deadline.', ''],
    ['Writing draft survives a controller restart', input => {
      const key = 'opendevv.extras.mind.draft'
      const prior = localStorage.getItem(key)
      try {
        const ctl = new StudioController('mind', () => {}, window.React)
        ctl.input = input
        ctl.saveDraft()
        return new StudioController('mind', () => {}, window.React).input
      } finally {
        if (prior == null) localStorage.removeItem(key)
        else localStorage.setItem(key, prior)
      }
    }, 'Retain this draft', '', 'Retain this draft', ''],
    ['Writing retry keeps the selected action and options', busy => {
      const ctl = writing('', { tone: 'friendly' })
      const requests = []
      ctl.busy = busy
      ctl.error = 'Try again'
      ctl.lastAction = 'variants'
      ctl.run = action => requests.push([action, ctl.opts.tone])
      const view = studioPower(ctl)
      view.onRetry()
      return [view.canRetry, requests]
    }, false, true, [true, [['variants', 'friendly']]], [false, []]],
    ['Writing applies all preset fields together', id => {
      const ctl = writing()
      ctl.pickTemplate(id)
      ctl.applyTemplate()
      return [ctl.opts.format, ctl.opts.audience, ctl.opts.tone]
    }, 'standup', '', ['update', 'team', 'concise'], [null, null, null]],
    ['Writing single email subject and plain body', text => {
      const fields = new URL(mailtoUrl(text)).searchParams
      return [fields.get('subject'), fields.get('body')]
    }, 'Subject: Launch\nHi team.', '', ['Launch', 'Hi team.'], ['', '']],
    ['Writing status updates include the traffic light instruction', format =>
      cfg.system({ format }, 'transform').includes('Status: Green'), 'update', 'email', true, false],
    ['Writing shows the submitted request only on demand', sent => {
      const ctl = writing()
      if (sent) ctl.lastSent = { system: 'Write', prompt: 'Report' }
      studioPower(ctl).onToggleSent()
      return studioPower(ctl).sentText
    }, true, false, 'SYSTEM\nWrite\n\nUSER\nReport', ''],
    ['Writing version cards include individual word counts', text => {
      const ctl = writing(text)
      ctl.output.action = 'variants'
      return studioPower(ctl).variantCards.map(c => c.words)
    }, variants.replace('Start now', 'Start'), '', ['1 word', '2 words', '3 words'], []],
    ['Writing choosing a version preserves the alternatives', index => {
      const ctl = writing()
      ctl.addVersion(variants, 'Original')
      ctl.output.action = 'variants'
      studioPower(ctl).variantCards[index]?.onUse()
      return [ctl.versions.length, ctl.output.text === 'Start now', ctl.versions[0].text === variants]
    }, 0, 9, [2, true, true], [1, false, true]],
    ['Writing requests three subjects for emails only', format =>
      cfg.system({ format }, 'transform').includes('three subject line options'), 'email', 'post', true, false],
    ['Writing exposes a comparison for adjacent drafts only', edit => {
      const ctl = writing()
      ctl.addVersion('First', 'Draft')
      if (edit) ctl.addVersion('Second', 'Edited')
      const view = studioExtra(ctl)
      return [view.canCompareVersions, view.compareVersionsLabel]
    }, true, false, [true, 'Compare v1 with v2'], [false, '']],
  ])
}
