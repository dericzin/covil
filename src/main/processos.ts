import { execFile, spawn, type ChildProcess } from "node:child_process";
import {
  ACOMPANHAMENTO_INICIAL,
  PROCURA_MS,
  lerProcessos,
  pidsDaPasta,
  proximoPasso,
  separarPartida,
  type Olhada,
  type Processo,
} from "../shared/acompanhar-rules.ts";

// Processos do Windows (sem Electron, para dar para testar com o Node).

// Pergunta o caminho com PROCESS_QUERY_LIMITED_INFORMATION (0x1000). O WMI
// (Win32_Process.ExecutablePath) e o Get-Process devolvem vazio para jogo
// protegido (ex.: TFT), e ele parecia fechado. As funções do Windows são
// declaradas em memória: o Add-Type chamaria o compilador a cada lista.
// Na mesma consulta vem a hora em que o processo começou (GetProcessTimes),
// para contar jogo aberto antes do Covil desde o começo.
const DECLARACOES = [
  // UTF-8: sem isso, pasta com acento chega trocada e o jogo não é achado.
  "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
  "$m = [AppDomain]::CurrentDomain.DefineDynamicAssembly((New-Object Reflection.AssemblyName 'Covil'), 'Run').DefineDynamicModule('Covil')",
  "$t = $m.DefineType('Nativo', 'Public')",
  "function Declarar($nome, $volta, $tipos) { $t.DefinePInvokeMethod($nome, 'kernel32.dll', 'Public,Static,PinvokeImpl', 'Standard', $volta, [Type[]]$tipos, 'Winapi', 'Unicode').SetImplementationFlags('PreserveSig') }",
  "Declarar 'OpenProcess' ([IntPtr]) @([int], [bool], [int])",
  "Declarar 'QueryFullProcessImageNameW' ([bool]) @([IntPtr], [int], [Text.StringBuilder], [int].MakeByRefType())",
  "Declarar 'GetProcessTimes' ([bool]) @([IntPtr], [long].MakeByRefType(), [long].MakeByRefType(), [long].MakeByRefType(), [long].MakeByRefType())",
  "Declarar 'CloseHandle' ([bool]) @([IntPtr])",
  "$n = $t.CreateType()",
  "$s = New-Object Text.StringBuilder 32768",
  // Linhas "pid|caminho|início em ms desde 1970" (0: o Windows não disse).
  "function Listar { foreach ($p in [Diagnostics.Process]::GetProcesses()) { " +
    "$h = $n::OpenProcess(0x1000, $false, $p.Id); " +
    "if ($h -eq [IntPtr]::Zero) { continue }; " +
    "$c = $s.Capacity; " +
    "if ($n::QueryFullProcessImageNameW($h, 0, $s, [ref]$c)) { " +
    "$a = [long]0; $b = [long]0; $d = [long]0; $e = [long]0; $i = 0; " +
    "if ($n::GetProcessTimes($h, [ref]$a, [ref]$b, [ref]$d, [ref]$e) -and $a -gt 116444736000000000) { $i = [long][Math]::Floor(($a - 116444736000000000) / 10000) }; " +
    "'{0}|{1}|{2}' -f $p.Id, $s.ToString(), $i }; " +
    "[void]$n::CloseHandle($h) } }",
];

const SCRIPT_DA_LISTA = [...DECLARACOES, "Listar"].join("; ");

