// Widget de la cola de repaso.
// Párrafos: se preguntan en orden solo los conceptos que tocan y se califica cada uno
// en su propia tarjeta nativa. Listas (Sequential Context): una sola calificación.
import React, { useCallback, useMemo } from 'react';
import { WidgetLocation, renderWidget, usePlugin, useRunAsync, useTrackerPlugin } from '@remnote/plugin-sdk';
import '../components/styles.css';
import { ClozeSession } from '../components/ClozeSession';
import { ContextPractice } from '../components/ContextPractice';
import type { RateKey } from '../components/common';
import { SessionState, selectAsked, startSession } from '../lib/cloze';
import { CONTEXT_START, ContextState, serializeCardData } from '../lib/model';
import {
  DoneMarker,
  SCORE,
  SETTING_NATIVE_REVEAL,
  applyRatings,
  clozeIdOfCard,
  doneKey,
  loadCardData,
  loadClozeCards,
  loadParsed,
} from '../lib/remnote';

const SKIP_WINDOW_MS = 18 * 60 * 60 * 1000;

function hash(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return String(h);
}

export function SeqFlashcard() {
  const plugin = usePlugin();
  const ctx = useRunAsync(async () => await plugin.widget.getWidgetContext<WidgetLocation.Flashcard>(), []);
  const remId = ctx?.remId;
  const cardId = ctx?.cardId;

  // Instantánea al abrir la tarjeta (no reactiva: la sesión no cambia mientras calificás).
  const snap = useRunAsync(async () => {
    if (!remId) return undefined;
    const rem = await plugin.rem.findOne(remId);
    const data = await loadCardData(rem);
    if (!rem) return { kind: 'missing' as const };
    if (data?.mode === 'context') {
      const saved = await plugin.storage.getSession<{ sig: string; s: ContextState }>(`sc-ctx:${cardId ?? remId}`);
      const sig = hash(serializeCardData(data));
      return { kind: 'context' as const, data, sig, initial: saved?.sig === sig ? saved.s : CONTEXT_START };
    }
    const parsed = await loadParsed(plugin, rem);
    const cards = await loadClozeCards(rem);
    const currentCId = clozeIdOfCard(cards, cardId);

    // Esta tarjeta ya se calificó dentro de la sesión del párrafo: se saltea sin registrar repaso.
    const done = await plugin.storage.getSession<DoneMarker>(doneKey(remId));
    if (done && cardId && done.cardIds.includes(cardId) && Date.now() - done.at < SKIP_WINDOW_MS) {
      return { kind: 'skip' as const };
    }

    const asked = selectAsked(parsed.order, cards, currentCId, Date.now());
    const sig = hash(JSON.stringify([parsed.order, asked]));
    const saved = await plugin.storage.getSession<{ sig: string; s: SessionState }>(`sc-rev:${cardId ?? remId}`);
    const initial = saved?.sig === sig ? saved.s : startSession(asked, true);
    return { kind: 'reveal' as const, parsed, cards, currentCId, asked, sig, initial };
  }, [remId, cardId]);

  const nativeReveal = useTrackerPlugin(async (rp) => rp.settings.getSetting<boolean>(SETTING_NATIVE_REVEAL), []);

  const skipped = useMemo(() => {
    if (snap?.kind === 'skip') {
      plugin.queue.removeCurrentCardFromQueue(false).catch(() => {});
      return true;
    }
    return false;
  }, [snap]);

  const onReveal = useCallback(
    async (s: SessionState) => {
      if (snap?.kind !== 'reveal' || !remId) return;
      try {
        await applyRatings(plugin, s, snap.cards, snap.currentCId, remId);
        await plugin.storage.setSession(`sc-rev:${cardId ?? remId}`, undefined);
      } catch (e) {
        console.error(e);
        await plugin.app.toast('Sequential Cloze: no se pudieron guardar las calificaciones.');
      }
    },
    [snap, remId, cardId]
  );

  const onContextRate = useCallback(
    async (k: RateKey) => {
      await plugin.storage.setSession(`sc-ctx:${cardId ?? remId}`, undefined).catch(() => {});
      await plugin.queue.rateCurrentCard(SCORE[k]);
    },
    [cardId, remId]
  );

  if (!ctx || !snap) return <div className="sc-loading">Cargando…</div>;
  if (skipped) return <div className="sc-loading">Ya repasado junto con el párrafo.</div>;
  if (snap.kind === 'missing') return <div className="sc-card sc-empty">No se encontró el rem de esta tarjeta.</div>;

  if (snap.kind === 'context') {
    return (
      <ContextPractice
        config={snap.data.context}
        initialState={snap.initial}
        onProgress={(s) => plugin.storage.setSession(`sc-ctx:${cardId ?? remId}`, { sig: snap.sig, s }).catch(() => {})}
        onFinished={() => {
          if (nativeReveal !== false) plugin.queue.showAnswer().catch(() => {});
        }}
        onRate={onContextRate}
        autoFocus
      />
    );
  }

  if (snap.kind !== 'reveal') return null;
  return (
    <ClozeSession
      parsed={snap.parsed}
      asked={snap.asked}
      grading
      initial={snap.initial}
      onChange={(s) => plugin.storage.setSession(`sc-rev:${cardId ?? remId}`, { sig: snap.sig, s }).catch(() => {})}
      onComplete={onReveal}
      doneMessage="Calificaciones guardadas"
      autoFocus
    />
  );
}

renderWidget(SeqFlashcard);
