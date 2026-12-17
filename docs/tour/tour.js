const video = document.querySelector('video')
const previous = document.getElementById('previous')
const next = document.getElementById('next')
const sound = document.getElementById('sound')
const seek = document.getElementById('seek')
const elapsed = document.getElementById('elapsed')
const issue = document.getElementById('error')
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const pad = value => String(value).padStart(2, '0')
const clock = time => pad(Math.floor(time / 60)) + ':' + pad(Math.floor(time % 60))
let film
let captions
let chapters
let steps
let lines
let displayedStep

function seekTo(time) {
  // A failed media element keeps its error across play() and seek attempts.
  // Retry only on user input, in the same gesture that requests playback.
  if (video.error) video.load()
  video.currentTime = time
}

function playAt(time) {
  seekTo(time)
  // Chromium may present the new frame before dispatching its seeking event.
  // Update the navigation immediately, including during keyboard scrubbing.
  sync()
  video.play().catch(error => {
    // A second navigation can cancel an outstanding play request.
    if (error.name !== 'AbortError') video.focus()
  })
  showPlayer()
}

function showPlayer() {
  const rect = video.getBoundingClientRect()
  if (rect.top < 0 || rect.bottom > innerHeight) {
    video.scrollIntoView({ block: 'start' })
    video.focus({ preventScroll: true })
  }
}

document.getElementById('replay').addEventListener('click', () => playAt(0))
// Native controls fade while the film plays. Keep a keyboard and pointer
// target visible even then, preserving the viewer's paused/playing state.
let drag
seek.addEventListener('pointerdown', event => {
  if (!film || drag || event.button !== 0 || !event.isPrimary) return
  drag = { pointer: event.pointerId, resume: !video.paused }
  seek.setPointerCapture(event.pointerId)
  // Keep the chosen frame still while the viewer holds the thumb.
  video.pause()
})
function releaseSeek(event) {
  if (drag?.pointer !== event.pointerId) return
  const { resume } = drag
  drag = undefined
  if (resume && video.currentTime < film.duration) video.play().catch(() => {})
}
seek.addEventListener('pointerup', releaseSeek)
seek.addEventListener('pointercancel', releaseSeek)
seek.addEventListener('lostpointercapture', releaseSeek)
seek.addEventListener('input', () => {
  seekTo(seek.valueAsNumber)
  sync()
})

function soundLabel() {
  const muted = video.muted || video.volume === 0
  sound.querySelector('span').textContent = muted ? 'Watch with sound' : 'Mute audio'
  sound.title = muted ? 'Play with sound from here' : 'Mute audio'
}

sound.addEventListener('click', () => {
  if (video.muted || video.volume === 0) {
    // Keep the chosen chapter when turning on narration.
    const position = video.ended ? 0 : video.currentTime
    video.muted = false
    if (video.volume === 0) video.volume = 1
    playAt(position)
  } else {
    video.muted = true
  }
})
video.addEventListener('volumechange', soundLabel)

function playButton(start, text) {
  const button = document.createElement('button')
  const stamp = document.createElement('time')
  stamp.dateTime = 'PT' + start + 'S'
  stamp.textContent = clock(start)
  button.append(stamp, text)
  button.addEventListener('click', () => playAt(start))
  return button
}

function buildOutline() {
  const outline = document.getElementById('outline')
  outline.replaceChildren()
  steps = []
  chapters = film.chapters.map(({ start, label }, i) => {
    const chapter = document.createElement('div')
    const heading = document.createElement('h2')
    const button = playButton(start, label)
    button.dataset.start = start
    heading.append(button)
    const list = document.createElement('ol')
    list.start = steps.length + 1
    const end = film.chapters[i + 1]?.start ?? film.duration
    for (const step of film.steps) {
      if (step.from < start || step.from >= end) continue
      const item = document.createElement('li')
      const stop = document.createElement('button')
      const index = steps.length
      stop.dataset.from = step.from
      stop.dataset.pause = step.pause
      stop.textContent = step.label
      stop.addEventListener('click', () => inspect(index))
      item.append(stop)
      list.append(item)
      steps.push(stop)
    }
    chapter.append(heading, list)
    outline.append(chapter)
    return button
  })

  const transcript = document.getElementById('transcript')
  transcript.replaceChildren()
  lines = captions.map(({ start, text }) => {
    const item = document.createElement('li')
    const button = playButton(start, text)
    item.append(button)
    transcript.append(item)
    return button
  })
}

// The step starts at the cut. Its inspection point comes later, after
// selection, scrolling and other movement have settled.
function stepAt(time) {
  return steps.findLastIndex(button => Number(button.dataset.from) <= time)
}

