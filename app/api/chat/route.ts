import OpenAI from "openai";
import { readFileSync } from "fs";
import { join } from "path";

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// Carga el System Prompt Maestro desde el archivo .md
const SYSTEM_PROMPT = readFileSync(
  join(
    process.cwd(),
    "../primer-empleado-ia-main/primer-empleado-ia-main/prompts/system-prompt-maestro.md"
  ),
  "utf-8"
);

export async function POST(request: Request) {
  const { messages } = await request.json();

  // Llama a GPT-4o con streaming para que la respuesta aparezca progresivamente
  const stream = await client.chat.completions.create({
    model: "gpt-4o",
    max_tokens: 2048,
    stream: true,
    messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
  });

  // Convierte el stream de OpenAI en un stream que el navegador puede leer
  const readableStream = new ReadableStream({
    async start(controller) {
      for await (const chunk of stream) {
        const text = chunk.choices[0]?.delta?.content ?? "";
        if (text) {
          controller.enqueue(new TextEncoder().encode(text));
        }
      }
      controller.close();
    },
  });

  return new Response(readableStream, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
