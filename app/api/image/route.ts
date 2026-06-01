import OpenAI from "openai";

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

function buildImagePrompt(negocio: string, objetivo: string, ubicacion: string): string {
  const lower = negocio.toLowerCase();

  let style = "professional, modern, vibrant colors, clean composition";

  if (/barber|corte|cabello/.test(lower)) {
    style = "modern barbershop aesthetic, sharp lines, warm lighting, dark background";
  } else if (/restaurante|comida|food|cocina/.test(lower)) {
    style = "appetizing food photography, warm tones, restaurant ambiance";
  } else if (/coach|mentor|negocio|emprendedor/.test(lower)) {
    style = "professional business, confident energy, modern minimalist";
  } else if (/salon|belleza|spa|nail/.test(lower)) {
    style = "elegant beauty aesthetic, soft lighting, luxury pink and gold tones";
  } else if (/gym|fitness|entrenamiento/.test(lower)) {
    style = "dynamic fitness energy, strong athlete, modern gym";
  } else if (/dental|dentista/.test(lower)) {
    style = "clean professional dental office, white and blue tones, trustworthy";
  } else if (/tienda|store|boutique/.test(lower)) {
    style = "modern retail, clean product display, organized";
  }

  const locationNote = ubicacion && ubicacion !== "—" ? ` for the ${ubicacion} market` : "";
  const goalNote     = objetivo ? ` focused on ${objetivo.toLowerCase()}` : "";

  return `Social media marketing image for a ${negocio}${locationNote}${goalNote}. Style: ${style}. Square format optimized for Instagram. High quality, photorealistic, professional marketing photography. No text or words in the image.`;
}

export async function POST(request: Request) {
  try {
    const { negocio = "negocio", objetivo = "", ubicacion = "" } = await request.json();

    const prompt = buildImagePrompt(negocio, objetivo, ubicacion);

    const response = await client.images.generate({
      model: "gpt-image-1",
      prompt,
      n: 1,
      size: "1024x1024",
    });

    const imageData = response.data[0];
    if (!imageData) throw new Error("No image data returned");

    // gpt-image-1 devuelve b64_json
    if (imageData.b64_json) {
      const dataUrl = `data:image/png;base64,${imageData.b64_json}`;
      return Response.json({ url: dataUrl });
    }

    // fallback: url directa (por si acaso)
    if (imageData.url) {
      return Response.json({ url: imageData.url });
    }

    throw new Error("No se pudo obtener la imagen de la respuesta");
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error generando imagen";
    return Response.json({ error: message }, { status: 500 });
  }
}
