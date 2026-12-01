// Ivy for the app (feature 28): the same generated ivy as the landing
// (scripts/generate-ivy.mjs). Purely decorative: hidden from assistive
// technology and transparent to pointer events, so taps go through.
import { IVY_DEFS, IVY_PIECES } from './ivy.generated';

// The shared symbols, rendered once near the root of the app
export function IvyDefs() {
  return (
    <div
      aria-hidden="true"
      style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }}
      dangerouslySetInnerHTML={{ __html: IVY_DEFS }}
    />
  );
}

const MIRROR = {
  tl: undefined,
  tr: (w) => `translate(${w} 0) scale(-1 1)`,
  bl: (w, h) => `translate(0 ${h}) scale(1 -1)`,
  br: (w, h) => `translate(${w} ${h}) scale(-1 -1)`
};

// A corner piece: the drawing's anchor sits on the element's rounded
// corner and the vine follows its border. The element needs `relative`
// and must not clip its overflow.
export default function Ivy({ piece = 'corner-a', corner = 'tl', className = '' }) {
  const { w, h, ax, ay } = IVY_PIECES[piece];
  const left = corner === 'tl' || corner === 'bl';
  const top = corner === 'tl' || corner === 'tr';
  const style = {
    [left ? 'left' : 'right']: -ax,
    [top ? 'top' : 'bottom']: -ay,
    '--gx': `${left ? ax : w - ax}px`,
    '--gy': `${top ? ay : h - ay}px`
  };
  const transform = MIRROR[corner] ? MIRROR[corner](w, h) : undefined;
  return (
    <svg
      className={`ivy ivy-corner ivy-${corner} ${className}`}
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      <use href={`#ivy-${piece}`} width={w} height={h} transform={transform} />
    </svg>
  );
}

// A long ivy edge for full-width bars (the header): three runs side by
// side, cropped to the bar
export function IvyEdge({ className = '' }) {
  return (
    <svg
      className={`ivy ivy-runner ${className}`}
      viewBox="0 0 2880 90"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <use href="#ivy-runner" width="960" height="90" />
      <use href="#ivy-runner" width="960" height="90" transform="translate(1920 0) scale(-1 1)" />
      <use href="#ivy-runner" width="960" height="90" x="1920" />
    </svg>
  );
}

// A horizontal ivy runner, cropped to the width it is given
export function IvyRunner({ className = '' }) {
  return (
    <svg
      className={`ivy ivy-runner ${className}`}
      viewBox="0 0 960 90"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <use href="#ivy-runner" width="960" height="90" />
    </svg>
  );
}