/** Fica aberto: a cada linha recebida, escreve a lista e "#fim". Sai quando a entrada fecha. */
const SCRIPT_CONTINUO = [
  ...DECLARACOES,
  "while ($null -ne [Console]::In.ReadLine()) { " +
    "$linhas = @(Listar); " +
    "[Console]::Out.Write(($linhas -join \"`n\") + \"`n#fim`n\"); " +
    "[Console]::Out.Flush() }",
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

/** Se a lista contínua não responder nesse tempo, ela é fechada e vale a lista avulsa. */
const LIMITE_DA_LISTA_MS = 20_000;

export interface ListaContinua {
  /** Igual a listarProcessos, mas sem abrir um PowerShell a cada vez. */
  listar(): Promise<Processo[]>;
  /** Fecha o PowerShell (abre de novo sozinho se listar for chamado depois). */
  fechar(): void;
}

/**
 * Um PowerShell que fica aberto e lista quando pedido. Abrir o PowerShell é o
 * que custa caro (quase 1 s de CPU); a lista em si sai em poucos milissegundos.
 * Para quem lista o tempo todo (o detector de jogo aberto por fora).
 */
export function criarListaContinua(): ListaContinua {
  let filho: ChildProcess | null = null;
  let buffer = "";
  let pendente: ((saida: string | null) => void) | null = null;
  let fila: Promise<unknown> = Promise.resolve();

  const encerrar = () => {
    const f = filho;
    filho = null;
    buffer = "";
    if (f) {
      f.stdin?.end();
      f.kill();
    }
    pendente?.(null);
    pendente = null;
  };

  const abrir = (): ChildProcess => {
    const f = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", SCRIPT_CONTINUO], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    f.stdout!.setEncoding("utf8");
    f.stdout!.on("data", (parte: string) => {
      if (f !== filho) return;
      buffer += parte;
      const fim = buffer.search(/(^|\n)#fim\r?\n/);
      if (fim < 0) return;
      const saida = buffer.slice(0, fim);
      buffer = buffer.slice(buffer.indexOf("\n", fim + 1) + 1);
      pendente?.(saida);
      pendente = null;
    });
    const caiu = () => {
      if (f === filho) encerrar();
    };
    f.once("exit", caiu);
    f.once("error", caiu);
    f.stdin!.on("error", caiu);
    return f;
  };

  const uma = async (): Promise<Processo[]> => {
    filho ??= abrir();
    const f = filho;
    const saida = await new Promise<string | null>((resolve) => {
      const limite = setTimeout(() => {
        if (pendente === resolver) encerrar();
      }, LIMITE_DA_LISTA_MS);
      const resolver = (s: string | null) => {
        clearTimeout(limite);
        resolve(s);
      };
      pendente = resolver;
      f.stdin!.write("lista\n");
    });
    // Caiu ou travou: vale a lista avulsa desta vez.
    return saida === null ? listarProcessos() : lerProcessos(saida);
  };

  return {
    listar() {
      // Uma de cada vez: as respostas saem na ordem dos pedidos.
      const r = fila.then(uma, uma);
      fila = r.catch(() => undefined);
      return r;
    },
    fechar: encerrar,
  };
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
  /** Só estes .exe da pasta contam (relativos, minúsculos). Ausente: a pasta toda. */
  exes?: readonly string[] | null;
  faltasParaFechar: number;
  /** false: a sessão foi encerrada por fora, parar de olhar. */
  continuar: () => boolean;
  /** O jogo ainda não apareceu: já é hora de desistir? */
  desistir: () => boolean;
  /** PIDs do jogo já achados (jogo aberto por fora): começa só olhando se continuam vivos. */
  pids?: number[];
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
  let estado = a.pids?.length ? { pids: a.pids, visto: true, faltas: 0 } : ACOMPANHAMENTO_INICIAL;
  let fazer: "vivos" | "lista" = a.pids?.length ? "vivos" : "lista";
  while (a.continuar()) {
    const olhada: Olhada =
      fazer === "lista"
        ? { tipo: "lista", pids: pidsDaPasta(await listar(), a.pasta, a.exes), desistir: a.desistir() }
        : { tipo: "vivos", vivos: estado.pids.filter(vivo) };
    const passo = proximoPasso(estado, olhada, a.faltasParaFechar);
    estado = passo.estado;
    if (estado.pids.length) a.aoVer();
    if (passo.fazer === "encerrar") return;
    fazer = passo.fazer;
    if (passo.esperaMs) await esperar(passo.esperaMs);
  }
}

/** Listas seguidas sem nada da pasta até dar o cliente como fechado (uma só pode ser a troca de processo). */
const FALTAS_DO_CLIENTE = 2;

export interface AcompanharPartidas {
  /** Pasta do jogo: minúsculas, terminada em barra. */
  pasta: string;
  /** .exe da partida, relativos à pasta e em minúsculas. */
  exes: readonly string[];
  /** false: a sessão foi encerrada por fora, parar de olhar. */
  continuar: () => boolean;
  /** Nada da pasta apareceu ainda: já é hora de desistir? */
  desistir: () => boolean;
  /** O cliente está aberto, sem partida (chamado a cada lista). */
  aoCliente: () => void;
  /** Uma partida começou. inicio: quando o processo dela abriu (ms); null: o Windows não disse. */
  aoComecar: (inicio: number | null) => void;
  /** A partida acabou. fim: a última vez em que ela foi vista rodando (ms). */
  aoAcabar: (fim: number) => void;
  // Trocáveis nos testes.
  listar?: () => Promise<Processo[]>;
  vivo?: (pid: number) => boolean;
  esperar?: (ms: number) => Promise<unknown>;
  agora?: () => number;
}

/**
 * Jogo com cliente e partida em processos diferentes (LoL): o tempo no cliente
 * (lobby, fila, seleção de campeão) não conta, cada partida vira uma sessão.
 * Com o cliente aberto, lista a cada PROCURA_MS; na partida, só pergunta se os
 * PIDs dela continuam vivos (não pesa no jogo). Acaba quando nada da pasta
 * aparece em duas listas seguidas.
 */
export async function acompanharPartidas(a: AcompanharPartidas): Promise<void> {
  const listar = a.listar ?? listarProcessos;
  const esperar = a.esperar ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const agora = a.agora ?? Date.now;
  let visto = false;
  let faltas = 0;
  while (a.continuar()) {
    const { cliente, partida } = separarPartida(await listar(), a.pasta, a.exes);
    if (!a.continuar()) return;
    if (partida.length) {
      visto = true;
      faltas = 0;
      const inicios = partida.map((p) => p.inicio).filter((i): i is number => i != null);
      a.aoComecar(inicios.length ? Math.min(...inicios) : null);
      let fim = agora();
      await acompanharPasta({
        pasta: a.pasta,
        exes: a.exes,
        pids: partida.map((p) => p.pid),
        // Os PIDs morreram e a lista não achou outra partida: acabou.
        faltasParaFechar: 1,
        continuar: a.continuar,
        desistir: () => true,
        aoVer: () => (fim = agora()),
        listar,
        vivo: a.vivo,
        esperar,
      });
      if (!a.continuar()) return; // o Covil vai sair: quem conta é o encerramento
      a.aoAcabar(fim);
      continue; // lista de novo na hora: cliente aberto ou fechado?
    }
    if (cliente.length) {
      visto = true;
      faltas = 0;
      a.aoCliente();
    } else if (visto) {
      if (++faltas >= FALTAS_DO_CLIENTE) return;
    } else if (a.desistir()) {
      return;
    }
    await esperar(PROCURA_MS);
  }
}
