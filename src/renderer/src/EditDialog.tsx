import { useEffect, useState } from "react";
import type { Game } from "../../shared/types.ts";
import { formatarTempoDeJogo } from "../../shared/format.ts";
import { Capa } from "./GameCard.tsx";
import { Modal } from "./Modal.tsx";

const api = window.launcher;

function pastaDe(exe: string): string {
  return exe.replace(/[\\/][^\\/]*$/, "");
}

interface Props {
  game: Game;
  onFechar: () => void;
  onRemovido: () => void;
}

export function EditDialog({ game, onFechar, onRemovido }: Props) {
  const [nome, setNome] = useState(game.name);
  const [exe, setExe] = useState(game.exePath);
  const [pasta, setPasta] = useState(game.workingDir);
  const [args, setArgs] = useState(game.args);
  const [admin, setAdmin] = useState(game.runAsAdmin);
  const [confirmandoRemocao, setConfirmandoRemocao] = useState(false);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => setConfirmandoRemocao(false), [game.id]);

  async function trocarExe() {
    const novo = await api.pickExe();
    if (!novo) return;
    // Pasta que seguia o .exe antigo acompanha o novo.
    if (!pasta.trim() || pasta === pastaDe(exe)) setPasta(pastaDe(novo));
    setExe(novo);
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
      });
      onFechar();
    } finally {
      setSalvando(false);
    }
  }

  async function remover() {
    if (!confirmandoRemocao) {
      setConfirmandoRemocao(true);
      return;
    }
    await api.removeGame(game.id);
    onRemovido();
  }

  return (
    <Modal titulo="Editar jogo" onFechar={onFechar}>
      <form className="editar" onSubmit={salvar}>
        <div className="editar-capa">
          <div className="capa-previa">
            <Capa game={game} />
          </div>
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

          <div className="rodape">
            <button type="button" className="btn perigo" onClick={() => void remover()}>
              {confirmandoRemocao ? "Confirmar: tirar da biblioteca" : "Remover"}
            </button>
            <span className="espaco" />
            <button type="button" className="btn" onClick={onFechar}>
              Cancelar
            </button>
            <button type="submit" className="btn primario" disabled={salvando}>
              Salvar
            </button>
          </div>
          {confirmandoRemocao && (
            <p className="dica">Só tira da biblioteca. Os arquivos do jogo continuam no PC.</p>
          )}
        </div>
      </form>
    </Modal>
  );
}
