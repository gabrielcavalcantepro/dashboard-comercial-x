import { NextResponse } from "next/server";
import { atualizarCliente, buscarCliente, paraClientePublico, removerCliente } from "@/lib/db";
import { lerPlanilhaDeComparecimentos } from "@/lib/comparecimentos";
import { buscarFunil, funilDoCliente } from "@/lib/alfa";
import { buscarValoresPlanilha, extrairSheetId, validarCabecalho } from "@/lib/sheets";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const cliente = await buscarCliente(id);
  if (!cliente) {
    return NextResponse.json({ erro: "Cliente não encontrado." }, { status: 404 });
  }
  return NextResponse.json({ cliente: paraClientePublico(cliente) });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const cliente = await buscarCliente(id);
  if (!cliente) {
    return NextResponse.json({ erro: "Cliente não encontrado." }, { status: 404 });
  }

  let body: {
    nome?: string;
    segmento?: string;
    linkPlanilha?: string;
    alfaPipelineId?: string | null;
    metaAdAccountId?: string;
    metaAccessToken?: string;
    linkComparecimentos?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { erro: "Não foi possível ler os dados enviados." },
      { status: 400 },
    );
  }

  const nome = (body.nome ?? "").trim();
  const segmento = (body.segmento ?? "").trim();
  const linkPlanilha = (body.linkPlanilha ?? "").trim();
  const metaAdAccountId = (body.metaAdAccountId ?? "").trim();
  const metaAccessToken = (body.metaAccessToken ?? "").trim();
  const linkComparecimentos = (body.linkComparecimentos ?? "").trim();

  if (!nome) {
    return NextResponse.json({ erro: "Informe o nome do cliente." }, { status: 400 });
  }
  if (!segmento) {
    return NextResponse.json({ erro: "Informe o segmento do cliente." }, { status: 400 });
  }

  const alfaPipelineId = (body.alfaPipelineId ?? "").trim() || null;
  if (!linkPlanilha && alfaPipelineId === null) {
    return NextResponse.json(
      { erro: "Escolha um funil do Alfa CRM ou informe o link da planilha." },
      { status: 400 },
    );
  }

  // A planilha é opcional quando o cliente já tem funil no Alfa CRM.
  const sheetId = linkPlanilha ? extrairSheetId(linkPlanilha) : null;
  if (linkPlanilha && !sheetId) {
    return NextResponse.json(
      { erro: "Não conseguimos identificar o ID da planilha nesse link. Cole o link completo do Google Sheets." },
      { status: 400 },
    );
  }

  // Só reconsulta o Alfa CRM e o Google Sheets se o funil ou a planilha
  // mudaram — trocar apenas nome/segmento não deveria depender dessas APIs
  // estarem disponíveis. O funil achado pelo nome do cliente (ainda não
  // gravado) também conta como "sem mudança".
  const funilAtual = await funilDoCliente(cliente);
  const funilMudou = alfaPipelineId !== funilAtual;
  if (alfaPipelineId !== null && funilMudou) {
    const funil = await buscarFunil(alfaPipelineId);
    if (!funil.ok) {
      return NextResponse.json({ erro: funil.mensagem }, { status: 422 });
    }
  }

  if (sheetId && sheetId !== cliente.sheetId) {
    const resultado = await buscarValoresPlanilha(sheetId, cliente.abaNome);
    if (!resultado.ok) {
      return NextResponse.json({ erro: resultado.mensagem }, { status: 422 });
    }
    const validacao = validarCabecalho(resultado.cabecalho);
    if (!validacao.ok) {
      return NextResponse.json({ erro: validacao.mensagem }, { status: 422 });
    }
  }

  const planilhaComparecimentosId = linkComparecimentos ? extrairSheetId(linkComparecimentos) : null;
  if (linkComparecimentos && !planilhaComparecimentosId) {
    return NextResponse.json(
      { erro: "Não conseguimos identificar o ID da planilha de acompanhamento nesse link. Cole o link completo do Google Sheets." },
      { status: 400 },
    );
  }
  const comparecimentosMudou = planilhaComparecimentosId !== cliente.planilhaComparecimentosId;
  if (planilhaComparecimentosId && comparecimentosMudou) {
    const leitura = await lerPlanilhaDeComparecimentos(planilhaComparecimentosId);
    if (!leitura.ok) {
      return NextResponse.json({ erro: leitura.mensagem }, { status: 422 });
    }
  }

  let atualizado;
  try {
    atualizado = await atualizarCliente(id, {
      nome,
      segmento,
      sheetId,
      // Só grava quando muda: trocar outros campos não depende das colunas novas.
      alfaPipelineId: funilMudou ? alfaPipelineId : undefined,
      metaAdAccountId,
      metaAccessToken,
      planilhaComparecimentosId: comparecimentosMudou ? planilhaComparecimentosId : undefined,
    });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 500 });
  }
  return NextResponse.json({ cliente: atualizado ? paraClientePublico(atualizado) : null });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  await removerCliente(id);
  return NextResponse.json({ ok: true });
}
