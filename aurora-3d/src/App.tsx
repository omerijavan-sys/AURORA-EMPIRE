import { useEffect } from 'react';
import AuroraCanvas from './components/AuroraCanvas';
import FloatingCardsStage from './components/FloatingCardsStage';
import HudOverlay from './components/HudOverlay';
import Lightbox from './components/Lightbox';
import NebulaBackdrop from './components/NebulaBackdrop';
import { useStageControls } from './hooks/useStageControls';
import { startStageLoop, useStage } from './state/stage';

export default function App() {
  const motion = useStage((s) => s.motion);

  useEffect(() => startStageLoop(), []);
  useStageControls();

  return (
    <div className={`app${motion ? '' : ' motion-off'}`}>
      <NebulaBackdrop />
      <AuroraCanvas />
      <FloatingCardsStage />
      <HudOverlay />
      <Lightbox />
    </div>
  );
}
