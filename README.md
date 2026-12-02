# Panel de calificaciones · La Devesa School Elche

Panel web para analizar los resultados de las evaluaciones por materia, curso, grupo y trimestre. Incluye el acta de sesión de evaluación (descargable en PDF y Word), la tabla de notas, gráficas, datos de centro y el apartado DOP (comparativas, evolución y alarmas).

Adaptado del panel de calificaciones de Julio Verne School (toninito-design/panelcalificaciones).

## Privacidad

El Excel se procesa **solo en el navegador** de quien lo abre. La web no envía datos a ningún servidor y el repositorio no contiene notas. El histórico queda guardado en el navegador de cada persona. Para pasarlo a otro ordenador, usa *Importar y guardar → Descargar copia del histórico* y luego *Restaurar copia*.

## Qué Excel espera

Es el informe de evaluación exportado de Alexia:

- Una celda con `Grupo: Primero ESO A` (y opcionalmente `Tutor/a: …`).
- Una fila de cabecera con la columna **Evaluación**. Después de la columna **Media**, una columna por materia.
- Filas de alumnado con la evaluación `1EV`, `2EV`, `3EV` o `FINAL` y las notas de 0 a 10.

Las notas inferiores a 5 cuentan como insuficiente. Los valores NP, NE, exento o la raya se ignoran.

## Publicarlo con GitHub Pages

1. Sube todos los archivos a la raíz del repositorio (*Add file → Upload files*).
2. Entra en *Settings → Pages*, elige *Deploy from a branch*, rama `main` y carpeta `/ (root)`, y guarda.
3. En unos minutos la web estará en `https://devesaelche.github.io/tabladecalificaciones/`.

## Personalizar

- **Logo:** sustituye `logo-devesa.png` por el logo del centro con el mismo nombre. Si usas otro formato, cambia la ruta en `index.html` y en `app.js`.
- **Colores:** la primera línea de `styles.css` define `--main` (color principal) y `--bg` (fondo).
- **Código del acta en calidad:** edita `config.js` (por ejemplo `var ACTA_CODE = 'PC 04 · Edición 1';`).
