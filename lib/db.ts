import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Cliente, ClientePublico, NovoClienteInput } from "./types";

declare global {
  var __supabaseClient: SupabaseClient | undefined;
}

function getClient(): SupabaseClient {
  if (global.__supabaseClient) return global.__supabaseClient;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY precisam estar configurados (veja .env.example).",
    );
  }

  global.__supabaseClient = createClient(url, key, {
    auth: { persistSession: false },
  });
  return global.__supabaseClient;
}

interface ClienteRow {
  id: string;
  nome: string;
  segmento: string;
  sheet_id: string | null;
  aba_nome: string;
  alfa_pipeline_id?: string | null;
  criado_em: string;
  meta_ad_account_id: string | null;
  meta_access_token: string | null;
  planilha_comparecimentos_id?: string | null;
}

function paraCliente(row: ClienteRow): Cliente {
  return {
    id: row.id,
    nome: row.nome,
    segmento: row.segmento,
    sheetId: row.sheet_id,
    abaNome: row.aba_nome,
    alfaPipelineId: row.alfa_pipeline_id ?? null,
    criadoEm: row.criado_em,
    metaAdAccountId: row.meta_ad_account_id,
    metaAccessToken: row.meta_access_token,
    planilhaComparecimentosId: row.planilha_comparecimentos_id ?? null,
  };
}

// Use isto (nunca o Cliente cru) em qualquer lugar que a resposta vá para
// o navegador — Server Component props ou JSON de rota de API.
export function paraClientePublico(cliente: Cliente): ClientePublico {
  const { metaAccessToken, ...resto } = cliente;
  return { ...resto, temTokenConfigurado: Boolean(metaAccessToken) };
}

// Coluna nova ainda não criada no banco (ver supabase/schema.sql).
function explicarErroDeColuna(error: { code?: string; message: string }): Error {
  if (error.code === "42703" || /alfa_pipeline_id/.test(error.message)) {
    return new Error(
      "O banco ainda não tem a coluna do funil do Alfa CRM. Rode o trecho do Alfa CRM de supabase/schema.sql no SQL Editor do Supabase.",
    );
  }
  return new Error(error.message);
}

