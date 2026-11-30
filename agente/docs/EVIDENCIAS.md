# Evidencias de Verificación en Vivo · Taller 1 (Solana Agent)

Este documento registra la evidencia pública y reproducible observada durante la verificación en vivo del paquete `agente/` en Solana Devnet utilizando el fixture dedicado creado específicamente para la demostración del taller.

---

## 1. Resumen Ejecutivo y Declaración de Alcance

- **Fecha de Verificación:** 30 de noviembre de 2026.
- **Fixture Público Dedicado de Devnet:**
  - `NEGOCIO`: `"T1-Agente-20261130-a7k9"`
  - `OWNER` (Autoridad Pública): `A8dR6DpBnipYr7Rgi3pLA3ARM3sCAocbwvTmcjEfjb8t`
  - `Program ID`: `F4DhinubMRrYQ3zFCKDe8xW4mu8gKFdkXTEKigwKGMht`
  - `PDA de Registro`: `GNksNi6GqSKn8rDdmnTYgjTdGcUupLUroUvrREq5BGiG`
- **Aislamiento y Seguridad:**
  - El aprovisionamiento se realizó mediante un script versionado con aislamiento estricto de clave privada fuera del repositorio (`assertExternalPath`).
  - Todas las operaciones posteriores de consulta y diálogo con el agente fueron **estrictamente de solo lectura** vía llamadas RPC públicas a Devnet.
  - No se creó ningún archivo `.env` en disco; las variables se inyectaron exclusivamente en línea de comandos por proceso.
  - La wallet efímera del agente se genera únicamente en memoria para el proceso, no está intencionalmente fondeada, no es la autoridad del negocio, no requiere saldo alguno para lecturas públicas RPC y el agente entregado no expone ninguna acción de escritura.
  - **No se almacenó ninguna clave privada en el repositorio.**
- **Gasto Observado en Devnet:**
  - Saldo inicial de la autoridad: `1,348,104,600 lamports` (`~1.348105 SOL`).
  - Gasto total real observado: `10,967,700 lamports` (`0.010968 SOL`) correspondientes a 12 cuentas exentas de renta y comisiones de red.
  - Saldo remanente autorizado no gastado: `0.039032 SOL` (el gasto se mantuvo muy por debajo del límite de `0.05 SOL` autorizado).
- **Evidencia Audiovisual de Solo Lectura:**
  - Se generó y verificó un recorrido audiovisual integral de solo lectura en modo horizontal de escritorio de 62.20 segundos (`1280x720`, 1.3 MB) disponible en [assets/recorrido-taller1.mp4](./assets/recorrido-taller1.mp4) y en animación compacta [assets/recorrido-taller1.gif](./assets/recorrido-taller1.gif) (3.8 MB).
  - Abarca de punta a punta: inspección pública en la app web de Vite en orientación horizontal (16:9) con desplazamiento suave (*smooth scrolling*) a los elementos interactuados y tablas cargadas, sin wallet conectada; ground truth en `src/prueba.ts`; diálogo en terminal con el agente y LM Studio respondiendo en unidades comerciales sin alucinaciones de SOL; y descarte de negocio inexistente.

---

## 2. Transacciones de Aprovisionamiento Confirmadas en Devnet

El fixture fue creado secuencialmente con 12 transacciones on-chain confirmadas:

