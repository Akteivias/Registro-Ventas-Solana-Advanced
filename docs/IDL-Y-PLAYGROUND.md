# IDL, Playground y cliente generado

## Qué archivo necesitamos

El IDL describe las instrucciones, sus argumentos y las estructuras de cuentas de un programa Anchor. Codama lo utiliza para generar el cliente TypeScript. El Program ID identifica el programa; no sustituye la descripción de sus datos.

Exporta el IDL del mismo código que se compiló y desplegó en Devnet. El proyecto admite el formato legacy de Anchor y el formato moderno con `address`, discriminadores de 8 bytes y definiciones en `types` (especificación `0.1.0`), siempre que describan el modelo del bootcamp.

El IDL incluido originalmente en la plantilla de referencia utilizaba la dirección `38oTMyvUTmqkBQeMiuok5F2mPjp9dVadWdBeQTDNmTUY`. Sirve para generar y estudiar el cliente. No se presupone que sea tu despliegue ni que esté disponible: el proyecto bloquea sus operaciones del registro. *(En esta entrega, `idl.json` y `src/config/programa.json` ya están importados para `F4DhinubMRrYQ3zFCKDe8xW4mu8gKFdkXTEKigwKGMht` e incluyen `eliminar_cliente` y `Errores::MontoInvalido` (`6004` / `0x1774`).)*

---

## Contrato que espera la app

| Instrucción Rust | Argumentos, en orden | Comportamiento |
| :--- | :--- | :--- |
| `crear_registro` | `nombre_negocio: String` | Inicializa el registro de ventas del negocio. |
| `crear_cliente` | `nombre: String` | Asigna el siguiente ID consecutivo e inicializa la cuenta del cliente. |
| `registrar_venta` | `id_cliente: u16`, `sku: String`, `descripcion: String`, `monto: u32` | Valida `monto > 0` (`MontoInvalido`) y crea la cuenta de venta. |
| `cambiar_monto` | `id_cliente: u16`, `sku: String`, `nuevo_monto: u32` | Valida `nuevo_monto > 0` (`MontoInvalido`) y actualiza el importe. |
| `hacer_devolucion` | `id_cliente: u16`, `sku: String` | Cierra la cuenta de venta y reembolsa su renta al owner. |
| `eliminar_cliente` | `id_cliente: u16` | Cierra la cuenta del cliente (si no tiene ventas activas), reembolsa su renta y preserva `id_counter`. |

Las cuentas son Registro (autoridad, nombre, direcciones de clientes y contador), Cliente (ID, nombre, compras activas y direcciones de ventas) y Venta (SKU, descripción y monto). El comando de importación comprueba nombres, orden y tipos de argumentos y campos. La compatibilidad con el despliegue real se verifica después con transacciones: esta validación no reemplaza esa prueba.

Rust puede exportar `_id_cliente` como nombre de argumento. El generador utiliza una copia temporal que elimina el guion bajo inicial para que el cliente mantenga `idCliente`. No modifica el orden, el tipo ni los bytes que se serializan. El `idl.json` original se conserva como fuente de referencia.

---

## Importación del IDL

Si compilas en Solana Playground o generas el IDL mediante `--solo-build`, puedes importarlo con:

```bash
npm run configurar:idl -- ./tmp-idl/registro.json
```

Si el archivo no contiene dirección:

```bash
npm run configurar:idl -- ./tmp-idl/registro.json --program-id TU_PROGRAM_ID
```

La importación expresa que utilizaremos ese despliegue. Esta selección se conserva al regenerar el cliente mientras no cambie el IDL. Antes de publicar, comprueba las operaciones con ese despliegue real.

Se respalda el IDL anterior en `.aula/respaldos/`. Si la generación falla después de importar, el comando lo comunica: corrige el problema o restaura el IDL del respaldo y ejecuta `npm run cliente` antes de continuar.

Después de cambiar el IDL, reinicia el servidor de desarrollo. Si modificas el archivo manualmente, ejecuta `npm run cliente`: las comprobaciones previas a `dev` y `build` detectan un cliente desactualizado respecto al IDL.

---

## Qué se genera y qué se edita

- **Se edita:** código propio en `src/solana/`, componentes y configuración de interfaz.
- **Se importa:** `idl.json` del despliegue.
- **Se genera:** `clients/js/src/generated/` y `src/config/programa.json`.

El script ajusta también el `package.json` del cliente para consumirlo como TypeScript y módulos ESM en este proyecto. Mantén versionados el IDL, la configuración y el cliente generado juntos.

---

## Workspace persistente vs. Solana Playground

El repositorio cuenta con dos flujos de trabajo compatibles:
1. **Solana Playground:** Los desarrolladores que no deseen instalar la toolchain de Rust/Solana localmente pueden compilar y desplegar en Devnet desde el navegador en Playground, exportar el `idl.json` resultante e importarlo con `npm run configurar:idl`.
2. **Workspace persistente local:** El repositorio incluye manifiestos en la raíz (`Cargo.toml`, `Anchor.toml`, `Cargo.lock`) que permiten a `rust-analyzer` y `cargo check --offline --locked` verificar el código en el editor local. La compilación SBF y extracción de IDL offline se realiza de forma aislada sin alterar el árbol de trabajo mediante `node scripts/desplegar-devnet.mjs --solo-build`.

Compartir un Program ID entre participantes no comparte la autoridad de sus registros: la clave pública de la autoridad forma parte de la derivación de la PDA.

---

## Problemas frecuentes

| Síntoma | Qué revisar |
| :--- | :--- |
| Sigue el aviso de referencia | Debes importar el IDL del programa que usaremos, no cambiar solo la apariencia del aviso. |
| El programa no está desplegado | Program ID y RPC de Devnet; compilar no equivale a desplegar. |
| No aparece el negocio | Nombre exacto y autoridad; cambiar mayúsculas o espacios cambia la derivación. |
| Fallan las semillas | ID del cliente como `u16` little-endian, negocio, autoridad y SKU. |
| No permite otro SKU de más de 5 bytes | Límite previsto por el espacio del ejemplo; longitud en bytes UTF-8. |
| No aparece la wallet | Conectar mediante Wallet Standard o verificar que la pestaña del navegador tenga acceso al proveedor. |
| RPC responde 429 | Esperar o utilizar un endpoint de Devnet propio configurado en `.env.local`. |

Referencias: [IDL en Solana](https://solana.com/docs/programs/idls) y [Codama](https://github.com/codama-idl/codama).
