// Capa de integración con el SDK de RemNote.
import type { RNPlugin, RichTextInterface } from '@remnote/plugin-sdk';
import { QueueInteractionScore } from '@remnote/plugin-sdk';
import { CardInfo, ParsedCloze, RateKey, SessionState, markedTextToRich, parseRichCloze, scoreForCurrent } from './cloze';
import { SeqCardData, emptyCard, parseCardData, parseItems, serializeCardData } from './model';

export const POWERUP_CODE = 'seqcloze';
export const SLOT_DATA = 'data';
export const AUTO_TITLE_MARK = '🧩';
export const BACK_MARK = 'Sequential Cloze';

export const SETTING_QUEUE_LOCATION = 'queue-location';
export const SETTING_NATIVE_REVEAL = 'native-reveal-at-end';

export const SCORE: Record<RateKey, QueueInteractionScore> = {
  again: QueueInteractionScore.AGAIN,
  hard: QueueInteractionScore.HARD,
  good: QueueInteractionScore.GOOD,
  easy: QueueInteractionScore.EASY,
};

type Rem = NonNullable<Awaited<ReturnType<RNPlugin['rem']['findOne']>>>;
type Card = Awaited<ReturnType<Rem['getCards']>>[number];

export function newClozeId(): string {
  const a = new Uint8Array(12);
  (globalThis.crypto as Crypto).getRandomValues(a);
  return Array.from(a, (x) => (x % 36).toString(36)).join('');
}

export async function loadCardData(rem: Rem | undefined): Promise<SeqCardData | null> {
  if (!rem) return null;
  try {
    const raw = await rem.getPowerupProperty(POWERUP_CODE, SLOT_DATA);
    return parseCardData(raw) ?? null;
  } catch {
    return null;
  }
}

async function plainText(plugin: RNPlugin, rt: RichTextInterface | undefined): Promise<string> {
  if (!rt || rt.length === 0) return '';
  try {
    return (await plugin.richText.toString(rt)).trim();
  } catch {
    return rt.map((x) => (typeof x === 'string' ? x : (x as any).text ?? '')).join('').trim();
  }
}

/** Lee los clozes nativos del rem en orden. */
export async function loadParsed(plugin: RNPlugin, rem: Rem): Promise<ParsedCloze> {
  const rich = (rem.text ?? []) as unknown[];
  const normalized: unknown[] = [];
  for (const el of rich) {
    if (typeof el === 'string' || (el && (el as any).i === 'm')) normalized.push(el);
    else if (el && typeof el === 'object') {
      normalized.push({ ...(el as object), i: 'm', text: await plainText(plugin, [el as any]) });
    }
  }
  return parseRichCloze(normalized);
}

export interface ClozeCard extends CardInfo {
  card: Card;
}

/** Tarjeta nativa de cada cloze, por id de cloze. */
export async function loadClozeCards(rem: Rem): Promise<Record<string, ClozeCard>> {
  const out: Record<string, ClozeCard> = {};
  for (const card of await rem.getCards()) {
    const t = card.type as any;
    if (t && typeof t === 'object' && typeof t.clozeId === 'string') {
      out[t.clozeId] = {
        card,
        nextRepetitionTime: card.nextRepetitionTime,
        reviewed: (card.repetitionHistory?.length ?? 0) > 0,
      };
    }
  }
  return out;
}

export function clozeIdOfCard(cards: Record<string, ClozeCard>, cardId: string | undefined): string | undefined {
  if (!cardId) return undefined;
  for (const [cId, c] of Object.entries(cards)) if (c.card._id === cardId) return cId;
  return undefined;
}

function autoTitle(d: SeqCardData): string {
  return `${AUTO_TITLE_MARK} Sequential Context (${parseItems(d.context.items).length} elementos)`;
}

