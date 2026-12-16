// The preview runs offline. Count real invocations of an in-memory API
// transport so that a failed request is observable too.
function resetTrace() {
  document.querySelector('ol').replaceChildren()
  const counter = document.querySelector('output')
  counter.textContent = '0 requests'
  delete counter.dataset.result
}

async function request(path) {
  const fail = document.querySelector('input')
  const status = fail.checked ? 503 : 200
  fail.checked = false
  const entry = document.createElement('li')
  entry.textContent = 'GET ' + path
  const result = document.createElement('span')
  result.textContent = status === 200 ? '200 OK' : '503 Error'
  entry.append(result)
  const list = document.querySelector('ol')
  list.append(entry)
  const count = list.childElementCount
  const counter = document.querySelector('output')
  counter.textContent = count === 1 ? '1 request' : count + ' requests'
  counter.dataset.result = count > 1 ? 'duplicate' : status === 200 ? 'ok' : 'error'
  if (status !== 200) {
    entry.dataset.error = ''
    throw new Error('Profile unavailable')
  }
  return { name: document.querySelector('select').value }
}

async function loadProfile() {
  return request('/api/me')
}
