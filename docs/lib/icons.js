const paths = {
  mute: 'M11 4 6 9H3v6h3l5 5ZM16 10l5 5m0-5-5 5',
  speaker: 'M11 4 6 9H3v6h3l5 5ZM15 8q4 4 0 8m3-11q7 7 0 14',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1Zm0 0v14',
  expand: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  flag: 'M5 21V4q4-3 9 0 4 2 7 0v10q-3 2-7 0-5-3-9 0',
  pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  down: 'm6 9 6 6 6-6',
  next: 'm9 5 7 7-7 7',
  send: 'M21 3 9 15M21 3l-7 18-5-6-6-5Z',
  monitor: 'M4 4h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM12 17v4m-5 0h10',
  copy: 'M9 9h12v12H9zM15 6V3H3v12h3',
  qr: 'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h2v2h-2zM21 15v6h-3m-3 0h-1',
  plug: 'm14 5 3-3m2 8 3-3M12 5l7 7-4 4q-4 4-7 0t0-7Zm-4 11-5 5',
  close: 'M5 5l14 14M19 5 5 19',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  pause: 'M7 5h2v14H7ZM15 5h2v14h-2Z',
  play: 'M7 4v16l12-8Z',
  trophy: 'M6 3h12v6a6 6 0 1 1-12 0ZM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v6m-5 0h10',
  github: 'M8 21v-3c-4 1-4-2-6-2m14 5v-3q0-1-.8-2c4-.5 6-2 6-6 0-1.5-.4-2.6-1.6-3.7.4-1 .4-2.3 0-3.6q-1.7-.1-4 1.4a15 15 0 0 0-7.2 0Q6 2.6 4.4 2.7c-.4 1.3-.4 2.6 0 3.6C3.2 7.4 2.8 8.5 2.8 10c0 4 2 5.5 6 6Q8 17 8 18',
}

export function icon(name) {
  return '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + paths[name] + '"/></svg>'
}

export function icons(root = document) {
  root.querySelectorAll('[data-icon]').forEach(el => { el.outerHTML = icon(el.dataset.icon) })
}
