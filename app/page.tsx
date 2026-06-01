"use client";

import { useState, useCallback } from "react";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

interface Paso { titulo: string; desc: string; done: boolean }
interface Meta  { ubicacion?: string; negocio?: string; objetivo?: string; potencial?: string }

interface Result {
  meta:        Meta;
  diagnostico: string;
  oportunidad: string;
  pasos:       Paso[];
  post:        string;
  reel:        string;
  oferta:      string;
  whatsapp:    string;
  proximoPaso: string;
  rawText:     string;   // fallback si el parsing falla
}

// Información recopilada en la fase de selección
interface Collected {
  objetivo?: string;
  presencia?: string;
  operacion?: string;
}

type Phase = "idle" | "collecting" | "loading" | "done";

// ─────────────────────────────────────────────────────────────────────────────
// Detection — qué ya viene en el mensaje inicial
// ─────────────────────────────────────────────────────────────────────────────

function detect(msg: string): Collected {
  const l = msg.toLowerCase();
  const out: Collected = {};

  // Objetivo
  if      (/más clientes|conseguir clientes|atraer clientes|nuevos clientes/.test(l)) out.objetivo = "Más clientes";
  else if (/más ventas|vender más|aumentar ventas/.test(l))                           out.objetivo = "Más ventas";
  else if (/más seguidores|crecer en redes|followers/.test(l))                        out.objetivo = "Más seguidores";
  else if (/más citas|agendar|reservas/.test(l))                                      out.objetivo = "Más citas";
  else if (/leads|prospectos|captar contactos/.test(l))                               out.objetivo = "Más leads";
  else if (/automatizar|ahorrar tiempo/.test(l))                                      out.objetivo = "Automatizar";

  // Presencia
  if      (/no publico|no tengo redes|sin redes|boca a boca/.test(l))                out.presencia = "No publico nada";
  else if (/publico poco|publico a veces|esporádic|de vez en cuando/.test(l))        out.presencia = "Publico a veces";
  else if (/publico semanal|una vez a la semana/.test(l))                             out.presencia = "Publico semanal";
  else if (/publico diario|todos los días|cada día/.test(l))                          out.presencia = "Publico diario";
  else if (/instagram|facebook|tiktok|redes sociales/.test(l))                       out.presencia = "Publico a veces";

  // Operación
  if      (/en línea|online|digital|virtual/.test(l))                                out.operacion = "Online";
  else if (/ambos|online y|y online/.test(l))                                        out.operacion = "Ambos";
  else if (/en\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]{2,}/.test(msg))                            out.operacion = "Local";
  else if (/local|físico|presencial|tienda/.test(l))                                 out.operacion = "Local";

  return out;
}

function buildPrompt(initial: string, c: Collected): string {
  const parts = [initial];
  if (c.objetivo)  parts.push(`Mi objetivo principal es: ${c.objetivo}.`);
  if (c.presencia) parts.push(`Mi presencia digital actual: ${c.presencia}.`);
  if (c.operacion) parts.push(`Mi negocio opera: ${c.operacion}.`);
  return parts.join(" ");
}

// ─────────────────────────────────────────────────────────────────────────────
// Parsing helpers  (sin cambios)
// ─────────────────────────────────────────────────────────────────────────────

