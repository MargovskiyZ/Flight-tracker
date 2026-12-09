"use client";

import Link from "next/link";
import { useRef, useState } from "react";

/** Shrinks phone screenshots before upload (Vercel caps request bodies at ~4.5 MB). */
async function toJpegDataUrl(file: File, maxSide = 1600): Promise<string> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

type Result = { ok?: boolean; error?: string; summary?: string; flight?: { id: number }; warnings?: string[] };

export function AddForm({ initial, vision }: { initial: string; vision: boolean }) {
  const [text, setText] = useState(initial);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function paste() {
    try {
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const img = it.types.find((t) => t.startsWith("image/"));
        if (img) {
          const blob = await it.getType(img);
          pick(new File([blob], "pasted.png", { type: img }));
          return;
        }
        if (it.types.includes("text/plain")) {
          setText(await (await it.getType("text/plain")).text());
          return;
        }
      }
    } catch {
      try {
        setText(await navigator.clipboard.readText());
      } catch {
        /* clipboard blocked; user can paste manually */
      }
    }
  }

  function pick(f: File | null) {
    setFile(f);
    setPreview(f ? URL.createObjectURL(f) : null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      const image = file ? await toJpegDataUrl(file) : undefined;
      const r: Result = await fetch("/api/intake", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, image, source: "web" }),
      }).then((x) => x.json());
      setResult(r);
      if (r.ok) {
        setText("");
        pick(null);
        if (fileRef.current) fileRef.current.value = "";
      }
    } catch (err) {
      setResult({ error: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card stack">
      <label>
        Google Flights link (or any text about the flight)
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          placeholder="https://www.google.com/travel/flights/…"
        />
      </label>
      <div className="filepick">
        <label className="btn ghost">
          {file ? "Change screenshot" : "Add screenshot"}
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0] ?? null)} />
        </label>
        <button type="button" className="btn ghost" onClick={paste}>Paste from clipboard</button>
        {file && <button type="button" className="link" onClick={() => pick(null)}>remove</button>}
      </div>
      {!vision && file && <p className="err small">Screenshot reading isn&apos;t set up yet (add GEMINI_API_KEY in Vercel).</p>}
      {preview && <img src={preview} alt="Screenshot to read" className="preview" />}
      <button className="btn" disabled={busy || (!text.trim() && !file)}>
        {busy ? "Reading and pricing…" : "Track this flight"}
      </button>
      {result?.error && <p className="err">{result.error}</p>}
      {result?.ok && (
        <div className="notice">
          <p style={{ whiteSpace: "pre-line", margin: 0 }}>{result.summary}</p>
          <p style={{ margin: "8px 0 0" }}>
            <Link href={`/flights/${result.flight!.id}`}>Open it</Link> · <Link href="/">All flights</Link>
          </p>
        </div>
      )}
    </form>
  );
}
