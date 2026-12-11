import { NextResponse } from "next/server";
import { buscarClientePorPlanilhaComparecimentos } from "@/lib/db";
import { atualizarLead, buscarFunil, buscarLeadsPorTermo, etapaPorNome, funilDoCliente, lancarValor } from "@/lib/alfa";

export async function GET() {
  return NextResponse.json({ secret: process.env.SHEETS_WEBHOOK_SECRET ?? "" });
}

function normalizar(texto: string) {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

const NOMES_COMPARECEU = ["compareceu", "comparecidos", "comparecido"];
const NOMES_CONVERTIDO = ["convertidos", "convertido"];
const NOMES_AGENDADO = ["agendados", "agendado"];

function parseValor(texto: string): number {
  return parseFloat((texto ?? "0").replace(/[^\d,]/g, "").replace(",", ".")) || 0;
}

export async function POST(req: Request) {
  const secret = process.env.SHEETS_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json({ erro: "SHEETS_WEBHOOK_SECRET não configurado no servidor." }, { status: 500 });
  }
  if (req.headers.get("Authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ erro: "Não autorizado." }, { status: 401 });
  }

  let body: { sheetId?: string; phone?: string; procedimento?: string; valor?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ erro: "JSON inválido." }, { status: 400 });
  }

  const { sheetId, phone, procedimento, valor } = body;
  if (!sheetId || !phone) {
    return NextResponse.json({ erro: "sheetId e phone são obrigatórios." }, { status: 400 });
  }

  const cliente = await buscarClientePorPlanilhaComparecimentos(sheetId);
  if (!cliente) {
    return NextResponse.json({ erro: "Nenhum cliente configurado com essa planilha." }, { status: 404 });
  }
  const funilId = await funilDoCliente(cliente);
  if (!funilId) {
    return NextResponse.json(
      { erro: `Cliente "${cliente.nome}" não tem funil do Alfa CRM configurado.` },
      { status: 422 },
    );
  }

  const funilRes = await buscarFunil(funilId);
  if (!funilRes.ok) {
    return NextResponse.json({ erro: `Alfa CRM: ${funilRes.mensagem}` }, { status: 502 });
  }
  const funil = funilRes.dados;

  const temProcedimento = !!procedimento?.trim();
  const temValor = !!valor?.trim();
  const moverParaConvertido = temProcedimento && temValor;

  const etapaCompareceu = etapaPorNome(funil, NOMES_COMPARECEU);
  if (!etapaCompareceu) {
    return NextResponse.json(
      { erro: `Funil "${funil.name}" não tem etapa "Compareceu". Renomeie uma etapa para "Compareceu" ou "Comparecidos".` },
      { status: 422 },
    );
  }
  const etapaConvertido = etapaPorNome(funil, NOMES_CONVERTIDO);
  const etapaAlvo = moverParaConvertido && etapaConvertido ? etapaConvertido : etapaCompareceu;

  // Busca pelos últimos 8 dígitos (o 9º dígito do celular nem sempre vem).
  const searchTerm = phone.replace(/\D/g, "").slice(-8);
  const leadsRes = await buscarLeadsPorTermo(searchTerm);
  if (!leadsRes.ok) {
    return NextResponse.json({ erro: `Alfa CRM: ${leadsRes.mensagem}` }, { status: 502 });
  }
  const etapasDoFunil = new Set(funil.stages.map((s) => s.id));
  const candidatos = leadsRes.dados.filter(
    (l) => l.stageId && etapasDoFunil.has(l.stageId) && (l.phone ?? "").replace(/\D/g, "").endsWith(searchTerm),
  );
  if (!candidatos.length) {
    return NextResponse.json(
      { status: "not_found", searchTerm, pipeline: funil.name, cliente: cliente.nome },
      { status: 404 },
    );
  }

  const agendadoIds = new Set(funil.stages.filter((s) => NOMES_AGENDADO.includes(normalizar(s.name))).map((s) => s.id));
  const lead = candidatos.find((l) => agendadoIds.has(l.stageId!)) ?? candidatos[0];

  const valorNumerico = parseValor(valor ?? "0");
  const procedimentoTexto =
    temProcedimento && valorNumerico > 0
      ? `${procedimento!.trim()} — R$ ${valorNumerico.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
      : temProcedimento
        ? procedimento!.trim()
        : undefined;

  // O Alfa não tem campo de procedimento: ele vai para as observações do
  // lead (sem repetir) e para a nota do valor lançado.
  const linhaProcedimento = procedimentoTexto ? `Procedimento: ${procedimentoTexto}` : null;
  const notasAtuais = lead.notes ?? "";
  const notas =
    linhaProcedimento && !notasAtuais.includes(linhaProcedimento)
      ? [notasAtuais, linhaProcedimento].filter(Boolean).join("\n")
      : undefined;

  const atualizacaoRes = await atualizarLead(lead.id, {
    stageId: etapaAlvo.id,
    ...(notas !== undefined ? { notes: notas } : {}),
  });
  if (!atualizacaoRes.ok) {
    return NextResponse.json({ erro: `Alfa CRM: ${atualizacaoRes.mensagem}` }, { status: 502 });
  }
  if (valorNumerico > 0) {
    const valorRes = await lancarValor(lead.id, valorNumerico, procedimentoTexto);
    if (!valorRes.ok) {
      return NextResponse.json({ erro: `Alfa CRM (valor): ${valorRes.mensagem}` }, { status: 502 });
    }
  }

  return NextResponse.json({
    status: "ok",
    leadId: lead.id,
    leadNome: lead.name,
    etapa: etapaAlvo.name,
    procedimento: procedimentoTexto ?? null,
    valor: valorNumerico,
    pipeline: funil.name,
    cliente: cliente.nome,
  });
}
