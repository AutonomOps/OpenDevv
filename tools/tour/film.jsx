import React, { useLayoutEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import { AbsoluteFill, Easing, Img, interpolate, useCurrentFrame, useVideoConfig } from 'remotion'
import { fps, screenWidth, screenHeight } from './timeline.mjs'

const accent = '#164ecb'
const { chapters, duration, captions } = window.tourFilms[window.filmID]
const shots = window.scenes
const clock = seconds => [Math.floor(seconds / 60), Math.floor(seconds % 60)]
  .map(value => String(value).padStart(2, '0')).join(':')
const bounded = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
const ease = Easing.bezier(.4, .02, .2, 1)
const progress = (value, from, to) => interpolate(value, [from, to], [0, 1], { ...bounded, easing: ease })
const clamp = (value, max) => Math.max(0, Math.min(max, value))
const point = key => {
  const coords = typeof key === 'string' ? window.targets[key] : key
  if (!coords) throw new Error('Missing pointer position for ' + key)
  return coords
}
const asset = name => 'https://tour.invalid/' + name
const mix = (a, b, u) => a + (b - a) * u

function Screen({ shot, time }) {
  const { image, focus, origin, click, end, start, locked } = shot
  const age = time - start
  const length = end - start
  const [x, y, zoom] = focus
  const move = progress(age, 0, Math.min(1.35, length * .62))
  const pan = image === 'source' ? progress(age, 1.25, 2.5) : 0
  const scale = screenWidth / 1440 * (locked ? zoom : mix(Math.max(1, zoom * .84), zoom, move))
  const left = -clamp(mix(x, 1102, pan) * scale - screenWidth / 2, 1440 * scale - screenWidth)
  const top = -clamp(mix(y, 322, pan) * scale - screenHeight / 2, 900 * scale - screenHeight)
  const glide = progress(age, length * .08, length * (click ? .78 : .66))
  const press = progress(age, length - .18, length)
  const [ax, ay] = point(origin)
  const box = window.targets[image + 'Box']
  const typed = window.typing[image]
  const insert = typed?.[Math.floor(typed.length * clamp(age / (length * .72), 1))]
  const inspector = ['enhance','graph','skills','workflow'].includes(image)
  const [bx, by] = shot.to ?? (inspector ? [404, 632] : image === 'retry' ? [1245, 642] : image === 'source' ? [1175, 349] : image === 'map' ? [493, 585]
    : box ? [box.x + box.width - 68, box.y + 28] : point(click || image))
  const px = mix(ax, bx, glide) * scale + left
  const py = (mix(ay, by, glide) - 23 * Math.sin(Math.PI * glide)) * scale + top
  return <AbsoluteFill>
    <div style={{ position: 'absolute', left, top, width: 1440 * scale, height: 900 * scale }}>
      <Img src={asset(image)} style={{ width: '100%', height: '100%' }} />
      {insert && <Img src={asset(insert)} style={{ position: 'absolute', left: box.x * scale,
        top: box.y * scale, width: box.width * scale, height: box.height * scale }} />}
    </div>
    <svg width={screenWidth} height={screenHeight} style={{ position: 'absolute', inset: 0 }}>
      <g transform={`translate(${px},${py})`}>
        {click && <circle r={34 + press * 74} stroke={accent} fill="#a3c3ff" fillOpacity=".23"
          strokeWidth={6} opacity={Math.sin(Math.PI * press)}/>}
        <path d="M0 0 L8 65 L25 47 L40 75 L54 67 L39 39 L65 37 Z"
          fill="#101d34" stroke="white" strokeWidth="5" strokeLinejoin="round"/>
      </g>
    </svg>
  </AbsoluteFill>
}

function Film() {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const time = frame / fps
  const current = shots.findLastIndex(shot => time >= shot.start)
  const chapter = chapters.findLastIndex(({ start }) => time >= start)
  const shot = shots[current]
  const caption = window[captions].find(c => time >= c.start && time < c.end)
  const reveal = !current || shots[current-1].label === shot.label ? 1 : progress(time - shot.start, 0, .25)
  return <AbsoluteFill data-frame={frame} style={{ background: '#f2f6fc', color: '#101f36' }}>
    <div style={{ display:'flex', alignItems:'center', margin:'0 114px', height:250, borderBottom:'3px solid #cdd9ec' }}>
      <span style={{ fontSize:94, letterSpacing:-6, fontWeight:730, color:accent, width:892, flexShrink:0 }}>OpenDevv</span>
      <span id="caption" style={{ fontSize:80, minWidth:0, fontWeight:510, letterSpacing:-2.7, whiteSpace:'nowrap' }}>{caption.text}</span>
    </div>
    <div style={{ position:'absolute', left:114, top:354, width:842 }}>
      <div style={{ fontSize:53, fontWeight:580, letterSpacing:-1, color:accent }}>
        0{chapter+1}　{chapters[chapter].label}
      </div>
      <div id="action" style={{ fontSize:139, lineHeight:1.02, letterSpacing:-7.8, fontWeight:670,
        marginTop:397, whiteSpace:'pre', transform:'translateY(' + 34*(1-reveal) + 'px)', opacity:.38+.62*reveal }}>
        {shot.label}
      </div>
      <div style={{ width:120, height:9, background:accent, margin:'78px 0 43px' }}/>
      <div style={{ color:'#3d526d', fontWeight:500, fontSize:51, letterSpacing:-1.4 }}>{shot.detail}</div>
    </div>
    <div style={{ position:'absolute', left:1006, top:338, width:screenWidth, height:screenHeight,
      overflow:'hidden', borderRadius:44, outline:'3px solid #ccdaeb', background:'white',
      boxShadow:'0 35px 80px rgba(28,62,110,.11)' }}>
      {current > 0 && time - shot.start < .2 &&
        <Screen shot={shots[current-1]} time={shot.start - 1 / fps}/>}
      <AbsoluteFill style={{ opacity:current > 0 ? progress(time - shot.start, 0, .2) : 1 }}>
        <Screen shot={shot} time={time}/>
      </AbsoluteFill>
    </div>
    <div style={{ position:'absolute', bottom:150, left:114, width:743 }}>
      <div style={{ fontSize:43, color:'#405675', fontWeight:540, letterSpacing:-1, fontVariantNumeric:'tabular-nums' }}>
        {clock(time)}　/　{clock(duration)}
      </div>
      <div style={{ display:'flex', gap:10, marginTop:25 }}>
        {chapters.map(({ start }, i) => [start, chapters[i+1]?.start ?? duration]).map(([start,end]) =>
          <div key={start} style={{ flex:end-start, background:'#cedbec', height:12 }}>
            <div style={{ background:accent, height:12, width:clamp((time+1/fps-start)/(end-start),1)*100+'%' }}/>
          </div>)}
      </div>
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
          const caption = document.querySelector('#caption')
          if (caption.scrollWidth > 2720) throw Error('Caption overflow at ' + frame)
          if (action.scrollWidth > action.clientWidth || action.scrollHeight > 580) throw Error('Title overflow')
          return
        }
        await new Promise(requestAnimationFrame)
      }
      throw Error('Missed frame ' + frame)
    }
  }, [])
  return <Player ref={player} component={Film} durationInFrames={duration * fps} fps={fps}
    compositionWidth={3840} compositionHeight={2160} style={{ width: 3840, height: 2160 }} />
}
createRoot(document.querySelector('#player')).render(<Stage/>)
