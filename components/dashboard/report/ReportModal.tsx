"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { DateRangePicker, type DateRangePreset } from "@/components/ui/DateRangePicker";
import { Button } from "@/components/ui/Button";
import type { Periodo } from "@/lib/metrics";
import { addDaysISO, hojeISO } from "@/lib/format";

export type TipoRelatorio = "comercial" | "trafego";

interface ReportModalProps {
  open: boolean;
  onClose: () => void;
  vendedores: string[];
  // Relatório de tráfego só existe com a conta do Meta configurada.
  trafegoDisponivel: boolean;
  onConfirmar: (params: { tipo: TipoRelatorio; vendedor: string; periodo: Periodo }) => void;
  gerando: boolean;
}

const TODOS_VENDEDORES = "__todos__";

function periodoPadrao(): Periodo {
  const hoje = hojeISO();
  return { inicio: addDaysISO(hoje, -29), fim: hoje };
}

function presetsRelatorio(): DateRangePreset[] {
  const hoje = hojeISO();
  return [
    { rotulo: "Ontem", periodo: { inicio: addDaysISO(hoje, -1), fim: addDaysISO(hoje, -1) } },
    { rotulo: "Últimos 7 dias", periodo: { inicio: addDaysISO(hoje, -6), fim: hoje } },
    { rotulo: "Últimos 30 dias", periodo: { inicio: addDaysISO(hoje, -29), fim: hoje } },
    { rotulo: "Este mês", periodo: { inicio: `${hoje.slice(0, 7)}-01`, fim: hoje } },
    { rotulo: "Este ano", periodo: { inicio: `${hoje.slice(0, 4)}-01-01`, fim: hoje } },
  ];
}

export function ReportModal({ open, onClose, vendedores, trafegoDisponivel, onConfirmar, gerando }: ReportModalProps) {
  const [tipo, setTipo] = useState<TipoRelatorio>("comercial");
  const [vendedor, setVendedor] = useState(TODOS_VENDEDORES);
  const [periodo, setPeriodo] = useState<Periodo>(periodoPadrao());

  const tipoEfetivo: TipoRelatorio = trafegoDisponivel ? tipo : "comercial";

  const opcoesTipo = [
    { value: "comercial", label: "Comercial (leads e funil)" },
    ...(trafegoDisponivel ? [{ value: "trafego", label: "Tráfego pago (Meta Ads)" }] : []),
  ];
  const opcoesVendedor = [
    { value: TODOS_VENDEDORES, label: "Todos os vendedores" },
    ...vendedores.map((v) => ({ value: v, label: v })),
  ];

  const fechar = () => {
    if (gerando) return;
    onClose();
  };

  const confirmar = () => {
    onConfirmar({
      tipo: tipoEfetivo,
      vendedor: vendedor === TODOS_VENDEDORES ? "" : vendedor,
      periodo,
    });
  };

  return (
    <Modal
      open={open}
      onClose={fechar}
      title="Gerar relatório"
      description="Baixe uma imagem no formato de story (9:16) com as principais métricas do período."
      width={440}
    >
      <div className="flex flex-col gap-5">
        <Select label="Relatório" options={opcoesTipo} value={tipoEfetivo} onChange={(v) => setTipo(v as TipoRelatorio)} />
        {tipoEfetivo === "comercial" && (
          <Select label="Vendedor" options={opcoesVendedor} value={vendedor} onChange={setVendedor} />
        )}
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-[var(--color-text-muted)]">Período</span>
          <DateRangePicker value={periodo} onChange={(p) => p && setPeriodo(p)} presets={presetsRelatorio()} />
        </div>

        <div className="mt-2 flex justify-end gap-3">
          <Button type="button" variant="ghost" onClick={fechar} disabled={gerando}>
            Cancelar
          </Button>
          <Button type="button" variant="primary" onClick={confirmar} disabled={gerando}>
            {gerando ? "Gerando imagem…" : "Gerar imagem"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