export async function listarClientes(): Promise<Cliente[]> {
  const { data, error } = await getClient()
    .from("clientes")
    .select("*")
    .order("criado_em", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(paraCliente);
}

export async function buscarCliente(id: string): Promise<Cliente | null> {
  const { data, error } = await getClient()
    .from("clientes")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data ? paraCliente(data) : null;
}

export async function criarCliente(
  input: NovoClienteInput & { sheetId: string | null; planilhaComparecimentosId: string | null },
): Promise<Cliente> {
  const { data, error } = await getClient()
    .from("clientes")
    .insert({
      // Só envia a coluna quando preenchida: funciona mesmo antes de ela
      // existir no banco (ver supabase/schema.sql).
      ...(input.planilhaComparecimentosId ? { planilha_comparecimentos_id: input.planilhaComparecimentosId } : {}),
      nome: input.nome.trim(),
      segmento: input.segmento.trim(),
      sheet_id: input.sheetId,
      aba_nome: input.abaNome.trim() || "Leads",
      ...(input.alfaPipelineId ? { alfa_pipeline_id: input.alfaPipelineId } : {}),
      meta_ad_account_id: input.metaAdAccountId?.trim() || null,
      meta_access_token: input.metaAccessToken?.trim() || null,
    })
    .select()
    .single();
  if (error) throw explicarErroDeColuna(error);
  return paraCliente(data);
}

export async function atualizarCliente(
  id: string,
  dados: {
    nome: string;
    segmento: string;
    sheetId: string | null;
    // undefined = sem alteração (as duas colunas podem ainda não existir no banco).
    alfaPipelineId?: string | null;
    metaAdAccountId?: string;
    metaAccessToken?: string;
    planilhaComparecimentosId?: string | null;
  },
): Promise<Cliente | null> {
  const update: Record<string, unknown> = {
    nome: dados.nome.trim(),
    segmento: dados.segmento.trim(),
    sheet_id: dados.sheetId,
    meta_ad_account_id: dados.metaAdAccountId?.trim() || null,
  };
  // O token nunca volta pro navegador (ver ClientePublico), então o campo
  // no formulário de edição fica sempre vazio — "vazio" aqui significa
  // "sem alteração", não "remover o token já salvo".
  if (dados.metaAccessToken?.trim()) {
    update.meta_access_token = dados.metaAccessToken.trim();
  }
  if (dados.alfaPipelineId !== undefined) {
    update.alfa_pipeline_id = dados.alfaPipelineId;
  }
  if (dados.planilhaComparecimentosId !== undefined) {
    update.planilha_comparecimentos_id = dados.planilhaComparecimentosId;
  }

  const { data, error } = await getClient()
    .from("clientes")
    .update(update)
    .eq("id", id)
    .select()
    .maybeSingle();
  if (error) throw explicarErroDeColuna(error);
  return data ? paraCliente(data) : null;
}

export async function buscarClientePorPlanilhaComparecimentos(sheetId: string): Promise<Cliente | null> {
  const { data, error } = await getClient()
    .from("clientes")
    .select("*")
    .eq("planilha_comparecimentos_id", sheetId)
    .maybeSingle();
  if (error) throw error;
  return data ? paraCliente(data) : null;
}

export async function removerCliente(id: string): Promise<void> {
  const { error } = await getClient().from("clientes").delete().eq("id", id);
  if (error) throw error;
}

// ---------- Etapas observadas dos leads do Alfa CRM ----------
//
// A API do Alfa não traz o histórico de etapas de um lead, só a etapa atual.
// O painel anota a primeira vez em que vê cada lead em cada etapa — é daí
// que vêm as datas de agendamento, comparecimento etc. (ver alfa.ts).

export interface EtapasObservadas {
  leadId: string;
  etapas: Record<string, string>; // id da etapa -> ISO da primeira vez vista
}

// As duas funções engolem erro de propósito: sem a tabela (ou com o banco
// fora do ar) o painel continua funcionando, só com as datas aproximadas.
export async function carregarEtapasObservadas(ids: string[]): Promise<EtapasObservadas[]> {
  const resultado: EtapasObservadas[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await getClient()
      .from("alfa_leads_etapas")
      .select("lead_id,etapas")
      .in("lead_id", ids.slice(i, i + 200));
    if (error) {
      console.warn("alfa_leads_etapas indisponível:", error.message);
      return resultado;
    }
    for (const row of (data ?? []) as { lead_id: string; etapas: Record<string, string> | null }[]) {
      resultado.push({ leadId: row.lead_id, etapas: row.etapas ?? {} });
    }
  }
  return resultado;
}

export async function salvarEtapasObservadas(itens: EtapasObservadas[]): Promise<void> {
  const { error } = await getClient()
    .from("alfa_leads_etapas")
    .upsert(
      itens.map((e) => ({ lead_id: e.leadId, etapas: e.etapas, atualizado_em: new Date().toISOString() })),
    );
  if (error) console.warn("Não foi possível salvar em alfa_leads_etapas:", error.message);
}

// ---------- Miniaturas dos criativos (Supabase Storage) ----------
//
// O link de imagem que o Meta manda na mensagem do anúncio expira em poucos
// dias. Uma cópia é guardada num bucket público na primeira vez que o
// criativo aparece, enquanto o link ainda funciona.

const BUCKET_MINIATURAS = "miniaturas-criativos";

declare global {
  var __miniaturasArquivadas: { em: number; chaves: Promise<Set<string>> } | undefined;
}

// Relista de tempos em tempos: uma cópia feita por outro processo (outra
// instância do servidor, ou um script de carga) só aparece depois disso.
const VALIDADE_LISTA_MINIATURAS_MS = 5 * 60_000;

export function urlMiniaturaArquivada(chave: string): string {
  return getClient().storage.from(BUCKET_MINIATURAS).getPublicUrl(`${chave}.jpg`).data.publicUrl;
}

// Entre uma listagem e outra, o conjunto é atualizado a cada cópia feita
// por este processo.
export function listarMiniaturasArquivadas(): Promise<Set<string>> {
  const atual = global.__miniaturasArquivadas;
  if (!atual || Date.now() - atual.em > VALIDADE_LISTA_MINIATURAS_MS) {
    const chaves = (async () => {
      const chaves = new Set<string>();
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await getClient()
          .storage.from(BUCKET_MINIATURAS)
          .list("", { limit: 1000, offset });
        if (error) {
          console.warn("Bucket de miniaturas indisponível:", error.message);
          break;
        }
        for (const f of data) chaves.add(f.name.replace(/\.jpg$/, ""));
        if (data.length < 1000) break;
      }
      return chaves;
    })();
    global.__miniaturasArquivadas = { em: Date.now(), chaves };
  }
  return global.__miniaturasArquivadas!.chaves;
}

export async function arquivarMiniatura(chave: string, url: string): Promise<boolean> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store" });
  } catch {
    return false;
  }
  if (!res.ok) return false;
  const { error } = await getClient()
    .storage.from(BUCKET_MINIATURAS)
    .upload(`${chave}.jpg`, await res.arrayBuffer(), {
      contentType: res.headers.get("content-type") ?? "image/jpeg",
      upsert: true,
      cacheControl: "31536000",
    });
  if (error) {
    console.warn("Não foi possível arquivar a miniatura:", error.message);
    return false;
  }
  return true;
}
