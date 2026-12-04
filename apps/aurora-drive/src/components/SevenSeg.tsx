/** Seven-segment readout drawn as SVG so it is crisp and identical on every device. */
const H = 90;
const SEGS: Record<string, string> = {
  a: '6,5 11,0 39,0 44,5 39,10 11,10',
  g: '6,45 11,40 39,40 44,45 39,50 11,50',
  d: '6,85 11,80 39,80 44,85 39,90 11,90',
  f: '5,8 10,13 10,38 5,43 0,38 0,13',
  b: '45,8 50,13 50,38 45,43 40,38 40,13',
  e: '5,47 10,52 10,77 5,82 0,77 0,52',
  c: '45,47 50,52 50,77 45,82 40,77 40,52',
};
const DIGITS: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abdeg', '3': 'abcdg', '4': 'bcfg', '5': 'acdfg', '6': 'acdefg', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g',
};
const ADV = 62;
const advance = (ch: string) => (ch === '.' ? 22 : ch === ':' ? 26 : ADV);
export const segWidth = (text: string): number => [...text].reduce((w, ch) => w + advance(ch), 0);
export const SEG_HEIGHT = H;

export function SegGroup({ text, color, ghost = true, skew = -6 }: { text: string; color: string; ghost?: boolean; skew?: number }) {
  let x = 0;
  const out: JSX.Element[] = [];
  [...text].forEach((ch, i) => {
    if (ch === '.') {
      out.push(<circle key={i} cx={x + 8} cy={H - 4} r={5} fill={color} />);
    } else if (ch === ':') {
      out.push(<circle key={i + 'a'} cx={x + 9} cy={30} r={4.5} fill={color} />, <circle key={i + 'b'} cx={x + 9} cy={62} r={4.5} fill={color} />);
    } else if (ch !== ' ') {
      const on = DIGITS[ch] ?? '';
      out.push(
        <g key={i} transform={`translate(${x},0)`}>
          {ghost && Object.entries(SEGS).map(([k, pts]) => <polygon key={k} points={pts} fill={color} opacity={0.07} />)}
          {[...on].map((k) => <polygon key={k} points={SEGS[k]} fill={color} />)}
        </g>,
      );
    }
    x += advance(ch);
  });
  return <g transform={`skewX(${skew})`}>{out}</g>;
}

export function SegSvg({ text, color, className, ghost }: { text: string; color: string; className?: string; ghost?: boolean }) {
  const w = segWidth(text);
  return (
    <svg viewBox={`-8 -4 ${w + 20} ${H + 8}`} className={className} role="img" aria-label={text}>
      <SegGroup text={text} color={color} ghost={ghost} />
    </svg>
  );
}
