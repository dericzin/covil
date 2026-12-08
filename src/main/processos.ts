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

// Pergunta o caminho com PROCESS_QUERY_LIMITED_INFORMATION (0x1000). O WMI
// (Win32_Process.ExecutablePath) e o Get-Process devolvem vazio para jogo
// protegido (ex.: TFT), e ele parecia fechado. As funções do Windows são
// declaradas em memória: o Add-Type chamaria o compilador a cada lista.
const SCRIPT_DA_LISTA = [
  // UTF-8: sem isso, pasta com acento chega trocada e o jogo não é achado.
  "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
  "$m = [AppDomain]::CurrentDomain.DefineDynamicAssembly((New-Object Reflection.AssemblyName 'Covil'), 'Run').DefineDynamicModule('Covil')",
  "$t = $m.DefineType('Nativo', 'Public')",
  "function Declarar($nome, $volta, $tipos) { $t.DefinePInvokeMethod($nome, 'kernel32.dll', 'Public,Static,PinvokeImpl', 'Standard', $volta, [Type[]]$tipos, 'Winapi', 'Unicode').SetImplementationFlags('PreserveSig') }",
  "Declarar 'OpenProcess' ([IntPtr]) @([int], [bool], [int])",
  "Declarar 'QueryFullProcessImageNameW' ([bool]) @([IntPtr], [int], [Text.StringBuilder], [int].MakeByRefType())",
  "Declarar 'CloseHandle' ([bool]) @([IntPtr])",
  "$n = $t.CreateType()",
  "$s = New-Object Text.StringBuilder 32768",
  "foreach ($p in [Diagnostics.Process]::GetProcesses()) { " +
    "$h = $n::OpenProcess(0x1000, $false, $p.Id); " +
    "if ($h -eq [IntPtr]::Zero) { continue }; " +
    "$c = $s.Capacity; " +
    "if ($n::QueryFullProcessImageNameW($h, 0, $s, [ref]$c)) { '{0}|{1}' -f $p.Id, $s.ToString() }; " +
    "[void]$n::CloseHandle($h) }",
].join("; ");

/** PID e caminho dos processos que o Windows deixa consultar. Caro: abre um PowerShell. */
export function listarProcessos(): Promise<Processo[]> {
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", SCRIPT_DA_LISTA],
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
