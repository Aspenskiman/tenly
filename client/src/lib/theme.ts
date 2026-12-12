// Royal Plum (Dec 2026). Every pairing used in the app meets WCAG AA:
// body text 4.5:1 or more, control edges and large text 3:1 or more.
// The same values are mirrored as Tailwind colors in tailwind.config.js.
export const theme = {
  bg: '#1B1530',          // page background
  surface: '#251D3F',     // nav, inputs, score buttons, panels
  card: '#2D244B',        // cards, tooltips
  cardHov: '#362C58',
  line: '#3E335F',        // dividers and card borders (decorative)
  edge: '#76679F',        // input and button edges (3.5:1 on bg)
  text: '#F5F1FF',        // headings, names (15.8:1)
  textMid: '#CDC2EE',     // labels, nav links, unselected scores (9.5:1+)
  textMute: '#ABA0D0',    // subtitles, dates, placeholders, Cancel (6.5:1+)
  accent: '#7B47F0',      // primary buttons, white text 5.3:1
  accentHov: '#6D3BE0',
  accentLt: '#C9B6FF',    // logo, links, active nav (6.7:1+)
  navActive: '#3A2D63',   // active nav tab background
  disabledBg: '#2A2244',  // disabled button
  disabledText: '#9A8FC0',// disabled button text (5:1)
  border: '#3E335F',      // kept for older imports; same as line
  orange: '#F97316',
} as const;
