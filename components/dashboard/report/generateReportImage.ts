import html2canvas from "html2canvas-pro";
import { ALTURA_STORY, LARGURA_STORY } from "./story";

async function aguardarImagens(container: HTMLElement): Promise<void> {
  const imagens = Array.from(container.querySelectorAll("img"));
  await Promise.all(
    imagens.map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            img.onload = () => resolve();
            img.onerror = () => resolve();
          }),
    ),
  );
}

// Captura o relatório (montado fora da tela) como PNG 1080×1920 e baixa.
export async function gerarRelatorioImagem(container: HTMLElement, nomeArquivo: string): Promise<void> {
  await document.fonts?.ready;
  await aguardarImagens(container);

  const canvas = await html2canvas(container, {
    backgroundColor: "#151515",
    width: LARGURA_STORY,
    height: ALTURA_STORY,
    scale: 1,
    useCORS: true,
    logging: false,
  });
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Não foi possível gerar a imagem.");

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