function normalize(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function getSection(text: string, header: string): string {
  const t   = normalize(text);
  const esc = header.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // Intento 1: ## Header  (formato markdown estándar)
  const re1 = new RegExp(`##\\s*${esc}\\s*\\n([\\s\\S]+?)(?=\\n##|$)`, "i");
  const m1  = t.match(re1);
  if (m1?.[1]?.trim()) return m1[1].trim();

  // Intento 2: **Header**  (el AI a veces usa negrita en lugar de heading)
  const re2 = new RegExp(`\\*\\*\\s*${esc}\\s*\\*\\*\\s*\\n([\\s\\S]+?)(?=\\n\\*\\*|\\n##|$)`, "i");
  const m2  = t.match(re2);
  if (m2?.[1]?.trim()) return m2[1].trim();

  // Intento 3: Header sin marcador, seguido de salto de línea y contenido
  const re3 = new RegExp(`^\\s*${esc}\\s*\\n([\\s\\S]+?)(?=\\n[A-ZÁÉÍÓÚÑ][^\\n]*\\n|$)`, "im");
  const m3  = t.match(re3);
  if (m3?.[1]?.trim()) return m3[1].trim();

  return "";
}
function extractChunkContent(chunk: string): string {
  return chunk.split("\n")
    .filter(l => { const t = l.trim(); return t && !t.startsWith("**") && !t.match(/^\*Producid/i); })
    .join("\n").trim();
}
function parseActivos(text: string) {
  const chunks = text.split(/\n---\n/).map(c => c.trim()).filter(Boolean);
  let post = "", reel = "", oferta = "", whatsapp = "";
  for (const chunk of chunks) {
    if      (/📱/.test(chunk) && !post)     post     = extractChunkContent(chunk);
    else if (/🎬/.test(chunk) && !reel)     reel     = extractChunkContent(chunk);
    else if (/🎯/.test(chunk) && !oferta)   oferta   = extractChunkContent(chunk);
    else if (/💬/.test(chunk) && !whatsapp) whatsapp = extractChunkContent(chunk);
  }
  return { post, reel, oferta, whatsapp };
}
function parseSteps(text: string): Paso[] {
  const steps: Paso[] = [];
  const re = /\*\*Paso \d+\s*[—–-]\s*(.+?)\*\*\n?([\s\S]+?)(?=\n\*\*Paso |\n---|\n$|$)/g;
  let m;
  while ((m = re.exec(text)) !== null)
    steps.push({ titulo: m[1].trim(), desc: m[2].trim(), done: false });
  return steps;
}
function extractMeta(msg: string, oportunidad: string): Meta {
  const lower = msg.toLowerCase();
  const negocioMatch =
    msg.match(/(?:tengo (?:un[ao]?\s+)?|soy (?:un[ao]?\s+)?)([^,.\n]+?)(?:\s+en\s|\s+y\s|,|\.|$)/i) ||
    msg.match(/^([^,.\n]+?)(?:\s+en\s|\s+y\s|,|\.|$)/i);
  const ubicacionMatch =
    msg.match(/en\s+(línea|linea|online)/i) ||
    msg.match(/en\s+([A-ZÁÉÍÓÚÑ][a-záéíóúñA-ZÁÉÍÓÚÑ]{2,}(?:\s+[A-ZÁÉÍÓÚ][a-záéíóúñ]+)?)\b/);
  let objetivo: string | undefined;
  if      (/más clientes|conseguir clientes/.test(lower)) objetivo = "Conseguir más clientes";
  else if (/más ventas|vender más/.test(lower))           objetivo = "Aumentar ventas";
  else if (/qué publicar|crear contenido/.test(lower))    objetivo = "Crear contenido";
  else if (/nadie me compra/.test(lower))                 objetivo = "Convertir audiencia";
  else if (/automatizar/.test(lower))                     objetivo = "Automatizar procesos";
  else if (/crecer|escalar/.test(lower))                  objetivo = "Escalar el negocio";
  const first = oportunidad.split(/[.!?]/)[0]?.trim() ?? "";
  const potencial = first.length > 10 ? first.slice(0, 78) + (first.length > 78 ? "…" : "") : undefined;
  return {
    ...(negocioMatch?.[1]?.trim()   ? { negocio:   negocioMatch[1].trim().slice(0, 42) } : {}),
    ...(ubicacionMatch?.[1]?.trim() ? { ubicacion: ubicacionMatch[1].trim() }            : {}),
    ...(objetivo  ? { objetivo }  : {}),
    ...(potencial ? { potencial } : {}),
  };
}
function parseAll(raw: string, msg: string): Result {
  const t             = normalize(raw);
  const activosSection = getSection(t, "Activos Listos Para Usar");
  const { post, reel, oferta, whatsapp } = parseActivos(activosSection);
  const oportunidad   = getSection(t, "Oportunidad");
  return {
    meta:        extractMeta(msg, oportunidad),
    diagnostico: getSection(t, "Diagnóstico"),
    oportunidad,
    pasos:       parseSteps(getSection(t, "Plan de Acción")),
    post, reel, oferta, whatsapp,
    proximoPaso: getSection(t, "Próximo Paso"),
    rawText:     t,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// ImageBlock — generación de imagen con DALL-E 3
// ─────────────────────────────────────────────────────────────────────────────

type ImgStatus = "idle" | "loading" | "done" | "error";

function ImageBlock({ meta }: { meta: Meta }) {
  const [status, setStatus]   = useState<ImgStatus>("idle");
  const [imgUrl, setImgUrl]   = useState<string>("");
  const [errMsg, setErrMsg]   = useState<string>("");

  const generate = useCallback(async () => {
    setStatus("loading");
    setErrMsg("");
    try {
      const res = await fetch("/api/image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          negocio:   meta.negocio   ?? "negocio",
          objetivo:  meta.objetivo  ?? "",
          ubicacion: meta.ubicacion ?? "",
        }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setImgUrl(data.url);
      setStatus("done");
    } catch (e: unknown) {
      setErrMsg(e instanceof Error ? e.message : "Error generando imagen");
      setStatus("error");
    }
  }, [meta]);

  async function download() {
    try {
      const blob = await fetch(imgUrl).then(r => r.blob());
      const a    = document.createElement("a");
      a.href     = URL.createObjectURL(blob);
      a.download = "imagen-redes-sociales.png";
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      window.open(imgUrl, "_blank");
    }
  }

  return (
    <div className="asset-block">
      <div className="asset-header">
        <span className="asset-label">🎨 Imagen para Redes Sociales</span>
        {status === "done" && (
          <button
            onClick={download}
            style={{
              fontSize: 11, fontWeight: 600, padding: "5px 13px",
              borderRadius: 8, border: "1px solid rgba(249,115,22,0.35)",
              background: "rgba(249,115,22,0.10)", color: "#FB923C",
              cursor: "pointer", fontFamily: "inherit", transition: "all 0.15s",
            }}
          >
            Descargar ↓
          </button>
        )}
      </div>

      <div style={{ padding: "20px 22px" }}>
        {/* Idle — botón para generar */}
        {status === "idle" && (
          <div style={{ textAlign: "center" }}>
            <p style={{ fontSize: 12, color: "#475569", marginBottom: 14, lineHeight: 1.6 }}>
              Genera una imagen optimizada para Instagram basada en tu negocio.
            </p>
            <button
              onClick={generate}
              style={{
                background: "linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)",
                border: "none", borderRadius: 12, color: "#fff",
                fontSize: 13, fontWeight: 600, padding: "11px 24px",
                cursor: "pointer", fontFamily: "inherit",
                boxShadow: "0 0 20px rgba(37,99,235,0.3)",
                transition: "all 0.2s ease",
              }}
              onMouseOver={e => (e.currentTarget.style.transform = "translateY(-1px)")}
              onMouseOut={e => (e.currentTarget.style.transform = "translateY(0)")}
            >
              ⚡ Generar Imagen con IA
            </button>
          </div>
        )}

        {/* Loading */}
        {status === "loading" && (
          <div style={{ textAlign: "center", padding: "24px 0" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}>
              <span className="dot dot-active" />
              <span style={{ fontSize: 13, color: "#60A5FA" }}>
                Generando imagen con IA…
              </span>
            </div>
            <p style={{ fontSize: 11, color: "#334155", marginTop: 10 }}>
              Esto puede tomar unos segundos.
            </p>
          </div>
        )}

        {/* Done — mostrar imagen */}
        {status === "done" && imgUrl && (
          <div>
            <img
              src={imgUrl}
              alt="Imagen generada para redes sociales"
              style={{
                width: "100%",
                borderRadius: 12,
                border: "1px solid rgba(37,99,235,0.2)",
                display: "block",
              }}
            />
            <p style={{ fontSize: 11, color: "#334155", marginTop: 10, textAlign: "center" }}>
              1024×1024 · Optimizada para Instagram
            </p>
            {/* Hint para guardar en móvil */}
            <p style={{
              fontSize: 11, color: "#475569", marginTop: 8, textAlign: "center",
              lineHeight: 1.5, padding: "8px 12px",
              background: "rgba(37,99,235,0.06)", borderRadius: 8,
            }}>
              📱 Para guardar en Fotos: mantén presionada la imagen y elige <strong>Guardar en Fotos</strong>.
            </p>
          </div>
        )}

        {/* Error */}
        {status === "error" && (
          <div style={{ textAlign: "center" }}>
            <p style={{ fontSize: 13, color: "#F87171", marginBottom: 12 }}>
              {errMsg}
            </p>
            <button
              onClick={generate}
              style={{
                border: "1px solid rgba(248,113,113,0.3)", borderRadius: 10,
                background: "rgba(248,113,113,0.08)", color: "#F87171",
                fontSize: 12, fontWeight: 600, padding: "8px 18px",
                cursor: "pointer", fontFamily: "inherit",
              }}
            >
              Intentar de nuevo
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Micro-components
// ─────────────────────────────────────────────────────────────────────────────

function CopyBtn({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button className={`copy-btn${ok ? " ok" : ""}`}
      onClick={() => { navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 2000); }}>
      {ok ? "Copiado ✓" : "Copiar"}
    </button>
  );
}

function AssetBlock({ label, content }: { label: string; content: string }) {
  if (!content) return null;
  return (
    <div className="asset-block">
      <div className="asset-header">
        <span className="asset-label">{label}</span>
        <CopyBtn text={content} />
      </div>
      <pre className="asset-content">{content}</pre>
    </div>
  );
}

function Card({ children, delay = 0, style = {}, className = "" }: {
  children: React.ReactNode; delay?: number; style?: React.CSSProperties; className?: string;
}) {
  return (
    <div className={`card ${className}`}
      style={{ animation: `fadeUp 0.38s cubic-bezier(0.16,1,0.3,1) ${delay}ms both`, ...style }}>
      {children}
    </div>
  );
}

function SectionLabel({ icon, text }: { icon: string; text: string }) {
  return <div className="section-label"><span>{icon}</span>{text}</div>;
}

// ─────────────────────────────────────────────────────────────────────────────
// AppHeader
// ─────────────────────────────────────────────────────────────────────────────

function AppHeader({ onReset, showReset }: { onReset?: () => void; showReset?: boolean }) {
  return (
    <header className="app-header">
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div className="header-logo">
          <span style={{ color: "#fff", fontSize: 11, fontWeight: 800 }}>IA</span>
        </div>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: "#fff", letterSpacing: "-0.02em", lineHeight: 1.2 }}>
            Tu Primer Empleado IA
          </div>
          <div className="hide-mobile" style={{ fontSize: 11, color: "#475569" }}>
            Sistema de empleados digitales
          </div>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {showReset && onReset && (
          <button onClick={onReset} className="btn-ghost hide-mobile"
            style={{ padding: "6px 14px", fontSize: 12 }}>
            ← Nueva consulta
          </button>
        )}
        <div className="online-badge">
          <span className="online-dot" />
          <span style={{ fontSize: 11, color: "#60A5FA", fontWeight: 700, letterSpacing: "0.05em" }}>ONLINE</span>
        </div>
      </div>
    </header>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// PhaseIdle
// ─────────────────────────────────────────────────────────────────────────────

const EXAMPLES = [
  "Tengo una barbería en Denver y quiero más clientes.",
  "Soy coach de finanzas en línea con 3k seguidores pero nadie me compra.",
  "Tengo un restaurante en Miami y no sé qué publicar.",
];

function PhaseIdle({ input, setInput, onSubmit }: {
  input: string; setInput: (v: string) => void; onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <main style={{ flex: 1, display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center", padding: "48px 16px 64px" }}>
      <div style={{ width: "100%", maxWidth: 540,
        animation: "fadeUp 0.45s cubic-bezier(0.16,1,0.3,1) both" }}>

        {/* Hero */}
        <div style={{ textAlign: "center", marginBottom: 36 }}>
          <div className="badge" style={{ marginBottom: 24 }}>
            <span style={{ fontSize: 13 }}>⚡</span>
            SISTEMA DE EMPLEADOS DIGITALES
          </div>
          <h1 style={{ fontSize: "clamp(28px,6vw,38px)", fontWeight: 800, color: "#FFFFFF",
            letterSpacing: "-0.04em", lineHeight: 1.12, marginBottom: 14 }}>
            Tu Primer Empleado IA
          </h1>
          <p style={{ fontSize: 15, color: "#94A3B8", lineHeight: 1.72,
            maxWidth: 380, margin: "0 auto" }}>
            No necesitas aprender IA.<br />
            Necesitas instalar tu Primer Empleado IA.
          </p>
        </div>

        {/* Form */}
        <form onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <textarea className="input-field" value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onSubmit(e as unknown as React.FormEvent); } }}
            placeholder="Describe tu negocio. Ej: Tengo una barbería en Denver."
            rows={3} autoFocus />
          <button type="submit" className="btn-orange" disabled={!input.trim()}>
            Continuar →
          </button>
        </form>

        {/* Examples */}
        <div style={{ marginTop: 20 }}>
          <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.10em",
            textTransform: "uppercase", color: "#334155", marginBottom: 8, paddingLeft: 2 }}>
            Ejemplos rápidos
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {EXAMPLES.map(ex => (
              <button key={ex} className="example-pill" onClick={() => setInput(ex)}>{ex}</button>
            ))}
          </div>
        </div>

        <p style={{ textAlign: "center", fontSize: 11, color: "#1E293B", marginTop: 40 }}>
          Mini Sistema Creador IA · Tu Primer Empleado IA
        </p>
      </div>
    </main>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// PhaseCollecting — selección rápida sin texto
// ─────────────────────────────────────────────────────────────────────────────

interface SelectGroup {
  key: keyof Collected;
  question: string;
  options: string[];
}

const ALL_GROUPS: SelectGroup[] = [
  {
    key: "objetivo",
    question: "¿Cuál es tu objetivo principal?",
    options: ["Más clientes", "Más ventas", "Más seguidores", "Más citas", "Más leads", "Automatizar"],
  },
  {
    key: "presencia",
    question: "¿Cómo es tu presencia digital ahora?",
    options: ["No publico nada", "Publico a veces", "Publico semanal", "Publico diario"],
  },
  {
    key: "operacion",
    question: "¿Tu negocio opera?",
    options: ["Local", "Online", "Ambos"],
  },
];

function PhaseCollecting({ initialMsg, detected, onComplete }: {
  initialMsg: string;
  detected:   Collected;
  onComplete: (collected: Collected) => void;
}) {
  const [collected, setCollected] = useState<Collected>({ ...detected });

  // Solo mostrar grupos para los campos que faltan
  const groups = ALL_GROUPS.filter(g => !detected[g.key]);

  function pick(key: keyof Collected, value: string) {
    const next = { ...collected, [key]: value };
    setCollected(next);
    // No auto-submit: el usuario debe presionar "Activar Equipo →"
  }

  return (
    <main style={{ flex: 1, display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center", padding: "40px 16px 64px" }}>
      <div style={{ width: "100%", maxWidth: 540,
        animation: "fadeUp 0.4s cubic-bezier(0.16,1,0.3,1) both" }}>

        {/* Negocio detectado */}
        <div className="collecting-summary" style={{ marginBottom: 24 }}>
          {initialMsg}
        </div>

        {/* Grupos de selección */}
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          {groups.map((group, gi) => (
            <div key={group.key} className="select-group"
              style={{ animation: `fadeUp 0.38s cubic-bezier(0.16,1,0.3,1) ${gi * 80}ms both` }}>
              <p className="select-question">{group.question}</p>
              <div className="select-options">
                {group.options.map(opt => (
                  <button key={opt}
                    className={`select-btn${collected[group.key] === opt ? " selected" : ""}`}
                    onClick={() => pick(group.key, opt)}>
                    {opt}
                  </button>
                ))}
              </div>
              {gi < groups.length - 1 && <div className="select-divider" />}
            </div>
          ))}
        </div>

        {/* Activar equipo — aparece cuando todo está seleccionado */}
        {groups.every(g => !!collected[g.key]) && (
          <div style={{ marginTop: 28, animation: "fadeUp 0.3s ease both" }}>
            <button className="btn-orange" onClick={() => onComplete(collected)}>
              Activar Equipo →
            </button>
          </div>
        )}
      </div>
    </main>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// PhaseLoading
// ─────────────────────────────────────────────────────────────────────────────

const TEAM_ROWS = [
  { label: "Director IA",        desc: "Analizando tu negocio…", status: "active"  },
  { label: "Empleado Contenido", desc: "En espera",               status: "waiting" },
  { label: "Empleado Captación", desc: "En espera",               status: "waiting" },
  { label: "Empleado Ventas",    desc: "En espera",               status: "waiting" },
] as const;

function PhaseLoading({ preview }: { preview: string }) {
  return (
    <main style={{ flex: 1, display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center", padding: "48px 16px" }}>
      <div style={{ width: "100%", maxWidth: 440, animation: "fadeIn 0.30s ease both" }}>
        <p style={{ fontSize: 12, color: "#334155", textAlign: "center", marginBottom: 20,
          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontStyle: "italic" }}>
          "{preview.slice(0, 72)}{preview.length > 72 ? "…" : ""}"
        </p>
        <div className="card" style={{ padding: "28px 32px" }}>
          <p className="section-label" style={{ marginBottom: 22 }}>◆ Equipo trabajando</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {TEAM_ROWS.map(row => (
              <div key={row.label} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span className={`dot dot-${row.status}`} />
                <span style={{ fontSize: 13, fontWeight: row.status === "active" ? 700 : 400,
                  color: row.status === "active" ? "#F8FAFC" : "#475569", width: 168, flexShrink: 0 }}>
                  {row.label}
                </span>
                <span style={{ fontSize: 12, color: row.status === "active" ? "#60A5FA" : "#1E293B" }}>
                  {row.desc}
                </span>
              </div>
            ))}
          </div>
          <div className="progress-track"><div className="progress-fill" /></div>
        </div>
      </div>
    </main>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// PhaseDone
// ─────────────────────────────────────────────────────────────────────────────

type Tab = "contenido" | "captacion" | "ventas";
const TABS: { key: Tab; label: string }[] = [
  { key: "contenido", label: "📱 Contenido" },
  { key: "captacion", label: "🎯 Captación" },
  { key: "ventas",    label: "💰 Ventas"    },
];

const QUICK_OPTIONS = [
  "Crear contenido",
  "Captar clientes",
  "Vender por WhatsApp",
  "Automatizar atención",
  "Todo lo anterior",
];

function PhaseDone({ result, onReset, onQuickOption }: {
  result: Result;
  onReset: () => void;
  onQuickOption: (opt: string) => void;
}) {
  const [pasos, setPasos] = useState<Paso[]>(result.pasos);
  const [tab,   setTab]   = useState<Tab>("contenido");

  function togglePaso(i: number) {
    setPasos(prev => prev.map((p, idx) => idx === i ? { ...p, done: !p.done } : p));
  }

  const metaItems = [
    { icon: "📍", label: "Ubicación", value: result.meta.ubicacion },
    { icon: "🏢", label: "Negocio",   value: result.meta.negocio   },
    { icon: "🎯", label: "Objetivo",  value: result.meta.objetivo  },
    { icon: "⚡", label: "Potencial", value: result.meta.potencial },
  ].filter(m => !!m.value);

  return (
    <main style={{ flex: 1, maxWidth: 700, margin: "0 auto", width: "100%",
      padding: "28px 16px 80px", display: "flex", flexDirection: "column", gap: 16 }}>

      {/* Team chips */}
      <Card delay={0} style={{ padding: "16px 24px" }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {["Director", "Contenido", "Captación", "Ventas"].map(name => (
            <div key={name} className="chip">
              <div className="chip-check">✓</div>
              {name}
            </div>
          ))}
        </div>
      </Card>

      {/* Meta cards */}
      {metaItems.length > 0 && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap",
          animation: "fadeUp 0.38s cubic-bezier(0.16,1,0.3,1) 60ms both" }}>
          {metaItems.map(m => (
            <div key={m.label} className="meta-card">
              <p className="meta-label">{m.icon} {m.label}</p>
              <p className="meta-value">{m.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* ── Fallback: el AI hizo una pregunta — mostrar opciones rápidas ── */}
      {!result.diagnostico && !result.oportunidad && result.pasos.length === 0 && (
        <Card delay={100} style={{ padding: "26px 30px" }}>
          <SectionLabel icon="◆" text="El Director IA necesita más info" />
          {result.rawText && (
            <p style={{ fontSize: 14, color: "#CBD5E1", lineHeight: 1.85, marginBottom: 20 }}>
              {result.rawText}
            </p>
          )}
          <p style={{ fontSize: 12, color: "#64748B", marginBottom: 14, fontWeight: 600,
            textTransform: "uppercase", letterSpacing: "0.06em" }}>
            ¿Qué quieres lograr?
          </p>
          <div className="select-options">
            {QUICK_OPTIONS.map(opt => (
              <button key={opt} className="select-btn" onClick={() => onQuickOption(opt)}>
                {opt}
              </button>
            ))}
          </div>
        </Card>
      )}

      {/* Diagnóstico */}
      {result.diagnostico && (
        <Card delay={100} style={{ padding: "26px 30px" }}>
          <SectionLabel icon="🔍" text="Diagnóstico" />
          <p style={{ fontSize: 14, color: "#CBD5E1", lineHeight: 1.90 }}>{result.diagnostico}</p>
        </Card>
      )}

      {/* Oportunidad */}
      {result.oportunidad && (
        <Card delay={150} style={{ padding: "26px 30px" }}>
          <SectionLabel icon="⚡" text="Oportunidad" />
          <p style={{ fontSize: 14, color: "#CBD5E1", lineHeight: 1.90 }}>{result.oportunidad}</p>
        </Card>
      )}

      {/* Plan de Acción */}
      {pasos.length > 0 && (
        <Card delay={200} style={{ padding: "26px 30px" }}>
          <SectionLabel icon="📋" text="Plan de Acción" />
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {pasos.map((p, i) => (
              <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 14, cursor: "pointer" }}
                onClick={() => togglePaso(i)}>
                <div className={`step-circle${p.done ? " done" : ""}`}>
                  {p.done && <span style={{ fontSize: 10, color: "#0B1225", fontWeight: 900 }}>✓</span>}
                </div>
                <div style={{ flex: 1 }}>
                  <p style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.45,
                    color: p.done ? "#475569" : "#F8FAFC",
                    textDecoration: p.done ? "line-through" : "none", transition: "all 0.22s" }}>
                    {p.titulo}
                  </p>
                  {p.desc && (
                    <p style={{ fontSize: 13, color: p.done ? "#334155" : "#94A3B8",
                      lineHeight: 1.65, marginTop: 4, transition: "color 0.22s" }}>
                      {p.desc}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Imagen — tarjeta fija, fuera de los tabs, siempre visible */}
      <Card delay={240} style={{ padding: "26px 30px" }}>
        <SectionLabel icon="🎨" text="Imagen para Redes Sociales" />
        <ImageBlock meta={result.meta} />
      </Card>

      {/* Activos */}
      {(result.post || result.reel || result.oferta || result.whatsapp) && (
        <Card delay={250} style={{ padding: "26px 30px" }}>
          <SectionLabel icon="🗂" text="Activos Listos Para Usar" />
          <div className="tab-bar" style={{ marginBottom: 20 }}>
            {TABS.map(t => (
              <button key={t.key}
                className={`tab-btn ${tab === t.key ? "active" : "inactive"}`}
                onClick={() => setTab(t.key)}>
                {t.label}
              </button>
            ))}
          </div>
          <div key={tab} style={{ animation: "fadeIn 0.22s ease both",
            display: "flex", flexDirection: "column", gap: 12 }}>
            {tab === "contenido" && (<>
              <AssetBlock label="Post para Instagram / Facebook" content={result.post} />
              <AssetBlock label="Guion de Reel"                  content={result.reel} />
            </>)}
            {tab === "captacion" && <AssetBlock label="Oferta de Captación" content={result.oferta}   />}
            {tab === "ventas"    && <AssetBlock label="Mensaje de WhatsApp"  content={result.whatsapp} />}
          </div>
        </Card>
      )}

      {/* Próximo Paso */}
      {result.proximoPaso && (
        <div className="card-orange"
          style={{ padding: "24px 30px", animation: "fadeUp 0.38s cubic-bezier(0.16,1,0.3,1) 300ms both" }}>
          <p style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.13em", textTransform: "uppercase",
            color: "#F97316", marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>
            <span>→</span> Próximo Paso
          </p>
          <p style={{ fontSize: 15, color: "#F8FAFC", lineHeight: 1.80, fontWeight: 500 }}>
            {result.proximoPaso}
          </p>
        </div>
      )}

      {/* Footer */}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, marginTop: 6 }}>
        <button onClick={onReset}
          style={{ fontSize: 12, color: "#334155", background: "none", border: "none",
            cursor: "pointer", padding: "8px 16px", fontFamily: "inherit", transition: "color 0.15s" }}
          onMouseOver={e => (e.currentTarget.style.color = "#60A5FA")}
          onMouseOut={e => (e.currentTarget.style.color = "#334155")}>
          ← Nueva consulta
        </button>
        <p style={{ fontSize: 11, color: "#1E293B" }}>
          Mini Sistema Creador IA · Tu Primer Empleado IA
        </p>
      </div>
    </main>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Root
// ─────────────────────────────────────────────────────────────────────────────

export default function Home() {
  const [input,      setInput]      = useState("");
  const [phase,      setPhase]      = useState<Phase>("idle");
  const [initialMsg, setInitialMsg] = useState("");
  const [detected,   setDetected]   = useState<Collected>({});
  const [finalMsg,   setFinalMsg]   = useState("");
  const [result,     setResult]     = useState<Result | null>(null);

  // Paso 1: usuario envía su descripción
  function handleIdleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim()) return;

    const msg = input.trim();
    setInitialMsg(msg);
    setInput("");

    const det = detect(msg);
    setDetected(det);

    // ¿Necesita el sistema más info?
    const needsMore = ALL_GROUPS.some(g => !det[g.key]);
    if (needsMore) {
      setPhase("collecting");
    } else {
      // Tiene todo — ir directo a loading
      const full = buildPrompt(msg, det);
      setFinalMsg(full);
      setPhase("loading");
      callAI(full, msg);
    }
  }

  // Paso 2: usuario completó selecciones
  function handleCollectingComplete(collected: Collected) {
    const full = buildPrompt(initialMsg, collected);
    setFinalMsg(full);
    setPhase("loading");
    callAI(full, initialMsg);
  }

  // Llamada al backend
  async function callAI(prompt: string, original: string) {
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: prompt }] }),
      });
      const reader = res.body!.getReader();
      const dec = new TextDecoder();
      let full = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        full += dec.decode(value);
      }
      setResult(parseAll(full, original));
      setPhase("done");
    } catch {
      setPhase("idle");
    }
  }

  function reset() {
    setPhase("idle");
    setInput("");
    setInitialMsg("");
    setDetected({});
    setFinalMsg("");
    setResult(null);
    // El estado de ImageBlock, tab y pasos vive en PhaseDone
    // y se destruye automáticamente al desmontar el componente.
  }

  function handleQuickOption(opt: string) {
    // Combina el mensaje original con la opción elegida y relanza
    const combined = `${finalMsg} Específicamente quiero: ${opt}.`;
    setPhase("loading");
    setResult(null);
    callAI(combined, initialMsg);
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <AppHeader onReset={reset} showReset={phase === "done" || phase === "collecting"} />

      {phase === "idle" && (
        <PhaseIdle input={input} setInput={setInput} onSubmit={handleIdleSubmit} />
      )}

      {phase === "collecting" && (
        <PhaseCollecting
          initialMsg={initialMsg}
          detected={detected}
          onComplete={handleCollectingComplete}
        />
      )}

      {phase === "loading" && (
        <PhaseLoading preview={finalMsg || initialMsg} />
      )}

      {phase === "done" && result && (
        <PhaseDone result={result} onReset={reset} onQuickOption={handleQuickOption} />
      )}
    </div>
  );
}
