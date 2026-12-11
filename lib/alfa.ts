// Cliente da API v1 do Alfa CRM (alfa.alfamaxdigital.com.br).
//
// O workspace vem da chave (`alfa_…`). Cada cliente do painel aponta para um
// funil do Kanban; o lead pertence ao funil da etapa em que está.

import { normalizarRotulo } from "./sheets";
import { carregarEtapasObservadas, listarMiniaturasArquivadas, salvarEtapasObservadas } from "./db";
import {
  agruparCriativos,
  arquivarMiniaturasNovas,
  chaveDoCriativo,
  indiceSemBloquear,
  marcarCriativosDeOutrosClientes,
  miniaturasAmbiguas,
  type ContaMeta,
} from "./criativos";
import { completarIndice } from "./meta-ads";
import type { AnuncioOrigem, Cliente, Criativo, Lead, RespostaSimNao } from "./types";

const BASE_URL = (process.env.ALFA_BASE_URL || "https://alfa.alfamaxdigital.com.br").replace(/\/+$/, "");
const LIMITE_PAGINA = 200; // máximo aceito por GET /api/v1/leads/lite
const MAX_PAGINAS = 100;
const MAX_TENTATIVAS_429 = 3;

export interface AlfaEtapa {
  id: string;
  name: string;
  position: number;
  isWon: boolean;
  isLost: boolean;
}

export interface AlfaFunil {
  id: string;
  name: string;
  stages: AlfaEtapa[];
}

interface AlfaCtwa {
  body?: string | null;
  headline?: string | null;
  source_id?: string | null;
  source_url?: string | null;
  source_type?: string | null;
  video_url?: string | null;
  image_url?: string | null;
  thumbnail_url?: string | null;
  media_type?: string | null;
}

export interface AlfaLead {
  id: string;
  name: string | null;
  phone: string | null;
  status: string; // disponivel | pego | em_andamento | perdido
  tags: string[];
  origin: string | null;
  stageId: string | null;
  assignedToId: string | null;
  assignedTo: { id?: string; name?: string | null } | null;
  createdAt: string;
  notes: string | null;
  utmSource: string | null;
  utmCampaign: string | null;
  marketingMeta: { ctwa?: AlfaCtwa | null } | null;
  dealValue: number | null;
  financialTotal: number | null;
}

export interface AlfaErro {
  ok: false;
  motivo: "sem_chave" | "chave_invalida" | "sem_permissao" | "nao_encontrado" | "limite_excedido" | "erro_desconhecido";
  mensagem: string;
}

type Resultado<T> = { ok: true; dados: T } | AlfaErro;

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

function chaveDaApi(): string {
  return process.env.ALFA_API_KEY ?? "";
}

async function requisitar<T>(
  caminho: string,
  init: { method?: string; body?: unknown } = {},
): Promise<Resultado<T>> {
  const apiKey = chaveDaApi();
  if (!apiKey) {
    return {
      ok: false,
      motivo: "sem_chave",
      mensagem: "O servidor ainda não está configurado com uma chave de API do Alfa CRM (ALFA_API_KEY).",
    };
  }

  for (let tentativa = 1; ; tentativa++) {
    let res: Response;
    try {
      res = await fetch(`${BASE_URL}${caminho}`, {
        method: init.method ?? "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
          ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        cache: "no-store",
      });
    } catch {
      return {
        ok: false,
        motivo: "erro_desconhecido",
        mensagem: "Não foi possível conectar ao Alfa CRM agora. Tente novamente em instantes.",
      };
    }

    if (res.status === 429) {
      if (tentativa >= MAX_TENTATIVAS_429) {
        return {
          ok: false,
          motivo: "limite_excedido",
          mensagem: "O Alfa CRM limitou as requisições. Tente novamente em instantes.",
        };
      }
      const segundos = Number(res.headers.get("Retry-After")) || tentativa;
      await esperar(Math.min(segundos, 10) * 1000);
      continue;
    }
    if (res.status === 401) {
      return {
        ok: false,
        motivo: "chave_invalida",
        mensagem: "A chave de API do Alfa CRM é inválida ou foi desativada.",
      };
    }
    if (res.status === 403) {
      return {
        ok: false,
        motivo: "sem_permissao",
        mensagem: "A chave de API do Alfa CRM não tem permissão para consultar esses dados.",
      };
    }
    if (res.status === 404) {
      return {
        ok: false,
        motivo: "nao_encontrado",
        mensagem: "Não encontramos esse funil ou lead no Alfa CRM.",
      };
    }
    if (!res.ok) {
      const detalhe = await res.text().catch(() => "");
      return {
        ok: false,
        motivo: "erro_desconhecido",
        mensagem: `Erro ${res.status} ao consultar o Alfa CRM.${detalhe ? " " + detalhe.slice(0, 300) : ""}`,
      };
    }

    const texto = await res.text();
    return { ok: true, dados: (texto ? JSON.parse(texto) : null) as T };
  }
}

