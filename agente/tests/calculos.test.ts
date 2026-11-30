import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Keypair } from "@solana/web3.js";
import {
  SolanaAgentKit,
  KeypairWallet,
  createLangchainTools,
} from "solana-agent-kit";
import {
  calcularResumenNegocio,
  esMontoValido,
  MAX_MONTO_U32,
  type DatosCliente,
} from "../src/plugins/registro-ventas/tools/calculos";
import RegistroVentasPlugin from "../src/plugins/registro-ventas";

describe("Cálculos Puros de Resumen de Negocio (Unit Tests Offline)", () => {
  it("calcula totales normales y mejor cliente único en el dominio u32", () => {
    const clientes: DatosCliente[] = [
      {
        id: 1,
        nombre: "Ana",
        compras: 2,
        direccion: "AddrAna111111111111111111111111111111111111",
        ventas: [
          { sku: "CAF01", descripcion: "Café grano", monto: 50 },
          { sku: "CAF02", descripcion: "Café molido", monto: 20 },
        ],
      },
      {
        id: 2,
        nombre: "Luis",
        compras: 1,
        direccion: "AddrLuis11111111111111111111111111111111111",
        ventas: [{ sku: "TE001", descripcion: "Té verde", monto: 30 }],
      },
    ];

    const resumen = calcularResumenNegocio(clientes);

    assert.equal(resumen.total_clientes, 2);
    assert.equal(resumen.total_ventas_activas, 3);
    assert.equal(resumen.monto_total, 100);
    assert.deepEqual(resumen.mejor_cliente, {
      id: 1,
      nombre: "Ana",
      compras: 2,
    });

    // Verificación de serialización JSON estándar sin adaptadores especiales
    const json = JSON.stringify(resumen);
    assert.ok(typeof json === "string");
    const parsed = JSON.parse(json);
    assert.equal(parsed.monto_total, 100);
  });

  it("maneja correctamente un estado sin ventas activas", () => {
    const clientes: DatosCliente[] = [
      {
        id: 1,
        nombre: "Cliente Vacio",
        compras: 0,
        direccion: "AddrVacio1111111111111111111111111111111111",
        ventas: [],
      },
    ];

    const resumen = calcularResumenNegocio(clientes);

    assert.equal(resumen.total_clientes, 1);
    assert.equal(resumen.total_ventas_activas, 0);
    assert.equal(resumen.monto_total, 0);
    assert.equal(resumen.mejor_cliente, null);
  });

  it("detecta y reporta empates en mejor_cliente sin elegir arbitrariamente a uno solo", () => {
    const clientes: DatosCliente[] = [
      {
        id: 1,
        nombre: "Ana",
        compras: 2,
        direccion: "AddrAna111111111111111111111111111111111111",
        ventas: [
          { sku: "A1", descripcion: "Item A1", monto: 10 },
          { sku: "A2", descripcion: "Item A2", monto: 15 },
        ],
      },
      {
        id: 2,
        nombre: "Carlos",
        compras: 2,
        direccion: "AddrCarlos111111111111111111111111111111111",
        ventas: [
          { sku: "C1", descripcion: "Item C1", monto: 20 },
          { sku: "C2", descripcion: "Item C2", monto: 25 },
        ],
      },
      {
        id: 3,
        nombre: "Beatriz",
        compras: 1,
        direccion: "AddrBeatriz11111111111111111111111111111111",
        ventas: [{ sku: "B1", descripcion: "Item B1", monto: 5 }],
      },
    ];

    const resumen = calcularResumenNegocio(clientes);

    assert.equal(resumen.total_clientes, 3);
    assert.equal(resumen.total_ventas_activas, 5);
    assert.equal(resumen.monto_total, 75);
    assert.ok(resumen.mejor_cliente);
    assert.equal(resumen.mejor_cliente.compras, 2);
    assert.equal(resumen.mejor_cliente.empate, true);
    assert.equal(resumen.mejor_cliente.empatados?.length, 2);
    const nombresEmpatados = resumen.mejor_cliente.empatados?.map((e) => e.nombre).sort();
    assert.deepEqual(nombresEmpatados, ["Ana", "Carlos"]);
  });

  it("no declara un cliente destacado cuando todas las compras son cero", () => {
    const clientes: DatosCliente[] = [
      {
        id: 1,
        nombre: "Cliente A",
        compras: 0,
        direccion: "AddrA11111111111111111111111111111111111111",
        ventas: [],
      },
      {
        id: 2,
        nombre: "Cliente B",
        compras: 0,
        direccion: "AddrB11111111111111111111111111111111111111",
        ventas: [],
      },
    ];

    const resumen = calcularResumenNegocio(clientes);

    assert.equal(resumen.total_clientes, 2);
    assert.equal(resumen.total_ventas_activas, 0);
    assert.equal(resumen.monto_total, 0);
    assert.equal(resumen.mejor_cliente, null);
  });

  it("maneja lista vacía de clientes", () => {
    const resumen = calcularResumenNegocio([]);

    assert.equal(resumen.total_clientes, 0);
    assert.equal(resumen.total_ventas_activas, 0);
    assert.equal(resumen.monto_total, 0);
    assert.equal(resumen.mejor_cliente, null);
  });

  it("valida que los montos pertenezcan al dominio de enteros seguros u32", () => {
    assert.equal(esMontoValido(0), true);
    assert.equal(esMontoValido(100), true);
    assert.equal(esMontoValido(MAX_MONTO_U32), true);

    // Fuera de rango o tipos inválidos
    assert.equal(esMontoValido(-1), false);
    assert.equal(esMontoValido(10.5), false);
    assert.equal(esMontoValido(MAX_MONTO_U32 + 1), false);
    assert.equal(esMontoValido(NaN), false);
    assert.equal(esMontoValido(Infinity), false);

    const clienteMontoNegativo: DatosCliente[] = [
      {
        id: 1,
        nombre: "Invalido",
        compras: 1,
        direccion: "AddrInvalido11111111111111111111111111111",
        ventas: [{ sku: "BAD01", descripcion: "Monto negativo", monto: -50 }],
      },
    ];

    assert.throws(
      () => calcularResumenNegocio(clienteMontoNegativo),
      /Monto inválido para venta con SKU "BAD01"/
    );
  });
});

