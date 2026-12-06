# Centralizador de Notas — versión de escritorio (Windows 7, 8, 8.1, 10 y 11)

Es la misma app, empaquetada con Electron 22 (la última versión que funciona en Windows 7/8/8.1 y también en 10/11).
Funciona sin internet. Solo la sincronización con Firebase necesita conexión.

> Este paquete contiene el **código** del programa de escritorio. El instalador (.exe) hay que generarlo una vez
> con alguna de las dos opciones de abajo.

## Opción A — Generar el instalador en una computadora con Windows 10/11
1. Instala Node.js 18 LTS (https://nodejs.org).
2. Descomprime esta carpeta, abre una consola (cmd) dentro de ella y ejecuta:
   ```
   npm install
   npm run dist
   ```
3. En la carpeta `dist` quedan 4 archivos:
   - `Centralizador-Notas-1.0.0-x64-Instalador.exe` → Windows de 64 bits
   - `Centralizador-Notas-1.0.0-ia32-Instalador.exe` → Windows de 32 bits (laptops antiguas)
   - versiones `-Portable.exe` de las dos (no se instalan, se ejecutan directamente, útiles en un pendrive).
4. Copia el instalador que corresponda a cada computadora y ejecútalo (Siguiente → Instalar). Crea un acceso directo en el escritorio.

Para probar sin instalar: `npm start`.

## Opción B — Sin instalar nada: que GitHub lo construya
1. Sube esta carpeta a un repositorio **privado** de GitHub.
2. Pestaña **Actions → Construir instalador de Windows → Run workflow**.
3. Al terminar, descarga el artefacto **Centralizador-Notas-Windows** (contiene los .exe).

## Requisitos de las computadoras
- Windows 7 con **Service Pack 1** (y actualizaciones), 8, 8.1, 10 u 11.
- 32 o 64 bits (elige el instalador correspondiente; en duda, usa el de 32 bits `ia32`, que funciona en ambos).
- Windows 7/8 pueden mostrar el aviso «editor desconocido» porque el instalador no está firmado: elegir «Ejecutar de todas formas».

## Datos
- **Instalador**: los datos se guardan en el equipo (carpeta de datos del usuario de Windows). Cada computadora tiene sus propios datos.
- **Portable**: los datos se guardan en la carpeta `Datos-Centralizador`, que se crea junto al .exe. Para llevarlos a otra computadora copia el .exe **y esa carpeta** (por ejemplo en un USB); ahí continúas con lo último que guardaste. Cierra la app antes de copiar.
- **Respaldo recomendado**: antes de llevarte los datos, ⋮ → **Guardar datos en archivo (.json)**; en la otra computadora ⋮ → **Cargar datos desde archivo (.json)**.
- También puedes usar ☁ (sincronización con tu cuenta) para tener los mismos datos en varias computadoras.
- Para cargar los datos iniciales: menú ⋮ → **Restaurar copia de seguridad** → `datos-iniciales-2T.json`.
- Para pasar datos de una computadora a otra: ⋮ → **Copia de seguridad (.json)** y luego **Restaurar** en la otra.
- Los PDF y Excel que exportas se guardan donde elijas (aparece el cuadro «Guardar como»).
- Si usas la sincronización, configura `app/firebase-config.js` antes de construir (los mismos valores de la app de asistencia).
  La app usa la dirección `http://localhost:47831`; agrega `localhost` en Firebase → Authentication → Settings → Authorized domains
  (normalmente ya está). El inicio de sesión de Google en la versión de escritorio es posible, pero si Google lo rechazara,
  usa copias de seguridad .json para mover datos.

## Importante
- No cambies el puerto 47831 en `main.js` después de empezar a usar la app: los datos quedan ligados a esa dirección.
- No publiques `datos-iniciales-2T.json` ni los instaladores con datos: contienen nombres, RUDE y notas de estudiantes.
- Actualizar la app: reemplaza los archivos de `app/` (por ejemplo con la nueva versión), vuelve a generar el instalador e instálalo encima; los datos se conservan.

## Tamaño del programa
- Pesa ~100 MB porque cada programa Electron lleva dentro su propio navegador (Chromium). No depende de tus datos.
- Ya se redujo con: compresión máxima, solo idiomas es/en y una sola arquitectura por compilación.
- `npm run dist` genera 64 bits (Windows 10/11 y la mayoría de 7/8). `npm run dist32` genera la de 32 bits, solo si alguna PC es de 32 bits.
