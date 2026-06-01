import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

function buildDallePrompt(negocio: string, objetivo: string, ubicacion: string): string {
  const businessLower = negocio.toLowerCase();

  // Determinar el tipo de negocio para guiar el estilo visual
  let context = negocio;
  let style = "professional, modern, vibrant colors";

  if (/barber|corte|cabello/.test(businessLower)) {
    style = "modern barbershop, clean aesthetic, sharp lines, dark background with warm lighting";
  } else if (/restaurante|comida|food|cocina/.test(businessLower)) {
    style = "appetizing food photography, warm tones, restaurant ambiance";
  } else if (/coach|mentor|negocio|emprendedor/.test(businessLower)) {
    style = "professional business, confident person, modern office, clean minimalist";
  } else if (/salon|belleza|spa|nail/.test(businessLower)) {
    style = "elegant beauty salon, soft lighting, luxury aesthetic, pink and gold tones";
  } else if (/gym|fitness|entrenamiento/.test(businessLower)) {
    style = "dynamic fitness, energetic, strong athlete, modern gym equipment";
  } else if (/dental|dentista/.test(businessLower)) {
    style = "clean dental office, professional, white and blue tones, trustworthy";
  } else if (/tienda|store|boutique/.test(businessLower)) {
    style = "modern retail store, product display, clean and organized";
  }

  const locationNote = ubicacion && ubicacion !== "—"
    ? ` targeting the ${ubicacion} market`
    : "";

  const goalNote = objetivo
    ? ` with a focus on ${objetivo.toLowerCase()}`
    : "";

  return `Social media marketing image for a ${context}${locationNote}${goalNote}. Style: ${style}. Square format optimized for Instagram. High quality, photorealistic, professional marketing photography. No text or words in the image.`;
}

export async function POST(request: Request) {
  try {
    const { negocio = "negocio", objetivo = "", ubicacion = "" } = await request.json();

    const prompt = buildDallePrompt(negocio, objetivo, ubicacion);

    const response = await client.images.generate({
      model: "dall-e-3",
      prompt,
      n: 1,
      size: "1024x1024",
      quality: "standard",
      response_format: "url",
    });

    const url = response.data[0]?.url;
    if (!url) throw new Error("No image URL returned");

    return Response.json({ url, prompt });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error generando imagen";
    return Response.json({ error: message }, { status: 500 });
  }
}
