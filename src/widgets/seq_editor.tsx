// Debajo del bullet: solo para listas Sequential Context. Los párrafos no muestran nada.
import React from 'react';
import { WidgetLocation, renderWidget, usePlugin, useRunAsync, useTrackerPlugin } from '@remnote/plugin-sdk';
import '../components/styles.css';
import { EditorPanel } from '../components/Editor';
import type { SeqCardData } from '../lib/model';
import { loadCardData, saveCardData } from '../lib/remnote';

export function SeqEditor() {
  const plugin = usePlugin();
  const ctx = useRunAsync(
    async () => await plugin.widget.getWidgetContext<WidgetLocation.UnderRemEditor>(),
    []
  );
  const remId = ctx?.remId;
  const data = useTrackerPlugin(
    async (rp) => (remId ? await loadCardData(await rp.rem.findOne(remId)) : undefined),
    [remId]
  );

  if (!remId || !data || data.mode !== 'context') return null;

  const onSave = async (d: SeqCardData) => {
    const rem = await plugin.rem.findOne(remId);
    if (!rem) throw new Error('Rem no encontrado');
    await saveCardData(plugin, rem, { ...d, mode: 'context' });
  };

  return <EditorPanel data={data} onSave={onSave} initialView={data.context.items.trim() ? 'summary' : 'edit'} />;
}

renderWidget(SeqEditor);
