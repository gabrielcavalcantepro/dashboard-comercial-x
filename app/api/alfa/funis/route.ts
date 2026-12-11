import { NextResponse } from "next/server";
import { funilDoCliente, listarFunis } from "@/lib/alfa";

export const dynamic = "force-dynamic";

// Funis do Kanban do Alfa CRM, para o seletor do cadastro de cliente. Com
// ?nome=, sugere o funil que tem o nome do cliente (ver funilDoCliente).
export async function GET(req: Request) {
  const resultado = await listarFunis();
  if (!resultado.ok) {
    return NextResponse.json({ erro: resultado.mensagem }, { status: 502 });
  }
  const nome = new URL(req.url).searchParams.get("nome");
  const sugerido = nome ? await funilDoCliente({ nome, alfaPipelineId: null }) : null;
  return NextResponse.json({
    funis: resultado.dados.map((f) => ({ id: f.id, nome: f.name })),
    sugerido,
  });
}
