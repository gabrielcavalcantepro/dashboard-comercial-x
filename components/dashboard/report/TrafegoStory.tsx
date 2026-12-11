import { forwardRef } from "react";
import type { AdsData, MetaInsightsAgregado } from "@/lib/meta-types";
import { variacaoPontos, variacaoRelativa } from "@/lib/metrics";
import { formatCurrency, formatDayMonthShort, formatNumber, formatPercent } from "@/lib/format";
import { BarrasHorizontais, Cartao, CORES, Kpi, Secao, StoryFrame, Variacao } from "./story";

export interface TrafegoStoryProps {
  cliente: string;
  segmento: string;
  periodoLabel: string;
  geradoEmLabel: string;
  dados: AdsData;
}

const ALTURA_GRAFICO = 170;

// Relatório de tráfego pago em imagem 9:16: só as métricas da conta do Meta.
export const TrafegoStory = forwardRef<HTMLDivElement, TrafegoStoryProps>(function TrafegoStory(
  { cliente, segmento, periodoLabel, geradoEmLabel, dados },
  ref,
) {
  const a = dados.agregado;
  const ant = dados.agregadoAnterior;
  const rel = (chave: keyof MetaInsightsAgregado) =>
    ant ? variacaoRelativa(a[chave] as number | null, ant[chave] as number | null) : null;

  const dias = dados.diario;
  const maxGasto = Math.max(...dias.map((d) => d.spend), 1);
  const mediaDiaria = dias.length ? a.spend / dias.length : null;
  const rotulosEixo = dias.length
    ? [dias[0], dias[Math.floor((dias.length - 1) / 2)], dias[dias.length - 1]].filter(
        (d, i, arr) => arr.findIndex((x) => x.data === d.data) === i,
      )
    : [];

  const campanhas = [...dados.porCampanha].sort((x, y) => y.spend - x.spend).slice(0, 3);

  return (
    <StoryFrame
      ref={ref}
      titulo="Relatório de tráfego"
      cliente={cliente}
      segmento={segmento}
      subtitulo={`${periodoLabel} · Meta Ads`}
      geradoEm={geradoEmLabel}
    >
      <Secao titulo="Resultados">
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ display: "flex", gap: 20 }}>
            <Kpi
              grande
              rotulo="Investimento"
              valor={formatCurrency(a.spend)}
              variacao={<Variacao valor={rel("spend")} />}
            />
            <Kpi
              grande
              rotulo="Conversas"
              valor={formatNumber(a.conversas)}
              cor={CORES.destaque}
              variacao={<Variacao valor={rel("conversas")} />}
            />
          </div>
          <div style={{ display: "flex", gap: 20 }}>
            <Kpi
              rotulo="Custo por conversa"
              valor={a.custoPorConversa !== null ? formatCurrency(a.custoPorConversa, true) : "—"}
              variacao={<Variacao valor={rel("custoPorConversa")} bom={false} />}
            />
            <Kpi rotulo="Impressões" valor={formatNumber(a.impressions)} variacao={<Variacao valor={rel("impressions")} />} />
            <Kpi rotulo="Cliques no link" valor={formatNumber(a.clicks)} variacao={<Variacao valor={rel("clicks")} />} />
          </div>
          <div style={{ display: "flex", gap: 20 }}>
            <Kpi
              rotulo="CTR"
              valor={formatPercent(a.ctr, 2)}
              variacao={<Variacao valor={ant ? variacaoPontos(a.ctr, ant.ctr) : null} unidade="p.p." />}
            />
            <Kpi rotulo="CPC" valor={formatCurrency(a.cpc, true)} variacao={<Variacao valor={rel("cpc")} bom={false} />} />
            <Kpi rotulo="CPM" valor={formatCurrency(a.cpm, true)} variacao={<Variacao valor={rel("cpm")} bom={false} />} />
          </div>
        </div>
      </Secao>

      <Secao titulo="Investimento diário">
        <Cartao>
          {dias.length ? (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 21, color: CORES.suave, marginBottom: 18 }}>
                <span>Média por dia</span>
                <span style={{ color: CORES.texto, fontWeight: 600 }}>{formatCurrency(mediaDiaria, true)}</span>
              </div>
              <div style={{ display: "flex", alignItems: "flex-end", gap: dias.length > 45 ? 2 : 6, height: ALTURA_GRAFICO }}>
                {dias.map((d) => (
                  <div
                    key={d.data}
                    style={{
                      flex: 1,
                      height: `${Math.max((d.spend / maxGasto) * 100, d.spend > 0 ? 2 : 0.5)}%`,
                      background: d.spend > 0 ? CORES.destaque : "rgba(255,255,255,0.08)",
                      borderRadius: "6px 6px 2px 2px",
                      opacity: d.spend > 0 ? 0.9 : 1,
                    }}
                  />
                ))}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12, fontSize: 19, color: CORES.fraco }}>
                {rotulosEixo.map((d) => (
                  <span key={d.data}>{formatDayMonthShort(d.data)}</span>
                ))}
              </div>
            </>
          ) : (
            <p style={{ margin: 0, fontSize: 22, color: CORES.fraco, textAlign: "center" }}>Sem investimento no período.</p>
          )}
        </Cartao>
      </Secao>

      <Secao titulo="Principais campanhas">
        <BarrasHorizontais
          itens={campanhas.map((c) => ({
            rotulo: c.campaignName,
            valor: c.spend,
            detalhe: c.conversas > 0 ? `${formatNumber(c.conversas)} conv.` : undefined,
          }))}
          formatar={(v) => formatCurrency(v)}
          cor={CORES.azul}
          vazio="Nenhuma campanha com investimento no período."
        />
      </Secao>
    </StoryFrame>
  );
});