function markCurrent(buttons, index) {
  if (buttons[index]?.getAttribute('aria-current') === 'time') return
  for (const [i, button] of buttons.entries()) {
    if (i === index) button.setAttribute('aria-current', 'time')
    else button.removeAttribute('aria-current')
  }
}

function sync() {
  const time = video.currentTime
  elapsed.textContent = clock(time)
  seek.value = String(time)
  seek.setAttribute('aria-valuetext', clock(time) + ' of ' + clock(film.duration))
  markCurrent(lines, captions.findLastIndex(cue => cue.start <= time))
  const index = stepAt(time)
  if (index === displayedStep) return
  displayedStep = index
  markCurrent(chapters, chapters.findLastIndex(button => Number(button.dataset.start) <= time))
  markCurrent(steps, index)
  document.getElementById('count').textContent = pad(index + 1) + ' / ' + pad(steps.length)
  document.getElementById('current').textContent = steps[index].textContent
  previous.setAttribute('aria-disabled', String(index === 0))
  next.setAttribute('aria-disabled', String(index === steps.length - 1))
}

function inspect(index) {
  if (!steps[index]) return
  video.pause()
  seekTo(Number(steps[index].dataset.pause))
  sync()
  showPlayer()
}

previous.addEventListener('click', () => inspect(stepAt(video.currentTime) - 1))
next.addEventListener('click', () => inspect(stepAt(video.currentTime) + 1))
document.addEventListener('keydown', event => {
  // Leave native scrubbing and browser navigation shortcuts intact.
  if (!film || event.defaultPrevented || event.target === video || event.target === seek || event.altKey || event.ctrlKey ||
      event.metaKey || event.shiftKey) return
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  inspect(stepAt(video.currentTime) + (event.key === 'ArrowLeft' ? -1 : 1))
})

for (const name of ['loadedmetadata', 'timeupdate', 'seeking', 'seeked', 'ended']) {
  video.addEventListener(name, sync)
}
video.addEventListener('loadeddata', () => {
  if (!video.error) issue.hidden = true
})
video.addEventListener('error', () => {
  if (!video.error) return
  issue.textContent = 'Couldn’t load ' + film.src + '. Check that the file is beside this page, then select Replay.'
  issue.hidden = false
})

// A hash keeps every linked film addressable from the server and an offline
// copy. Older links and unknown hashes open the page's default film.
const linked = Array.from(document.querySelectorAll('#films a'), link => link.dataset.film)
const fallback = document.getElementById('films').dataset.default

function selectFilm() {
  drag = undefined
  const [name, query] = location.hash.slice(1).split('?')
  const id = linked.includes(name) ? name : fallback
  const offset = new URLSearchParams(query).get('t')
  const seconds = name === id && /^\d+(\.\d+)?$/.test(offset) ? Number(offset) : 0
  const start = seconds < window.tourFilms[id].duration ? seconds : 0
  if (film === window.tourFilms[id]) {
    if (reducedMotion.matches) {
      video.pause()
      seekTo(start)
      sync()
    } else playAt(start)
    return
  }
  video.pause()
  film = window.tourFilms[id]
  captions = window[film.captions] ?? []
  document.querySelector('details').hidden = !captions.length
  displayedStep = -1
  issue.hidden = true
  for (const link of document.querySelectorAll('#films a')) {
    if (link.hash === '#' + id) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  document.title = film.title + ' · OpenDevv'
  document.querySelector('h1').textContent = film.title
  document.getElementById('summary').textContent = film.summary
  document.querySelector('a[download]').href = film.src
  video.setAttribute('aria-label', film.title)
  buildOutline()
  video.muted = true
  soundLabel()
  seek.max = String(film.duration)
  document.getElementById('duration').textContent = clock(film.duration)
  video.src = film.src
  // Set the default playback position before metadata arrives. A later
  // loadedmetadata callback could otherwise overwrite a newer user seek.
  seekTo(start)
  sync()
  if (!reducedMotion.matches) {
    // A browser policy may refuse even muted playback. Leave native controls
    // and the explicit sound action available without stealing keyboard focus.
    video.play().catch(() => {})
  }
}

reducedMotion.addEventListener('change', event => {
  if (event.matches) {
    drag = undefined
    video.pause()
  }
})
// The links work without scripting or a film catalog, including offline.
// Take them over only when the catalog describes every linked film.
if (linked.includes(fallback) && linked.every(id => Object.hasOwn(window.tourFilms ?? {}, id))) {
  for (const link of document.querySelectorAll('#films a')) {
    link.href = '#' + link.dataset.film
  }
  window.addEventListener('hashchange', selectFilm)
  selectFilm()
  document.querySelector('.player').hidden = false
  document.querySelector('a[download]').hidden = false
}