/** Guarda la configuración en el propio rem (slot oculto del powerup). */
export async function saveCardData(plugin: RNPlugin, rem: Rem, d: SeqCardData): Promise<void> {
  if (!(await rem.hasPowerup(POWERUP_CODE))) await rem.addPowerup(POWERUP_CODE);
  await rem.setPowerupProperty(POWERUP_CODE, SLOT_DATA, [serializeCardData(d)]);
  const front = await plainText(plugin, rem.text);
  const back = await plainText(plugin, rem.backText);

  if (d.mode === 'reveal') {
    // Cada concepto es un cloze nativo (una tarjeta y una programación por concepto).
    const parsed = await loadParsed(plugin, rem);
    if (parsed.order.length === 0 && /\{\{[\s\S]+?\}\}/.test(d.reveal.text)) {
      // Datos de la versión anterior o ejemplo: se crean los clozes nativos.
      await rem.setText(markedTextToRich(d.reveal.text, newClozeId) as RichTextInterface);
    } else if (parsed.order.length === 0 && /\{\{[\s\S]+?\}\}/.test(front)) {
      await rem.setText(markedTextToRich(front, newClozeId) as RichTextInterface);
    }
    if (back === BACK_MARK) await rem.setBackText(undefined); // sin tarjeta extra del párrafo
    await rem.setEnablePractice(true);
    return;
  }

  // Sequential Context: una sola tarjeta para la lista.
  if (!front || front.startsWith(AUTO_TITLE_MARK)) await rem.setText([autoTitle(d)]);
  if (!back) await rem.setBackText([BACK_MARK]);
  await rem.setEnablePractice(true);
  await rem.setPracticeDirection('forward');
}

/** Convierte el rem enfocado en Sequential Cloze (los clozes nativos se conservan). */
export async function convertRem(plugin: RNPlugin, rem: Rem): Promise<string> {
  const existing = await loadCardData(rem);
  if (existing) return 'Este rem ya es Sequential Cloze: la configuración está debajo del rem.';
  const d = emptyCard('reveal');
  await saveCardData(plugin, rem, d);
  const n = (await loadParsed(plugin, rem)).order.length;
  if (n > 0) return `Listo: ${n} conceptos, cada uno con su propia calificación.`;
  return 'Listo. Escribí el párrafo en este rem y marcá cada concepto con {{ }}.';
}

/**
 * Aplica las calificaciones de la sesión: cada concepto a su propia tarjeta y, al final,
 * la tarjeta que está en la cola (para que la cola avance).
 */
export async function applyRatings(
  plugin: RNPlugin,
  s: SessionState,
  cards: Record<string, ClozeCard>,
  currentCId: string | undefined,
  remId: string
): Promise<void> {
  const done: string[] = [];
  for (const [cId, k] of Object.entries(s.ratings)) {
    if (cId === currentCId) continue;
    const c = cards[cId];
    if (!c) continue;
    await c.card.updateCardRepetitionStatus(SCORE[k]);
    done.push(c.card._id);
  }
  await plugin.storage.setSession(doneKey(remId), { at: Date.now(), cardIds: done });
  await plugin.queue.rateCurrentCard(SCORE[scoreForCurrent(s, currentCId)]);
}

export const doneKey = (remId: string) => `sc-done:${remId}`;
export interface DoneMarker {
  at: number;
  cardIds: string[];
}

export const EXAMPLE_REVEAL =
  'La {{célula}} es la unidad estructural y funcional de los seres vivos. Está formada por {{membrana plasmática}}, {{citoplasma}} y {{material genético}}.';

export const EXAMPLE_CONTEXT_ITEMS = [
  'Membrana plasmática',
  'Citoplasma',
  'Núcleo',
  'Mitocondrias',
  'Ribosomas',
  'Retículo endoplasmático',
  'Aparato de Golgi',
].join('\n');

export async function createExamples(plugin: RNPlugin): Promise<void> {
  const doc = await plugin.rem.createRem();
  if (!doc) throw new Error('No se pudo crear el documento');
  await doc.setText(['Sequential Cloze — ejemplos']);
  await doc.setIsDocument(true);

  const a = await plugin.rem.createRem();
  if (!a) throw new Error('No se pudo crear el rem');
  await a.setParent(doc._id);
  const da = emptyCard('reveal');
  da.reveal.text = EXAMPLE_REVEAL;
  await saveCardData(plugin, a, da);

  const b = await plugin.rem.createRem();
  if (!b) throw new Error('No se pudo crear el rem');
  await b.setParent(doc._id);
  await b.setText(['Ejemplo Sequential Context: estructuras de la célula']);
  const db = emptyCard('context');
  db.context.items = EXAMPLE_CONTEXT_ITEMS;
  await saveCardData(plugin, b, db);

  await doc.openRemAsPage();
}
