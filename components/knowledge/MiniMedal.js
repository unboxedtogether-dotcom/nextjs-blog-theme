// A small, drawn version of the achievement medal for the site menu: silver
// rim, blue enamel, white number and the peeled orange corner. Drawn rather
// than loaded, so no picture is downloaded on every page.
export default function MiniMedal({ level }) {
  return (
    <svg className="kc-medal" width="30" height="30" viewBox="0 0 30 30" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="kc-rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" /><stop offset=".3" stopColor="#aab4cb" /><stop offset=".55" stopColor="#f4f6fb" /><stop offset="1" stopColor="#76819d" /></linearGradient>
        <radialGradient id="kc-enamel" cx=".36" cy=".28" r=".85"><stop offset="0" stopColor="#4d70ff" /><stop offset=".55" stopColor="#1843f4" /><stop offset="1" stopColor="#0b2bb8" /></radialGradient>
        <linearGradient id="kc-peel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffc873" /><stop offset=".5" stopColor="#f29a1f" /><stop offset="1" stopColor="#c56f08" /></linearGradient>
      </defs>
      <circle cx="15" cy="15" r="14.500" fill="url(#kc-rim)" />
      <circle cx="15" cy="15" r="12.300" fill="url(#kc-enamel)" stroke="#5f6c8e" strokeWidth=".5" />
      <path d="M5.600 11.500A10.200 10.200 0 0 1 13.500 4.900" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="1" strokeLinecap="round" />
      <path d="M27.100 17.400A12.300 12.300 0 0 1 17.400 27.100L27.100 17.400Z" fill="#dfe5f2" />
      <path d="M27.100 17.400L17.400 27.100C18.200 24.300 18.800 22.600 20 21.300 21.500 19.500 24 18.300 27.100 17.400Z" fill="url(#kc-peel)" />
      <text x={level > 9 ? 14.400 : 14.600} y={level > 9 ? 19.300 : 20} textAnchor="middle" fill="#fff" fontFamily="var(--font-heading), Montserrat, sans-serif" fontWeight="800" fontSize={level > 9 ? 11.500 : 14} letterSpacing={level > 9 ? '-.6' : '0'}>{level}</text>
    </svg>
  );
}