// ---------- Funis ----------

export function listarFunis(): Promise<Resultado<{ id: string; name: string; isDefault: boolean }[]>> {
  return requisitar("/api/v1/kanban/pipelines");
}

export async function buscarFunil(id: string): Promise<Resultado<AlfaFunil>> {
  const res = await requisitar<{ pipeline: { id: string; name: string }; stages: AlfaEtapa[] }>(
    `/api/v1/kanban/${encodeURIComponent(id)}`,
  );
  if (!res.ok) return res;
  return {
    ok: true,
    dados: {
      id: res.dados.pipeline.id,
      name: res.dados.pipeline.name,
      stages: res.dados.stages
        .map((s) => ({ id: s.id, name: s.name, position: s.position, isWon: s.isWon, isLost: s.isLost }))
        .sort((a, b) => a.position - b.position),
    },
  };
}

function normalizarNome(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

const PALAVRAS_IGNORADAS = new Set(["dr", "dra", "atendimento", "de", "da", "do", "e"]);

function palavras(texto: string): string[] {
  return normalizarNome(texto)
    .split(/[^a-z0-9]+/)
    .filter((p) => p && !PALAVRAS_IGNORADAS.has(p));
}

// Funil do cliente: o escolhido no cadastro ou, enquanto não houver escolha,
// o único funil cujo nome contém todas as palavras do nome do cliente
// ("Dr. Hugo" -> "Atendimento Dr. Hugo Pollan").
// Se o Alfa não responder (ex.: chave ausente no servidor), o erro é
// devolvido em vez de "sem funil", para o painel mostrar a causa real.
export async function buscarFunilDoCliente(
  cliente: Pick<Cliente, "nome" | "alfaPipelineId">,
): Promise<Resultado<string | null>> {
  if (cliente.alfaPipelineId) return { ok: true, dados: cliente.alfaPipelineId };
  const doCliente = palavras(cliente.nome);
  if (!doCliente.length) return { ok: true, dados: null };
  const funis = await listarFunis();
  if (!funis.ok) return funis;
  const candidatos = funis.dados.filter((f) => {
    const doFunil = new Set(palavras(f.name));
    return doCliente.every((p) => doFunil.has(p));
  });
  return { ok: true, dados: candidatos.length === 1 ? candidatos[0].id : null };
}

export async function funilDoCliente(cliente: Pick<Cliente, "nome" | "alfaPipelineId">): Promise<string | null> {
  const res = await buscarFunilDoCliente(cliente);
  return res.ok ? res.dados : null;
}

// ---------- Leads ----------

// A API não filtra leads por funil, então todos os leads do workspace são
// lidos uma vez e repartidos entre os clientes. A leitura é compartilhada
// entre os painéis abertos ao mesmo tempo.
const VALIDADE_LEADS_MS = 10_000;

declare global {
  var __alfaLeads: { em: number; leads: Promise<Resultado<AlfaLead[]>> } | undefined;
}

async function lerTodosLeads(): Promise<Resultado<AlfaLead[]>> {
  const leads: AlfaLead[] = [];
  let cursor: string | null = null;
  for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
    const query = new URLSearchParams({ limit: String(LIMITE_PAGINA) });
    if (cursor) query.set("cursor", cursor);
    const res: Resultado<{ items: AlfaLead[]; nextCursor: string | null; hasMore: boolean }> = await requisitar(
      `/api/v1/leads/lite?${query}`,
    );
    if (!res.ok) return res;
    leads.push(...res.dados.items);
    cursor = res.dados.hasMore ? res.dados.nextCursor : null;
    if (!cursor) break;
  }
  return { ok: true, dados: leads };
}

export function listarTodosLeads(): Promise<Resultado<AlfaLead[]>> {
  const atual = global.__alfaLeads;
  if (atual && Date.now() - atual.em < VALIDADE_LEADS_MS) return atual.leads;
  const entrada = { em: Date.now(), leads: lerTodosLeads() };
  // Falha não fica em cache: a próxima chamada tenta de novo.
  entrada.leads.then((r) => {
    if (!r.ok && global.__alfaLeads === entrada) global.__alfaLeads = undefined;
  });
  global.__alfaLeads = entrada;
  return entrada.leads;
}

