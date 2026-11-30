# Guía de pruebas manuales y recorrido del revisor

Esta guía detalla los procedimientos de inspección manual de la aplicación y delimita qué comprobaciones pueden realizarse directamente en el navegador sin extensiones y cuáles corresponden a la interacción con wallet.

---

## 1. Compatibilidad de la aplicación vs. enfoque de verificación

* **Compatibilidad de la aplicación:** La aplicación web integra `@solana/wallet-adapter-react` y el estándar [Wallet Standard](https://github.com/wallet-standard/wallet-standard), por lo que es plenamente compatible con extensiones de navegador habituales (como Phantom o Solflare) para su uso normal como dApp.
* **Enfoque de verificación de la entrega:** Para facilitar una evaluación automatizada, determinista y reproducible sin depender de extensiones de navegador ni interacción manual con ventanas emergentes, la suite de pruebas del repositorio se diseñó para ejecutarse sin extensiones (`npm run verificar:browser` y `npm run verificar:browser:devnet`), documentada en [PRUEBAS-AUTOMATIZADAS.md](./PRUEBAS-AUTOMATIZADAS.md). Las extensiones comerciales de consumidor permanecen fuera del alcance de la suite automatizada y de la evidencia registrada para esta entrega.
* **Límite operativo para el revisor:** Un evaluador que abra la aplicación en un navegador estándar sin una extensión de wallet instalada puede realizar directamente las comprobaciones de lectura pública y validación nativa de formularios, pero **no podrá conectar una wallet manualmente ni emitir firmas desde la interfaz sin una extensión instalada**. Las operaciones que requieren wallet pueden realizarse de forma opcional en el uso habitual de la aplicación conectando una extensión Wallet Standard con fondos en Devnet, o verificarse de manera determinista mediante los procedimientos automatizados documentados.

---

## 2. Comprobaciones manuales en navegador (sin wallet ni extensiones)

Inicia el servidor local con `fnm exec --using=24 npm run dev` y abre `http://localhost:5173`:

| # | Caso | Acción en la interfaz | Resultado observable en navegador |
| :-: | :--- | :--- | :--- |
| **1** | **Lectura pública en Devnet** | Escribe `DevnetD5-rdsbq2` y la autoridad `A8dR6DpBnipYr7Rgi3pLA3ARM3sCAocbwvTmcjEfjb8t`. Pulsa **Consultar registro**. | Lectura pública vía RPC sin requerir wallet conectada. Muestra la información on-chain del negocio. |
| **2** | **Dirección pública mal formada** | Introduce una dirección inválida (ej. `invalid-address`) y pulsa **Consultar registro**. | Error de formato Base58 controlado; la aplicación permanece disponible. |
| **3** | **Negocio no registrado** | Introduce un nombre aleatorio que no exista en Devnet y pulsa **Consultar registro**. | Mensaje informativo indicando que el registro no existe para esa autoridad. |
| **4** | **Bloqueo sin wallet conectada** | Navega a **Crear cliente**, **Registrar venta** o **Eliminar cliente** sin conectar wallet. | Los controles de escritura permanecen deshabilitados con aviso contextual indicando que se requiere wallet. |
| **5** | **Validación HTML5: ID cliente = 0** | En **Eliminar cliente**, escribe `0` en el campo ID. | El navegador bloquea el envío nativamente mediante la restricción `min="1"`. |
| **6** | **Aporte: Registrar venta con monto = 0** | En **Registrar venta**, escribe `0` en el campo **Importe**. | Bloqueo nativo del formulario HTML5 (`min="1"`, `rangeUnderflow`); no se inicia ninguna solicitud. |
| **7** | **Aporte: Corregir importe con monto = 0** | En **Corregir importe**, escribe `0` en el campo **Nuevo importe**. | Bloqueo nativo del formulario HTML5 (`min="1"`, `rangeUnderflow`); no se inicia ninguna solicitud. |
| **8** | **Límites de texto UTF-8** | Escribe más de 5 caracteres en SKU o más de 30 en nombre de negocio. | Los campos restringen la entrada según los atributos `maxLength` configurados. |

---

## 3. Comprobaciones con wallet (uso normal opcional con extensión o verificación automatizada)

Los siguientes casos involucran firma, rechazo o estados vinculados a la identidad activa de la wallet. No pueden ejecutarse manualmente en un navegador sin extensión; deben verificarse a través del procedimiento automatizado documentado o mediante una extensión Wallet Standard conectada:

| # | Caso | Mecanismo de verificación | Resultado esperado |
| :-: | :--- | :--- | :--- |
| **9** | **Cancelación de firma en wallet** | `npm run verificar:browser` (Suite 1: simulated wallet). | Alerta reactiva en UI: «La firma fue cancelada en la wallet. Puedes volver a intentarlo.» |
| **10** | **Lectura de otra autoridad con wallet conectada** | `npm run verificar:browser` (Suite 1) o wallet de prueba. | La UI permite la lectura pública pero deshabilita los formularios de escritura para proteger la autoridad ajena. |
| **11** | **Rechazo preflight: Cliente con ventas** | `npm run verificar:devnet` o `npm run verificar:local`. | Rechazo del programa Anchor con `ClienteConVentas (6003 / 0x1773)`; cuentas y saldo inalterados. |
| **12** | **Rechazo preflight: Monto cero en programa** | `npm run verificar:devnet` o `npm run verificar:local`. | Rechazo del programa Anchor con `MontoInvalido (6004 / 0x1774)`; cuenta no creada / monto no modificado. |
| **13** | **Baja de cliente sin ventas activas** | `npm run verificar:devnet` o `npm run verificar:browser:devnet`. | Cuenta `Cliente` cerrada, renta reembolsada al owner, cliente retirado de `registro.clientes`, `id_counter` preservado. |
| **14** | **Devolución de venta** | `npm run verificar:devnet` o `npm run verificar:browser:devnet`. | Cuenta `Venta` cerrada, eliminada de `cliente.historial`, `cliente.compras` decrementado y renta reembolsada. |
| **15** | **Re-registro de SKU devuelto** | `npm run verificar:devnet` o `npm run verificar:browser:devnet`. | Registro exitoso del SKU previamente cerrado; cuenta nueva inicializada en la misma PDA. |

---

## 4. Evidencias públicas de transacciones en Devnet

Para revisar las transacciones confirmadas en cadena correspondientes a los casos de escritura sin ejecutar transacciones ni consumir SOL de prueba, consulta directamente los enlaces públicos de Solana Explorer en [PRUEBAS-Y-EVIDENCIAS.md](./PRUEBAS-Y-EVIDENCIAS.md).
