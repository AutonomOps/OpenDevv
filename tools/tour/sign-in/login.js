async function loadHeader() {
  renderHeader(await loadProfile())
}

async function loadDashboard() {
  renderDashboard(await loadProfile())
}

async function signIn() {
  await loadHeader()
  await loadDashboard()
}

document.querySelector('form').onsubmit = async event => {
  event.preventDefault()
  const submit = event.target.querySelector('button')
  if (submit.disabled) return
  submit.disabled = true
  resetTrace()
  try {
    await signIn()
  } catch {
    showRetry()
  } finally {
    submit.disabled = false
  }
}