export async function buscarLeadsPorTermo(termo: string): Promise<Resultado<AlfaLead[]>> {
  const query = new URLSearchParams({ q: termo, limit: "50" });
  const res = await requisitar<{ items: AlfaLead[] }>(`/api/v1/leads/lite?${query}`);
  if (!res.ok) return res;
  return { ok: true, dados: res.dados.items };
}

export function atualizarLead(
  id: string,
  dados: { stageId?: string; notes?: string; saleValue?: number },
): Promise<Resultado<unknown>> {
  return requisitar(`/api/v1/leads/${encodeURIComponent(id)}`, { method: "PUT", body: dados });
}

// Lança um orçamento no lead (é o "valor" do lead no Alfa).
export function lancarValor(id: string, value: number, note?: string): Promise<Resultado<unknown>> {
  return requisitar(`/api/v1/leads/${encodeURIComponent(id)}/deal-values`, {
    method: "POST",
    body: { value, ...(note ? { note } : {}) },
  });
}

declare global {
  var __alfaUsuarios: { em: number; nomes: Promise<Map<string, string>> } | undefined;
}

function nomesDosUsuarios(): Promise<Map<string, string>> {
  const atual = global.__alfaUsuarios;
  if (atual && Date.now() - atual.em < 10 * 60_000) return atual.nomes;
  const nomes = requisitar<{ id: string; name: string }[]>("/api/v1/leads/users-list").then(
    (r) => new Map(r.ok ? r.dados.map((u) => [u.id, u.name]) : []),
  );
  global.__alfaUsuarios = { em: Date.now(), nomes };
  return nomes;
}

// ---------- Etapas observadas ----------
//
// A API só informa a etapa atual do lead. A primeira vez em que o painel vê
// o lead numa etapa é anotada (memória + Supabase); a etapa em que ele já
// estava quando foi visto pela primeira vez fica com a data de criação.

declare global {
  var __alfaEtapas: { porLead: Map<string, Record<string, string>>; lidos: Set<string> } | undefined;
}

async function registrarEtapas(leads: AlfaLead[]): Promise<Map<string, Record<string, string>>> {
  if (!global.__alfaEtapas) global.__alfaEtapas = { porLead: new Map(), lidos: new Set() };
  const { porLead, lidos } = global.__alfaEtapas;

  const naoLidos = leads.filter((l) => !lidos.has(l.id)).map((l) => l.id);
  if (naoLidos.length) {
    for (const e of await carregarEtapasObservadas(naoLidos)) porLead.set(e.leadId, e.etapas);
    naoLidos.forEach((id) => lidos.add(id));
  }

  const agora = new Date().toISOString();
  const alterados: { leadId: string; etapas: Record<string, string> }[] = [];
  for (const lead of leads) {
    if (!lead.stageId) continue;
    const etapas = porLead.get(lead.id);
    if (etapas?.[lead.stageId]) continue;
    const novo = etapas ? { ...etapas, [lead.stageId]: agora } : { [lead.stageId]: lead.createdAt };
    porLead.set(lead.id, novo);
    alterados.push({ leadId: lead.id, etapas: novo });
  }
  if (alterados.length) await salvarEtapasObservadas(alterados);
  return porLead;
}

// ---------- Conversão lead do Alfa -> Lead do dashboard ----------

// Marcos do funil, reconhecidos pelo nome da etapa. A posição de cada marco
// vem do próprio funil, porque a ordem pode variar entre clientes.
const NOMES_MARCO = {
  qualificado: ["qualificados", "qualificado"],
  agendado: ["agendados", "agendado"],
  compareceu: ["compareceu", "comparecidos", "comparecido"],
  converteu: ["convertidos", "convertido"],
};
const NAO_COMPARECEU = /^nao comparec/;

export function etapaPorNome(funil: AlfaFunil, nomes: string[]): AlfaEtapa | undefined {
  return funil.stages.find((s) => nomes.includes(normalizarNome(s.name)));
}

interface MarcosDoFunil {
  etapas: Map<string, AlfaEtapa>;
  qualificado: number | null;
  agendado: number | null;
  compareceu: number | null;
  converteu: number | null;
}

function marcosDoFunil(funil: AlfaFunil): MarcosDoFunil {
  const posicao = (nomes: string[]) => etapaPorNome(funil, nomes)?.position ?? null;
  return {
    etapas: new Map(funil.stages.map((s) => [s.id, s])),
    qualificado:
      posicao(NOMES_MARCO.qualificado) ??
      // Funil sem etapa "Qualificados": qualquer avanço além da etapa de
      // entrada conta como qualificado.
      funil.stages.filter((s) => !s.isWon && !s.isLost)[1]?.position ??
      null,
    agendado: posicao(NOMES_MARCO.agendado),
    compareceu: posicao(NOMES_MARCO.compareceu),
    converteu: posicao(NOMES_MARCO.converteu),
  };
}

