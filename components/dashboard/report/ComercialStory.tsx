import { forwardRef } from "react";
import {
  variacaoPontos,
  variacaoRelativa,
  type ContagemItem,
  type DesistenciaPosQualificacao,
  type EtapaFunil,
  type KpiValues,
} from "@/lib/metrics";
import { formatCurrency, formatNumber, formatPercent } from "@/lib/format";
import { BarrasHorizontais, Cartao, CORES, Kpi, Secao, StoryFrame, Variacao } from "./story";

export interface ComercialStoryProps {
  cliente: string;
  segmento: string;
  vendedorLabel: string;
  periodoLabel: string;
  geradoEmLabel: string;
  kpis: KpiValues;
  kpisAnterior: KpiValues | null;
  funil: EtapaFunil[];
  porFonte: ContagemItem[];
  posQualificacao: DesistenciaPosQualificacao;
}

const CORES_FUNIL = [CORES.fraco, CORES.azul, CORES.destaque, "#7be3a8", "#34d399"];

// Relatório comercial em imagem 9:16: números do funil de leads no período.
export const ComercialStory = forwardRef<HTMLDivElement, ComercialStoryProps>(function ComercialStory(
  { cliente, segmento, vendedorLabel, periodoLabel, geradoEmLabel, kpis, kpisAnterior, funil, porFonte, posQualificacao },
  ref,
) {
  const rel = (atual: number | null, chave: keyof KpiValues) =>
    kpisAnterior ? variacaoRelativa(atual, kpisAnterior[chave] as number | null) : null;
  const pts = (atual: number | null, chave: keyof KpiValues) =>
    kpisAnterior ? variacaoPontos(atual, kpisAnterior[chave] as number | null) : null;
  const ticket = kpis.ticketMedio;

  return (
    <StoryFrame
      ref={ref}
      titulo="Relatório comercial"
      cliente={cliente}
      segmento={segmento}
      subtitulo={`${periodoLabel} · ${vendedorLabel}`}
      geradoEm={geradoEmLabel}
    >
      <Secao titulo="Visão geral">
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ display: "flex", gap: 20 }}>
            <Kpi
              grande
              rotulo="Total de leads"
              valor={formatNumber(kpis.totalLeads)}
              variacao={<Variacao valor={rel(kpis.totalLeads, "totalLeads")} />}
            />
            <Kpi
              grande
              rotulo="Agendamentos"
              valor={formatNumber(kpis.agendamentos)}
              cor={CORES.destaque}
              variacao={<Variacao valor={rel(kpis.agendamentos, "agendamentos")} />}
            />
          </div>
          <div style={{ display: "flex", gap: 20 }}>
            <Kpi
              rotulo="Taxa de qualificação"
              valor={formatPercent(kpis.taxaQualificacao)}
              variacao={<Variacao valor={pts(kpis.taxaQualificacao, "taxaQualificacao")} unidade="p.p." />}
            />
            <Kpi
              rotulo="Taxa de agendamento"
              valor={formatPercent(kpis.taxaAgendamento)}
              variacao={<Variacao valor={pts(kpis.taxaAgendamento, "taxaAgendamento")} unidade="p.p." />}
            />
            <Kpi
              rotulo={ticket !== null ? "Ticket médio" : "Taxa de desistência"}
              valor={ticket !== null ? formatCurrency(ticket) : formatPercent(kpis.taxaDesistencia)}
              variacao={
                ticket !== null ? (
                  <Variacao valor={rel(ticket, "ticketMedio")} />
                ) : (
                  <Variacao valor={pts(kpis.taxaDesistencia, "taxaDesistencia")} unidade="p.p." bom={false} />
                )
              }
            />
          </div>
        </div>
      </Secao>

      <Secao titulo="Funil de conversão">
        <Cartao>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {funil.map((etapa, i) => (
              <div key={etapa.rotulo}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "baseline",
                    fontSize: 24,
                    marginBottom: 8,
                    color: CORES.suave,
                  }}
                >
                  <span>{etapa.rotulo}</span>
                  <span>
                    <strong style={{ color: CORES.texto, fontSize: 30 }}>{formatNumber(etapa.valor)}</strong>
                    <span style={{ marginLeft: 12, color: CORES.fraco, fontSize: 21 }}>
                      {formatPercent(etapa.percentualDoTotal, 0)}
                    </span>
                  </span>
                </div>
                <div style={{ height: 22, background: "rgba(255,255,255,0.04)", borderRadius: 10, overflow: "hidden" }}>
                  <div
                    style={{
                      height: "100%",
                      width: `${Math.max(etapa.percentualDoTotal, 1.5)}%`,
                      background: CORES_FUNIL[i] ?? CORES.destaque,
                      borderRadius: 10,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Cartao>
      </Secao>

      <div style={{ display: "flex", gap: 20 }}>
        <div style={{ flex: 1.35, minWidth: 0 }}>
          <Secao titulo="Leads por fonte">
            <BarrasHorizontais
              itens={porFonte.slice(0, 3).map((f) => ({ rotulo: f.chave, valor: f.total }))}
              formatar={formatNumber}
              cor={CORES.azul}
            />
          </Secao>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Secao titulo="Desistência">
            <div
              style={{
                background: "linear-gradient(155deg, rgba(255,111,112,0.14), rgba(255,111,112,0.03))",
                border: "1px solid rgba(255,111,112,0.32)",
                borderRadius: 32,
                padding: 30,
              }}
            >
              <div style={{ fontSize: 21, color: CORES.vermelho, fontWeight: 500 }}>Após a qualificação</div>
              <div style={{ fontSize: 58, fontWeight: 600, color: CORES.vermelho, lineHeight: 1, margin: "14px 0" }}>
                {formatPercent(posQualificacao.taxa, 0)}
              </div>
              <div style={{ fontSize: 20, color: CORES.suave }}>
                {formatNumber(posQualificacao.qualificadosDesistiram)} de{" "}
                {formatNumber(posQualificacao.totalQualificados)} qualificados desistiram
              </div>
            </div>
          </Secao>
        </div>
      </div>
    </StoryFrame>
  );
});
