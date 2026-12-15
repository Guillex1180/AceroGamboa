# Aceros Gamboa — Plataforma industrial y arquitectónica

Página web completa y funcional para **Aceros Gamboa (Inv. Gamboa)**, Pueblo Nuevo,
Ciudad de Panamá, Panamá — empresa creada en 2016, especializada en acero
inoxidable, acero galvanizado, hierro negro, vidrio, aluminio y madera.
**Le cotizamos sin compromiso.**

- WhatsApp / teléfono: **+507 6853-5726**
- Correo: **Acerosgamboa@gmail.com**
- Instagram: **[@acerosgamboa](https://www.instagram.com/acerosgamboa/)**

## Qué incluye

- **Portada industrial premium** (negro grafito, plata metálica, cobre) con
  fotografías reales de trabajos publicados en @acerosgamboa.
- **Catálogo de 6 materiales** con descripción, características y botón de cotización.
- **17 servicios** de fabricación a medida (cocinas industriales, barandales,
  fachadas, herrería arquitectónica, pulimiento, etc.).
- **Portafolio de proyectos reales** con filtros por material/tipo y detalle ampliado.
- **Formulario inteligente de cotización**: varios materiales, dimensiones, espesor,
  cantidad, acabado, ubicación, fecha, presupuesto opcional y registro de adjuntos
  (nombre/tamaño/tipo). Genera **folio único** (ej. `AG-2026-A1B2C3`) y botones para
  enviar el resumen por WhatsApp o correo. **No genera precios ficticios.**
- **Calculadora de materiales**: peso, superficie y volumen estimados de láminas y
  tubos por material (referencia de planificación, no una cotización).
- **Asistente orientativo** que responde solo con el catálogo publicado, sin inventar
  precios, existencias ni certificaciones.
- **Panel administrativo** protegido con contraseña:
  - Dashboard con conteo por estado de cotización.
  - Gestión de solicitudes: estado (9 estados), vendedor asignado, notas internas y
    monto cotizado.
  - Exportación a CSV (Excel).
  - Edición de catálogo: crear/editar/eliminar materiales, servicios y proyectos,
    activar/ocultar y subir fotografías.

## Tecnología

- Node.js ≥ 20 + Express (sin build; `npm start`).
- PostgreSQL con **esquema propio `aceros_gamboa`** cuando existe `DATABASE_URL`
  (puede compartir una base con otros proyectos sin mezclar datos).
- Sin `DATABASE_URL` funciona en **memoria local de demostración** (los datos se
  pierden al reiniciar) — útil para probar, no para producción.

## Variables de entorno

| Variable | Uso |
| --- | --- |
| `PORT` | Puerto HTTP (Render lo asigna solo). |
| `DATABASE_URL` | Conexión PostgreSQL. Sin ella: memoria demo. |
| `ADMIN_PASSWORD` | **Contraseña del panel administrativo. Obligatoria en producción.** |
| `ADMIN_SECRET` | Opcional: secreto para firmar sesiones del panel (por defecto usa `ADMIN_PASSWORD`). |

> ⚠️ **Contraseña de demostración:** si no se define `ADMIN_PASSWORD`, el panel acepta
> la clave demo **`gamboa-demo-2026`** solo para pruebas locales. **Antes del uso real
> hay que definir `ADMIN_PASSWORD` con una contraseña propia en Render** (Environment)
> y no compartirla por chat ni guardarla en el repositorio.

## Ejecutar localmente

```bash
npm install
npm start          # http://localhost:3000
npm test           # pruebas locales (memoria demo, sin base de datos)
```

## Despliegue (GitHub + Render)

1. Subir este proyecto al repositorio `Guillex1180/AceroGamboa`.
2. En Render: **New → Web Service**, conectar el repo, rama `main`.
   - Build command: `npm install`
   - Start command: `npm start`
   - Health check path: `/api/health/ready`
3. Variables de entorno: `DATABASE_URL` (PostgreSQL), `ADMIN_PASSWORD` (propia y secreta).
4. Al primer arranque se crean el esquema `aceros_gamboa`, las tablas y el catálogo
   inicial automáticamente.

## Limitaciones conocidas / siguientes pasos

- Los **adjuntos** de cotización se registran como metadatos (nombre, tamaño, tipo);
  el archivo lo comparte el cliente por WhatsApp o correo. Para subir archivos reales
  falta conectar almacenamiento de documentos (S3/Cloudinary).
- Las **fotografías subidas desde el panel** se guardan como data URL en la base
  (máx. ~1.4 MB por imagen). Para un catálogo grande conviene almacenamiento externo.
- Sin `DATABASE_URL` todo vive en memoria: no usar así en producción.
- Integraciones preparadas pero **no activas** sin credenciales: WhatsApp Business API,
  correo transaccional (confirmación automática), Google Analytics, CRM e IA externa.
  El asistente actual es orientativo y se basa únicamente en el catálogo.
- Materiales y servicios iniciales son contenido demostrativo editable desde el panel;
  los proyectos y fotos corresponden a trabajos publicados en @acerosgamboa.
- Soporte de idioma: español (preparado para agregar inglés más adelante).
