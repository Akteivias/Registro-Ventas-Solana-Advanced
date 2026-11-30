import { SolanaAgentKit } from "solana-agent-kit";
import { resumenNegocio } from "./tools/resumenNegocio";
import ResumenNegocioAction from "./actions/resumenNegocio";

const RegistroVentasPlugin = {
  name: "registro-ventas",
  methods: { resumenNegocio },
  actions: [ResumenNegocioAction],
  initialize(agent: SolanaAgentKit) {
    Object.entries(this.methods).forEach(([name, fn]) => {
      if (typeof fn === "function") {
        (this.methods as any)[name] = fn.bind(null, agent);
      }
    });
  },
};

export default RegistroVentasPlugin;
