const LOOKS = [
  { bg: '#d9e7e4', skin: '#c98d62', hair: '#2a1d17', top: '#1f6aa5', style: 'M10 17c0-8 4-11 10-11s10 3 10 11c-2-3-4-5-10-5s-8 2-10 5z' },
  { bg: '#f0dcc3', skin: '#f0c4a0', hair: '#8a4b12', top: '#0f7561', style: 'M9 26c-2-13 3-20 11-20s13 7 11 20c-2-2-2-8-3-11-5 1-11 0-14-3-2 3-3 10-5 14z' },
  { bg: '#dfe0f0', skin: '#8a5a3c', hair: '#17181c', top: '#a02c4a', style: 'M9 18c-1-9 5-13 11-13s12 4 11 13c-1-2-2-4-3-5-5 2-11 2-16 0-1 1-2 3-3 5z' },
  { bg: '#e8e3d2', skin: '#e3ab7f', hair: '#c9c4bb', top: '#4f4a8a', style: 'M11 15c1-6 4-9 9-9s9 3 9 9c-3-2-5-3-9-3s-6 1-9 3z' },
];
export function Avatar({ n, size }: { n: number; size: number }) {
  const l = LOOKS[n % LOOKS.length]!;
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" className="avatar">
      <rect width="40" height="40" rx="8" fill={l.bg} />
      <path d="M6 40c1-8 7-11 14-11s13 3 14 11z" fill={l.top} />
      <rect x="17" y="24" width="6" height="8" fill={l.skin} />
      <ellipse cx="20" cy="18.500" rx="7.500" ry="9" fill={l.skin} />
      <path d={l.style} fill={l.hair} />
      <circle cx="17" cy="19" r="1" fill="#1a1a1a" /><circle cx="23" cy="19" r="1" fill="#1a1a1a" />
      <path d="M17.500 23q2.500 2 5 0" stroke="#1a1a1a" strokeWidth="1" fill="none" strokeLinecap="round" />
    </svg>
  );
}
