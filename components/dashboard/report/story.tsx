// Peças visuais dos relatórios em imagem 9:16 (formato de story, 1080×1920).
// Estilos inline: o documento é capturado com html2canvas, fora da tela.

import { forwardRef } from "react";

export const LARGURA_STORY = 1080;
export const ALTURA_STORY = 1920;

export const CORES = {
  fundo: "#151515",
  cartao: "#1d1d1c",
  borda: "rgba(245,244,236,0.09)",
  texto: "#f5f4ec",
  suave: "rgba(245,244,236,0.64)",
  fraco: "rgba(245,244,236,0.4)",
  destaque: "#fad214",
  azul: "#6fb3ff",
  verde: "#5fd49a",
  vermelho: "#ff6f70",
};

interface StoryFrameProps {
  titulo: string;
  cliente: string;
  segmento: string;
  subtitulo: string;
  geradoEm: string;
  children: React.ReactNode;
}

export const StoryFrame = forwardRef<HTMLDivElement, StoryFrameProps>(function StoryFrame(
  { titulo, cliente, segmento, subtitulo, geradoEm, children },
  ref,
) {
  return (
    <div
      ref={ref}
      style={{
        width: LARGURA_STORY,
        height: ALTURA_STORY,
        overflow: "hidden",
        boxSizing: "border-box",
        padding: "64px 72px 56px",
        display: "flex",
        flexDirection: "column",
        position: "relative",
        fontFamily: "var(--font-body)",
        color: CORES.texto,
        background: `radial-gradient(120% 60% at 100% 0%, rgba(250,210,20,0.10), transparent 60%), ${CORES.fundo}`,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 40 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" style={{ height: 52, width: "auto", opacity: 0.95 }} />
        <span
          style={{
            fontSize: 24,
            fontWeight: 600,
            color: CORES.fundo,
            background: CORES.destaque,
            borderRadius: 999,
            padding: "10px 24px",
            letterSpacing: "0.01em",
          }}
        >
          {titulo}
        </span>
      </div>

      <div style={{ marginBottom: 36 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
          <h1 style={{ fontSize: 58, fontWeight: 600, margin: 0, lineHeight: 1.05, letterSpacing: "-0.02em" }}>
            {cliente}
          </h1>
          <span
            style={{
              fontSize: 22,
              color: CORES.suave,
              border: `1px solid ${CORES.borda}`,
              borderRadius: 999,
              padding: "6px 18px",
            }}
          >
            {segmento}
          </span>
        </div>
        <p style={{ margin: "12px 0 0", fontSize: 27, color: CORES.suave }}>{subtitulo}</p>
      </div>

      <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 28, minHeight: 0 }}>{children}</div>

      <div
        style={{
          marginTop: 24,
          display: "flex",
          justifyContent: "space-between",
          fontSize: 20,
          color: CORES.fraco,
        }}
      >
        <span>Painel de Leads</span>
        <span>Gerado em {geradoEm}</span>
      </div>
    </div>
  );
});

export function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 16 }}>
        <span style={{ width: 12, height: 12, borderRadius: 999, background: CORES.destaque }} />
        <h2 style={{ fontSize: 30, fontWeight: 600, margin: 0 }}>{titulo}</h2>
      </div>
      {children}
    </div>
  );
}

export function Cartao({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div
      style={{
        background: CORES.cartao,
        border: `1px solid ${CORES.borda}`,
        borderRadius: 32,
        padding: 32,
        boxSizing: "border-box",
        ...style,
      }}
    >
      {children}
    </div>
  );
}

// Variação em relação ao período anterior. `bom` diz se subir é bom.
export function Variacao({ valor, unidade = "%", bom = true }: { valor: number | null; unidade?: string; bom?: boolean }) {
  if (valor === null || !Number.isFinite(valor)) return null;
  const arredondado = Math.round(valor * 10) / 10;
  const positivo = arredondado > 0;
  const neutro = arredondado === 0;
  const cor = neutro ? CORES.fraco : positivo === bom ? CORES.verde : CORES.vermelho;
  const sinal = positivo ? "+" : "";
  return (
    <span style={{ fontSize: 20, fontWeight: 500, color: cor }}>
      {neutro ? "=" : positivo ? "▲" : "▼"} {sinal}
      {arredondado.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}
      {unidade === "%" ? "%" : ` ${unidade}`}
    </span>
  );
}

export function Kpi({
  rotulo,
  valor,
  detalhe,
  variacao,
  grande,
  cor,
}: {
  rotulo: string;
  valor: string;
  detalhe?: React.ReactNode;
  variacao?: React.ReactNode;
  grande?: boolean;
  cor?: string;
}) {
  return (
    <Cartao style={{ flex: 1, padding: grande ? 30 : 24 }}>
      <div style={{ fontSize: grande ? 24 : 21, color: CORES.suave }}>{rotulo}</div>
      <div
        style={{
          marginTop: 12,
          fontSize: grande ? 58 : 40,
          fontWeight: 600,
          lineHeight: 1,
          letterSpacing: "-0.02em",
          color: cor ?? CORES.texto,
        }}
      >
        {valor}
      </div>
      {(detalhe || variacao) && (
        <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
          {variacao}
          {detalhe && <span style={{ fontSize: 19, color: CORES.fraco }}>{detalhe}</span>}
        </div>
      )}
    </Cartao>
  );
}

export function BarrasHorizontais({
  itens,
  formatar,
  cor = CORES.destaque,
  vazio = "Sem dados no período.",
}: {
  itens: { rotulo: string; valor: number; detalhe?: string }[];
  formatar: (v: number) => string;
  cor?: string;
  vazio?: string;
}) {
  if (!itens.length) {
    return (
      <Cartao>
        <p style={{ margin: 0, fontSize: 22, color: CORES.fraco, textAlign: "center" }}>{vazio}</p>
      </Cartao>
    );
  }
  const max = Math.max(...itens.map((i) => i.valor), 1);
  return (
    <Cartao>
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        {itens.map((item) => (
          <div key={item.rotulo}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 16,
                fontSize: 23,
                marginBottom: 8,
                color: CORES.suave,
              }}
            >
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.rotulo}</span>
              <span style={{ color: CORES.texto, fontWeight: 600, whiteSpace: "nowrap" }}>
                {formatar(item.valor)}
                {item.detalhe && (
                  <span style={{ marginLeft: 10, fontWeight: 400, color: CORES.fraco }}>{item.detalhe}</span>
                )}
              </span>
            </div>
            <div style={{ height: 12, background: "rgba(255,255,255,0.05)", borderRadius: 999, overflow: "hidden" }}>
              <div
                style={{
                  height: "100%",
                  width: `${Math.max((item.valor / max) * 100, 1.5)}%`,
                  background: cor,
                  borderRadius: 999,
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </Cartao>
  );
}
