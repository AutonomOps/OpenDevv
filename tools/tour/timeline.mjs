export const fps = 60
export const duration = 40
export const screenWidth = 2720
export const screenHeight = 1700

// Centers and pointer coordinates use CSS pixels in the captured browser.
// At the closest view 2720 * 2.08 = 5658, still inside the 5760 px source.
const trace = [1090, 474, 1.75]
const panel = [365, 609, 1.58]
const provider = [720, 450, 1.0]
const scenes = [
  // Start, frame, action, detail, focus, pointer origin, optional click target.
  [0, 'ready', 'One sign-in.', 'GET /api/me', trace, [1010, 375], 'ready'],
  [.70, 'before', 'Two profile\nrequests.', 'GET /api/me', trace, 'ready'],
  [1.95, 'task', 'Describe\nthe bug.', 'AI Coding', [1070, 730, 1.9], [1120, 832]],
  [3, 'model', 'Choose\na model.', 'API key', provider, [556, 394], 'model'],
  [3.74, 'subscription', 'Choose\na model.', 'Subscription', provider, 'model', 'subscription'],
  [4.27, 'hosted', 'Choose\na model.', 'Hosted', provider, 'subscription', 'hosted'],
  [4.8, 'config', 'Choose\na model.', 'gpt-4.1-mini', [851, 340, 1.92], [811, 411], 'config'],
  [5.66, 'send', 'Choose\na model.', 'gpt-4.1-mini', [1070, 730, 1.9], [902, 789], 'send'],
  [6, 'prepare', 'Set the\nchecks.', 'Prompt enhancement', [577, 559, 1.25], [596, 397], 'prepare'],
  [6.63, 'enhance', 'Set the\nchecks.', 'Prompt enhancement', panel, 'prepare'],
  [9, 'graph', 'Find the\ncallers.', 'Graph lookup', panel, [305, 527]],
  [11, 'skills', 'Attach the\nskills.', 'Debugging & performance', panel, [297, 524]],
  [13, 'workflow', 'Match a\nworkflow.', 'Opt-in guidance', panel, [277, 574]],
  [15, 'diff', 'Share one\nprofile.', 'Review login.js', [1072, 426, 1.92], [883, 367], 'diff'],
  [17.55, 'after', 'Sign in\nagain.', 'Check the result', trace, [1075, 399], 'after'],
  [18.27, 'verified', 'One profile\nrequest.', 'GET /api/me', trace, 'after'],
  [20, 'map', 'Explore\nthe graph.', 'signIn → loadProfile', [408, 596, 1.86], [309, 725]],
  [21.48, 'question', 'Who uses\nthe result?', 'Ask Code', [1077, 699, 1.9], [1250, 840]],
  [22.95, 'answer', 'Trace the\ncall path.', 'Follow the citation', [710, 450, 1], [184, 502], 'answer'],
  [25.84, 'source', 'Two views.\nOne result.', 'login.js · line 1', [555, 646, 1.82], 'answer'],
  [30, 'review', 'Review\nthe change.', 'Pull request #42', [720, 342, 1.08], [842, 330], 'review'],
  [31.56, 'findings', 'A missing\nretry test.', 'Check the failure path', [475, 638, 1.72], [654, 447]],
  [35.3, 'failure', 'First call\nfails.', '503 · Unavailable', trace, [1152, 632], 'failure'],
  [37.64, 'retry', 'Retry\nsucceeds.', '200 · One fresh request', trace, 'failure'],
]
export const shots = scenes.map(([start, image, label, detail, focus, origin, click], i) => ({
  start, image, label, detail, focus, origin, click, end: scenes[i + 1]?.[0] ?? duration,
  // Keep the four preparation panels registered to one another.
  locked: focus === panel || focus === trace || focus === provider,
}))
