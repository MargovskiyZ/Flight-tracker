import type { IntakeInput } from "./intake";

/** Accepts JSON ({url,text,image,mimeType}) or multipart form data (url, text, title, file/image). */
export async function readIntake(req: Request, source: string): Promise<IntakeInput> {
  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) {
    const j = await req.json();
    const image: string | undefined = j.image ?? j.imageBase64;
    let mimeType: string | undefined = j.mimeType;
    let imageBase64 = image;
    const m = image?.match(/^data:([^;]+);base64,(.*)$/s);
    if (m) {
      mimeType = m[1];
      imageBase64 = m[2];
    }
    return {
      url: j.url || undefined,
      text: [j.subject, j.title, j.text].filter(Boolean).join("\n") || undefined,
      imageBase64: imageBase64?.replace(/\s/g, "") || undefined,
      mimeType,
      source: j.source || source,
    };
  }
  const form = await req.formData();
  const file = (form.get("file") ?? form.get("image") ?? form.get("screenshot")) as File | null;
  let imageBase64: string | undefined;
  let mimeType: string | undefined;
  if (file && typeof file === "object" && file.size > 0) {
    imageBase64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    mimeType = file.type || "image/png";
  }
  const s = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" && v.trim() ? v.trim() : undefined;
  };
  return {
    url: s("url"),
    text: [s("title"), s("text")].filter(Boolean).join("\n") || undefined,
    imageBase64,
    mimeType,
    source: s("source") || source,
  };
}
