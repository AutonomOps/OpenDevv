function sortResults(items) {
  return [...items].sort((a, b) => {
    return a.date.localeCompare(b.date)
  })
}

function searchReleases(items, query) {
  const term = query.trim().toLowerCase()
  const matches = items.filter(item => item.title.toLowerCase().includes(term))
  return sortResults(matches)
}
