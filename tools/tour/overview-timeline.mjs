// All targets refer to the controls measured during the same rehearsal.
// Cuts land on the 2.5 s bar grid at chapter starts. Keep the preparation
// inspectors and the test runs registered to one another.
const panel = [528, 608, 1.62]
const run = [770, 560, 1.3]
const inspector = [645, 612]
const scenes = [
  [0, 'ready', 'Code with\nagents.', 'Northline checkout', [1060, 560, 1.4], [930, 373]],
  // The captured batches of the first index cover the dialog, then the finished
  // graph shows. The pointer rests on the file count, clear of Cancel.
  [2.5, 'buildup', 'Map the\ncode.', '107 files · 99 symbols', [804, 470, 1.08], 'ready', null, [356, 180]],
  [5, 'model', 'Choose a\nmodel.', 'Connect a provider', [720, 450, 1], [739, 345], 'model'],
  [7.5, 'hosted', 'Run it\nlocally.', 'Your own machine', [570, 417, 1.24], 'model', 'hosted'],
  [9.5, 'config', 'Run it\nlocally.', 'Ollama · qwen3:8b', [1080, 430, 1.85], [987, 387], 'config'],
  [12.5, 'task', 'Describe\nthe change.', 'Solo · Auto', [1070, 735, 1.95], [1127, 807]],
  [15, 'enhance', 'Set the\nchecks.', 'Prompt enhancement', panel, 'enhanceTarget', null, inspector],
  [16.7, 'graph', 'Find the\ncode.', 'Graph context', panel, 'graphTarget', null, inspector],
  [18.4, 'skills', 'Attach\nskills.', 'Testing & QA', panel, 'skillsTarget', null, inspector],
  [20, 'lanes', 'Read in\nparallel.', 'Two reads and a search', [600, 600, 1.55], [700, 430], 'lanes'],
  [24, 'call', 'Inspect\na call.', 'grep · 7 matches', [645, 560, 1.5], 'lanes'],
  [27.5, 'failing', 'A test\nfails.', 'Ships free from $50', run, [760, 420]],
  [30.5, 'fixed', 'Fix one\nline.', 'cart.js · line 4', run, 'failing'],
  [32.5, 'passing', 'Tests\npass.', '3 of 3 passed', run, 'fixed'],
  [35, 'codegraph', 'Ask the\ngraph.', 'Code graph', [720, 450, 1], [840, 300], 'codegraph'],
  [37, 'question', 'Ask about\nthe code.', 'Where is it used?', [1150, 700, 1.8], [1200, 600]],
  [39.5, 'answer', 'Follow the\ncallers.', 'checkout.js · line 7', [1150, 450, 1.4], 'question', 'answer'],
  [42.5, 'review', 'Review\nthe change.', 'CodeHawk AI', [716, 417, 1.10], [394, 366], 'review'],
  [45.5, 'findings', 'One more\ntest.', 'Total at exactly $50', [700, 700, 1.5], 'review', 'findings'],
]

export const shots = scenes.map(([start, image, label, detail, focus, origin, click, to], i) => ({
  start, image, label, detail, focus, origin, click, to, end: scenes[i + 1]?.[0] ?? 50,
  locked: focus === panel || focus === run,
}))
