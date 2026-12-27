/** The bridge from the company name, drawn in lines. Colours come from the theme: morning or night. */
export function Wallpaper() {
  const hang = Array.from({ length: 23 }, (_, i) => 300 + i * 45);
  const sag = (x: number) => 250 + 210 * (1 - ((x - 795) / 495) ** 2);
  return (
    <svg className="wallpaper" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--sky-1)" /><stop offset="0.7" stopColor="var(--sky-2)" /><stop offset="1" stopColor="var(--sky-3)" /></linearGradient></defs>
      <rect width="1600" height="900" fill="url(#sky)" />
      <path d="M0 640 L140 596 L300 622 L470 574 L640 616 L820 582 L1010 620 L1200 570 L1390 612 L1600 584 V700 H0 Z" fill="var(--hills)" />
      <rect y="690" width="1600" height="210" fill="var(--water)" />
      <g fill="none" stroke="var(--steel)" strokeWidth="3">
        <path d="M-60 560 Q 180 420 300 250 M300 250 Q 795 670 1290 250 M1290 250 Q 1420 420 1660 560" />
        <path d="M300 240V760M286 240V760M1290 240V760M1304 240V760M286 330H300M1290 330H1304M286 450H300M1290 450H1304" strokeWidth="5" />
        <path d="M-20 600H1620M-20 616H1620" strokeWidth="4" />
        <g strokeWidth="1.500" strokeOpacity="0.7">{hang.map((x) => <path key={x} d={`M${x} ${sag(x).toFixed(1)}V600`} />)}</g>
      </g>
      <g stroke="var(--ripple)" strokeWidth="2">{[720, 750, 790, 835, 880].map((y, i) => <path key={y} d={`M${i * 90} ${y}H${1600 - i * 60}`} strokeDasharray={`${180 - i * 20} ${40 + i * 18}`} />)}</g>
    </svg>
  );
}
