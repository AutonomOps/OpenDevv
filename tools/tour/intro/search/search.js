const query = document.querySelector('input')
const list = document.querySelector('ol')
const count = document.querySelector('output')
const dateFormat = new Intl.DateTimeFormat('en-US', {
  day: '2-digit', month: 'short', timeZone: 'UTC',
})

function releaseRow(release) {
  const item = document.createElement('li')
  const date = document.createElement('time')
  date.dateTime = release.date
  date.textContent = dateFormat.format(new Date(release.date))
  item.append(release.title, date)
  return item
}

function updateResults() {
  const results = searchReleases(releases, query.value)
  count.textContent = results.length === 1 ? '1 result' : results.length + ' results'
  list.replaceChildren(...results.map(releaseRow))
}

query.addEventListener('input', updateResults)
updateResults()
