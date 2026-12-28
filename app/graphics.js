const icons={
  studio:'M4 5h16M4 12h16M4 19h16M9 3v4M15 10v4M8 17v4',
  sensors:'M2 12h4l3-9 5 18 3-9h5M3 19h4m10-14h4',
  pause:'M8 5v14M16 5v14',
  drive:'M7 6h10q3 0 4 5l1 6q0 4-3 3l-4-4H9l-4 4q-3 1-3-3l1-6q1-5 4-5z M6 11h4m-2-2v4m7-1h.1m2.8-2.2h.1',
  routes:'M8 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M21 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M8 6h9a3 3 0 1 1 0 6H7a3 3 0 1 0 0 6h9',
  patrol:'M21 10a9 9 0 1 1-7-7m3 8a5 5 0 1 1-5-4m0 5 8-8m-7 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  interact:'M14 13H8l-5 4v-5q-1-2-1-4 0-5 6-5h4q5 0 5 5 0 3-3 5ZM20 9q4 2 1 8v4l-5-3h-4q-3 0-4-2M6 8h.1M10 8h.1M14 8h.1',
  cinema:'M3 9h18v10q0 2-2 2H5q-2 0-2-2zM3 9 2 5l18-3 1 4zM7 4l3 4m3-5 3 4',
  explore:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10M8 4l9 5',
  bluetooth:'M6 6l12 11-6 5V2l6 5L6 18',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3h.01',
  both:'M8 6H6q-4 0-4 6t4 6h2m8-12h2q4 0 4 6t-4 6h-2M7 12h10',
  stop:'M5 5h14v14H5z', close:'M6 6l12 12M6 18 18 6', play:'M6 4l14 8-14 8z',
  aim:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M2 12h5m10 0h5M12 2v5m0 10v5m0-5h.01',
  speed:'M3 18A10 10 0 1 1 21 18H3zM12 14l5-6M6 12h.2M9 8h.2M12 7h.2M18 13h.2',
  left:'M15 5l-7 7 7 7', right:'M9 5l7 7-7 7', up:'M5 15l7-7 7 7',
  reset:'M4 10a8 8 0 1 1 0 5M4 4v6h6',
  waddleBody:'M5 8a7 7 0 0 1 14 0ZM10 5a1.6 1.6 0 1 0 3.2 0A1.6 1.6 0 1 0 10 5M5 9h14v9l-2 2H7l-2-2ZM1 20l1-2V11a2 2 0 0 1 2-2v10l2 2v2H0v-2ZM23 20l-1-2V11a2 2 0 0 0-2-2v10l-2 2v2h6v-2Z',
  dance:'M5 18V8l14-4v10M5 12l14-4M5 18q-5-3-4 2t4-2m14-4q-5-3-4 2t4-2',
  fall:'M4 20h16M6 4l12 12M6 16h12V4',
  scan:'M3 9V5q0-2 2-2h4m6 0h4q2 0 2 2v4m0 6v4q0 2-2 2h-4m-6 0H5q-2 0-2-2v-4M2 12h20M8 9l1-1m6 8 1-1',
  laugh:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M6 10l2-2 2 2m4 0 2-2 2 2M7 13h10a5 5 0 0 1-10 0z',
  droid:'M3 12V10a9 9 0 0 1 18 0v2H3Zm0 3h18v6H3zM10 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 18h5m5 0h1',
  location:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM9 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  tour:'M3 10v4m4-8v12m5-15v18m5-15v12m4-8v4',
  visitor:'M10 9a2 2 0 1 0 4 0 2 2 0 1 0-4 0M12 11v10M7 5a6 6 0 0 0 0 8m10-8a6 6 0 0 1 0 8M4 2a10 10 0 0 0 0 14M20 2a10 10 0 0 1 0 14M9 21h6',
  yes:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6',
  no:'M4 8h4l3-6q3 0 3 3l-1 3h6q3 0 2 3l-2 8q0 2-3 2l-8-1H4zM8 8v12',
  alarm:'M5 17v-6a7 7 0 0 1 14 0v6m-15 0h16v4H4zM2 4l2 2M22 4l-2 2M12 1v1M9 12v-1q0-2 2-3',
  sad:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 16q4-5 8 0M9 9h.1M15 9h.1',
  sound:'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q6 7 0 14',
  lights:'M9 17q0-2-2-4a7 7 0 1 1 10 0q-2 2-2 4zM10 21h4',
  wave:'M2 11v2M6 6v12M10 2v20M14 9v6M18 5v14M22 10v4',
  arrow:'M4 12h16M14 6l6 6-6 6', more:'M5 19 19 5M7 5h12v12',
  plus:'M4 12h16M12 4v16', minus:'M4 12h16', sleep:'M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11z',
  battery:'M3 6h15v12H3zM21 10v4M7 10v4m4-4v4',
  refresh:'M3 10a9 9 0 0 1 16-4l2 3m0-6v6h-6m6 5a9 9 0 0 1-16 4l-2-3m0 6v-6h6',
  tag:'M4 3v18m0-16q4-4 8-1t8-1v10q-4 4-8 1t-8 1'
}
export function icon(name,size=20) {
  if(name==='waddle')return `<svg aria-hidden="true" width="26" height="26" viewBox="0 0 32 32" fill="currentColor">
    <path transform="rotate(-13 16 16) translate(4 4)" fill-rule="evenodd" d="${icons.waddleBody}"/>
    <path d="M4 5Q0 10 2 15M28 27Q32 22 30 17" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/>
  </svg>`
  // Monochrome Droid Depot mark traced from the supplied reference.
  if(name==='depot')return `<svg class="depot-logo" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 450 450" fill="#fff">
    <rect width="450" height="450" rx="90" fill="#000"/>
    <path fill-rule="evenodd" d="M127 214Q107 214 111 195A116 116 0 0 1 256 102A40 40 0 0 1 320 148Q335 171 340 195Q343 214 323 214ZM260 129a25 25 0 1 0 50 0a25 25 0 1 0-50 0"/>
    <path d="M118 231H333A13.5 13.5 0 0 1 344 252L273 355A13.5 13.5 0 0 1 251 340L289 285Q300 259 274 258H235Q224 258 216 268L155 355A13.5 13.5 0 0 1 133 340L172 284Q182 259 156 258H118A13.5 13.5 0 0 1 118 231Z"/>
    <path stroke="#fff" stroke-width="27" stroke-linecap="round" d="M118 287h21M236 287h21"/>
  </svg>`
  return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="'+(['stop','play'].includes(name)?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="'+(icons[name==='duet'?'interact':name]||icons.droid)+'"/></svg>'
}

