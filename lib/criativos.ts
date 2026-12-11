// Criativos dos anúncios que trouxeram leads: agrupamento, miniaturas e
// ligação com a conta de anúncios do Meta. Independe do CRM — recebe só o
// anúncio de origem e a data de criação de cada lead.

import { arquivarMiniatura, urlMiniaturaArquivada } from "./db";
import { chaveDeMiniatura, chaveDeTexto } from "./criativo-chave";
import { buscarIndiceCriativos, criativoDoAnuncio, type IndiceCriativos } from "./meta-ads";
import type { AnuncioOrigem, Criativo } from "./types";

export interface LeadComAnuncio {
  criadoEm: string; // ISO
  anuncio: AnuncioOrigem;
}

// Conta de anúncios do Meta do cliente, quando configurada: dá miniatura e
// status (no ar ou não) aos criativos.
export interface ContaMeta {
  adAccountId: string;
  token: string;
}

// O mesmo criativo vira um post diferente em cada anúncio e posicionamento
// (Instagram, Facebook via fb.me). Vídeo é reconhecido pelo arquivo da
// miniatura; imagem, pela conta de anúncios do Meta quando configurada, e
// senão pelo texto (ver criativo-chave.ts). Sem nada disso, cada post fica
// sozinho.
export function chaveDoCriativo(
  anuncio: AnuncioOrigem,
  indice: IndiceCriativos | null = null,
  ambiguas: Set<string> = new Set(),
): string {
  const daMiniatura = chaveDeMiniatura(anuncio.miniatura);
  return (
    (indice ? criativoDoAnuncio(anuncio, indice) : null) ??
    (daMiniatura && !ambiguas.has(daMiniatura) ? daMiniatura : null) ??
    chaveDeTexto(anuncio.texto) ??
    anuncio.url
  );
}

// Miniatura que aparece em anúncios de textos diferentes não é do vídeo:
// é uma imagem genérica (ex.: foto de perfil em post impulsionado) e
// juntaria criativos distintos.
export function miniaturasAmbiguas(anuncios: AnuncioOrigem[]): Set<string> {
  const textos = new Map<string, Set<string>>();
  for (const a of anuncios) {
    const chave = chaveDeMiniatura(a.miniatura);
    const texto = chaveDeTexto(a.texto);
    if (!chave || !texto) continue;
    if (!textos.has(chave)) textos.set(chave, new Set());
    textos.get(chave)!.add(texto);
  }
  return new Set([...textos].filter(([, t]) => t.size > 1).map(([chave]) => chave));
}

