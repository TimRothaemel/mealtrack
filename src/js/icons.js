// Inline-SVG-Icons (1.8px Strich, iOS-ähnlich). Keine externen Icon-Fonts.

const svg = (body, extra = "") =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${body}</svg>`;

export const icons = {
  home: svg('<path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M5.5 9v10.5h4.5v-6h4v6h4.5V9"/>'),
  homeFill: svg('<path d="M12 3 3 10.4V20.5h6.5v-6h5v6H21V10.4L12 3Z" fill="currentColor" stroke="none"/>'),
  chart: svg('<path d="M4 19.5h16"/><path d="m5 15 4.5-5 3.5 3 6-7"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>', 'stroke-width="2.2"'),
  food: svg('<path d="M7 3v8a2 2 0 0 0 2 2v8"/><path d="M11 3v8a2 2 0 0 1-2 2"/><path d="M17 21V3c-2 1.5-3 4-3 7s1 4 3 4"/>'),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5"/>'),
  camera: svg('<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2.5h6L16.5 7h2A1.5 1.5 0 0 1 20 8.5V18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18V8.5Z"/><circle cx="12" cy="13" r="3.5"/>'),
  photo: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 5-4.5 4 3.5 3-2.5 4 3.5"/>'),
  pencil: svg('<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>'),
  scale: svg('<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8.5 9.5a5 5 0 0 1 7 0"/><path d="m12 11 1.5-2"/>'),
  chevronLeft: svg('<path d="m14.5 5-7 7 7 7"/>'),
  chevronRight: svg('<path d="m9.5 5 7 7-7 7"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  trash: svg('<path d="M4.5 7h15"/><path d="M9.5 7V4.5h5V7"/><path d="M6.5 7l1 12.5h9l1-12.5"/>'),
  minus: svg('<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12h7"/>'),
  sparkle: svg('<path d="M12 3.5 13.8 10.2 20.5 12l-6.7 1.8L12 20.5l-1.8-6.7L3.5 12l6.7-1.8L12 3.5Z"/>'),
  logo: svg('<path d="M12 3.5a8.5 8.5 0 1 1-8.5 8.5"/><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>', 'stroke-width="2.2"'),
};
