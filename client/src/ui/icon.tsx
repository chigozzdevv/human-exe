const icons = {
  down: 'M6 9l6 6 6-6',
  info: 'M21.4 12a9.4 9.4 0 1 1-18.8 0 9.4 9.4 0 1 1 18.8 0ZM12 11v5m0-9v.5',
  back: 'M10 5l-7 7 7 7M4 12h17',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  reset: 'M3.5 10A8.6 8.6 0 1 1 5 18M3 4v6h6',
  surface: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM7.5 10A5.1 5.1 0 0 1 12 7',
  glass: 'M17 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Zm5 4a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Z',
  slice: 'M14 3.15a9.1 9.1 0 0 1 0 17.7zM9.5 3.25A9 9 0 0 0 9.5 20.7z',
  open: 'M5 19 19 5M6 5h13v13',
  next: 'M4 12h16m-6-6 6 6-6 6',
  pause: 'M8 5v14M16 5v14',
  play: 'M7 4l12 8-12 8z',
  edit: 'm15 5 4 4M4 16 16.4 3.6a2.85 2.85 0 0 1 4 4L8 20l-5 1z',
  sound: 'M3 9h4l5-4v14l-5-4H3zM16 8.5a5 5 0 0 1 0 7M19 5.5a9.2 9.2 0 0 1 0 13',
  muted: 'M3 9h4l5-4v14l-5-4H3zM16 9.5l5 5m0-5-5 5',
  female: 'M18.5 9a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM12 15.5V22m-3.5-3h7',
  male: 'M15.5 14a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Zm-2-4.5 7-7M14 2.5h6.5V9',
  close: 'M6 6l12 12M18 6 6 18',
  send: 'M20.5 2.7 3.1 9.6a.9.9 0 0 0 .05 1.69l7.15 2.41 2.41 7.15a.9.9 0 0 0 1.69.05l6.9-17.4a.62.62 0 0 0-.8-.8ZM10.3 13.7 21 3',
}
export function Icon({ name, size = 19 }: { name: keyof typeof icons, size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]} /></svg>
}
