const video = document.querySelector('video')
const chapters = Array.from(document.querySelectorAll('[data-start]'))
const steps = Array.from(document.querySelectorAll('[data-pause]'))
const previous = document.getElementById('previous')
const next = document.getElementById('next')
const pad = value => String(value).padStart(2, '0')

function playAt(time) {
  video.currentTime = time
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

for (const button of chapters) {
  button.addEventListener('click', () => playAt(Number(button.dataset.start)))
}
document.getElementById('replay').addEventListener('click', () => playAt(0))

// Use a classic script so the timestamped transcript also works over file://.
const transcript = document.getElementById('transcript')
const lines = window.tourCaptions.map(({ start, text }) => {
  const item = document.createElement('li')
  const button = document.createElement('button')
  const stamp = document.createElement('time')
  stamp.dateTime = 'PT' + start + 'S'
  stamp.textContent = '00:' + pad(Math.floor(start))
  button.append(stamp, text)
  button.addEventListener('click', () => playAt(start))
  item.append(button)
  transcript.append(item)
  return button
})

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

let displayedStep = -1
function sync() {
  const time = video.currentTime
  markCurrent(lines, window.tourCaptions.findLastIndex(cue => cue.start <= time))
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
  video.currentTime = Number(steps[index].dataset.pause)
  sync()
  showPlayer()
}

steps.forEach((button, index) => button.addEventListener('click', () => inspect(index)))
previous.addEventListener('click', () => inspect(stepAt(video.currentTime) - 1))
next.addEventListener('click', () => inspect(stepAt(video.currentTime) + 1))
document.addEventListener('keydown', event => {
  // Leave native scrubbing and browser navigation shortcuts intact.
  if (event.defaultPrevented || event.target === video || event.altKey || event.ctrlKey ||
      event.metaKey || event.shiftKey) return
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  inspect(stepAt(video.currentTime) + (event.key === 'ArrowLeft' ? -1 : 1))
})

for (const name of ['loadedmetadata', 'timeupdate', 'seeking', 'seeked', 'ended']) {
  video.addEventListener(name, sync)
}
function failed() {
  document.getElementById('error').hidden = false
}
video.addEventListener('error', failed)
if (video.error) failed()
sync()
