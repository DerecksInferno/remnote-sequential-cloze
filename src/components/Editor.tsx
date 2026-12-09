import React, { useEffect, useMemo, useState } from 'react';
import {
  ContextConfig,
  SeqCardData,
  SeqMode,
  emptyCard,
  parseItems,
  parseReveal,
  serializeCardData,
} from '../lib/model';
import { ContextPractice } from './ContextPractice';
import { noFocus } from './common';

export interface EditorPanelProps {
  data: SeqCardData | undefined;
  onSave: (d: SeqCardData) => Promise<void> | void;
  /** Vista inicial. Por defecto: edición si no hay datos, resumen si los hay. */
  initialView?: View;
}

type View = 'summary' | 'edit' | 'practice';

export function summaryOf(d: SeqCardData): string {
  if (d.mode === 'reveal') {
    const n = parseReveal(d.reveal.text).count;
    return `Sequential Reveal · ${n} ${n === 1 ? 'concepto' : 'conceptos'}`;
  }
  const n = parseItems(d.context.items).length;
  const c = d.context;
  const fmt = (x: number) => (x >= 99 ? 'todos' : String(x));
  return `Sequential Context · ${n} elementos · contexto ${fmt(c.prev)} antes / ${fmt(c.next)} después`;
}

export function EditorPanel(props: EditorPanelProps) {
  const [view, setView] = useState<View>(props.initialView ?? (props.data ? 'summary' : 'edit'));
  const [draft, setDraft] = useState<SeqCardData>(props.data ?? emptyCard('context'));
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const savedJson = props.data ? serializeCardData(props.data) : '';
  const dirty = serializeCardData(draft) !== savedJson;

  // Si los datos cambian desde afuera (otro dispositivo), actualiza el borrador si no hay cambios locales.
  useEffect(() => {
    if (props.data && !dirty) setDraft(props.data);
  }, [savedJson]);

  const save = async () => {
    setStatus('saving');
    try {
      await props.onSave(draft);
      setStatus('saved');
    } catch (e) {
      console.error(e);
      setStatus('error');
    }
  };

  const setMode = (mode: SeqMode) => setDraft({ ...draft, mode });
  const setCtx = (patch: Partial<ContextConfig>) =>
    setDraft({ ...draft, context: { ...draft.context, ...patch } });

  const items = useMemo(() => parseItems(draft.context.items), [draft.context.items]);

  const header = (
    <div className="sc-panel-head">
      <span className="sc-badge">Sequential Cloze</span>
      <span className="sc-summary" data-testid="summary">
        {summaryOf(props.data ?? draft)}
      </span>
      <span className="sc-spacer" />
      {(['summary', 'edit', 'practice'] as View[]).map((v) => (
        <button
          key={v}
          onMouseDown={noFocus}
          className={`sc-btn sc-tab ${view === v ? 'sc-tab-on' : ''}`}
          onClick={() => setView(v)}
          data-testid={`view-${v}`}
        >
          {v === 'summary' ? 'Cerrar' : v === 'edit' ? 'Editar' : 'Practicar aquí'}
        </button>
      ))}
    </div>
  );

  if (view === 'summary') return <div className="sc-panel">{header}</div>;

  if (view === 'practice') {
    const d = props.data ?? draft;
    return (
      <div className="sc-panel">
        {header}
        <ContextPractice config={d.context} autoFocus />
        <div className="sc-note">Práctica de prueba: no cambia la programación de la tarjeta.</div>
      </div>
    );
  }

  return (
    <div className="sc-panel">
      {header}
      {(
        <div className="sc-field">
          <label>Elementos — uno por línea, en orden</label>
          <textarea
            rows={7}
            value={draft.context.items}
            placeholder={'Membrana plasmática\nCitoplasma\nNúcleo\nMitocondrias\nRibosomas'}
            onChange={(e) => setCtx({ items: e.target.value })}
            data-testid="context-items"
          />
          <div className="sc-info">{items.length} elementos</div>
          <div className="sc-grid">
            <label>
              Contexto anterior
              <select
                value={draft.context.prev}
                onChange={(e) => setCtx({ prev: Number(e.target.value) })}
                data-testid="ctx-prev"
              >
                {[0, 1, 2, 3, 4, 5, 99].map((v) => (
                  <option key={v} value={v}>
                    {v === 99 ? 'Todos' : v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Contexto posterior
              <select
                value={draft.context.next}
                onChange={(e) => setCtx({ next: Number(e.target.value) })}
                data-testid="ctx-next"
              >
                {[0, 1, 2, 3, 4, 5, 99].map((v) => (
                  <option key={v} value={v}>
                    {v === 99 ? 'Todos' : v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Orden de evaluación
              <select
                value={draft.context.order}
                onChange={(e) => setCtx({ order: e.target.value as any })}
                data-testid="ctx-order"
              >
                <option value="forward">De arriba hacia abajo</option>
                <option value="reverse">De abajo hacia arriba</option>
              </select>
            </label>
            <label>
              Contexto visible
              <select
                value={draft.context.contextDisplay}
                onChange={(e) => setCtx({ contextDisplay: e.target.value as any })}
                data-testid="ctx-display"
              >
                <option value="full">Completo</option>
                <option value="partial">Parcialmente oculto</option>
              </select>
            </label>
            <label>
              Al terminar
              <select
                value={draft.context.endBehavior}
                onChange={(e) => setCtx({ endBehavior: e.target.value as any })}
                data-testid="ctx-end"
              >
                <option value="showAll">Mostrar la lista completa</option>
                <option value="keepWindow">Conservar la última ventana</option>
              </select>
            </label>
            <label className="sc-check">
              <input
                type="checkbox"
                checked={draft.context.hideFuture}
                onChange={(e) => setCtx({ hideFuture: e.target.checked })}
                data-testid="ctx-hide-future"
              />
              Ocultar elementos futuros fuera del contexto
            </label>
          </div>
        </div>
      )}

      <div className="sc-actions">
        <button
          onMouseDown={noFocus}
          className="sc-btn sc-btn-primary"
          disabled={!dirty || status === 'saving'}
          onClick={save}
          data-testid="save"
        >
          {status === 'saving' ? 'Guardando…' : 'Guardar'}
        </button>
        <span className="sc-status" data-testid="save-status">
          {status === 'error'
            ? 'No se pudo guardar'
            : dirty
            ? 'Cambios sin guardar'
            : status === 'saved'
            ? 'Guardado ✓'
            : props.data
            ? 'Guardado'
            : ''}
        </span>
      </div>
    </div>
  );
}
