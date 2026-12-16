export const fps = 30
export const duration = 40

// Each shot carries a focal point and magnification, then a pointer path.
// Coordinates use the original 1600 by 900 viewport. The chapter clock
// stays in seconds so that the boundaries remain clear during edits.
const cues = [
  [0, 'home', 'Fix a checkout bug with the harness', [800, 340, 1], [823, 474, 1064, 732]],
  [1.5, 'before', 'The $5 coupon didn’t apply', [1190, 480, 1.57], [1265, 548, 1368, 646]],
  [3.5, 'model', 'Choose a provider', [750, 392, 1.3], [788, 415, 285, 435]],
  [5, 'subscription', 'Use a supported subscription', [735, 402, 1.31], [710, 369, 285, 530]],
  [6.25, 'hosted', 'Or run your own inference server', [735, 411, 1.32], [781, 315, 285, 320]],
  [7.5, 'config', 'Connect the model you want', [932, 384, 1.77], [936, 373, 931, 472]],
  [9, 'task', 'Give the agent a testable goal', [805, 789, 1.75], [699, 821, 1166, 852]],
  [11.5, 'plan', 'Follow the plan and its checks', [665, 443, 1.17], [325, 293, 394, 605]],
  [14, 'diff', 'Read the edit before approving', [1195, 590, 1.72], [1044, 519, 1427, 622]],
  [17, 'verified', 'Verify the $5 total in preview', [1210, 486, 1.66], [1143, 553, 1379, 661]],
  [20, 'graph', 'Map the storefront code', [1020, 414, 1.22], [768, 273, 1275, 640]],
  [23, 'question', 'What calls applyDiscount?', [1221, 709, 1.54], [1036, 774, 1527, 784]],
  [26, 'ask', 'Trace cartTotal to the source', [800, 450, 1], [178, 515, 1248, 216]],
  [28, 'source', 'Inspect the caller and its tests', [516, 345, 1.63], [954, 352, 627, 385]],
  [30, 'review', 'Review the checkout pull request', [938, 478, 1.15], [581, 627, 1434, 353]],
  [33, 'detail', 'A $5 coupon on a $3 cart?', [884, 681, 1.76], [586, 628, 822, 697]],
  [36.5, 'findings', 'Cap the discount at the subtotal', [496, 534, 1.7], [381, 531, 218, 604]],
]
export const shots = cues.map(([start, image, label, focus, pointer], i) => ({
  start, image, label, focus, pointer, end: cues[i + 1]?.[0] ?? duration,
}))
