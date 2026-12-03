import { useEffect, useState } from "react";
import type { Game, LaunchVia, StoreUninstall } from "../../shared/types.ts";
import { descreverLaunchVia, NOME_DO_LAUNCHER } from "../../shared/launcher-rules.ts";
import { formatarTempoDeJogo } from "../../shared/format.ts";
import { Capa } from "./GameCard.tsx";
import { Modal } from "./Modal.tsx";
import { CoverDialog } from "./CoverDialog.tsx";

const api = window.launcher;

function pastaDe(exe: string): string {
  return exe.replace(/[\\/][^\\/]*$/, "");
}

interface Props {
  game: Game;
  rodando: boolean;
  onFechar: () => void;
  onRemover: () => void;
  onDesinstalar: () => void;
  onConfigurar: () => void;
}

export function EditDialog({ game, rodando, onFechar, onRemover, onDesinstalar, onConfigurar }: Props) {
  const [buscandoCapa, setBuscandoCapa] = useState(false);
  const [nome, setNome] = useState(game.name);
  const [exe, setExe] = useState(game.exePath);
  const [pasta, setPasta] = useState(game.workingDir);
  const [args, setArgs] = useState(game.args);
  const [admin, setAdmin] = useState(game.runAsAdmin);
  const [des, setDes] = useState(game.uninstallerPath ?? "");
  /** O usuário escolheu o desinstalador à mão: a procura automática não mexe mais. */
  const [desMexido, setDesMexido] = useState(false);
  const [procurando, setProcurando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  /** Jogo de loja (Steam, Riot, Epic): o desinstalador é a loja. */
  const [loja, setLoja] = useState<StoreUninstall | null>(null);

  useEffect(() => {
    let vivo = true;
    void api.uninstallInfo(game.id).then((i) => vivo && setLoja(i.store));
    return () => {
      vivo = false;
    };
  }, [game.id, game.exePath]);
  /** Launcher que o .exe precisa (Riot Client...), conferido a cada troca de .exe. */
  const [via, setVia] = useState<LaunchVia | null>(game.launchVia ?? null);
  const [usarLauncher, setUsarLauncher] = useState(game.launchVia !== null);

  // A procura do Covil ao abrir pode terminar com o diálogo aberto.
  useEffect(() => {
    if (!desMexido) setDes(game.uninstallerPath ?? "");
  }, [game.uninstallerPath, desMexido]);

  // Confere de novo quando o .exe ou os argumentos mudam (com uma pausa na digitação).
  useEffect(() => {
    let vale = true;
    const t = setTimeout(() => {
      void api.detectLauncher(exe, args).then((v) => {
        if (vale) setVia(v);
      });
    }, 300);
    return () => {
      vale = false;
      clearTimeout(t);
    };
  }, [exe, args]);

  async function trocarExe() {
    const novo = await api.pickExe();
    if (!novo) return;
    // Pasta que seguia o .exe antigo acompanha o novo.
    if (!pasta.trim() || pasta === pastaDe(exe)) setPasta(pastaDe(novo));
    setExe(novo);
    if (!desMexido || !des.trim()) {
      const achado = await api.findUninstaller(novo);
      setDes(achado ?? "");
    }
  }

  async function trocarDesinstalador() {
    const novo = await api.pickExe();
    if (!novo) return;
    setDes(novo);
    setDesMexido(true);
  }

  async function procurarDesinstalador() {
    setProcurando(true);
    try {
      const achado = await api.findUninstaller(exe);
      setDes(achado ?? "");
      setDesMexido(false);
    } finally {
      setProcurando(false);
    }
  }

  async function desinstalar() {
    // Desinstalador trocado e ainda não salvo: vale o que está no campo.
    if (des.trim() !== (game.uninstallerPath ?? "")) {
      await api.updateGame(game.id, { uninstallerPath: des.trim() || null });
    }
    onDesinstalar();
  }

  async function trocarPasta() {
    const nova = await api.pickFolder();
    if (nova) setPasta(nova);
  }

  async function escolherCapa() {
    const img = await api.pickImage();
    if (img) await api.setCover(game.id, img);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    try {
      await api.updateGame(game.id, {
        name: nome,
        exePath: exe,
        workingDir: pasta,
        args,
        runAsAdmin: admin,
        uninstallerPath: des.trim() || null,
        ...(via ? { useLauncher: usarLauncher } : {}),
      });
      onFechar();
    } finally {
      setSalvando(false);
    }
  }

  // A busca de capa ocupa o lugar do diálogo (o que foi digitado aqui continua guardado).
  if (buscandoCapa) {
    return <CoverDialog game={game} onFechar={() => setBuscandoCapa(false)} onConfigurar={onConfigurar} />;
  }

  return (
    <Modal titulo="Editar jogo" onFechar={onFechar}>
      <form className="editar" onSubmit={salvar}>
        <div className="editar-capa">
          <div className="capa-previa">
            <Capa game={game} />
          </div>
          <button type="button" className="btn primario" onClick={() => setBuscandoCapa(true)}>
            Buscar capa
          </button>
          <button type="button" className="btn" onClick={() => void escolherCapa()}>
            Escolher imagem
          </button>
          {game.cover && (
            <button type="button" className="btn link" onClick={() => void api.setCover(game.id, null)}>
              Usar ícone do jogo
            </button>
          )}
          <p className="dica">
            {game.playSeconds > 0 ? `Tempo de jogo: ${formatarTempoDeJogo(game.playSeconds)}` : "Ainda não jogado"}
          </p>
        </div>

        <div className="editar-campos">
          <label className="campo">
            <span>Nome</span>
            <input value={nome} onChange={(e) => setNome(e.target.value)} required autoFocus />
          </label>

          <label className="campo">
            <span>Executável</span>
            <div className="com-botao">
              <input value={exe} onChange={(e) => setExe(e.target.value)} required spellCheck={false} />
              <button type="button" className="btn" onClick={() => void trocarExe()}>
                Procurar
              </button>
            </div>
          </label>

          <label className="campo">
            <span>Pasta de trabalho</span>
            <div className="com-botao">
              <input
                value={pasta}
                onChange={(e) => setPasta(e.target.value)}
                placeholder={pastaDe(exe)}
                spellCheck={false}
              />
              <button type="button" className="btn" onClick={() => void trocarPasta()}>
                Procurar
              </button>
            </div>
            <small>Vazio usa a pasta do executável.</small>
          </label>

          <label className="campo">
            <span>Argumentos</span>
            <input
              value={args}
              onChange={(e) => setArgs(e.target.value)}
              placeholder='ex.: -windowed -lang "pt-BR"'
              spellCheck={false}
            />
          </label>

          <label className="caixa">
            <input type="checkbox" checked={admin} onChange={(e) => setAdmin(e.target.checked)} />
            Executar como administrador
          </label>

          {via && (
            <div className="campo-launcher">
              <label className="caixa">
                <input
                  type="checkbox"
                  checked={usarLauncher}
                  onChange={(e) => setUsarLauncher(e.target.checked)}
                />
                Abrir pelo {NOME_DO_LAUNCHER[via.kind]}
              </label>
              <small>
                {via.kind === "riot"
                  ? `${via.name} só abre pelo Riot Client. `
                  : `${via.name} abre pela ${NOME_DO_LAUNCHER[via.kind]}, como o atalho da loja. `}
                O tempo conta enquanto o jogo estiver aberto, não o launcher.
              </small>
              {usarLauncher && <code className="comando">{descreverLaunchVia(via)}</code>}
            </div>
          )}

          {loja ? (
            <div className="campo">
              <span>Desinstalador</span>
              <div className="desinstalador-loja">{loja.label}</div>
              <small>
                {loja.kind === "epic"
                  ? "Jogo da Epic: desinstala pela biblioteca do Epic Games Launcher, que o Covil abre."
                  : "Jogo de loja: quem desinstala é a própria loja, que o Covil chama em Desinstalar."}
              </small>
            </div>
          ) : (
          <label className="campo">
            <span>Desinstalador</span>
            <div className="com-botao">
              <input
                value={des}
                onChange={(e) => {
                  setDes(e.target.value);
                  setDesMexido(true);
                }}
                placeholder="Nenhum achado na pasta do jogo"
                spellCheck={false}
              />
              <button type="button" className="btn" onClick={() => void procurarDesinstalador()} disabled={procurando}>
                Achar
              </button>
              <button type="button" className="btn" onClick={() => void trocarDesinstalador()}>
                Escolher
              </button>
            </div>
            <small>O que veio com o jogo, como unins000.exe ou Uninstall.exe. Usado em Desinstalar.</small>
          </label>
          )}

          <div className="editar-perigo">
            <div>
              <strong>Desinstalar</strong>
              <small>
                {!des.trim() && !loja
                  ? "Sem desinstalador: acha ou escolhe um acima."
                  : rodando
                    ? "Fecha o jogo antes de desinstalar."
                    : loja
                      ? `Pede para a loja (${loja.label}) apagar os arquivos do PC.`
                      : "Roda o desinstalador do jogo e apaga os arquivos do PC."}
              </small>
            </div>
            <button
              type="button"
              className="btn perigo"
              disabled={(!des.trim() && !loja) || rodando}
              onClick={() => void desinstalar()}
            >
              Desinstalar…
            </button>
            <div>
              <strong>Remover da biblioteca</strong>
              <small>Só tira da lista do Covil. Os arquivos ficam no PC.</small>
            </div>
            <button type="button" className="btn" onClick={onRemover}>
              Remover…
            </button>
          </div>

          <div className="rodape">
            <span className="espaco" />
            <button type="button" className="btn" onClick={onFechar}>
              Cancelar
            </button>
            <button type="submit" className="btn primario" disabled={salvando}>
              Salvar
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
