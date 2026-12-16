function renderHeader(profile) {
  document.querySelector('#account').textContent = profile.name
}

function renderDashboard(profile) {
  document.querySelector('#welcome').textContent = 'Welcome back, ' + profile.name + '.'
}

function showRetry() {
  document.querySelector('#account').textContent = 'Signed out'
  document.querySelector('#welcome').textContent = 'Profile unavailable. Sign in again to retry.'
}
