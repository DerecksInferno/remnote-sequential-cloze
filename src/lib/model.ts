// Lógica pura de Sequential Cloze (sin dependencias del SDK, testeable).

export type SeqMode = 'reveal' | 'context';
export type ContextDisplay = 'full' | 'partial';
export type EndBehavior = 'showAll' | 'keepWindow';
export type EvalOrder = 'forward' | 'reverse';

export interface RevealConfig {
  /** Párrafo con los conceptos marcados entre {{ }}. Admite {{respuesta::pista}}. */
  text: string;
}

export interface ContextConfig {
  /** Un elemento por línea. */
  items: string;
  /** Elementos anteriores visibles (0 = ninguno; 99 = todos). */
  prev: number;
  /** Elementos posteriores visibles (0 = ninguno; 99 = todos). */
  next: number;
  order: EvalOrder;
  /** true: los elementos futuros fuera de la ventana no se muestran. false: se ven como [ … ]. */
  hideFuture: boolean;
  /** Cómo se ven los elementos de contexto: completos o parcialmente ocultos. */
  contextDisplay: ContextDisplay;
  /** Al terminar: mostrar la lista completa o conservar la última ventana. */
  endBehavior: EndBehavior;
}

export interface SeqCardData {
  v: 1;
  mode: SeqMode;
  reveal: RevealConfig;
  context: ContextConfig;
}

export const DEFAULT_CONTEXT: ContextConfig = {
  items: '',
  prev: 1,
  next: 1,
  order: 'forward',
  hideFuture: true,
  contextDisplay: 'full',
  endBehavior: 'showAll',
};

export function emptyCard(mode: SeqMode = 'reveal'): SeqCardData {
  return { v: 1, mode, reveal: { text: '' }, context: { ...DEFAULT_CONTEXT } };
}

function clampInt(n: unknown, min: number, max: number, fallback: number): number {
  const x = typeof n === 'number' ? n : parseInt(String(n), 10);
  if (!Number.isFinite(x)) return fallback;
  return Math.max(min, Math.min(max, Math.round(x)));
}

/** Lee los datos guardados de forma tolerante (nunca lanza). */
export function parseCardData(raw: string | undefined | null): SeqCardData | undefined {
  if (!raw || !raw.trim()) return undefined;
  let obj: any;
  try {
    obj = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!obj || typeof obj !== 'object') return undefined;
  const c = obj.context || {};
  return {
    v: 1,
    mode: obj.mode === 'context' ? 'context' : 'reveal',
    reveal: { text: typeof obj.reveal?.text === 'string' ? obj.reveal.text : '' },
    context: {
      items: typeof c.items === 'string' ? c.items : '',
      prev: clampInt(c.prev, 0, 99, DEFAULT_CONTEXT.prev),
      next: clampInt(c.next, 0, 99, DEFAULT_CONTEXT.next),
      order: c.order === 'reverse' ? 'reverse' : 'forward',
      hideFuture: typeof c.hideFuture === 'boolean' ? c.hideFuture : DEFAULT_CONTEXT.hideFuture,
      contextDisplay: c.contextDisplay === 'partial' ? 'partial' : 'full',
      endBehavior: c.endBehavior === 'keepWindow' ? 'keepWindow' : 'showAll',
    },
  };
}

export function serializeCardData(d: SeqCardData): string {
  return JSON.stringify(d);
}

/* ------------------------------------------------------------------ */
/* Sequential Reveal                                                    */
/* ------------------------------------------------------------------ */

export type RevealToken =
  | { kind: 'text'; value: string }
  | { kind: 'cloze'; index: number; answer: string; hint?: string };

export interface ParsedReveal {
  tokens: RevealToken[];
  count: number;
  warnings: string[];
}

const CLOZE_RE = /\{\{([\s\S]*?)\}\}/g;

