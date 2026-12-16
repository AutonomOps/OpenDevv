// All targets refer to the controls measured during the same rehearsal.
// Give the viewer a stable point of reference across the preparation steps.
const panel = [528, 608, 1.62]
const releases = [1080, 506, 1.78]
const scenes = [
  [0, 'ready', 'Newest\nfirst.', 'Search the release notes', releases, [930, 373]],
  [6, 'model', 'Choose a\nmodel.', 'Connect a provider', [720, 450, 1], [739, 345], 'model'],
  [8.6, 'hosted', 'Run it\nlocally.', 'Your own server', [570, 417, 1.24], 'model', 'hosted'],
  [10.5, 'config', 'Run it\nlocally.', 'Ollama · qwen3:8b', [1080, 401, 1.85], [987, 387], 'config'],
  [14, 'map', 'Find the\ncode.', 'Repository graph', [430, 602, 1.78], [205, 709]],
  [15.8, 'question', 'Ask about\nsearch.', 'Ask Code', [1085, 714, 1.93], [956, 823]],
  [18, 'answer', 'Trace the\ncallers.', 'Follow the citation', [720, 435, 1.02], [192, 498], 'answer'],
  [22, 'source', 'Read the\nsource.', 'results.js · sortResults', [509, 630, 1.74], 'answer'],
  [25, 'task', 'Set the\ngoal.', 'Newest matches first', [1070, 735, 1.95], [1127, 807]],
  [27.5, 'send', 'Set the\ngoal.', 'Ask mode · Harness', [1070, 735, 1.95], [1110, 755], 'send'],
  [28.3, 'prepare', 'Check the\nplan.', 'Execution graph', [492, 544, 1.36], [293, 470], 'prepare'],
  [29, 'enhance', 'Set the\nchecks.', 'Prompt enhancement', panel, 'prepare'],
  [31, 'graph', 'Locate\nthe files.', 'Graph context', panel, 'graphTarget'],
  [33, 'skills', 'Attach\nskills.', 'Local guidance', panel, 'skillsTarget'],
  [35, 'workflow', 'Match a\nworkflow.', 'Reviewed in this workspace', panel, 'workflowTarget'],
  [37, 'diff', 'Review\nthe edit.', 'results.js · line 3', [1088, 513, 1.88], [910, 433], 'diff'],
  [45, 'verified', 'Newest\nfirst.', 'March 27 → March 4', releases, [1023, 655]],
  [50, 'review', 'Check the\nchange.', 'Review the approved diff', [716, 417, 1.10], [394, 366], 'review'],
  [52.8, 'findings', 'Inspect\nthe review.', 'Follow the finding', [475, 702, 1.56], [286, 656], 'findings'],
  [55, 'inline', 'Same\ndate?', 'Check the tie case', [820, 710, 1.58], [574, 714]],
  [58, 'workspace', 'Ready to\ntest.', 'Back in the workspace', [718, 460, 1], [705, 668], null, [363, 537]],
]

export const shots = scenes.map(([start, image, label, detail, focus, origin, click, to], i) => ({
  start, image, label, detail, focus, origin, click, to, end: scenes[i + 1]?.[0] ?? 60,
  locked: focus === panel || image === 'send',
}))
