import { describe, it } from "node:test";
import assert from "node:assert/strict";

const LLM_BASE_URL = process.env.LLM_BASE_URL || "http://localhost:1234/v1";
const LLM_MODEL = process.env.LLM_MODEL || "qwen2.5-7b-instruct";
const LLM_API_KEY = process.env.LLM_API_KEY || "lm-studio";

const toolDefinition = {
  type: "function",
  function: {
    name: "REGISTRO_RESUMEN_NEGOCIO",
    description:
      "Consulta el estado actual del negocio en Solana: clientes, ventas activas, " +
      "suma de sus montos y cliente con más ventas activas. " +
      "Úsala para responder preguntas sobre el negocio configurado.",
    parameters: {
      type: "object",
      properties: {},
      required: [],
    },
  },
};

describe("Preflight LM Studio Tool-Calling (Qwen2.5 7B Instruct)", () => {
  it("confirma que el endpoint de LM Studio está activo y accesible", async () => {
    try {
      const resp = await fetch(`${LLM_BASE_URL}/models`, {
        headers: { Authorization: `Bearer ${LLM_API_KEY}` },
      });
      assert.equal(resp.status, 200, "El endpoint /models debe responder 200 OK");
      const data = await resp.json();
      assert.ok(Array.isArray(data.data), "La respuesta debe contener la lista de modelos");
      console.log(`[PREFLIGHT] Servidor LM Studio activo en ${LLM_BASE_URL}. Modelos disponibles: ${data.data.map((m: any) => m.id).join(", ")}`);
    } catch (err) {
      assert.fail(`No fue posible conectar con el servidor LM Studio en ${LLM_BASE_URL}: ${(err as Error).message}`);
    }
  });

  it("genera exactamente una llamada a REGISTRO_RESUMEN_NEGOCIO ante pregunta de negocio", async () => {
    const cuerpo = {
      model: LLM_MODEL,
      messages: [
        {
          role: "system",
          content:
            "Eres el asistente del negocio. Para responder preguntas sobre su estado actual, " +
            "solicita la herramienta REGISTRO_RESUMEN_NEGOCIO y utiliza los datos que devuelva.",
        },
        {
          role: "user",
          content: "¿Cuánto dinero ha vendido mi negocio y cuántas ventas activas tiene?",
        },
      ],
      tools: [toolDefinition],
      temperature: 0,
    };

    const resp = await fetch(`${LLM_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${LLM_API_KEY}`,
      },
      body: JSON.stringify(cuerpo),
    });

    assert.equal(resp.status, 200, "Chat completions debe responder 200 OK");
    const json = await resp.json();
    const mensaje = json.choices?.[0]?.message;
    assert.ok(mensaje, "La respuesta debe incluir un mensaje");

    assert.ok(
      Array.isArray(mensaje.tool_calls) && mensaje.tool_calls.length === 1,
      `Debe existir exactamente 1 tool_call, recibido: ${JSON.stringify(mensaje.tool_calls)}`
    );

    const call = mensaje.tool_calls[0];
    assert.equal(call.function?.name, "REGISTRO_RESUMEN_NEGOCIO");
    const parsedArgs = JSON.parse(call.function?.arguments || "{}");
    assert.deepEqual(parsedArgs, {}, "Los argumentos deben ser un objeto vacío {}");
    console.log(`[PREFLIGHT] Tool call generada exitosamente: ${call.function.name}(${call.function.arguments})`);
  });

  it("no genera llamadas a herramientas ante un saludo general", async () => {
    const cuerpo = {
      model: LLM_MODEL,
      messages: [
        {
          role: "system",
          content:
            "Eres el asistente del negocio. Para responder preguntas sobre su estado actual, " +
            "solicita la herramienta REGISTRO_RESUMEN_NEGOCIO. Si te saludan, responde amablemente.",
        },
        {
          role: "user",
          content: "Hola, buenos días",
        },
      ],
      tools: [toolDefinition],
      temperature: 0,
    };

    const resp = await fetch(`${LLM_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${LLM_API_KEY}`,
      },
      body: JSON.stringify(cuerpo),
    });

    assert.equal(resp.status, 200, "Chat completions debe responder 200 OK");
    const json = await resp.json();
    const mensaje = json.choices?.[0]?.message;
    assert.ok(mensaje, "La respuesta debe incluir un mensaje");

    const toolCalls = mensaje.tool_calls;
    assert.ok(
      !toolCalls || toolCalls.length === 0,
      `No debe haber tool_calls para un saludo general, recibido: ${JSON.stringify(toolCalls)}`
    );
    assert.ok(
      typeof mensaje.content === "string" && mensaje.content.length > 0,
      "Debe responder con texto en lenguaje natural"
    );
    console.log(`[PREFLIGHT] Saludo respondido sin tool calls: "${mensaje.content.trim()}"`);
  });
});
