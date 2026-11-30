import { z } from "zod";
import { resumenNegocio } from "../tools/resumenNegocio";

type AgentAction = {
  name: string;
  description: string;
  similes: string[];
  examples: any[];
  schema: any;
  handler: (agent: any, input: any) => Promise<any>;
};

let contadorInvocaciones = 0;

export function reiniciarContadorInvocaciones(): void {
  contadorInvocaciones = 0;
}

export function obtenerContadorInvocaciones(): number {
  return contadorInvocaciones;
}

const ResumenNegocioAction: AgentAction = {
  name: "REGISTRO_RESUMEN_NEGOCIO",
  description:
    "Consulta el estado actual del negocio en Solana: clientes, ventas activas, " +
    "suma de sus montos y cliente con más ventas activas. " +
    "Úsala para responder preguntas sobre el negocio configurado. " +
    "Los montos representan unidades o importe comercial del ejercicio, no saldos de SOL ni lamports de wallet. " +
    "Sus totales no representan ventas históricas.",
  similes: [
    "resumen del negocio",
    "mis clientes",
    "ventas activas",
    "cliente con más ventas activas",
  ],
  examples: [
    [
      {
        input: {},
        output: { status: "success", result: { existe: true, total_clientes: 2 } },
        explanation: "Fragmento ilustrativo del resumen del negocio configurado.",
      },
    ],
  ],
  schema: z.object({}),
  handler: async (agent: any) => {
    contadorInvocaciones++;
    if (process.env.DEBUG_HERRAMIENTAS === "true") {
      console.log(
        `[DEBUG] Tool REGISTRO_RESUMEN_NEGOCIO ejecutada (#${contadorInvocaciones}) - RPC fresco Devnet`
      );
    }
    try {
      const resultado = await resumenNegocio(agent);
      return { status: "success", result: resultado };
    } catch (e) {
      return { status: "error", message: (e as Error).message };
    }
  },
};

export default ResumenNegocioAction;
