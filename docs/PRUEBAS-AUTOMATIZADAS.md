# Verificación automatizada: Registro de ventas

Esta guía recoge la especificación de verificación automatizada del proyecto final: comprobación de contrato IDL, pruebas unitarias, build de producción, verificación local en validador efímero, flujo headless en Solana Devnet, observación coordinada en navegador, validación de montos positivos y pruebas offline sin extensión de wallet.

La evidencia canónica y las firmas públicas de las transacciones confirmadas en Devnet se encuentran en [PRUEBAS-Y-EVIDENCIAS.md](./PRUEBAS-Y-EVIDENCIAS.md).

---

## 1. Comprobaciones estándar del proyecto

Con Node `>=22.12.0 <25` (preferentemente Node 24):

```bash
fnm exec --using=24 npm run comprobar:idl
REQUIRE_ZERO_AMOUNT_IDL=1 fnm exec --using=24 npm run verificar
git diff --check
```

* `npm run comprobar:idl`: Valida la coherencia de 5 puntos entre `idl.json`, `src/config/programa.json`, el cliente generado en `clients/js/src/generated/`, `Anchor.toml` y `programa/src/lib.rs`.
* `npm run verificar`: Ejecuta la verificación de tipos (`tsc -b`), la suite completa de pruebas unitarias (`tests/*.test.ts`) y el empaquetado de producción con Vite (`vite build`).
* `npm run verificar:local`: Orquesta la compilación aislada del programa SBF, inicia un validador efímero en `.aula/local-runs/` y ejecuta las pruebas de integración local (`tests/verificacion-local.ts`).
* `npm run verificar:preservacion`: Compila el programa offline con identificadores alternativos y verifica que 29 archivos del workspace se mantengan criptográficamente inalterados.
* `git diff --check`: Verifica que no existan anomalías de espaciado o formato.

Para la compilación SBF y extracción de IDL sin desplegar (`--solo-build`), consulta el [runbook de despliegue y verificación en Devnet](./runbooks/despliegue-y-verificacion-devnet.md).

---

## 2. Flujo headless en Devnet con Node (`tests/verificacion-devnet.ts`)

La ejecución requiere acceso RPC a Devnet y un keypair de práctica externo al repositorio. Por defecto busca `https://api.devnet.solana.com` y `~/.config/solana/registro-devnet-tester-keypair.json`; las variables `DEVNET_RPC_URL` y `DEVNET_AUTHORITY_KEYPAIR` permiten definir rutas personalizadas (protegidas por `assertExternalPath`).

```bash
DEVNET_EXPECTED_AUTHORITY=A8dR6DpBnipYr7Rgi3pLA3ARM3sCAocbwvTmcjEfjb8t \
  fnm exec --using=24 npm run verificar:devnet
```

