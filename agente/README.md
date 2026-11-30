# Asistente de Consulta para el Registro de Ventas · Taller 1 (Solana Agent)

Este paquete implementa un **asistente de terminal en lenguaje natural (español)** para consultar el estado en tiempo real del registro de ventas en Solana Devnet (`Registro -> Cliente -> Venta`).

---

## 1. Propósito, Identidad Efímera y Alcance Estricto de Solo Lectura

- **Solo Lectura (Read-Only):** El asistente consulta cuentas públicas de Solana Devnet mediante llamadas RPC. No registra ventas, no realiza devoluciones, no transfiere tokens ni altera el estado del programa on-chain.
- **Identidad Efímera en Memoria (`Keypair.generate()`):**
  - Para inicializar el SDK (`SolanaAgentKit`), se utiliza una identidad efímera generada únicamente en memoria en tiempo de ejecución: `new KeypairWallet(Keypair.generate(), rpcUrl)`.
  - **No es la autoridad del negocio:** Se genera en memoria para este proceso, no está intencionalmente fondeada y no requiere saldo alguno debido a que el agente únicamente efectúa llamadas RPC públicas de lectura. No se persiste en disco ni cuenta con una clave privada de autoridad configurada.
  - La aplicación expone exclusivamente la herramienta de solo lectura `REGISTRO_RESUMEN_NEGOCIO`. Por lo tanto, este agente entregado no construye, no expone ni emite acciones de escritura on-chain.
  - El agente nunca solicita, maneja ni expone variables tipo `SOLANA_PRIVATE_KEY`.
- **Herramienta Única, Dominio Numérico y Unidades Comerciales:**
  - El asistente dispone exclusivamente de la herramienta determinista `REGISTRO_RESUMEN_NEGOCIO`. No registra plugins de escritura, Blinks, DeFi ni transferencias.
  - El dominio numérico se mantiene estrictamente en enteros seguros de JavaScript compatibles con el tipo `u32` de `Venta.monto` del contrato on-chain.
  - **Significado de "Unidades" vs SOL/lamports:** Los valores de `monto` y `monto_total` representan importes comerciales propios de la lógica de negocio de la aplicación ("unidades" o puntos de venta). **No representan saldos de criptomoneda SOL ni lamports**. En Solana, SOL y lamports se aplican únicamente a comisiones de red y rent-exemption, nunca a los precios o totales de ventas comerciales.

---

## 2. Estado de Verificación y Distinción Metodológica

Para una auditoría técnica rigurosa y transparente, este paquete distingue formalmente entre el estado de la implementación como código fuente y el estado de la evidencia en vivo del taller:

### A. Listo para Commit como Implementación Fuente (Ready to Commit as Source Implementation)
Las siguientes verificaciones técnicas han sido ejecutadas y validadas al 100% en el entorno local:
1. **Compilación Estricta de TypeScript (`npx tsc -p .`):** Cero errores de compilación bajo ESM y resolución exacta hacia el cliente Codama y helpers de PDAs.
2. **Pruebas Unitarias Deterministas Offline (`npm run test:unit`):**
   - Validación de agregaciones matemáticas en enteros seguros `u32` (totales normales, listas vacías, clientes sin compras).
   - Detección rigurosa de empates en `mejor_cliente` sin elección arbitraria de ganador.
   - Rechazo controlado de montos fuera de rango o inválidos.
3. **Aislamiento Estricto de Acciones del Plugin (Offline):** Comprobación en memoria de que `SolanaAgentKit` y `createLangchainTools` exponen única y exclusivamente `REGISTRO_RESUMEN_NEGOCIO`, sin plugins de escritura ni capacidades de terceros.
4. **Preflight de Inferencia y Tool-Calling en LM Studio (`npm run test:preflight`):** Verificación con el servidor local (`http://localhost:1234/v1`, modelo `qwen2.5-7b-instruct`), confirmando que una pregunta de negocio genera exactamente un `tool_call: REGISTRO_RESUMEN_NEGOCIO({})` y que un saludo general responde en lenguaje natural sin herramientas.
5. **Paridad de Contrato en Repositorio Padre (`npm run comprobar:idl`):** Paridad exacta entre `idl.json`, Program ID y cliente generado de Codama.