// ID numérico estável a partir do UUID do lead (o painel usa número).
function numeroDoLead(id: string): number {
  let hash = 5381;
  for (let i = 0; i < id.length; i++) hash = ((hash * 33) ^ id.charCodeAt(i)) >>> 0;
  return hash;
}

const ROTULOS_ORIGEM: Record<string, string> = {
  trafego_pago: "Tráfego Pago",
  whatsapp_inbound: "WhatsApp",
  instagram: "Instagram",
  indicacao: "Indicação",
  organico: "Orgânico",
};

function fonteDoLead(lead: AlfaLead): string {
  if (lead.marketingMeta?.ctwa) return "Tráfego Pago";
  const origem = lead.origin ?? "";
  if (ROTULOS_ORIGEM[origem]) return ROTULOS_ORIGEM[origem];
  if (lead.utmSource) return normalizarRotulo(lead.utmSource);
  return origem ? normalizarRotulo(origem.replace(/_/g, " ")) : "";
}

export function anuncioDoLead(lead: AlfaLead): AnuncioOrigem | null {
  const c = lead.marketingMeta?.ctwa;
  const url = c?.source_url || c?.video_url;
  if (!c || !url) return null;
  return {
    url,
    titulo: c.headline ?? "",
    texto: c.body ?? "",
    miniatura: c.thumbnail_url || c.image_url || null,
    tipoMidia: c.media_type ?? null,
    anuncioId: c.source_type === "ad" ? (c.source_id ?? null) : null,
  };
}

const FUSO = "America/Sao_Paulo";
const formatoISO = new Intl.DateTimeFormat("en-CA", { timeZone: FUSO });
const formatoBR = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO });

export function converterLeads(
  funil: AlfaFunil,
  leads: AlfaLead[],
  etapasObservadas: Map<string, Record<string, string>>,
  nomesUsuarios: Map<string, string>,
  identificar: (anuncio: AnuncioOrigem) => string = (a) => chaveDoCriativo(a),
): Lead[] {
  const m = marcosDoFunil(funil);

  return leads.map((lead) => {
    const etapaAtual = lead.stageId ? m.etapas.get(lead.stageId) : undefined;
    const perdido = lead.status === "perdido" || Boolean(etapaAtual?.isLost);
    const observadas = Object.entries(etapasObservadas.get(lead.id) ?? {})
      .map(([id, em]) => ({ etapa: m.etapas.get(id), em }))
      .filter((o): o is { etapa: AlfaEtapa; em: string } => Boolean(o.etapa && !o.etapa.isLost));

    // Até onde o lead chegou: a etapa atual ou, para lead perdido, a mais
    // avançada em que ele foi visto antes da perda.
    const ganho = observadas.some((o) => o.etapa.isWon) || Boolean(etapaAtual?.isWon);
    const ordem = Math.max(
      perdido ? 0 : (etapaAtual?.position ?? 0),
      ...observadas.map((o) => o.etapa.position),
    );
    const atingiu = (marco: number | null) => ganho || (marco !== null && ordem >= marco);
    const naoCompareceu = !ganho && etapaAtual && NAO_COMPARECEU.test(normalizarNome(etapaAtual.name));

    const agendou = atingiu(m.agendado);
    const compareceu = !naoCompareceu && atingiu(m.compareceu);
    const converteu = !naoCompareceu && atingiu(m.converteu);

    const respostaDoMarco = (
      marco: number | null,
      chegou: boolean,
      chegouNoAnterior: boolean,
      recusou = false,
    ): RespostaSimNao | null => {
      if (marco === null) return null;
      if (chegou) return "Sim";
      if (!chegouNoAnterior) return null;
      return perdido || recusou ? "Não" : "Indefinido";
    };

    // Primeira vez em que o lead foi visto numa etapa igual ou posterior ao
    // marco. Sem registro, a melhor aproximação é a criação do lead.
    const dataDoMarco = (marco: number | null): string | null => {
      if (!atingiu(marco)) return null;
      const datas = observadas
        .filter((o) => o.etapa.isWon || (marco !== null && o.etapa.position >= marco))
        .map((o) => o.em)
        .sort();
      return formatoISO.format(new Date(datas[0] ?? lead.createdAt));
    };

    const criado = new Date(lead.createdAt);
    const valor = Number(lead.dealValue) || Number(lead.financialTotal) || 0;
    const vendedor = nomesUsuarios.get(lead.assignedToId ?? "") ?? lead.assignedTo?.name ?? "";
    const anuncio = anuncioDoLead(lead);
    const perdidoEm = lead.stageId ? etapasObservadas.get(lead.id)?.[lead.stageId] : undefined;

    return {
      linha: numeroDoLead(lead.id),
      fonteDados: "crm",
      dataContato: formatoISO.format(criado),
      dataContatoRaw: formatoBR.format(criado),
      vendedor: normalizarRotulo(vendedor),
      nomeOuTelefone: lead.name || lead.phone || "",
      fonte: fonteDoLead(lead),
      qualificado: atingiu(m.qualificado),
      procedimento: "",
      ticketMedio: valor > 0 ? valor : null,
      status: perdido ? "Desistiu" : agendou ? "Agendado" : "Avaliando",
      statusRaw: etapaAtual?.name ?? "",
      compareceu: respostaDoMarco(m.compareceu, compareceu, agendou, Boolean(naoCompareceu)),
      converteu: respostaDoMarco(m.converteu, converteu, compareceu),
      dataAgendamento: null,
      observacoes: lead.notes ?? "",
      marcos: {
        qualificado: dataDoMarco(m.qualificado),
        agendado: dataDoMarco(m.agendado),
        compareceu: compareceu ? dataDoMarco(m.compareceu) : null,
        converteu: converteu ? dataDoMarco(m.converteu) : null,
        desistiu: perdido ? formatoISO.format(new Date(perdidoEm ?? lead.createdAt)) : null,
      },
      anuncio: anuncio ? identificar(anuncio) : null,
      ...(anuncio
        ? {}
        : {
            semAnuncio: {
              // Cadastrado como tráfego pago, mas sem o clique no anúncio
              // registrado (ex.: lead lançado à mão pelo comercial).
              tipo: lead.origin === "trafego_pago" || lead.utmSource ? "anuncio_sem_clique" : "sem_rastro",
            } as const,
          }),
    };
  });
}

