import { execFile } from "node:child_process";
import {
  ACOMPANHAMENTO_INICIAL,
  lerProcessos,
  pidsDaPasta,
  proximoPasso,
  type Olhada,
  type Processo,
} from "../shared/acompanhar-rules.ts";

// Processos do Windows (sem Electron, para dar para testar com o Node).

/** PID e caminho dos processos visíveis para o usuário atual. Caro: abre um PowerShell. */
export function listarProcessos(): Promise<Processo[]> {
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        // UTF-8: sem isso, pasta com acento chega trocada e o jogo não é achado.
        "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; " +
          "Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath } | " +
          "ForEach-Object { '{0}|{1}' -f $_.ProcessId, $_.ExecutablePath }",
      ],
      { windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => resolve(err ? [] : lerProcessos(stdout)),
    );
  });
}

/** O PID continua rodando? Não abre processo nenhum. */
export function processoVivo(pid: number): boolean {
  try {
    process.kill(pid, 0); // sinal 0: só pergunta, não mexe no processo
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM"; // existe, mas não é nosso
  }
}

export interface Acompanhar {
  /** Pasta do jogo: minúsculas, terminada em barra. */
  pasta: string;
  faltasParaFechar: number;
  /** false: a sessão foi encerrada por fora, parar de olhar. */
  continuar: () => boolean;
  /** O jogo ainda não apareceu: já é hora de desistir? */
  desistir: () => boolean;
  /** Chamado a cada olhada em que há processo do jogo rodando. */
  aoVer: () => void;
  // Trocáveis nos testes.
  listar?: () => Promise<Processo[]>;
  vivo?: (pid: number) => boolean;
  esperar?: (ms: number) => Promise<unknown>;
}

/** Olha os processos da pasta até o jogo fechar (ou nunca aparecer). */
export async function acompanharPasta(a: Acompanhar): Promise<void> {
  const listar = a.listar ?? listarProcessos;
  const vivo = a.vivo ?? processoVivo;
  const esperar = a.esperar ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  let estado = ACOMPANHAMENTO_INICIAL;
  let fazer: "vivos" | "lista" = "lista";
  while (a.continuar()) {
    const olhada: Olhada =
      fazer === "lista"
        ? { tipo: "lista", pids: pidsDaPasta(await listar(), a.pasta), desistir: a.desistir() }
        : { tipo: "vivos", vivos: estado.pids.filter(vivo) };
    const passo = proximoPasso(estado, olhada, a.faltasParaFechar);
    estado = passo.estado;
    if (estado.pids.length) a.aoVer();
    if (passo.fazer === "encerrar") return;
    fazer = passo.fazer;
    if (passo.esperaMs) await esperar(passo.esperaMs);
  }
}
