import { useEffect } from 'react';
import { blendPalette } from '../lib/blend';
import { onStageFrame, stage } from '../state/stage';

/**
 * Layered iridescent aurora gradients behind the WebGL canvas. Every frame the three palette
 * colours are cross-faded by the fractional card position (`stage.current`) and published as
 * CSS custom properties, so the backdrop, the glass cards and the image frames all share one
 * continuously blending colour.
 */
export default function NebulaBackdrop() {
  useEffect(() => {
    const root = document.documentElement.style;
    const apply = () => {
      const [a, b, c] = blendPalette(stage.current);
      root.setProperty('--c1', a);
      root.setProperty('--c2', b);
      root.setProperty('--c3', c);
    };
    apply();
    return onStageFrame(apply);
  }, []);

  return (
    <div className="nebula" aria-hidden="true">
      <i className="blob b1" />
      <i className="blob b2" />
      <i className="blob b3" />
      <i className="grain" />
      <i className="vignette" />
    </div>
  );
}
