import React, { useEffect, useRef, useState } from 'react';

import type { RateKey } from '../lib/cloze';
export type { RateKey };

export const RATE_BUTTONS: { key: RateKey; label: string; hotkey: string }[] = [
  { key: 'again', label: 'Otra vez', hotkey: '1' },
  { key: 'hard', label: 'Difícil', hotkey: '2' },
  { key: 'good', label: 'Bien', hotkey: '3' },
  { key: 'easy', label: 'Fácil', hotkey: '4' },
];

/** Evita que un botón clicado se quede con el foco (Espacio lo volvería a pulsar). */
export const noFocus = (e: React.MouseEvent) => e.preventDefault();

export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable;
}

export interface Hotkeys {
  advance: () => void;
  reset: () => void;
  showAll: () => void;
  rate?: (k: RateKey) => void;
  canRate: boolean;
}

/** Espacio/Enter avanzan; R reinicia; T muestra todo; 1-4 califican al terminar. */
export function useHotkeys(h: Hotkeys, enabled = true) {
  const ref = useRef(h);
  ref.current = h;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      const k = ref.current;
      if (e.key === ' ' || e.key === 'Enter' || e.code === 'Space') {
        // Un botón enfocado ya reacciona a Espacio/Enter por sí mismo.
        if ((e.target as HTMLElement)?.tagName?.toLowerCase() === 'button') return;
        e.preventDefault();
        k.advance();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        k.reset();
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        k.showAll();
      } else if (k.canRate && k.rate && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        k.rate(RATE_BUTTONS[Number(e.key) - 1].key);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}

/** Intenta tomar el foco del teclado e informa si lo tiene. */
export function useKeyboardFocus(rootRef: React.RefObject<HTMLElement>, autoFocus: boolean) {
  const [hasFocus, setHasFocus] = useState<boolean>(() =>
    typeof document !== 'undefined' && typeof document.hasFocus === 'function' ? document.hasFocus() : true
  );
  useEffect(() => {
    const on = () => setHasFocus(true);
    const off = () => setHasFocus(false);
    window.addEventListener('focus', on);
    window.addEventListener('blur', off);
    if (autoFocus) {
      try {
        window.focus();
        rootRef.current?.focus({ preventScroll: true } as FocusOptions);
      } catch {
        /* sin foco: se usa el clic */
      }
      setHasFocus(typeof document.hasFocus === 'function' ? document.hasFocus() : true);
    }
    return () => {
      window.removeEventListener('focus', on);
      window.removeEventListener('blur', off);
    };
  }, [autoFocus]);
  return hasFocus;
}

export function Toolbar(props: {
  progress: string;
  finished: boolean;
  onAdvance: () => void;
  onReset: () => void;
  onShowAll: () => void;
  advanceLabel: string;
  hasFocus: boolean;
}) {
  return (
    <div className="sc-toolbar">
      <span className="sc-progress" data-testid="progress">
        {props.progress}
        {props.finished ? ' ✓' : ''}
      </span>
      {!props.finished && (
        <button onMouseDown={noFocus} className="sc-btn sc-btn-primary" onClick={props.onAdvance} data-testid="advance">
          {props.advanceLabel} <kbd>Espacio</kbd>
        </button>
      )}
      <button onMouseDown={noFocus} className="sc-btn" onClick={props.onReset} data-testid="reset" title="Atajo: R">
        Reiniciar
      </button>
      {!props.finished && (
        <button onMouseDown={noFocus} className="sc-btn" onClick={props.onShowAll} data-testid="show-all" title="Atajo: T">
          Mostrar todo
        </button>
      )}
      {!props.hasFocus && (
        <span className="sc-focus-hint" data-testid="focus-hint">
          Hacé clic sobre la tarjeta para usar el teclado
        </span>
      )}
    </div>
  );
}

export function RateBar(props: { onRate: (k: RateKey) => void }) {
  return (
    <div className="sc-rate" data-testid="rate-bar">
      <span className="sc-rate-label">¿Cómo lo recordaste?</span>
      {RATE_BUTTONS.map((b) => (
        <button
          onMouseDown={noFocus}
          key={b.key}
          className={`sc-btn sc-rate-${b.key}`}
          onClick={() => props.onRate(b.key)}
          data-testid={`rate-${b.key}`}
        >
          {b.label} <kbd>{b.hotkey}</kbd>
        </button>
      ))}
    </div>
  );
}
