import { declareIndexPlugin, type ReactRNPlugin, SelectionType, WidgetLocation } from '@remnote/plugin-sdk';
import '../components/styles.css';
import { emptyCard } from '../lib/model';
import {
  POWERUP_CODE,
  SETTING_NATIVE_REVEAL,
  SETTING_QUEUE_LOCATION,
  SLOT_DATA,
  createExamples,
  loadCardData,
  loadParsed,
  saveCardData,
} from '../lib/remnote';

type Rem = NonNullable<Awaited<ReturnType<ReactRNPlugin['rem']['findOne']>>>;

/** Rems seleccionados (varios bullets) o, si no hay selección, el bullet donde está el cursor. */
async function targetRems(plugin: ReactRNPlugin): Promise<Rem[]> {
  try {
    const sel = await plugin.editor.getSelectedRem();
    if (sel && sel.type === SelectionType.Rem && sel.remIds.length) {
      return (await plugin.rem.findMany(sel.remIds)) ?? [];
    }
  } catch {
    /* sin selección */
  }
  const r = await plugin.focus.getFocusedRem();
  return r ? [r] : [];
}

async function onActivate(plugin: ReactRNPlugin) {
  await plugin.app.registerPowerup({
    name: 'Sequential Cloze',
    code: POWERUP_CODE,
    description: 'Revelación secuencial de clozes, con calificación por concepto.',
    options: {
      slots: [{ code: SLOT_DATA, name: 'Datos de Sequential Cloze', hidden: true, onlyProgrammaticModifying: true }],
    },
  });

  await plugin.settings.registerDropdownSetting({
    id: SETTING_QUEUE_LOCATION,
    title: 'Dónde mostrar la tarjeta en la cola de repaso',
    description:
      'Reemplazar: el plugin dibuja la tarjeta. Debajo: se muestra debajo de la tarjeta nativa (usar si "Reemplazar" no se ve). Requiere recargar RemNote.',
    defaultValue: WidgetLocation.Flashcard,
    options: [
      { key: 'replace', label: 'Reemplazar la tarjeta (recomendado)', value: WidgetLocation.Flashcard },
      { key: 'under', label: 'Debajo de la tarjeta nativa', value: WidgetLocation.FlashcardUnder },
    ],
  });
  await plugin.settings.registerBooleanSetting({
    id: SETTING_NATIVE_REVEAL,
    title: 'Sequential Context: al terminar, mostrar también los botones nativos de RemNote',
    defaultValue: true,
  });

  const loc = (await plugin.settings.getSetting<string>(SETTING_QUEUE_LOCATION)) || WidgetLocation.Flashcard;
  const queueLocation = loc === WidgetLocation.FlashcardUnder ? WidgetLocation.FlashcardUnder : WidgetLocation.Flashcard;

  await plugin.app.registerWidget('seq_flashcard', queueLocation, {
    powerupFilter: POWERUP_CODE,
    dimensions: { height: 'auto', width: '100%' },
  });
  // Solo se muestra para listas (Sequential Context); en los párrafos no dibuja nada.
  await plugin.app.registerWidget('seq_editor', WidgetLocation.UnderRemEditor, {
    powerupFilter: POWERUP_CODE,
    dimensions: { height: 'auto', width: '100%' },
  });

  // "/sc" o Ctrl+Shift+Q dentro de un bullet: lo convierte (o lo vuelve normal si ya lo era).
  await plugin.app.registerCommand({
    id: 'seqcloze-toggle',
    name: 'Sequential Cloze',
    description: 'Convierte este bullet (con clozes {{ }}) en Sequential Cloze, o lo vuelve normal si ya lo es.',
    keywords: 'sequential cloze secuencial progresivo revelar',
    quickCode: 'sc',
    keyboardShortcut: 'ctrl+shift+q',
    action: async () => {
      const rems = await targetRems(plugin);
      if (!rems.length) {
        await plugin.app.toast('Sequential Cloze: poné el cursor dentro de un bullet.');
        return;
      }
      try {
        let on = 0;
        let off = 0;
        let clozes = 0;
        for (const rem of rems) {
          if (await rem.hasPowerup(POWERUP_CODE)) {
            await rem.removePowerup(POWERUP_CODE);
            off++;
          } else {
            await saveCardData(plugin, rem, emptyCard('reveal'));
            clozes += (await loadParsed(plugin, (await plugin.rem.findOne(rem._id)) ?? rem)).order.length;
            on++;
          }
        }
        if (on && !off) {
          await plugin.app.toast(
            clozes
              ? `Sequential Cloze activado (${clozes} conceptos).`
              : 'Sequential Cloze activado. Marcá los conceptos con {{ }}.'
          );
        } else if (off && !on) {
          await plugin.app.toast('Sequential Cloze quitado: vuelve a ser un cloze normal.');
        } else {
          await plugin.app.toast(`Sequential Cloze: ${on} activados, ${off} quitados.`);
        }
      } catch (e) {
        console.error(e);
        await plugin.app.toast('Sequential Cloze: no se pudo aplicar.');
      }
    },
  });

  await plugin.app.registerCommand({
    id: 'seqcloze-context',
    name: 'Sequential Context (lista)',
    description: 'Convierte este bullet en una lista Sequential Context con ventana de contexto.',
    keywords: 'sequential context lista secuencia',
    quickCode: 'scl',
    action: async () => {
      const [rem] = await targetRems(plugin);
      if (!rem) {
        await plugin.app.toast('Sequential Context: poné el cursor dentro de un bullet.');
        return;
      }
      const d = (await loadCardData(rem)) ?? emptyCard('context');
      d.mode = 'context';
      await saveCardData(plugin, rem, d);
      await plugin.app.toast('Sequential Context: escribí la lista en el editor debajo del bullet.');
    },
  });

  await plugin.app.registerCommand({
    id: 'seqcloze-examples',
    name: 'Sequential Cloze: crear ejemplos',
    description: 'Crea un documento con un ejemplo de cada modalidad.',
    keywords: 'ejemplo demo sequential cloze',
    action: async () => {
      try {
        await createExamples(plugin);
        await plugin.app.toast('Sequential Cloze: documento de ejemplos creado.');
      } catch (e) {
        console.error(e);
        await plugin.app.toast('Sequential Cloze: no se pudieron crear los ejemplos.');
      }
    },
  });
}

async function onDeactivate(_: ReactRNPlugin) {}

declareIndexPlugin(onActivate, onDeactivate);