export function padFace() {
  const ticks=Array.from({length:120},(_,i)=>'<path d="M180 6v'+(i%15===0?13:i%5===0?8:4)+'" transform="rotate('+3*i+' 180 180)" stroke="'+(i%15===0?'#84c1ff':i%5===0?'#7086a7':'#415374')+'" stroke-width="'+(i%5===0?2:1.2)+'"/>').join('')
  return `<svg class="dial" viewBox="0 0 360 360" fill="none">${ticks}
    <circle cx="180" cy="180" r="157" stroke="#85bbff" stroke-opacity=".3"/>
    <circle cx="180" cy="180" r="101" stroke="#6d91bc" stroke-opacity=".38" stroke-dasharray="3 5"/>
    <path d="M79 180h202M180 79v202" stroke="#7195c3" stroke-opacity=".28"/>
    ${[0,90,180,270].map(a=>'<path d="m168 55 12-11 12 11" stroke="#c5d6ef" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round" transform="rotate('+a+' 180 180)"/>').join('')}
    <g id="bearing"><path d="M171 1h18l-9 11z" fill="#60b6ff"/></g></svg>
    <div id="stick"><div></div></div>`
}

// Compact counterpart of the Windows startup chart. CSS owns the animation.
export function scanChart(){
  const orbits=[[39,4,36,12],[29,7,154,-9.4],[19,4,258,6.4],[11,3,84,-5.2]]
  return `<svg id="scanChart" viewBox="-50 -50 100 100" width="48" height="48" aria-hidden="true" hidden>
    <circle r="46" opacity=".65" stroke-dasharray="1.5 4.52"/>
    <circle r="42" stroke-width="1" opacity=".5"/>
    ${orbits.map(([r,s,a,t])=>`<g transform="rotate(${a})"><g class="scanOrbit" style="animation-duration:${Math.abs(t)}s;animation-direction:${t<0?'reverse':'normal'}">
      <circle r="${r}" stroke-dasharray="${2*Math.PI*r-9} 9" stroke-dashoffset="-5"/>
      <path d="M0 0H${r}" stroke-width="1.3" opacity=".7"/>
      <circle cx="${r}" r="${s}" fill="#123359"/><circle cx="${r}" r="1" fill="white"/>
    </g></g>`).join('')}
    <circle r="3" fill="white"/>
  </svg>`
}