### B. Evidencia en Vivo del Taller y Demostración Audiovisual
Para consultar el registro completo de la corrida de verificación en vivo sobre el fixture público de Devnet (`T1-Agente-20261130-a7k9`), consulta [docs/EVIDENCIAS.md](./docs/EVIDENCIAS.md).

#### Recorrido Audiovisual Integrado (~62s · Modo Horizontal Widescreen)
Demostración de solo lectura de punta a punta en orientación horizontal de escritorio (16:9), con desplazamiento suave (*smooth scrolling*) a los elementos consultados en la web pública, el ground truth RPC directo, el diálogo del agente en terminal con LM Studio (unidades comerciales `u32`, sin alucinaciones de SOL) y el descarte de negocio inexistente:

![Demostración en vivo del Agente y Web](./docs/assets/recorrido-taller1.gif)

> [!NOTE]
> Puedes descargar o reproducir el [video completo en alta resolución MP4 (62.20s, 1.3 MB, 1280x720)](./docs/assets/recorrido-taller1.mp4).

Para reproducir o verificar la evidencia de taller con tu propio entorno, ejecuta los siguientes procedimientos:

1. **Verificación de Solo Lectura del Fixture (`--verify-only` - Seguro, Sin Claves Privadas):**
   ```bash
   FIXTURE_NEGOCIO="T1-Agente-20261130-a7k9" DEVNET_AUTHORITY_PUBKEY="A8dR6DpBnipYr7Rgi3pLA3ARM3sCAocbwvTmcjEfjb8t" RPC_URL="https://api.devnet.solana.com" fnm exec --using=24 npm run verificar:fixture
   ```
   Valida en Devnet el génesis, el programa ejecutable, la PDA del Registro, la propiedad de la autoridad y la topología completa (5 clientes, 6 ventas activas, 540 unidades acumuladas, Ana como mejor cliente). No requiere keypairs ni envía transacciones.

2. **Aprovisionamiento Opcional de Fixture Dedicado (Requiere Keypair Externo de Autoridad):**
   ```bash
   FIXTURE_NEGOCIO="T1-Agente-20261130-a7k9" DEVNET_AUTHORITY_KEYPAIR="~/.config/solana/registro-devnet-tester-keypair.json" RPC_URL="https://api.devnet.solana.com" fnm exec --using=24 npm run aprovisionar:fixture
   ```
   Crea de forma secuencial y segura (con reconciliación estricta y sin reintentos ciegos) 1 Registro, 5 Clientes y 6 Ventas. La clave privada permanece estrictamente fuera del repositorio (`assertExternalPath`).

3. **Lector Directo en Devnet (`src/prueba.ts`):** Ejecución de la consulta directa sin IA contra un registro activo desplegado en Devnet para obtener el JSON de referencia (ground truth).
4. **Asistente Interactivo en Terminal (`src/agent.ts` / `npm start`):** Diálogo interactivo en terminal verificando que las respuestas en lenguaje natural correspondan exactamente a los datos devueltos por la herramienta.
5. **Comparación contra la Aplicación Web:** Contrastación de los valores de clientes, ventas activas y montos entre la terminal y la interfaz web sobre el mismo negocio de Devnet.
6. **Escenario de Registro Inexistente (`existe: false`):** Comprobación de que ante un nombre no registrado se reporte el motivo descriptivo sin alucinaciones ni errores no controlados.

En el repositorio no se incluyen claves privadas, datos fijos de producción ni archivos `.env`. Por ello, estos cuatro pasos en vivo permanecen como un procedimiento operativo documentado que debe completarse con los identificadores y direcciones públicas de Devnet (`NEGOCIO` y `OWNER`) suministrados por el usuario o evaluador, los cuales son datos públicos y no claves privadas ni credenciales de autenticación.

---

## 3. Requisitos de Entorno

- **Node.js:** Versión `>=22.12.0 <25` (preferentemente Node 24 mediante `fnm exec --using=24`).
- **Servidor LLM:** LM Studio con soporte de tool calling (modelo de referencia: `qwen2.5-7b-instruct`).
- **Red de Solana:** Solana Devnet accesible vía RPC.

---

## 4. Instalación y Configuración

### 4.1. Instalación de Dependencias
Desde el directorio `agente/`:

```bash
cd agente
fnm exec --using=24 npm install
```

Esto genera y mantiene el archivo reproducible `agente/package-lock.json`.

