# Sequential Cloze para RemNote

Plugin de RemNote con dos modalidades inspiradas en el complemento de Anki *Sequential Cloze*:

- **Sequential Reveal**: escribí un bullet con clozes de RemNote y aplicá `/sc`. Los conceptos se revelan de a uno, de izquierda a derecha; los ya revelados quedan visibles y los siguientes siguen ocultos. Cada concepto es una tarjeta nativa y se califica por separado: en cada repaso se preguntan solo los que tocan, y el resto se ve como contexto.
- **Sequential Context**: una lista; se evalúa cada elemento con una ventana de contexto móvil (N anteriores / N posteriores configurables).

Todo se califica con la repetición espaciada nativa de RemNote.

## Desarrollo

```bash
npm install
npm test          # pruebas de lógica e interfaz
npm run dev       # servidor de desarrollo en http://localhost:8080
npm run build     # dist/ + PluginZip.zip
npm run build:demo
```

SDK: `@remnote/plugin-sdk` 0.0.46.
