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

const submit = document.querySelector('button')
submit.onclick = async () => {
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
