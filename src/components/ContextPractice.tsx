import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CONTEXT_START,
  ContextConfig,
  ContextState,
  contextAdvance,
  contextShowAll,
  contextView,
  parseItems,
} from '../lib/model';
import { RateBar, RateKey, Toolbar, useHotkeys, useKeyboardFocus } from './common';

export interface ContextPracticeProps {
  config: ContextConfig;
  initialState?: ContextState;
  onProgress?: (s: ContextState) => void;
  onFinished?: () => void;
  onRate?: (k: RateKey) => void;
  autoFocus?: boolean;
}

export function ContextPractice(props: ContextPracticeProps) {
  const items = useMemo(() => parseItems(props.config.items), [props.config.items]);
  const n = items.length;
  const [s, setS] = useState<ContextState>(props.initialState ?? CONTEXT_START);
  const rootRef = useRef<HTMLDivElement>(null);
  const hasFocus = useKeyboardFocus(rootRef, !!props.autoFocus);

  const cfgKey = JSON.stringify(props.config);
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    setS(CONTEXT_START);
  }, [cfgKey]);

  const finishedReported = useRef(false);
  useEffect(() => {
    props.onProgress?.(s);
    if (s.finished && !finishedReported.current) {
      finishedReported.current = true;
      props.onFinished?.();
    }
    if (!s.finished) finishedReported.current = false;
  }, [s]);

  const advance = () => setS((x) => contextAdvance(x, n));
  const reset = () => setS(CONTEXT_START);
  const showAll = () => setS(contextShowAll(n));
  useHotkeys({ advance, reset, showAll, rate: props.onRate, canRate: s.finished && !!props.onRate });

  if (n === 0) {
    return <div className="sc-card sc-empty">Esta tarjeta no tiene elementos. Escribí uno por línea.</div>;
  }

  const view = contextView(items, props.config, s);
  const numbered = (i: number) => <span className="sc-num">{i + 1}.</span>;

  return (
    <div
      className="sc-card"
      ref={rootRef}
      tabIndex={-1}
      onClick={() => rootRef.current?.focus({ preventScroll: true } as FocusOptions)}
      data-testid="context-card"
    >
      <ol className="sc-list" data-testid="context-list">
        {view.rows.map((r, k) => {
          if (r.kind === 'gap') {
            return (
              <li key={`gap-${r.where}`} className="sc-row sc-gap" data-testid={`gap-${r.where}`}>
                ⋯ {r.count} {r.count === 1 ? 'elemento' : 'elementos'} {r.where === 'before' ? 'antes' : 'después'}
              </li>
            );
          }
          const testid = `item-${r.itemIndex}`;
          switch (r.kind) {
            case 'target':
              return (
                <li key={k} className="sc-row sc-target" data-testid={testid} data-kind="target">
                  {numbered(r.itemIndex)}
                  <span
                    role="button"
                    className="sc-cloze sc-current"
                    title="Clic para revelar"
                    onClick={(e) => {
                      e.stopPropagation();
                      advance();
                    }}
                  >
                    [ ? ]
                  </span>
                </li>
              );
            case 'answer':
              return (
                <li key={k} className="sc-row sc-answer" data-testid={testid} data-kind="answer">
                  {numbered(r.itemIndex)}
                  <span className="sc-cloze sc-revealed">{r.text}</span>
                </li>
              );
            case 'context':
              return (
                <li key={k} className={`sc-row sc-context sc-${r.side}`} data-testid={testid} data-kind="context">
                  {numbered(r.itemIndex)}
                  {r.text}
                </li>
              );
            case 'hidden':
              return (
                <li key={k} className="sc-row sc-future" data-testid={testid} data-kind="hidden">
                  {numbered(r.itemIndex)}
                  <span className="sc-cloze sc-hidden">[ … ]</span>
                </li>
              );
            case 'full':
            default:
              return (
                <li key={k} className="sc-row sc-full" data-testid={testid} data-kind="full">
                  {numbered(r.itemIndex)}
                  {r.text}
                </li>
              );
          }
        })}
      </ol>
      <Toolbar
        progress={view.progress}
        finished={s.finished}
        onAdvance={advance}
        onReset={reset}
        onShowAll={showAll}
        advanceLabel={s.phase === 'ask' ? 'Revelar' : 'Siguiente'}
        hasFocus={hasFocus}
      />
      {s.finished && props.onRate && <RateBar onRate={props.onRate} />}
    </div>
  );
}