### 4.2. Configuración de Variables de Entorno (`.env`)
Copia la plantilla de ejemplo:

```bash
cp .env.example .env
```

Edita `.env` con los valores de tu negocio y tu servidor de inferencia:

```env
# Conexión RPC a Solana Devnet
RPC_URL=https://api.devnet.solana.com

# Parámetros del negocio a consultar (valores públicos, sin claves privadas)
NEGOCIO=Cafe WayLearn Taller
OWNER=REEMPLAZA_CON_LA_DIRECCION_PUBLICA_DE_LA_AUTORIDAD

# Configuración del LLM (LM Studio Link local por defecto)
LLM_BASE_URL=http://localhost:1234/v1
LLM_MODEL=qwen2.5-7b-instruct
LLM_API_KEY=lm-studio

# Diagnóstico opcional para observar llamadas frescas a herramientas (true/false)
DEBUG_HERRAMIENTAS=false
```

### 4.3. Significado de las Variables de Entorno

| Variable | Descripción y Verificación |
| :--- | :--- |
| `RPC_URL` | Endpoint HTTP de Solana Devnet accesible desde el proceso Node.js. |
| `NEGOCIO` | Nombre exacto utilizado al inicializar el Registro en el programa (distingue mayúsculas y espacios). |
| `OWNER` | **Dirección pública (Base58)** de la autoridad que creó el registro. **No es una clave privada ni un Program ID**; es la clave pública utilizada como semilla en la derivación de la PDA `[b"registro", nombre_negocio, owner]`. |
| `LLM_BASE_URL` | Dirección del servidor OpenAI-compatible (por ejemplo, `http://localhost:1234/v1` en LM Studio). |
| `LLM_MODEL` | Identificador del modelo cargado en el servidor (ej. `qwen2.5-7b-instruct`). |
| `LLM_API_KEY` | Clave de API requerida por el cliente (`lm-studio` para LM Studio local). |
| `DEBUG_HERRAMIENTAS` | *(Opcional)* Si se establece en `true`, emite una traza secuencial correlativa cada vez que la action `REGISTRO_RESUMEN_NEGOCIO` es invocada por el modelo. |

---

## 5. Conexión con LM Studio / LM Studio Link

1. Abre LM Studio y carga el modelo **Qwen2.5 7B Instruct**.
2. En la pestaña **Developer** (o vía CLI con `lms server start`), activa el servidor local en el puerto `1234`.
3. Si el modelo corre en otra máquina de la red local mediante **LM Studio Link** (ej. Mac M1 sirviendo a Mac M3), asegúrate de que el puerto `1234` esté enlazado hacia `http://localhost:1234/v1`.
4. Verifica el estado del servidor ejecutando:
   ```bash
   curl -s http://localhost:1234/v1/models
   ```

---

## 6. Comandos de Verificación y Uso

Todos los comandos deben ejecutarse desde la carpeta `agente/`:

### A. Chequeo de Tipos TypeScript (Verificación Completada)
```bash
fnm exec --using=24 npx tsc -p .
```
Valida que no existan discrepancias de tipos en el agente ni en los imports hacia el cliente Codama y las PDAs.

### B. Pruebas Unitarias Offline (Verificación Completada)
```bash
fnm exec --using=24 npm run test:unit
```
Ejecuta la suite determinista en `tests/calculos.test.ts`:
- Valida totales normales, manejo de empates, ausencia de ventas activas y dominio de enteros seguros `u32`.
- Valida el aislamiento offline de `SolanaAgentKit`, confirmando que solo expone `REGISTRO_RESUMEN_NEGOCIO`.

### C. Preflight de Conectividad y Tool-Calling con LM Studio (Verificación Completada)
```bash
fnm exec --using=24 npm run test:preflight
```
Envía una pregunta sintética de negocio para confirmar que el modelo responde exactamente con la tool call `REGISTRO_RESUMEN_NEGOCIO({})`, y un saludo general para verificar que no dispara herramientas innecesarias.