El script ejecuta las siguientes etapas deterministas:
1. Valida el génesis del cluster (`EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG`), que el Program ID sea ejecutable y que el keypair tenga saldo suficiente (`>= 0.03 SOL`).
2. Crea el registro del negocio, añade a Ana (#1) y Luis (#2), y registra una venta válida para Ana (`CAF01`, monto 50).
3. Intenta dar de baja a Ana mientras la venta está activa, capturando el rechazo en simulación preflight (`ClienteConVentas / 0x1773 / 6003`); la suite observa un `SendTransactionError` del RPC, snapshots de cuentas relevantes sin cambios y saldo del fee payer inalterado, verificando que ninguna transacción aterrizó en la corrida observada.
4. Devuelve la venta (`hacer_devolucion`), eliminando la cuenta `Venta` y reembolsando su renta a la autoridad.
5. Ejecuta la baja de Ana (`eliminar_cliente`), cerrando la cuenta `Cliente`, verificando el reembolso neto de renta, la conservación de Luis y que `id_counter` conserve su valor monótono `2`.

---

## 3. Observación coordinada en navegador con Chrome DevTools MCP

Para observar la interfaz pública sin extensión de wallet durante la ejecución de Devnet:

1. Inicia el servidor de desarrollo en una terminal:
   ```bash
   fnm exec --using=24 npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
   ```
2. En otra terminal, ejecuta el script con el indicador `--pausar`:
   ```bash
   DEVNET_EXPECTED_AUTHORITY=A8dR6DpBnipYr7Rgi3pLA3ARM3sCAocbwvTmcjEfjb8t \
     fnm exec --using=24 node --import tsx tests/verificacion-devnet.ts --pausar
   ```
3. A través de Chrome DevTools MCP (o en una pestaña de navegador normal):
   - **En la primera pausa:** Navega a `http://127.0.0.1:5173/`, introduce el nombre del negocio y la autoridad pública, y pulsa **Consultar registro**. Verifica que aparezcan Ana con su venta y Luis.
   - **En la segunda pausa (post-rechazo preflight):** Pulsa **Consultar registro** y verifica que ambas cuentas y la venta permanezcan visibles e inalteradas.
   - **Tras finalizar el script:** Pulsa **Consultar registro** y comprueba que Ana ha desaparecido de la lista, Luis permanece y el último ID es 2.

---

## 4. Pruebas automatizadas de navegador sin extensión (`npm run verificar:browser`)

La suite headless `tests/verificacion-browser.ts` utiliza el CLI de `chrome-devtools-mcp@1.13.0` ejecutado en un directorio de runtime efímero y aislado (`.aula/r/<id>`). No requiere extensiones de navegador ni claves privadas:

```bash
fnm exec --using=24 npm run verificar:browser
```

### Suite 1: Wallet Standard simulada y validación de límites HTML5
* **Detección Wallet Standard:** Inyecta un proveedor simulado antes de la carga de la app mediante los eventos estándar `wallet-standard:app-ready` y `wallet-standard:register-wallet`. La aplicación lo detecta en su selector como **Offline Test Wallet** y muestra la dirección pública `61mKpgKT...FnUTW`.
* **Cancelación de firma:** El método `solana:signTransaction` siempre rechaza con `User rejected the request`. Al pulsar **Crear registro**, la UI captura el rechazo y muestra la alerta reactiva: «La firma fue cancelada en la wallet. Puedes volver a intentarlo.»
* **Validación de límites HTML5 (monto cero e ID cero):**
  - En **Eliminar cliente**, un ID `0` es bloqueado por la validación nativa (`min="1"`).
  - En **Registrar venta** y **Corregir importe**, un importe `0` es bloqueado por la validación nativa HTML5 (`rangeUnderflow === true`), impidiendo que se invoque la wallet (`__offlineSignCalls` permanece sin cambios).
  - Controles positivos con importe `1` alcanzan la wallet simulada y activan la alerta de cancelación.

### Suite 2: Lectura pública reactiva en Devnet
* Navega a `http://127.0.0.1:5173/`, introduce el negocio `DevnetD5-og2vqf` con la autoridad `A8dR6DpBnipYr7Rgi3pLA3ARM3sCAocbwvTmcjEfjb8t` y pulsa **Consultar registro**. Verifica que la información on-chain se obtenga por RPC público y se renderice reactivamente en la interfaz sin requerir wallet conectada.

---

## 5. Recorrido opt-in automatizado en Devnet (`npm run verificar:browser:devnet`)

Para ejecutar el ciclo completo de transacciones en Devnet directamente a través de los formularios del frontend, el proyecto proporciona `tests/verificacion-browser-devnet.ts`:

* **Aislamiento de claves:** Utiliza un firmante loopback local en Node (`tests/helpers/firmante-temporal.ts`) que mantiene el keypair externo de práctica fuera del navegador. La página solo recibe firmas válidas tras comprobar el mensaje serializado, el blockhash y las restricciones de etapa.
* **Comando con grabación de pantalla opcional:**
  ```bash
  DEVNET_EXPECTED_AUTHORITY=TU_PUBKEY_DEVNET DEVNET_AUTHORITY_KEYPAIR=~/.config/solana/tu-devnet-tester-keypair.json \
    fnm exec --using=24 npm run verificar:browser:devnet -- --grabar .aula/local-runs/walkthrough.mp4 --explorer
  ```
* El script ejecuta de forma secuencial: `crear_registro` $\to$ `crear_cliente` $\to$ `registrar_venta` (50) $\to$ `cambiar_monto` (55), validando el bloqueo previo de monto cero en la UI y confirmando la actualización reactiva en vivo en el DOM sin recargas manuales.
