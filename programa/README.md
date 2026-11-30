# Programa Anchor · Registro de Ventas

Programa on-chain desarrollado con **Anchor 1.2.2** para el registro de ventas en **Solana Devnet**, desplegado en la dirección [`F4DhinubMRrYQ3zFCKDe8xW4mu8gKFdkXTEKigwKGMht`](https://explorer.solana.com/address/F4DhinubMRrYQ3zFCKDe8xW4mu8gKFdkXTEKigwKGMht?cluster=devnet).

Forma parte del proyecto final del **Solana Engineering Track: Advanced** de WayLearn.

---

## Estructura y cuentas

El programa gestiona tres tipos de cuentas organizadas jerárquicamente mediante PDAs deterministas:

1. **`Registro`:** Cuenta del negocio (`seeds = ["registro", nombre_negocio, owner]`). Almacena la autoridad (`owner`), nombre, lista de hasta 10 clientes y el contador monotónico `id_counter`.
2. **`Cliente`:** Cuenta de cliente (`seeds = ["cliente", registro, id_cliente]`). Almacena ID, nombre, contador de ventas activas (`compras`) y referencias a ventas activas (`historial`).
3. **`Venta`:** Cuenta de venta (`seeds = ["venta", cliente, sku]`). Almacena SKU, descripción y monto registrado.

Consulta [la arquitectura del sistema](../docs/architecture.md) para el diagrama detallado de derivación de PDAs e invariantes de estado.

---

## Instrucciones implementadas

| Instrucción | Parámetros | Comportamiento |
| :--- | :--- | :--- |
| `crear_registro` | `nombre_negocio: String` | Inicializa la cuenta `Registro` para la autoridad firmante. |
| `crear_cliente` | `nombre: String` | Asigna el siguiente `id_cliente` e inicializa la cuenta `Cliente`. |
| `registrar_venta` | `id_cliente: u16`, `sku: String`, `descripcion: String`, `monto: u32` | Valida `monto > 0` (`MontoInvalido / 6004`) e inicializa la cuenta `Venta`. |
| `cambiar_monto` | `id_cliente: u16`, `sku: String`, `nuevo_monto: u32` | Valida `nuevo_monto > 0` (`MontoInvalido / 6004`) y actualiza el importe. |
| `hacer_devolucion` | `id_cliente: u16`, `sku: String` | Cierra la cuenta `Venta` y devuelve los lamports de renta al `owner`. |
| `eliminar_cliente` | `id_cliente: u16` | Verifica que no existan ventas activas (`compras == 0`), cierra la cuenta `Cliente`, devuelve la renta y preserva `id_counter`. |

---

## Integración con el workspace Cargo y Anchor

El programa está integrado en el workspace persistente de Cargo en la raíz del repositorio:

* **Manifiestos:** `programa/Cargo.toml` pertenece a `[workspace] members = ["programa"]` en el `Cargo.toml` raíz, acompañado de `Anchor.toml` y `Cargo.lock`.
* **Verificación en el editor:** `cargo check --offline --locked` y herramientas como `rust-analyzer` funcionan directamente desde la raíz del repositorio.
* **Compilación SBF e IDL:** La compilación de bytecode SBF y la extracción del IDL (`anchor idl build`) requieren la estructura `programs/<nombre>/`. Para preservar el árbol de trabajo intacto, los scripts de prueba y despliegue preparan una copia temporal en `.aula/local-runs/` mediante `npm run verificar:local` o `node scripts/desplegar-devnet.mjs --solo-build`.
* **Cliente generado e interfaz:** El frontend interactúa mediante el cliente TypeScript generado con Codama a partir de `idl.json`. Consulta [IDL, Playground y cliente generado](../docs/IDL-Y-PLAYGROUND.md) y las [pruebas y evidencias](../docs/PRUEBAS-Y-EVIDENCIAS.md).
