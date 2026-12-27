import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { hitTestSpellSpan, type HoveredSpellTarget } from '../components/SpellHoverMenu';
import type { SpellingError } from '../types/guion';

const SHOW_DELAY_MS = 220;
const HIDE_DELAY_MS = 260;

interface UseSpellHoverOptions {
  enabled: boolean;
  backdropRef: React.RefObject<HTMLElement | null>;
  errors: SpellingError[];
}

export function useSpellHover({ enabled, backdropRef, errors }: UseSpellHoverOptions) {
  const [target, setTarget] = useState<HoveredSpellTarget | null>(null);
  const targetRef = useRef<HoveredSpellTarget | null>(null);
  const pendingKeyRef = useRef<string | null>(null);
  const showTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const pointerOverMenuRef = useRef(false);

  targetRef.current = target;

  const clearTimers = useCallback(() => {
    if (showTimerRef.current !== null) {
      window.clearTimeout(showTimerRef.current);
      showTimerRef.current = null;
    }
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const closeMenu = useCallback(() => {
    clearTimers();
    pendingKeyRef.current = null;
    pointerOverMenuRef.current = false;
    setTarget(null);
  }, [clearTimers]);

  const scheduleHide = useCallback(() => {
    if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (!pointerOverMenuRef.current) {
        pendingKeyRef.current = null;
        setTarget(null);
      }
      hideTimerRef.current = null;
    }, HIDE_DELAY_MS);
  }, []);

  useEffect(() => {
    if (!enabled || errors.length === 0) {
      closeMenu();
    }
  }, [enabled, errors.length, closeMenu]);

  useEffect(() => clearTimers, [clearTimers]);

  const handleMouseMove = useCallback(
    (clientX: number, clientY: number) => {
      if (!enabled || errors.length === 0) return;
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);

      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        const hit = hitTestSpellSpan(backdropRef.current, clientX, clientY, errors);
        if (!hit) {
          pendingKeyRef.current = null;
          if (showTimerRef.current !== null) {
            window.clearTimeout(showTimerRef.current);
            showTimerRef.current = null;
          }
          if (targetRef.current && !pointerOverMenuRef.current) {
            scheduleHide();
          }
          return;
        }

        if (hideTimerRef.current !== null) {
          window.clearTimeout(hideTimerRef.current);
          hideTimerRef.current = null;
        }

        const key = `${hit.error.start}:${hit.error.end}:${hit.error.word}`;
        const current = targetRef.current;
        if (current && `${current.error.start}:${current.error.end}:${current.error.word}` === key) {
          return;
        }

        if (pendingKeyRef.current === key) return;
        pendingKeyRef.current = key;

        if (showTimerRef.current !== null) window.clearTimeout(showTimerRef.current);
        showTimerRef.current = window.setTimeout(() => {
          showTimerRef.current = null;
          setTarget(hit);
        }, current ? 120 : SHOW_DELAY_MS);
      });
    },
    [enabled, errors, backdropRef, scheduleHide]
  );

  const handleMouseLeave = useCallback(() => {
    if (showTimerRef.current !== null) {
      window.clearTimeout(showTimerRef.current);
      showTimerRef.current = null;
    }
    pendingKeyRef.current = null;
    if (targetRef.current && !pointerOverMenuRef.current) {
      scheduleHide();
    }
  }, [scheduleHide]);

  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => {
      if (!enabled || errors.length === 0) return;
      const hit = hitTestSpellSpan(backdropRef.current, e.clientX, e.clientY, errors);
      if (!hit) return;
      e.preventDefault();
      clearTimers();
      pendingKeyRef.current = `${hit.error.start}:${hit.error.end}:${hit.error.word}`;
      setTarget(hit);
    },
    [enabled, errors, backdropRef, clearTimers]
  );

  const handleMenuPointerEnter = useCallback(() => {
    pointerOverMenuRef.current = true;
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const handleMenuPointerLeave = useCallback(() => {
    pointerOverMenuRef.current = false;
    scheduleHide();
  }, [scheduleHide]);

  return {
    target,
    closeMenu,
    handleMouseMove,
    handleMouseLeave,
    handleContextMenu,
    handleMenuPointerEnter,
    handleMenuPointerLeave,
  };
}