### D. Prueba Directa de Lectura en Devnet (Ground Truth sin IA - Requiere `.env`)
```bash
fnm exec --using=24 npx tsx src/prueba.ts
```
Realiza la consulta directa a Devnet usando `@solana/kit` y Codama, imprimiendo el JSON estructurado devuelto por la herramienta sin involucrar al LLM:
```json
{
  "existe": true,
  "negocio": "Cafe WayLearn Taller",
  "direccion": "3sK...xyz",
  "total_clientes": 2,
  "total_ventas_activas": 3,
  "monto_total": 100,
  "mejor_cliente": {
    "id": 1,
    "nombre": "Ana",
    "compras": 2
  },
  "clientes": [ ... ]
}
```
> [!IMPORTANT]
> **La salida de `src/prueba.ts` es la referencia de verdad (ground truth):** Cualquier respuesta ofrecida posteriormente por el asistente conversacional debe contrastarse directamente con los valores de este JSON y con la aplicación web.

### E. Comprobación de Caso sin Registro (`existe: false` - Requiere `.env`)
Para comprobar el comportamiento ante un registro inexistente:
1. Cambia temporalmente `NEGOCIO=NegocioInexistentePrueba` en tu `.env`.
2. Ejecuta `fnm exec --using=24 npx tsx src/prueba.ts`.
3. Comprueba que la salida sea:
   ```json
   {
     "existe": false,
     "motivo": "No existe el registro \"NegocioInexistentePrueba\" para la autoridad ..."
   }
   ```
4. Al iniciar el agente en modo interactivo con este valor, el asistente comunicará claramente que el registro no existe, sin inventar clientes ni montos.
5. Restaura el valor original de `NEGOCIO` en tu `.env`.

### F. Modo Interactivo en Terminal (Requiere `.env`)
```bash
fnm exec --using=24 npm start
```
Inicia el bucle de conversación interactiva:
```
Agente de "Cafe WayLearn Taller" listo. Escribe 'exit' para salir.
>>>> Tú: ¿Cuántos clientes tiene mi negocio y cuánto suman sus ventas activas?

Agente: Tu negocio "Cafe WayLearn Taller" tiene actualmente 2 clientes registrados y un total de 3 ventas activas, que suman un monto de 100 unidades.

>>>> Tú: ¿Quién es el mejor cliente?

Agente: El cliente con mayor cantidad de ventas activas es Ana (ID: 1), con 2 compras registradas.

>>>> Tú: exit
```

#### Comportamiento de `MemorySaver` y Frescura de Datos
Bajo la arquitectura de LangGraph con `MemorySaver`:
- La **primera pregunta de negocio factual** en una conversación (`thread_id: sesion-1`) invoca la herramienta `REGISTRO_RESUMEN_NEGOCIO` y obtiene una instantánea (snapshot) de Devnet.
- Las **preguntas de seguimiento** dentro de la misma sesión pueden ser respondidas directamente aprovechando el contexto estructurado en la memoria de la conversación, sin necesidad de consultar nuevamente la red.
- La bandera `DEBUG_HERRAMIENTAS=true` reporta las invocaciones reales de la acción ejecutadas por el modelo, pero **no constituye una garantía de que cada turno individual consulte Devnet**.
- Para contrastar el asistente contra un estado de la aplicación posterior a una mutación (por ejemplo, tras registrar una venta o devolución en la app web), debe **iniciarse un nuevo proceso o sesión del agente** y realizar nuevamente una pregunta de negocio factual para capturar una instantánea fresca.

Para observar las llamadas en tiempo real con diagnóstico de ejecución:
```bash
DEBUG_HERRAMIENTAS=true fnm exec --using=24 npm start
```
Cuando el modelo decide invocar la herramienta, mostrará un registro como:
`[DEBUG] Tool REGISTRO_RESUMEN_NEGOCIO ejecutada (#1) - RPC fresco Devnet`

---

## 7. Comparación con la Aplicación Web

Para auditar y validar la entrega:
1. Abre la aplicación web del proyecto (`npm run dev` en la raíz).
2. Consulta el panel del negocio configurado con `NEGOCIO` y `OWNER`.
3. Compara:
   - Número de clientes visibles en la app vs `total_clientes`.
   - Cantidad de ventas activas vs `total_ventas_activas`.
   - Suma de montos de ventas activas vs `monto_total`.
   - Cliente líder vs `mejor_cliente`.
4. Si se realiza una mutación (como registrar una venta o realizar una devolución) desde la app web, para reflejar dicho cambio en el agente se debe iniciar una sesión fresca de terminal y formular una nueva pregunta factual, de modo que el agente ejecute una nueva lectura RPC fresca en Devnet en lugar de reutilizar la instantánea en memoria de la sesión previa.
