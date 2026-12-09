import React, { useEffect, useRef, useState } from 'react';
import {
  ParsedCloze,
  RateKey,
  SessionState,
  clozeView,
  currentId,
  isFinished,
  rate,
  resetSession,
  reveal,
  showAll,
  startSession,
} from '../lib/cloze';
import { RATE_BUTTONS, isTypingTarget, noFocus, useKeyboardFocus } from './common';

export interface ClozeSessionProps {
  parsed: ParsedCloze;
  /** Conceptos que se preguntan en esta sesión (en orden). El resto se ve como contexto. */
  asked: string[];
  /** true: se califica cada concepto (cola de repaso). false: práctica libre. */
  grading: boolean;
  initial?: SessionState;
  onChange?: (s: SessionState) => void;
  /** Se llama una vez cuando todos los conceptos preguntados tienen calificación. */
  onComplete?: (s: SessionState) => void;
  autoFocus?: boolean;
  /** Mensaje al terminar (p. ej. "Calificaciones guardadas"). */
  doneMessage?: string;
}

const RATE_LABEL: Record<RateKey, string> = { again: 'Otra vez', hard: 'Difícil', good: 'Bien', easy: 'Fácil' };

export function ClozeSession(props: ClozeSessionProps) {
  const { parsed } = props;
  const [s, setS] = useState<SessionState>(() => props.initial ?? startSession(props.asked, props.grading));
  const rootRef = useRef<HTMLDivElement>(null);
  const hasFocus = useKeyboardFocus(rootRef, !!props.autoFocus);
  const [nudge, setNudge] = useState(false);
  const finished = isFinished(s);

  const completed = useRef(false);
  useEffect(() => {
    props.onChange?.(s);
    if (finished && props.grading && !completed.current) {
      completed.current = true;
      props.onComplete?.(s);
    }
  }, [s]);

  const canRate = props.grading && (s.phase === 'rate' || s.phase === 'rest') && !finished;
  const doReveal = () => setS((x) => reveal(x));
  const doRate = (k: RateKey) => setS((x) => rate(x, k));
  const doReset = () => {
    if (completed.current) return; // ya se guardó: no se puede rehacer
    setS((x) => resetSession(x));
  };
  const doShowAll = () => setS((x) => showAll(x));

  const live = useRef({ canRate, finished, doReveal, doRate, doReset, doShowAll });
  live.current = { canRate, finished, doReveal, doRate, doReset, doShowAll };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      const L = live.current;
      if ((e.target as HTMLElement)?.tagName?.toLowerCase() === 'button' && (e.key === ' ' || e.key === 'Enter')) return;
      if (e.key === ' ' || e.key === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        if (L.canRate) L.doRate('good');
        else if (!L.finished) L.doReveal();
      } else if (L.canRate && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        L.doRate(RATE_BUTTONS[Number(e.key) - 1].key);
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        L.doReset();
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        L.doShowAll();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (parsed.order.length === 0) {
    return (
      <div className="sc-card sc-empty">
        Este rem no tiene conceptos ocultos. Escribí el párrafo en el rem y marcá cada concepto con {'{{ }}'}.
      </div>
    );
  }

  const cur = currentId(s);
  const firstRun: Record<string, number> = {};
  parsed.runs.forEach((r, i) => {
    if (r.cId && !(r.cId in firstRun)) firstRun[r.cId] = i;
  });
  const total = s.asked.length;
  const done = props.grading ? Object.keys(s.ratings).length : Math.min(s.pos, total);
  const contextCount = parsed.order.length - total;

  return (
    <div
      className="sc-card"
      ref={rootRef}
      tabIndex={-1}
      onClick={() => rootRef.current?.focus({ preventScroll: true } as FocusOptions)}
      data-testid="cloze-card"
    >
      <div className="sc-paragraph" data-testid="paragraph">
        {parsed.runs.map((r, i) => {
          const fmt = `${r.b ? ' sc-b' : ''}${r.it ? ' sc-i' : ''}${r.u ? ' sc-u' : ''}`;
          if (!r.cId) return <span key={i} className={fmt.trim() || undefined}>{r.text}</span>;
          const id = r.cId;
          const v = clozeView(s, id);
          const idx = parsed.order.indexOf(id);
          if (v === 'current' || v === 'hidden') {
            if (firstRun[id] !== i) return null; // un solo marcador por concepto
            const isCur = v === 'current';
            return (
              <span
                key={i}
                role="button"
                className={`sc-cloze ${isCur ? 'sc-current' : 'sc-hidden'}${isCur && nudge ? ' sc-nudge' : ''}`}
                data-testid={`cloze-${idx}`}
                data-state={v}
                title={isCur ? 'Clic para revelar' : 'Primero el concepto anterior'}
                onClick={(e) => {
                  e.stopPropagation();
                  if (isCur) doReveal();
                  else setNudge(true);
                }}
                onAnimationEnd={() => setNudge(false)}
              >
                {isCur ? '[ ? ]' : '[ … ]'}
              </span>
            );
          }
          const rk = s.ratings[id];
          const cls =
            v === 'context'
              ? 'sc-cloze sc-context-cloze'
              : v === 'rated'
              ? `sc-cloze sc-revealed sc-rated-${rk}`
              : v === 'pending'
              ? 'sc-cloze sc-revealed sc-pending'
              : 'sc-cloze sc-revealed';
          return (
            <span
              key={i}
              className={cls + fmt}
              data-testid={firstRun[id] === i ? `cloze-${idx}` : undefined}
              data-state={v}
              title={v === 'context' ? 'No toca repasarlo hoy' : rk ? `Calificado: ${RATE_LABEL[rk]}` : undefined}
            >
              {r.text}
            </span>
          );
        })}
      </div>

      {canRate && (
        <div className="sc-rate" data-testid="rate-bar">
          <span className="sc-rate-label">
            {s.phase === 'rest'
              ? `Calificá los ${total - Object.keys(s.ratings).length} conceptos restantes:`
              : `¿Cómo recordaste «${parsed.answers[cur!]}»?`}
          </span>
          {RATE_BUTTONS.map((b) => (
            <button
              key={b.key}
              onMouseDown={noFocus}
              className={`sc-btn sc-rate-${b.key}`}
              onClick={() => doRate(b.key)}
              data-testid={`rate-${b.key}`}
            >
              {b.label} <kbd>{b.hotkey}</kbd>
            </button>
          ))}
        </div>
      )}

      <div className="sc-toolbar">
        <span className="sc-progress" data-testid="progress">
          {done}/{total}
          {finished ? ' ✓' : ''}
        </span>
        {contextCount > 0 && (
          <span className="sc-info" data-testid="context-count">
            {contextCount} {contextCount === 1 ? 'concepto no toca' : 'conceptos no tocan'} hoy (visibles)
          </span>
        )}
        {!finished && s.phase === 'ask' && (
          <button onMouseDown={noFocus} className="sc-btn sc-btn-primary" onClick={doReveal} data-testid="advance">
            Revelar <kbd>Espacio</kbd>
          </button>
        )}
        {!finished && s.phase === 'ask' && (
          <button onMouseDown={noFocus} className="sc-btn" onClick={doShowAll} data-testid="show-all" title="Atajo: T">
            Mostrar todo
          </button>
        )}
        {!completed.current && (
          <button onMouseDown={noFocus} className="sc-btn" onClick={doReset} data-testid="reset" title="Atajo: R">
            Reiniciar
          </button>
        )}
        {finished && props.grading && (
          <span className="sc-info" data-testid="done">
            {props.doneMessage ?? 'Listo'}
          </span>
        )}
        {!hasFocus && !finished && (
          <span className="sc-focus-hint" data-testid="focus-hint">
            Hacé clic sobre la tarjeta para usar el teclado
          </span>
        )}
      </div>
    </div>
  );
}
