const video = document.querySelector('video')
const chapters = Array.from(document.querySelectorAll('[data-start]'))

function selectChapter() {
  const active = chapters.findLast(button => Number(button.dataset.start) <= video.currentTime)
  for (const chapter of chapters) {
    if (chapter === active) chapter.setAttribute('aria-current', 'time')
    else chapter.removeAttribute('aria-current')
  }
}

for (const button of chapters) {
  button.addEventListener('click', () => {
    video.currentTime = Number(button.dataset.start)
    video.play().catch(error => {
      // A quick second seek or a transcript selection can interrupt play.
      if (error.name !== 'AbortError') video.focus()
    })
  })
}

for (const button of document.querySelectorAll('[data-pause]')) {
  button.addEventListener('click', () => {
    video.pause()
    video.currentTime = Number(button.dataset.pause)
    video.scrollIntoView({ block: 'nearest' })
    video.focus({ preventScroll: true })
  })
}

video.addEventListener('timeupdate', selectChapter)
video.addEventListener('seeked', selectChapter)
selectChapter()