// Agrupa os anúncios de origem dos leads em criativos. O link do post
// exibido é o que mais trouxe leads. A miniatura é, nessa ordem: a cópia
// arquivada, a atual da conta de anúncios do Meta ou a do lead mais recente
// (as mais antigas já expiraram).
export function agruparCriativos(
  leads: LeadComAnuncio[],
  arquivadas: Set<string>,
  indice: IndiceCriativos | null,
  identificar: (anuncio: AnuncioOrigem) => string,
): Record<string, Criativo> {
  const grupos = new Map<string, { anuncio: AnuncioOrigem; maisRecente: string; posts: Map<string, number> }>();
  for (const { anuncio, criadoEm } of leads) {
    const chave = identificar(anuncio);
    const g = grupos.get(chave);
    if (!g) {
      grupos.set(chave, { anuncio, maisRecente: criadoEm, posts: new Map([[anuncio.url, 1]]) });
      continue;
    }
    g.posts.set(anuncio.url, (g.posts.get(anuncio.url) ?? 0) + 1);
    if (criadoEm > g.maisRecente && anuncio.miniatura) {
      g.anuncio = anuncio;
      g.maisRecente = criadoEm;
    }
  }

  const criativos: Record<string, Criativo> = {};
  for (const [chave, g] of grupos) {
    const postPrincipal = [...g.posts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const naConta = indice?.criativos.get(chave);
    // Texto que bate com várias imagens da conta: o lead veio de uma delas,
    // mas o post não diz qual.
    const imagensPossiveis = chave.startsWith("txt_") ? (indice?.imagensPorTexto.get(chave)?.length ?? 0) : 0;
    criativos[chave] = {
      chave,
      url: postPrincipal,
      posts: g.posts.size,
      titulo: g.anuncio.titulo,
      texto: g.anuncio.texto,
      tipoMidia: g.anuncio.tipoMidia,
      miniatura: arquivadas.has(chave) ? urlMiniaturaArquivada(chave) : (naConta?.miniatura ?? g.anuncio.miniatura),
      // Com a conta lida, criativo que não está nela é de outra conta ou já
      // foi apagado — conta como fora do ar.
      ativo: naConta ? naConta.ativo : indice && imagensPossiveis < 2 ? false : null,
      variacoes: imagensPossiveis > 1 ? imagensPossiveis : null,
    };
  }

  // Criativos no ar que ainda não trouxeram nenhum lead também aparecem —
  // saber que um anúncio está rodando sem gerar conversa é informação.
  for (const [chave, naConta] of indice?.criativos ?? []) {
    if (!naConta.ativo || criativos[chave]) continue;
    criativos[chave] = {
      chave,
      url: naConta.url ?? "",
      posts: 0,
      titulo: "",
      texto: naConta.texto,
      tipoMidia: naConta.tipoMidia,
      miniatura: arquivadas.has(chave) ? urlMiniaturaArquivada(chave) : naConta.miniatura,
      ativo: true,
      variacoes: null,
    };
  }
  return criativos;
}

const CONCORRENCIA = 4;

export async function emParalelo<T>(itens: T[], fn: (item: T) => Promise<void>): Promise<void> {
  let proximo = 0;
  const trabalhador = async () => {
    while (proximo < itens.length) await fn(itens[proximo++]);
  };
  await Promise.all(Array.from({ length: Math.min(CONCORRENCIA, itens.length) }, trabalhador));
}

// Cada miniatura sem cópia é tentada uma vez por processo: link expirado do
// Meta não volta a funcionar, e não vale repetir a tentativa a cada 25 s.
declare global {
  var __miniaturasTentadas: Set<string> | undefined;
}

export async function arquivarMiniaturasNovas(
  criativos: Record<string, Criativo>,
  arquivadas: Set<string>,
): Promise<void> {
  if (!global.__miniaturasTentadas) global.__miniaturasTentadas = new Set();
  const tentadas = global.__miniaturasTentadas;
  const pendentes = Object.values(criativos).filter(
    (c) => c.miniatura && !arquivadas.has(c.chave) && !tentadas.has(c.miniatura),
  );
  await emParalelo(pendentes, async (c) => {
    tentadas.add(c.miniatura!);
    if (await arquivarMiniatura(c.chave, c.miniatura!)) {
      arquivadas.add(c.chave);
      c.miniatura = urlMiniaturaArquivada(c.chave);
    }
  });
}

// Conta grande (centenas de anúncios) leva vários segundos para listar. O
// painel não espera mais que isso: segue sem os dados do Meta e os mostra na
// próxima atualização, quando o índice (que continua carregando) já estiver
// em cache.
const ESPERA_MAXIMA_INDICE_MS = 3_000;

export function indiceSemBloquear(conta: ContaMeta): Promise<IndiceCriativos | null> {
  return Promise.race([
    buscarIndiceCriativos(conta.adAccountId, conta.token),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ESPERA_MAXIMA_INDICE_MS)),
  ]);
}

// Criativo que não está na conta deste cliente mas está na de outro: o lead
// chegou pelo anúncio do outro cliente (e o comercial o trouxe para este
// funil). Sai da lista de criativos deste cliente.
export async function marcarCriativosDeOutrosClientes(
  criativos: Record<string, Criativo>,
  indice: IndiceCriativos | null,
  outrasContas: { nome: string; conta: ContaMeta }[],
): Promise<void> {
  const suspeitos = Object.values(criativos).filter((c) => c.posts > 0 && !indice?.criativos.has(c.chave));
  if (!suspeitos.length || !outrasContas.length) return;
  const outros = await Promise.all(
    outrasContas.map(async (o) => ({ nome: o.nome, indice: await indiceSemBloquear(o.conta) })),
  );
  for (const c of suspeitos) {
    const dono = outros.find(
      (o) => o.indice && (o.indice.criativos.has(c.chave) || criativoDoAnuncio(c, o.indice) !== null),
    );
    if (dono) c.deOutroCliente = dono.nome;
  }
}
