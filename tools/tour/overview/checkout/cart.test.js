const tests = []

function test(name, run) {
  tests.push({ name, run })
}

function expectEqual(actual, expected) {
  if (actual !== expected) throw new Error('expected ' + expected + ', received ' + actual)
}

test('charges shipping below $50', () => expectEqual(shippingFor(4999), 499))
test('ships free from $50', () => expectEqual(shippingFor(5000), 0))
test('adds shipping to the total', () => expectEqual(totalFor([{ price: 1250, quantity: 2 }]).total, 2999))

// Show each result on the page, then report failures to the caller.
function runTests() {
  const results = tests.map(({ name, run }) => {
    try {
      run()
      return { name, passed: true }
    } catch (error) {
      return { name, passed: false, detail: error.message }
    }
  })
  const failed = results.filter(result => !result.passed)
  document.querySelector('output').textContent = failed.length
    ? failed.length + ' of ' + results.length + ' failed'
    : results.length + ' of ' + results.length + ' passed'
  document.querySelector('ol').replaceChildren(...results.map(result => {
    const row = document.createElement('li')
    row.className = result.passed ? 'pass' : 'fail'
    row.textContent = result.name + (result.passed ? '' : ': ' + result.detail)
    return row
  }))
  if (failed.length) {
    throw new Error(failed.map(result => result.name + ': ' + result.detail).join('; '))
  }
  return results.length + ' of ' + results.length + ' passed'
}

try {
  runTests()
} catch {
  // The page already lists the failure.
}