describe("Aislamiento de Herramientas y Acciones en SolanaAgentKit (Offline)", () => {
  it("expone exactamente REGISTRO_RESUMEN_NEGOCIO como única acción y herramienta registrada", () => {
    const dummyRpcUrl = "https://api.devnet.solana.com";
    const wallet = new KeypairWallet(Keypair.generate(), dummyRpcUrl);
    const agent = new SolanaAgentKit(wallet, dummyRpcUrl, {}).use(RegistroVentasPlugin);

    // 1. Verificar acciones directas en la instancia del SDK
    assert.equal(agent.actions.length, 1, "Debe tener exactamente una acción registrada");
    assert.equal(agent.actions[0].name, "REGISTRO_RESUMEN_NEGOCIO");

    // 2. Verificar herramientas exportadas hacia LangChain
    const tools = createLangchainTools(agent, agent.actions);
    assert.equal(tools.length, 1, "Debe generar exactamente una herramienta para LangChain");
    assert.equal(tools[0].name, "REGISTRO_RESUMEN_NEGOCIO");

    // 3. Confirmar que no hay plugins de escritura ni capacidades adicionales registradas
    const toolNames = tools.map((t) => t.name);
    assert.deepEqual(toolNames, ["REGISTRO_RESUMEN_NEGOCIO"]);
  });
});

describe("Ciclo de Vida de Readline (Offline Regression Test)", () => {
  it("procesa streams cerrados o pipes sin lanzar ERR_USE_AFTER_CLOSE", async () => {
    const { Readable } = await import("node:stream");
    const readline = await import("node:readline");

    const lineas = ["pregunta 1\n", "exit\n"];
    const stream = Readable.from(lineas);
    const rl = readline.createInterface({ input: stream, output: process.stdout });

    let procesadas = 0;
    for await (const input of rl) {
      if (input.trim().toLowerCase() === "exit") break;
      procesadas++;
      // Simular delay asíncrono como agent.invoke
      await new Promise((resolve) => setTimeout(resolve, 5));
      if (!(rl as any).closed) {
        rl.prompt();
      }
    }
    if (!(rl as any).closed) {
      rl.close();
    }
    assert.equal(procesadas, 1);
  });
});

describe("Reconciliación y Clasificación de Fixture (Offline Unit Tests)", () => {
  it("clasifica correctamente estados NUEVO, COMPLETO, REANUDABLE y CONFLICTO", async () => {
    const { clasificarEstadoFixture } = await import("../scripts/reconciliacion");

    assert.equal(
      clasificarEstadoFixture({ registroExistsOnChain: false, hasLocalState: false, isCompletedInState: false }),
      "NUEVO",
    );

    assert.equal(
      clasificarEstadoFixture({ registroExistsOnChain: true, hasLocalState: true, isCompletedInState: true }),
      "COMPLETO",
    );

    assert.equal(
      clasificarEstadoFixture({ registroExistsOnChain: true, hasLocalState: true, isCompletedInState: false }),
      "REANUDABLE",
    );

    assert.equal(
      clasificarEstadoFixture({ registroExistsOnChain: true, hasLocalState: false, isCompletedInState: false }),
      "CONFLICTO",
    );
  });

  it("reconcilia operaciones seguras y rechaza cuentas existentes sin firma registrada previa", async () => {
    const { reconciliarOperacion } = await import("../scripts/reconciliacion");

    // 1. Nueva operación normal (ni cuenta ni firma) -> proceder
    const resSend = reconciliarOperacion(
      { accountExists: false, recordedSig: undefined, isConfirmedOrFinalized: false },
      "Crear Cliente #1",
    );
    assert.deepEqual(resSend, { action: "PROCEED_TO_SEND" });

    // 2. Operación ya existente con firma previa registrada -> reutilizar
    const resRecorded = reconciliarOperacion(
      { accountExists: true, recordedSig: "sig123abc", isConfirmedOrFinalized: true },
      "Crear Cliente #1",
    );
    assert.deepEqual(resRecorded, { action: "USE_RECORDED", sig: "sig123abc" });

    // 3. Operación donde la cuenta existe pero NO hay firma en estado local -> ERROR DE RECONCILIACIÓN (no placeholder)
    const resConflict = reconciliarOperacion(
      { accountExists: true, recordedSig: undefined, isConfirmedOrFinalized: false },
      "Crear Cliente #1",
    );
    assert.equal(resConflict.action, "RECONCILIATION_ERROR");
    if (resConflict.action === "RECONCILIATION_ERROR") {
      assert.match(resConflict.reason, /ya existe on-chain pero no existe una firma registrada/);
    }

    // 4. Operación donde hay firma registrada pero la cuenta no existe y la tx no está confirmada -> ERROR
    const resUnconfirmed = reconciliarOperacion(
      { accountExists: false, recordedSig: "sig_fallida", isConfirmedOrFinalized: false },
      "Crear Cliente #1",
    );
    assert.equal(resUnconfirmed.action, "RECONCILIATION_ERROR");
    if (resUnconfirmed.action === "RECONCILIATION_ERROR") {
      assert.match(resUnconfirmed.reason, /no figura como confirmada\/finalizada/);
    }
  });
});
