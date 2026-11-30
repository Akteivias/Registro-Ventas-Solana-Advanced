export interface DatosVenta {
  sku: string;
  descripcion: string;
  monto: number;
}

export interface DatosCliente {
  id: number;
  nombre: string;
  compras: number;
  direccion: string;
  ventas: DatosVenta[];
}

export interface MejorCliente {
  id: number;
  nombre: string;
  compras: number;
  empate?: boolean;
  empatados?: Array<{ id: number; nombre: string; compras: number }>;
}

export interface ResumenCalculado {
  total_clientes: number;
  total_ventas_activas: number;
  monto_total: number;
  mejor_cliente: MejorCliente | null;
}

export const MAX_MONTO_U32 = 4_294_967_295;

/**
 * Valida que un monto sea un entero seguro, no negativo y representable en el tipo u32 del contrato on-chain.
 */
export function esMontoValido(monto: number): boolean {
  return Number.isSafeInteger(monto) && monto >= 0 && monto <= MAX_MONTO_U32;
}

/**
 * Realiza el cálculo determinista de resumen a partir de los datos de clientes y ventas.
 * El dominio numérico se mantiene estrictamente como enteros seguros de JavaScript (u32),
 * compatible directamente con el cliente generado por Codama.
 */
export function calcularResumenNegocio(clientes: DatosCliente[]): ResumenCalculado {
  const ventas = clientes.flatMap((c) => c.ventas);
  const total_clientes = clientes.length;
  const total_ventas_activas = ventas.length;

  for (const c of clientes) {
    for (const v of c.ventas) {
      if (!esMontoValido(v.monto)) {
        throw new Error(
          `Monto inválido para venta con SKU "${v.sku}": ${v.monto}. Debe ser un entero no negativo representable en u32.`
        );
      }
    }
  }

  const monto_total = ventas.reduce((suma, v) => suma + v.monto, 0);

  // Si no hay clientes o todos tienen cero compras registradas
  if (clientes.length === 0 || clientes.every((c) => c.compras === 0)) {
    return {
      total_clientes,
      total_ventas_activas,
      monto_total,
      mejor_cliente: null,
    };
  }

  const clientesOrdenados = [...clientes].sort((a, b) => b.compras - a.compras);
  const maxCompras = clientesOrdenados[0].compras;
  const empatados = clientesOrdenados.filter((c) => c.compras === maxCompras);

  if (empatados.length > 1) {
    return {
      total_clientes,
      total_ventas_activas,
      monto_total,
      mejor_cliente: {
        id: empatados[0].id,
        nombre: empatados[0].nombre,
        compras: empatados[0].compras,
        empate: true,
        empatados: empatados.map((e) => ({
          id: e.id,
          nombre: e.nombre,
          compras: e.compras,
        })),
      },
    };
  }

  return {
    total_clientes,
    total_ventas_activas,
    monto_total,
    mejor_cliente: {
      id: empatados[0].id,
      nombre: empatados[0].nombre,
      compras: empatados[0].compras,
    },
  };
}