// ---------- Leitura completa de um funil ----------

export type LeadsDoFunil =
  | { ok: true; leads: Lead[]; anuncios: Record<string, Criativo>; avisos: string[] }
  | AlfaErro;

// Tudo que o painel precisa de um funil, já no formato de Lead. A conta de
// anúncios do Meta do cliente, quando configurada, dá miniatura e status
// (no ar ou não) aos criativos.
export async function buscarLeadsDoFunil(
  funilId: string,
  contaMeta?: ContaMeta,
  outrasContas: { nome: string; conta: ContaMeta }[] = [],
): Promise<LeadsDoFunil> {
  const [funil, todos, nomes] = await Promise.all([buscarFunil(funilId), listarTodosLeads(), nomesDosUsuarios()]);
  if (!funil.ok) return funil;
  if (!todos.ok) return todos;

  const etapasDoFunil = new Set(funil.dados.stages.map((s) => s.id));
  const doFunil = todos.dados.filter((l) => l.stageId && etapasDoFunil.has(l.stageId));

  const [observadas, arquivadas, indice] = await Promise.all([
    registrarEtapas(doFunil),
    listarMiniaturasArquivadas(),
    contaMeta ? indiceSemBloquear(contaMeta) : Promise.resolve(null),
  ]);

  const comAnuncio = doFunil.flatMap((l) => {
    const anuncio = anuncioDoLead(l);
    return anuncio ? [{ criadoEm: l.createdAt, anuncio }] : [];
  });
  if (indice) await completarIndice(indice, comAnuncio.flatMap((a) => a.anuncio.anuncioId ?? []));
  const ambiguas = miniaturasAmbiguas(comAnuncio.map((a) => a.anuncio));
  const identificar = (a: AnuncioOrigem) => chaveDoCriativo(a, indice, ambiguas);

  const leads = converterLeads(funil.dados, doFunil, observadas, nomes, identificar);

  // Os dados do anúncio vão uma vez por criativo, não repetidos em cada lead.
  const anuncios = agruparCriativos(comAnuncio, arquivadas, indice, identificar);
  await marcarCriativosDeOutrosClientes(anuncios, indice, outrasContas);
  await arquivarMiniaturasNovas(anuncios, arquivadas);

  const avisos: string[] = [];
  if (leads.length > 0 && leads.every((l) => l.ticketMedio === null)) {
    avisos.push(
      "Nenhum lead do Alfa CRM tem valor preenchido — ticket médio e receita projetada ficam sem dados do CRM.",
    );
  }
  return { ok: true, leads, anuncios, avisos };
}
