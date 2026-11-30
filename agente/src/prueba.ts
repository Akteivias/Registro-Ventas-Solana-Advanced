import "dotenv/config";
import { Keypair } from "@solana/web3.js";
import { SolanaAgentKit, KeypairWallet } from "solana-agent-kit";
import { resumenNegocio } from "./plugins/registro-ventas/tools/resumenNegocio";

const rpcUrl = process.env.RPC_URL || "https://api.devnet.solana.com";
const wallet = new KeypairWallet(Keypair.generate(), rpcUrl);
const agente = new SolanaAgentKit(wallet, rpcUrl, {});

const resultado = await resumenNegocio(agente);
console.log(JSON.stringify(resultado, null, 2));
