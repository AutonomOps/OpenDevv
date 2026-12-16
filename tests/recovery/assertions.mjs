// Each reader returns the actual, serializable fact we want to protect.
// Reuse the same input after the adverse case to catch sticky error states.
export async function exercise(cases) {
  const storage = () => JSON.stringify([localStorage, sessionStorage].map(store =>
    Object.keys(store).sort().map(key => [key, store.getItem(key)])))
  const rows = []
  // Run readers serially so one fixture cannot restore storage while another
  // is still exercising a controller that uses the same keys.
  for (const [name, read, input, absent, expected, unavailable] of cases) {
    const before = storage()
    const snapshot = JSON.stringify([input, absent])
    async function run(label, data, goal) {
      let value
      try {
        value = JSON.stringify(await read(data))
        if (value === undefined) throw new Error('Return a serializable observation')
      } catch (error) {
        return { ok: false, expected: label + ' ' + JSON.stringify(goal), observed: label + ' threw ' + error.message }
      }
      return { ok: value === JSON.stringify(goal), expected: label + ' ' + JSON.stringify(goal), observed: label + ' returned ' + value }
    }
    const normal = await run(name + ' with input', input, expected)
    const missing = await run(name + ' without input', absent, unavailable)
    const recovery = await run(name + ' after restoring input', input, expected)
    const writes = {
      ok: before === storage() && snapshot === JSON.stringify([input, absent]),
      expected: 'Inputs and browser storage unchanged',
      observed: 'Unchanged inputs = ' + (snapshot === JSON.stringify([input, absent])) + ', unchanged storage = ' + (before === storage()),
    }
    const result = [normal, missing, recovery, writes].every(s => s.ok) ? 'pass' : 'fail'
    rows.push({ name, normal, unavailable: missing, recovery, writes, result })
  }
  return rows
}
