import { useEffect } from 'react';
import { LAST_STEP } from '../data/auroraChapters';
import { goTo, nextStep, prevStep, setPointer, stage } from '../state/stage';

const STEP_COOLDOWN_MS = 420;
const SWIPE_THRESHOLD = 48;

function isFormField(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
}

/**
 * Wheel / trackpad, touch swipe, keyboard and pointer input for the whole experience.
 * Wheel input is debounced so one trackpad flick (with its long inertial tail) is one step.
 */
export function useStageControls(): void {
  useEffect(() => {
    let lastStepAt = 0;
    let lastWheelAt = 0;
    let lastMagnitude = 0;
    let touchX = 0;
    let touchY = 0;
    let touching = false;

    const step = (dir: 1 | -1) => {
      const now = performance.now();
      if (now - lastStepAt < STEP_COOLDOWN_MS) return;
      lastStepAt = now;
      if (dir > 0) nextStep();
      else prevStep();
    };

    const onWheel = (e: WheelEvent) => {
      if (stage.locked) return;
      // let scrollable panels (chapter list, drawer) scroll normally
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('[data-scroll]')) return;
      // a card's text area scrolls itself until it hits an end, then the wheel moves the orbit
      const body = target?.closest?.('[data-card-scroll]') as HTMLElement | null;
      if (body && body.scrollHeight > body.clientHeight + 2) {
        const atTop = body.scrollTop <= 0;
        const atEnd = body.scrollTop + body.clientHeight >= body.scrollHeight - 2;
        if ((e.deltaY > 0 && !atEnd) || (e.deltaY < 0 && !atTop)) return;
      }
      e.preventDefault();
      const scale = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
      const delta =
        Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY * scale : e.deltaX * scale;
      const magnitude = Math.abs(delta);
      const now = performance.now();
      const gap = now - lastWheelAt;
      lastWheelAt = now;
      const fresh = gap > 90 || magnitude > lastMagnitude * 1.6;
      lastMagnitude = magnitude;
      if (magnitude < 6 || !fresh) return;
      step(delta > 0 ? 1 : -1);
    };

    const onKey = (e: KeyboardEvent) => {
      if (stage.locked || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isFormField(e.target)) return;
      switch (e.key) {
        case 'ArrowDown':
        case 'ArrowRight':
        case 'PageDown':
          e.preventDefault();
          step(1);
          break;
        case 'ArrowUp':
        case 'ArrowLeft':
        case 'PageUp':
          e.preventDefault();
          step(-1);
          break;
        case ' ':
          if (document.activeElement === document.body) {
            e.preventDefault();
            step(e.shiftKey ? -1 : 1);
          }
          break;
        case 'Home':
          e.preventDefault();
          goTo(0);
          break;
        case 'End':
          e.preventDefault();
          goTo(LAST_STEP);
          break;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      setPointer((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    };

    const onTouchStart = (e: TouchEvent) => {
      if (stage.locked || e.touches.length !== 1) return;
      if ((e.target as HTMLElement | null)?.closest?.('[data-scroll]')) return;
      touching = true;
      touchX = e.touches[0].clientX;
      touchY = e.touches[0].clientY;
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!touching) return;
      touching = false;
      if (stage.locked) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - touchX;
      const dy = t.clientY - touchY;
      const horizontal = Math.abs(dx) > Math.abs(dy);
      const dist = horizontal ? dx : dy;
      if (Math.abs(dist) < SWIPE_THRESHOLD) return;
      step(dist < 0 ? 1 : -1);
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, []);
}