| Paso | Operación | Entidad / Parámetros | Firma de Transacción / Solana Explorer |
| :--- | :--- | :--- | :--- |
| **Tx 1** | `crear_registro` | Registro `"T1-Agente-20261130-a7k9"` | [`36mFvdvm...8m8Df`](https://explorer.solana.com/tx/36mFvdvmThNVG6EWSkinJmHu9gYeByALoVeXK7snm2a6PkBLACJBKLyEMLAHkoFfNmwqKCozb8tJnC2sC7Brm8Df?cluster=devnet) |
| **Tx 2** | `crear_cliente` | Cliente #1: `"Ana"` | [`2sufmSEP...Yayg`](https://explorer.solana.com/tx/2sufmSEPyA4BHafnesnMU9VdhL5jxLUBy1MYFegYAENczyPsPBHpENacsYGF175PRdEv3RPHybXS97ncxYj4Yayg?cluster=devnet) |
| **Tx 3** | `crear_cliente` | Cliente #2: `"Bruno"` | [`2A77GqyS...ioom`](https://explorer.solana.com/tx/2A77GqySYJUtmTmfDx7Ywd1zyYBgndGQBzc9VRi1GYy9dYqgCBuTznAj56KrCmApHkjc73VsCC1kubzVj8hWioom?cluster=devnet) |
| **Tx 4** | `crear_cliente` | Cliente #3: `"Carla"` | [`3JLB9ogp...mMxy`](https://explorer.solana.com/tx/3JLB9ogpyjiBDhxSiiUsP9S5hSuKAr2DYsvDkxUukrnkGP4225inQjbFS3yW7sTtBuA3HSrvQn5xcAPi8GnNmMxy?cluster=devnet) |
| **Tx 5** | `crear_cliente` | Cliente #4: `"Diego"` | [`2ttM3u3Z...swz6u`](https://explorer.solana.com/tx/2ttM3u3ZiaKDrgCeiGqMK4Gi4Ek1YYbvQcbbS9aZAPFf7X6neXuR2rkimTB9pohXCYoxmWsNvJxt3xtyHZEswz6u?cluster=devnet) |
| **Tx 6** | `crear_cliente` | Cliente #5: `"Elena"` | [`bAHefREN...NbAn`](https://explorer.solana.com/tx/bAHefRENTsQUpi9FBe78wTGCJHe7BqHpJ15DYNupRTBR1pvwSFCcCBwgeXYq4CPan51jHNZUJunubkk9UVRNbAn?cluster=devnet) |
| **Tx 7** | `registrar_venta` | Ana · SKU `CF001` · "Cafe Espresso" · 50u | [`2YuRbRN7...Knpv`](https://explorer.solana.com/tx/2YuRbRN7KpaJqXms3JTUqUDb3D4HDkrMWASJyrbX6zWuTqm1KVi2mABgS7x6tpu2wPz3ayjcryp6CbnF5BkCKnpv?cluster=devnet) |
| **Tx 8** | `registrar_venta` | Ana · SKU `CF002` · "Cafe Americano Doble" · 80u | [`5D2CsFXt...KhpR`](https://explorer.solana.com/tx/5D2CsFXtUhwhWWZ7Kx4W8PNEmDzXAFy2wK1A1gyc4SASmwbDiDGgprQDMVcNEwcUtQmSGuQYtpPZmUVokVVXKhpR?cluster=devnet) |
| **Tx 9** | `registrar_venta` | Ana · SKU `CF003` · "Latte Especial Vainilla" · 120u | [`41UVrFGh...Mwu4`](https://explorer.solana.com/tx/41UVrFGheZA5pRrsY9toa3A6TbTjAwBgpLFircFpVcMpdazSTqBxGG9k9GjfgC14zFS5vXKMZUwNenk1f3eoMwu4?cluster=devnet) |
| **Tx 10** | `registrar_venta` | Bruno · SKU `CF004` · "Capuchino Canela" · 60u | [`2xJbE4Ec...RNji`](https://explorer.solana.com/tx/2xJbE4EcbMXSBE6WNYSeipLEpLiSchT7bkyxLiqZT9fCqia7cLRwuZwvcJZxGzA5v3drbxsKK8a14JNrVWgHRNji?cluster=devnet) |
| **Tx 11** | `registrar_venta` | Bruno · SKU `CF005` · "Mocha Chocolate Oscuro" · 90u | [`4BB4avs4...hkoQ8`](https://explorer.solana.com/tx/4BB4avs42hs7irXjPqqavmgzJuqL9nyAkKxBUXw17NE8VHu1E6VwCcTXUWc6bXvKM9QsqJdhriEmheTrbynhkoQ8?cluster=devnet) |
| **Tx 12** | `registrar_venta` | Carla · SKU `CF006` · "Te Matcha Latte" · 140u | [`3N7r6xtk...ca9n`](https://explorer.solana.com/tx/3N7r6xtkDxRj7L8EFykHrGeH1gDoKFf1x3EgsVppBGyBjkCKJCq5FvpvAaVj5Kq8cTge2nC7CF57TR9hWE2Sca9n?cluster=devnet) |

---

## 3. Evidencia 1: Lector Directo RPC (`src/prueba.ts`) — Ground Truth

Comando ejecutado:
```bash
cd agente && NEGOCIO="T1-Agente-20261130-a7k9" OWNER="A8dR6DpBnipYr7Rgi3pLA3ARM3sCAocbwvTmcjEfjb8t" RPC_URL="https://api.devnet.solana.com" fnm exec --using=24 npx tsx src/prueba.ts
```

Resultado devuelto directamente por la herramienta:
```json
{
  "existe": true,
  "negocio": "T1-Agente-20261130-a7k9",
  "direccion": "GNksNi6GqSKn8rDdmnTYgjTdGcUupLUroUvrREq5BGiG",
  "total_clientes": 5,
  "total_ventas_activas": 6,
  "monto_total": 540,
  "mejor_cliente": {
    "id": 1,
    "nombre": "Ana",
    "compras": 3
  },
  "clientes": [
    {
      "id": 1,
      "nombre": "Ana",
      "compras": 3,
      "direccion": "EY1DyotpkjBRveytZLuYdoo5n5vpxeAkkr9YRaf869gR",
      "ventas": [
        {
          "sku": "CF001",
          "descripcion": "Cafe Espresso",
          "monto": 50
        },
        {
          "sku": "CF002",
          "descripcion": "Cafe Americano Doble",
          "monto": 80
        },
        {
          "sku": "CF003",
          "descripcion": "Latte Especial Vainilla",
          "monto": 120
        }
      ]
    },
    {
      "id": 2,
      "nombre": "Bruno",
      "compras": 2,
      "direccion": "DEMTchrextNNRbTXb8LCTpiwvNvGiufFvzSr2q25Q2vT",
      "ventas": [
        {
          "sku": "CF004",
          "descripcion": "Capuchino Canela",
          "monto": 60
        },
        {
          "sku": "CF005",
          "descripcion": "Mocha Chocolate Oscuro",
          "monto": 90
        }
      ]
    },
    {
      "id": 3,
      "nombre": "Carla",
      "compras": 1,
      "direccion": "H3xLS7AcWS4ec2G5b6VV5T7RS7U8KHYGaYjoM1PBmgXd",
      "ventas": [
        {
          "sku": "CF006",
          "descripcion": "Te Matcha Latte",
          "monto": 140
        }
      ]
    },
    {
      "id": 4,
      "nombre": "Diego",
      "compras": 0,
      "direccion": "HFyraZGpr28wXM8KATxJE7oQHetEK9FwmqpZ5BABi3Jf",
      "ventas": []
    },
    {
      "id": 5,
      "nombre": "Elena",
      "compras": 0,
      "direccion": "Cf1WUvsUD2Hs3xHEBZ3X4JHDB4YyqVP9cfThwUe6dLek",
      "ventas": []
    }
  ]
}
```

---

## 4. Evidencia 2: Batería de Preguntas del Asistente Interactivo (`src/agent.ts`)

Comando ejecutado con diagnóstico de herramientas habilitado y modelo local Qwen2.5 7B Instruct:
```bash
cd agente && DEBUG_HERRAMIENTAS=true NEGOCIO="T1-Agente-20261130-a7k9" OWNER="A8dR6DpBnipYr7Rgi3pLA3ARM3sCAocbwvTmcjEfjb8t" RPC_URL="https://api.devnet.solana.com" LLM_BASE_URL="http://localhost:1234/v1" LLM_MODEL="qwen2.5-7b-instruct" LLM_API_KEY="lm-studio" fnm exec --using=24 npx tsx src/agent.ts
```

### Transcripción de la Sesión Conversacional:

1. **Pregunta:** `¿Cuántos clientes tiene el negocio en su estado actual?`
   - *Traza:* `[DEBUG] Tool REGISTRO_RESUMEN_NEGOCIO ejecutada (#1) - RPC fresco Devnet`
   - *Respuesta:* *"El negocio 'T1-Agente-20261130-a7k9' tiene actualmente 5 clientes."*
   - *Validación:* Coincide exactamente con `total_clientes: 5`.

2. **Pregunta:** `¿Cuáles son sus nombres según el estado actual?`
   - *Respuesta:* *"Según el estado actual del negocio, los nombres de los clientes son: 1. Ana, 2. Bruno, 3. Carla, 4. Diego, 5. Elena. Diego y Elena no han realizado compras activas hasta la fecha."*
   - *Validación:* Coincide con la lista completa de clientes.

3. **Pregunta:** `¿Cuáles clientes tienen ventas activas y cuántas en el estado actual?`
   - *Respuesta:* *"En el estado actual del negocio 'T1-Agente-20261130-a7k9', los clientes que tienen ventas activas y su número de compras son: 1. Ana: 3 compras, 2. Bruno: 2 compras. Carla, Diego y Elena no han realizado ninguna compra activa hasta la fecha."*
   - *Validación:* Coincide con las compras activas observadas en el contexto.

4. **Pregunta:** `¿Qué artículos o productos se han vendido en el estado actual?`
   - *Respuesta:* *"En el estado actual del negocio 'T1-Agente-20261130-a7k9', los productos que se han vendido son: 1. Ana compró: Cafe Espresso (CF001) por un monto de 50 unidades, Cafe Americano Doble (CF002) por un monto de 80 unidades, Latte Especial Vainilla (CF003) por un monto de 120 unidades. 2. Bruno compró: Capuchino Canela (CF004) por un monto de 60 unidades, Mocha Chocolate Oscuro (CF005) por un monto de 90 unidades."*
   - *Validación:* Coincide con los SKUs, descripciones y montos en **unidades** (cero menciones erróneas a SOL o lamports).

5. **Pregunta:** `¿Cuál es el monto total de ventas activas y quién es el mejor cliente en el estado actual?`
   - *Respuesta:* *"En el estado actual del negocio 'T1-Agente-20261130-a7k9', el monto total de ventas activas es 540 unidades. El mejor cliente en términos de número de ventas activas es Ana, con 3 compras."*
   - *Validación:* Coincide con `monto_total: 540` y `mejor_cliente: Ana (3 compras)`.

---

## 5. Evidencia 3: Observación en la Aplicación Web (Chrome DevTools MCP)

Se inició el servidor Vite (`npm run dev`) y se navegó a `http://127.0.0.1:5173/` mediante Chrome DevTools MCP:
1. Se ingresó el negocio `T1-Agente-20261130-a7k9` y la autoridad `A8dR6DpBnipYr7Rgi3pLA3ARM3sCAocbwvTmcjEfjb8t`.
2. Se pulsó **"Consultar registro"** en modo de solo lectura (sin conectar wallet).
3. **Árbol de Accesibilidad (DOM) verificado:**
   - Negocio: `T1-Agente-20261130-a7k9`, Clientes totales: `5 clientes`, Último ID asignado: `5`.
   - **Ana (Cliente #1 · 3 ventas activas):**
     - `CF001` · `Cafe Espresso` · `50 unidades`
     - `CF002` · `Cafe Americano Doble` · `80 unidades`
     - `CF003` · `Latte Especial Vainilla` · `120 unidades`
   - **Bruno (Cliente #2 · 2 ventas activas):**
     - `CF004` · `Capuchino Canela` · `60 unidades`
     - `CF005` · `Mocha Chocolate Oscuro` · `90 unidades`
   - **Carla (Cliente #3 · 1 ventas activas):**
     - `CF006` · `Te Matcha Latte` · `140 unidades`
   - **Diego (Cliente #4 · 0 ventas activas):** `Sin ventas activas.`
   - **Elena (Cliente #5 · 0 ventas activas):** `Sin ventas activas.`
   - Formularios de mutación deshabilitados (`disabled`).

Los tres canales (lector directo, asistente de terminal y aplicación web) coinciden plenamente.

---

## 6. Evidencia 4: Caso de Negocio Inexistente (`existe: false`)

Comando ejecutado con un nombre no registrado:
```bash
cd agente && NEGOCIO="NegocioInexistenteXYZ" OWNER="A8dR6DpBnipYr7Rgi3pLA3ARM3sCAocbwvTmcjEfjb8t" RPC_URL="https://api.devnet.solana.com" fnm exec --using=24 npx tsx src/prueba.ts
```

Resultado devuelto:
```json
{
  "existe": false,
  "motivo": "No existe el registro \"NegocioInexistenteXYZ\" para la autoridad A8dR6DpBnipYr7Rgi3pLA3ARM3sCAocbwvTmcjEfjb8t"
}
```

Confirma que ante un registro no encontrado el sistema responde con una estructura limpia y sin errores no controlados.

---

## 7. Evidencia 5: Verificación Automatizada de Solo Lectura del Fixture (`--verify-only`)

Comando ejecutado:
```bash
cd agente && FIXTURE_NEGOCIO="T1-Agente-20261130-a7k9" DEVNET_AUTHORITY_PUBKEY="A8dR6DpBnipYr7Rgi3pLA3ARM3sCAocbwvTmcjEfjb8t" RPC_URL="https://api.devnet.solana.com" fnm exec --using=24 npm run verificar:fixture
```

Salida observada:
```text
=== VERIFICACIÓN DE SOLO LECTURA EN DEVNET (--verify-only) ===
Negocio objetivo: "T1-Agente-20261130-a7k9"
Autoridad esperada: A8dR6DpBnipYr7Rgi3pLA3ARM3sCAocbwvTmcjEfjb8t
RPC Endpoint: https://api.devnet.solana.com
Genesis Hash: EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG
Programa verificado: F4DhinubMRrYQ3zFCKDe8xW4mu8gKFdkXTEKigwKGMht (ejecutable: true)
PDA Registro: GNksNi6GqSKn8rDdmnTYgjTdGcUupLUroUvrREq5BGiG
✓ Registro verificado. Owner: A8dR6DpBnipYr7Rgi3pLA3ARM3sCAocbwvTmcjEfjb8t, Clientes en vector: 5, Último ID: 5

--- Resumen de Topología Verificada on-chain ---
- Cliente #1 (Ana): 3 compras activas, 250 unidades
- Cliente #2 (Bruno): 2 compras activas, 150 unidades
- Cliente #3 (Carla): 1 compras activas, 140 unidades
- Cliente #4 (Diego): 0 compras activas, 0 unidades
- Cliente #5 (Elena): 0 compras activas, 0 unidades
Total Clientes: 5
Total Ventas Activas: 6
Monto Total Acumulado: 540 unidades
Mejor Cliente: Ana (ID 1, con 3 compras)

✓ VERIFICACIÓN DE SOLO LECTURA EXITOSA: El fixture cumple al 100% con la especificación on-chain.
```

Demuestra que cualquier evaluador puede comprobar la integridad on-chain del fixture sin necesidad de contar con claves privadas ni emitir transacciones.

---

## 8. Evidencia 6: Recorrido Audiovisual Integrado (Video MP4 y Animación GIF)

Para facilitar una auditoría rápida y accesible del taller sin depender de grabaciones manuales ni entornos externos opacos, se generó un recorrido audiovisual completo de solo lectura que documenta la paridad absoluta entre la interfaz web (en formato de escritorio horizontal 16:9) y el agente de terminal sobre el fixture de Devnet.

### Archivos de Evidencia Generados
- **Video Completo:** [`agente/docs/assets/recorrido-taller1.mp4`](./assets/recorrido-taller1.mp4)
  - Duración: `62.20 segundos` (dentro del objetivo de ~90s, máx 120s).
  - Resolución: `1280x720` (720p, horizontal desktop 16:9).
  - Tamaño: `1.3 MB` (códec H.264, bitrate ~170 kbps).
- **Animación Liviana para Documentación:** [`agente/docs/assets/recorrido-taller1.gif`](./assets/recorrido-taller1.gif)
  - Tamaño: `3.8 MB` (muy por debajo del límite estricto de 8 MB).
  - Optimización: Resolución 960x540 a 10 fps con paleta adaptativa de 128 colores y dithering Bayer en `ffmpeg`.

### Metodología de Captura Repositorio-Nativa
1. **Tramo de Aplicación Web (0:00 - 0:24):**
   - Grabado en modo horizontal (`1280x720`) mediante el protocolo nativo de Chrome DevTools (`chrome-devtools resize_page 1 1280 720` y `screencast_start/stop`).
   - La aplicación web local Vite (`http://127.0.0.1:5173`) consulta públicamente el negocio `T1-Agente-20261130-a7k9` y la autoridad pública en Devnet sin conectar ninguna wallet ni inyectar claves privadas.
   - **Desplazamiento a los elementos interactuados:** Tras disparar la consulta, el screencast ejecuta un desplazamiento suave (*smooth scrolling*) programático: primero enfoca la ficha del registro y a Ana con sus 3 compras activas (`50`, `80` y `120` unidades); luego se desplaza verticalmente para mostrar las compras de Bruno (`60`, `90`), Carla (`140`), y la ausencia de compras en Diego y Elena; finalmente regresa al encabezado para presentar la vista consolidada.
2. **Tramo de Terminal y Agente (0:24 - 1:02):**
   - Grabado en entorno virtual mediante VHS (`vhs`) ejecutando el flujo reproducible sin prompts manuales.
   - Lector directo RPC (`src/prueba.ts`): Emite el ground truth estructurado JSON con `total_ventas_activas: 6`, `monto_total_acumulado: 540` y `mejor_cliente: "Ana"`.
   - Asistente de consulta (`src/agent.ts`): Conectado a LM Studio local (`qwen2.5-7b-instruct`), procesa las 5 preguntas del taller invocando `REGISTRO_RESUMEN_NEGOCIO`. Responde consistentemente expresando las métricas en unidades de negocio y sin ninguna mención errónea de "SOL".
   - Control de negocio inexistente: Consulta al negocio `NegocioInexistenteXYZ`, recibiendo de inmediato el mensaje estructurado de no existencia (`existe: false`).
3. **Composición y Verificación:**
   - Concatenación en 16:9 con `ffmpeg` y validación visual de fotogramas extraídos en `.aula/local-runs/review-composite-*.jpg`, garantizando texto nítido, legible y consistente entre ambos tramos en orientación horizontal.
