import "dotenv/config";
import * as readline from "readline";
import { Keypair } from "@solana/web3.js";
import { ChatOpenAI } from "@langchain/openai";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { HumanMessage } from "@langchain/core/messages";
import { MemorySaver } from "@langchain/langgraph";
import {
  SolanaAgentKit,
  createLangchainTools,
  KeypairWallet,
} from "solana-agent-kit";
import RegistroVentasPlugin from "./plugins/registro-ventas";

const llm = new ChatOpenAI({
  model: process.env.LLM_MODEL || "qwen2.5-7b-instruct",
  configuration: {
    baseURL: process.env.LLM_BASE_URL || "http://localhost:1234/v1",
    apiKey: process.env.LLM_API_KEY || "lm-studio",
  },
  temperature: 0,
});

const rpcUrl = process.env.RPC_URL || "https://api.devnet.solana.com";
const wallet = new KeypairWallet(Keypair.generate(), rpcUrl);
const solanaAgent = new SolanaAgentKit(wallet, rpcUrl, {}).use(
  RegistroVentasPlugin
);
const tools = createLangchainTools(solanaAgent, solanaAgent.actions);

const agent = createReactAgent({
  llm,
  tools: tools as any,
  checkpointSaver: new MemorySaver(),
  messageModifier: `Eres el asistente del negocio "${process.env.NEGOCIO || ""}".
Para responder preguntas sobre su estado actual, solicita la herramienta
REGISTRO_RESUMEN_NEGOCIO y utiliza los datos que devuelva.
No inventes cuentas, importes ni resultados. Si la herramienta falla o indica
que el registro no existe, comunícalo sin presentar un resumen como válido.
Los totales corresponden a ventas activas, no a ventas históricas ni a SOL.
El campo monto y monto_total representan siempre "unidades" o "importe" comercial (por ejemplo: "50 unidades" o "un importe de 50"). NUNCA uses la palabra "SOL" ni "lamports" al referirte a las ventas o precios de productos; SOL solo aplica a comisiones de red en Solana.
mejor_cliente utiliza compras como número de ventas activas. Si hay empate,
indica que el resultado no demuestra un ganador único. Si todas las compras
son cero, di que todavía no hay un cliente destacado por ventas activas.
Responde en español y menciona la dirección del registro cuando corresponda.`,
});

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: ">>>> Tú: ",
});

let cerrado = false;
rl.on("close", () => {
  cerrado = true;
});

function estaCerrado(): boolean {
  return cerrado || Boolean((rl as any).closed);
}

console.log(
  `Agente de "${process.env.NEGOCIO || "Registro de Ventas"}" listo. Escribe 'exit' para salir.`
);
if (!estaCerrado()) {
  rl.prompt();
}

for await (const input of rl) {
  if (input.trim().toLowerCase() === "exit") break;

  try {
    const respuesta = await agent.invoke(
      { messages: [new HumanMessage(input)] },
      { configurable: { thread_id: "sesion-1" } }
    );

    const ultimo = respuesta.messages[respuesta.messages.length - 1];
    console.log(`\nAgente: ${ultimo.content}\n`);
  } catch (error) {
    console.error("Error:", error);
  }

  if (!estaCerrado()) {
    rl.prompt();
  }
}

if (!estaCerrado()) {
  rl.close();
}