/** Separa el párrafo en texto y conceptos ocultables, en orden de aparición. */
export function parseReveal(text: string): ParsedReveal {
  const tokens: RevealToken[] = [];
  const warnings: string[] = [];
  let last = 0;
  let index = 0;
  let m: RegExpExecArray | null;
  CLOZE_RE.lastIndex = 0;
  while ((m = CLOZE_RE.exec(text))) {
    if (m.index > last) tokens.push({ kind: 'text', value: text.slice(last, m.index) });
    const inner = m[1];
    const sep = inner.indexOf('::');
    const answer = (sep >= 0 ? inner.slice(0, sep) : inner).trim();
    const hint = sep >= 0 ? inner.slice(sep + 2).trim() : undefined;
    if (!answer) {
      warnings.push('Hay un {{ }} vacío: se ignoró.');
    } else {
      tokens.push({ kind: 'cloze', index: index++, answer, hint: hint || undefined });
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) tokens.push({ kind: 'text', value: text.slice(last) });

  for (const t of tokens) {
    if (t.kind === 'text' && (t.value.includes('{{') || t.value.includes('}}'))) {
      warnings.push('Hay llaves {{ o }} sin cerrar: revisá el texto.');
      break;
    }
  }
  if (index === 0 && text.trim()) warnings.push('No marcaste ningún concepto con {{ }}.');
  return { tokens, count: index, warnings };
}

/** Texto del párrafo con los conceptos ocultos (para el frente nativo del rem). */
export function maskedReveal(text: string): string {
  return parseReveal(text)
    .tokens.map((t) => (t.kind === 'text' ? t.value : '[…]'))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

export type RevealStatus = 'revealed' | 'current' | 'hidden';

/** Estado de cada concepto: los anteriores quedan visibles, el actual se pregunta, los futuros siguen ocultos. */
export function revealStatus(index: number, revealedCount: number): RevealStatus {
  if (index < revealedCount) return 'revealed';
  if (index === revealedCount) return 'current';
  return 'hidden';
}

/** Avanza un concepto. Nunca retrocede ni salta. */
export function revealNext(revealedCount: number, total: number): number {
  return Math.min(total, Math.max(0, revealedCount) + 1);
}

/** Clic sobre un concepto: solo se revela si es exactamente el que toca. */
export function revealByClick(revealedCount: number, clickedIndex: number, total: number): number {
  return clickedIndex === revealedCount ? revealNext(revealedCount, total) : revealedCount;
}

/* ------------------------------------------------------------------ */
/* Sequential Context                                                   */
/* ------------------------------------------------------------------ */

export function parseItems(items: string): string[] {
  return items
    .split(/\r?\n/)
    .map((s) => s.replace(/^\s*(?:\d+[.)]\s+|[-*•]\s+)/, '').trim())
    .filter(Boolean);
}

export interface ContextState {
  /** Posición dentro del orden de evaluación. */
  step: number;
  /** 'ask': el elemento actual está oculto; 'shown': ya se reveló. */
  phase: 'ask' | 'shown';
  finished: boolean;
}

export const CONTEXT_START: ContextState = { step: 0, phase: 'ask', finished: false };

export function evalOrder(n: number, order: EvalOrder): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  return order === 'reverse' ? a.reverse() : a;
}

/** Una pulsación: revela el actual; la siguiente pulsación pasa al próximo elemento. */
export function contextAdvance(s: ContextState, n: number): ContextState {
  if (n === 0 || s.finished) return s;
  if (s.phase === 'ask') {
    if (s.step >= n - 1) return { step: s.step, phase: 'shown', finished: true };
    return { ...s, phase: 'shown' };
  }
  return { step: Math.min(n - 1, s.step + 1), phase: 'ask', finished: false };
}

export function contextShowAll(n: number): ContextState {
  return { step: Math.max(0, n - 1), phase: 'shown', finished: true };
}

export type ContextRowKind =
  | 'target' // elemento evaluado, oculto
  | 'answer' // elemento evaluado, ya revelado
  | 'context' // contexto visible (anterior o posterior)
  | 'hidden' // futuro fuera de la ventana mostrado como [ … ]
  | 'full'; // lista completa al terminar

export interface ContextRow {
  kind: ContextRowKind;
  itemIndex: number; // posición original (0-based) en la lista
  text: string; // texto a mostrar (ya enmascarado si corresponde)
  side?: 'prev' | 'next';
}

export interface ContextView {
  rows: (ContextRow | { kind: 'gap'; count: number; where: 'before' | 'after' })[];
  current: number; // índice original del elemento evaluado
  progress: string;
}

