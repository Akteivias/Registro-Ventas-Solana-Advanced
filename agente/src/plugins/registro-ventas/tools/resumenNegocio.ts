import { address, createSolanaRpc } from "@solana/kit";
import { SolanaAgentKit } from "solana-agent-kit";
import {
  fetchMaybeRegistro,
  fetchAllCliente,
  fetchAllVenta,
} from "../../../../../clients/js/src/generated";
import { pdaRegistro } from "../../../../../src/solana/pdas";
import { calcularResumenNegocio, type DatosCliente } from "./calculos";

export async function resumenNegocio(agent: SolanaAgentKit) {
  const negocio = process.env.NEGOCIO;
  const owner = process.env.OWNER;

  if (!negocio || !owner) {
    return {
      existe: false,
      motivo: "Variables de entorno NEGOCIO u OWNER no configuradas.",
    };
  }

  const rpc = createSolanaRpc(agent.connection.rpcEndpoint);
  const direccion = pdaRegistro(negocio, address(owner));
  const registro = await fetchMaybeRegistro(rpc, direccion);

  if (!registro.exists) {
    return {
      existe: false,
      motivo: `No existe el registro "${negocio}" para la autoridad ${owner}`,
    };
  }

  const cuentasCliente = await fetchAllCliente(rpc, registro.data.clientes);

  const clientes: DatosCliente[] = await Promise.all(
    cuentasCliente.map(async (c) => {
      const ventas = await fetchAllVenta(rpc, c.data.historial);

      return {
        id: c.data.idCliente,
        nombre: c.data.nombre,
        compras: c.data.compras,
        direccion: c.address,
        ventas: ventas.map((v) => ({
          sku: v.data.sku,
          descripcion: v.data.descripcion,
          monto: v.data.monto,
        })),
      };
    })
  );

  const calculo = calcularResumenNegocio(clientes);

  return {
    existe: true,
    negocio: registro.data.nombreNegocio,
    direccion,
    ...calculo,
    clientes,
  };
}
