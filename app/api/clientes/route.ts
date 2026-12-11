import { NextResponse } from "next/server";
import { criarCliente, listarClientes, paraClientePublico } from "@/lib/db";
import { lerPlanilhaDeComparecimentos } from "@/lib/comparecimentos";
import { buscarFunil } from "@/lib/alfa";
import { buscarValoresPlanilha, extrairSheetId, validarCabecalho } from "@/lib/sheets";
import type { NovoClienteInput } from "@/lib/types";

export async function GET() {
  const clientes = await listarClientes();
  return NextResponse.json({ clientes: clientes.map(paraClientePublico) });
}

export async function POST(req: Request) {
  let body: NovoClienteInput;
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
  const abaNome = (body.abaNome ?? "Leads").trim() || "Leads";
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
  let sheetId: string | null = null;
  if (linkPlanilha) {
    sheetId = extrairSheetId(linkPlanilha);
    if (!sheetId) {
      return NextResponse.json(
        { erro: "Não conseguimos identificar o ID da planilha nesse link. Cole o link completo do Google Sheets." },
        { status: 400 },
      );
    }

    const resultado = await buscarValoresPlanilha(sheetId, abaNome);
    if (!resultado.ok) {
      return NextResponse.json({ erro: resultado.mensagem }, { status: 422 });
    }

    const validacao = validarCabecalho(resultado.cabecalho);
    if (!validacao.ok) {
      return NextResponse.json({ erro: validacao.mensagem }, { status: 422 });
    }
  }

  if (alfaPipelineId !== null) {
    const funil = await buscarFunil(alfaPipelineId);
    if (!funil.ok) {
      return NextResponse.json({ erro: funil.mensagem }, { status: 422 });
    }
  }

  let planilhaComparecimentosId: string | null = null;
  if (linkComparecimentos) {
    planilhaComparecimentosId = extrairSheetId(linkComparecimentos);
    if (!planilhaComparecimentosId) {
      return NextResponse.json(
        { erro: "Não conseguimos identificar o ID da planilha de acompanhamento nesse link. Cole o link completo do Google Sheets." },
        { status: 400 },
      );
    }
    const leitura = await lerPlanilhaDeComparecimentos(planilhaComparecimentosId);
    if (!leitura.ok) {
      return NextResponse.json({ erro: leitura.mensagem }, { status: 422 });
    }
  }

  let cliente;
  try {
    cliente = await criarCliente({
    nome,
    segmento,
    linkPlanilha,
    abaNome,
    sheetId,
    alfaPipelineId,
    metaAdAccountId,
    metaAccessToken,
    planilhaComparecimentosId,
    });
  } catch (e) {
    return NextResponse.json({ erro: (e as Error).message }, { status: 500 });
  }
  return NextResponse.json({ cliente: paraClientePublico(cliente) }, { status: 201 });
}