/** Oculta parcialmente: deja ver el comienzo de cada palabra. */
export function partialMask(text: string): string {
  return text
    .split(/(\s+)/)
    .map((w) => {
      if (/^\s+$/.test(w) || w.length <= 2) return w;
      const keep = Math.max(1, Math.ceil(w.length / 3));
      return w.slice(0, keep) + '…';
    })
    .join('');
}

const span = (v: number) => (v >= 99 ? Number.POSITIVE_INFINITY : Math.max(0, v));

/**
 * Calcula qué se ve. La ventana se mide en el orden de evaluación y se muestra
 * en el orden original de la lista.
 */
export function contextView(items: string[], cfg: ContextConfig, s: ContextState): ContextView {
  const n = items.length;
  if (n === 0) return { rows: [], current: -1, progress: '0/0' };
  const order = evalOrder(n, cfg.order);
  const posOf = new Array<number>(n);
  order.forEach((itemIdx, pos) => (posOf[itemIdx] = pos));
  const step = Math.min(Math.max(0, s.step), n - 1);
  const current = order[step];
  const progress = s.finished ? `${n}/${n}` : `${step + 1}/${n}`;

  if (s.finished && cfg.endBehavior === 'showAll') {
    return {
      rows: items.map((text, i) => ({ kind: 'full' as const, itemIndex: i, text })),
      current,
      progress,
    };
  }

  const prev = span(cfg.prev);
  const next = span(cfg.next);
  const ctxText = (t: string) => (cfg.contextDisplay === 'partial' ? partialMask(t) : t);
  const rows: ContextView['rows'] = [];
  let omittedBefore = 0;
  let omittedAfter = 0;

  for (let i = 0; i < n; i++) {
    const d = posOf[i] - step; // <0 ya evaluado, >0 futuro
    if (d === 0) {
      rows.push({
        kind: s.phase === 'shown' ? 'answer' : 'target',
        itemIndex: i,
        text: s.phase === 'shown' ? items[i] : '',
      });
    } else if (d < 0 && -d <= prev) {
      rows.push({ kind: 'context', itemIndex: i, text: ctxText(items[i]), side: 'prev' });
    } else if (d > 0 && d <= next) {
      rows.push({ kind: 'context', itemIndex: i, text: ctxText(items[i]), side: 'next' });
    } else if (d > 0 && !cfg.hideFuture) {
      rows.push({ kind: 'hidden', itemIndex: i, text: '' });
    } else {
      // fuera de la ventana: no se muestra
      if (i < current) omittedBefore++;
      else omittedAfter++;
    }
  }

  // Marcadores de elementos omitidos (sin revelar su contenido).
  const out: ContextView['rows'] = [];
  if (omittedBefore) out.push({ kind: 'gap', count: omittedBefore, where: 'before' });
  out.push(...rows);
  if (omittedAfter) out.push({ kind: 'gap', count: omittedAfter, where: 'after' });
  return { rows: out, current, progress };
}

/* ------------------------------------------------------------------ */
/* Conversión desde clozes nativos de RemNote                            */
/* ------------------------------------------------------------------ */

/**
 * Convierte el rich text de un rem (con clozes nativos) en texto con {{ }}.
 * Los fragmentos consecutivos con el mismo cId se unen en un solo concepto.
 * `toPlain` convierte elementos no textuales (referencias, LaTeX…) a texto.
 */
export function richTextToMarkedText(
  rich: unknown[],
  toPlain: (el: unknown) => string = () => ''
): { text: string; clozes: number } {
  let out = '';
  let openId: string | undefined;
  let clozes = 0;
  const close = () => {
    if (openId !== undefined) {
      out += '}}';
      openId = undefined;
    }
  };
  for (const el of rich || []) {
    let text: string;
    let cId: string | undefined;
    if (typeof el === 'string') {
      text = el;
    } else if (el && typeof el === 'object') {
      const o = el as Record<string, unknown>;
      cId = typeof o.cId === 'string' ? o.cId : undefined;
      text = o.i === 'm' && typeof o.text === 'string' ? o.text : toPlain(el);
    } else {
      continue;
    }
    if (cId !== openId) {
      close();
      if (cId) {
        out += '{{';
        openId = cId;
        clozes++;
      }
    }
    out += text;
  }
  close();
  return { text: out, clozes };
}
