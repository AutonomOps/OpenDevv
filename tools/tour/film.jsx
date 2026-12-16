import React, { useLayoutEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import { AbsoluteFill, Easing, Img, interpolate, useCurrentFrame, useVideoConfig } from 'remotion'
import { fps, duration, shots } from './timeline.mjs'

const accent = '#45D7CE'
const chapters = ['Coding harness', 'Graph & Ask Code', 'CodeHawk AI']
const bounded = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
const ease = Easing.bezier(.2, .7, .2, 1)
const progress = (value, from, to) => interpolate(value, [from, to], [0, 1], { ...bounded, easing: ease })
const clamp = (value, max) => Math.max(0, Math.min(max, value))

function Screen({ shot, time, first }) {
  const { image, focus, pointer, end, start } = shot
  const age = time - start
  const length = end - start
  const [x, y, zoom] = focus
  const move = progress(age, .12, Math.min(1.6, length * .68))
  const scale = 1 + (zoom - 1) * move
  // Center the area of interest without exposing space past the capture edges.
  const left = -clamp(x * scale - 800, 1600 * (scale - 1))
  const top = -clamp(y * scale - 450, 900 * (scale - 1))
  const glide = progress(age, length * .21, length - .32)
  const press = progress(age, length - .32, length)
  const [ax, ay, bx, by] = pointer
  const px = (ax + (bx - ax) * glide) * scale + left
  const py = (ay + (by - ay) * glide) * scale + top
  return <AbsoluteFill style={{ opacity: first ? 1 : progress(age, 0, .23) }}>
    <Img src={'https://tour.invalid/' + image} style={{ width: 1600, height: 900,
      transformOrigin: '0 0', transform: `translate(${left}px,${top}px) scale(${scale})` }} />
    <svg width="1600" height="900" style={{ position: 'absolute', inset: 0 }}>
      <g transform={`translate(${px},${py})`} opacity={progress(age, .12, .38)}>
        <circle r={19 + press * 32} stroke={accent} fill="none" strokeWidth={3} opacity={1 - press} />
        <path d="M0 0 L5 31 L12 22 L19 35 L26 31 L19 19 L31 18 Z"
          fill="#fff" stroke="#061014" strokeWidth="2.4" strokeLinejoin="round"/>
      </g>
    </svg>
  </AbsoluteFill>
}

function Film() {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const time = frame / fps
  const current = shots.findLastIndex(shot => time >= shot.start)
  const chapter = time < 20 ? 0 : time < 30 ? 1 : 2
  const shot = shots[current]
  const reveal = progress(time - shot.start, 0, .31)
  return <AbsoluteFill data-frame={frame} style={{ background: '#061014', color: '#F3F9FA',
    padding: '0 112px', alignItems: 'center' }}>
    <div style={{ width: '100%', height: 104, display: 'flex', alignItems: 'center', gap: 32 }}>
      <span style={{ color: accent, fontWeight: 700, fontSize: 41, letterSpacing: -2 }}>OpenDevv</span>
      <span style={{ width: 2, height: 44, background: '#294049' }} />
      <span id="action" style={{ whiteSpace: 'nowrap', fontSize: 47, letterSpacing: -1.55, fontWeight: 560,
        transform: 'translateY(' + 9 * (1 - reveal) + 'px)' }}>{shot.label}</span>
      <span style={{ marginLeft: 'auto', whiteSpace: 'nowrap', fontSize: 26, fontWeight: 540, color: '#B2C6CC' }}>
        <span style={{ color: accent }}>0{chapter + 1}　</span>{chapters[chapter]}
      </span>
    </div>
    <div style={{ height: 954, width: 1696, borderRadius: 22, overflow: 'hidden', outline: '2px solid #294049' }}>
      <div style={{ position: 'relative', width: 1600, height: 900, transformOrigin: '0 0', transform: 'scale(1.06)' }}>
        {shots.map((item, i) => i <= current && time < item.end + .24 &&
          <Screen key={i} shot={item} time={Math.min(time, item.end)} first={i === 0}/>)}
      </div>
    </div>
    <div style={{ position: 'absolute', bottom: 0, width: '100%', display: 'flex', gap: 5 }}>
      {[[0,20], [20,30], [30,40]].map(([start,end]) =>
        <div key={start} style={{ flex: end - start, background: '#294049', height: 6 }}>
          <div style={{ background: accent, height: 6,
            width: clamp((frame + 1 - start * fps) / ((end - start) * fps), 1) * 100 + '%' }} />
        </div>)}
    </div>
  </AbsoluteFill>
}

function Stage() {
  const player = useRef(null)
  useLayoutEffect(() => {
    // Wait for React to commit the requested frame and for its image to
    // decode. Polling the clock alone can record the preceding frame twice.
    window.seek = async frame => {
      player.current.seekTo(frame)
      for (let i = 0; i < 120; i++) {
        if (document.querySelector('[data-frame="' + frame + '"]')) {
          await Promise.all(Array.from(document.images, img => img.decode()))
          const action = document.querySelector('#action')
          if (action.parentElement.scrollWidth > action.parentElement.clientWidth) throw Error('Title overflow')
          return
        }
        await new Promise(requestAnimationFrame)
      }
      throw Error('Missed frame ' + frame)
    }
  }, [])
  return <Player ref={player} component={Film} durationInFrames={duration * fps} fps={fps}
    compositionWidth={1920} compositionHeight={1080} style={{ width: 1920, height: 1080 }} />
}
createRoot(document.querySelector('#player')).render(<Stage/>)
