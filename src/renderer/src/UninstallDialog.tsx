import { useEffect, useState } from "react";
import type { Game, StoreUninstall, UninstallInfo } from "../../shared/types.ts";
import { formatarTamanho, formatarTempoDeJogo } from "../../shared/format.ts";
import { Arco } from "./Icones.tsx";
import { Modal } from "./Modal.tsx";

const api = window.launcher;

/** "da Steam", "no Riot Client": a loja com o artigo certo. */
const LOJA: Record<StoreUninstall["kind"], { da: string; na: string }> = {
  steam: { da: "da Steam", na: "na Steam" },
  riot: { da: "do Riot Client", na: "no Riot Client" },
  epic: { da: "da Epic Games", na: "na Epic Games" },
};

/** "Desinstalar pela Steam", "Desinstalar pelo Riot Client". */
function botaoDaLoja(loja: StoreUninstall): string {
  if (loja.kind === "epic") return "Abrir a Epic";
  return loja.kind === "riot" ? "Desinstalar pelo Riot Client" : "Desinstalar pela Steam";
}

type Etapa =
  | { tipo: "carregando" }
  | { tipo: "confirmar"; info: UninstallInfo }
  | { tipo: "rodando"; silencioso: boolean; loja: StoreUninstall | null }
  | { tipo: "apagando" }
  | { tipo: "recusou"; info: UninstallInfo; motivo: string }
  | { tipo: "sumiu"; sobrouPasta: boolean; pasta: string; destino?: "lixeira" | "apagada" };

interface Props {
  game: Game;
  onFechar: () => void;
  onAviso: (texto: string, erro?: boolean) => void;
  /** Abre a edição do jogo (para escolher o desinstalador à mão). */
  onEditar: () => void;
}

/** Desinstalar: roda o desinstalador que veio com o jogo e, se ele sumiu, tira do Covil. */
export function UninstallDialog({ game, onFechar, onAviso, onEditar }: Props) {
  const [etapa, setEtapa] = useState<Etapa>({ tipo: "carregando" });
  const [silencioso, setSilencioso] = useState(false);
  const [tirarDoCovil, setTirarDoCovil] = useState(true);
  /** Sem desinstalador: marcou que entende que a pasta vai para a Lixeira. */
  const [entendi, setEntendi] = useState(false);
  const [nomeDigitado, setNomeDigitado] = useState("");
  /** Tamanho da pasta; undefined enquanto mede. */
  const [tamanho, setTamanho] = useState<number | null | undefined>(undefined);

  useEffect(() => {
    let vivo = true;
    void api.uninstallInfo(game.id).then((info) => {
      if (!vivo) return;
      setEtapa({ tipo: "confirmar", info });
      if (info.deleteFolder?.allowed) void api.folderSize(game.id).then((t) => vivo && setTamanho(t));
    });
    return () => {
      vivo = false;
    };
  }, [game.id]);

  async function desinstalar(info: UninstallInfo) {
    const loja = info.store;
    setEtapa({ tipo: "rodando", silencioso: !loja && silencioso, loja });
    const r = await api.uninstall(game.id, !loja && silencioso);
    if (r.status === "removido") {
      setEtapa({ tipo: "sumiu", sobrouPasta: r.sobrouPasta, pasta: info.folder });
    } else if (r.status === "continua") {
      onAviso(
        r.cancelouAdmin
          ? `O Windows não deu permissão. ${game.name} continua no PC e no Covil.`
          : `${game.name} continua no PC. Nada mudou no Covil.`,
        r.cancelouAdmin,
      );
      onFechar();
    } else {
      onAviso(r.error, true);
      onFechar();
    }
  }

  async function apagarPasta(info: UninstallInfo, deVez: boolean) {
    setEtapa({ tipo: "apagando" });
    const r = deVez
      ? await api.deleteGameFolder(game.id, info.folder, nomeDigitado)
      : await api.trashGameFolder(game.id, info.folder);
    if (r.status === "removido") {
      setEtapa({ tipo: "sumiu", sobrouPasta: false, pasta: info.folder, destino: deVez ? "apagada" : "lixeira" });
    } else if (r.status === "lixeiraRecusou") {
      setNomeDigitado("");
      setEtapa({ tipo: "recusou", info, motivo: r.error });
    } else {
      onAviso(r.error, true);
      onFechar();
    }
  }

  async function concluir() {
    if (etapa.tipo !== "sumiu") return;
    if (tirarDoCovil) {
      await api.removeGame(game.id);
      onAviso(`${game.name} foi desinstalado e saiu do Covil.`);
    } else {
      onAviso(`${game.name} foi desinstalado. Ficou na lista do Covil.`);
    }
    onFechar();
  }

  // Enquanto o desinstalador roda (ou a pasta sai), o diálogo fica: a pergunta do fim depende dele.
  const fechar =
    etapa.tipo === "sumiu"
      ? () => void concluir()
      : etapa.tipo === "rodando" || etapa.tipo === "apagando"
        ? () => undefined
        : onFechar;

  const nomeBate = nomeDigitado.trim().toLocaleLowerCase("pt-BR") === game.name.trim().toLocaleLowerCase("pt-BR");

  function pararDeEsperar() {
    onAviso(`O Covil parou de acompanhar. Se ${game.name} sumir do PC, remove da biblioteca pelo menu do jogo.`);
    onFechar();
  }

  return (
    <Modal titulo={etapa.tipo === "sumiu" ? "Desinstalado" : `Desinstalar ${game.name}`} onFechar={fechar} estreito>
      <div className="desinstalar">
        {etapa.tipo === "carregando" && (
          <div className="desinstalar-esperando" role="status">
            <Arco largura={48} respirando />
            <span>Procurando o desinstalador…</span>
          </div>
        )}

        {etapa.tipo === "confirmar" && etapa.info.store && (
          <>
            {etapa.info.store.kind === "epic" ? (
              <p>
                <strong>{game.name}</strong> é da Epic Games, e a Epic não deixa outro app pedir a desinstalação. O
                Covil abre o Epic Games Launcher: na Biblioteca, clica nos três pontinhos do jogo e em{" "}
                <strong>Desinstalar</strong>. O Covil percebe quando o jogo sair do PC.
              </p>
            ) : (
              <p>
                <strong>{game.name}</strong> veio {LOJA[etapa.info.store.kind].da}, então quem desinstala é a própria
                loja. Vai abrir a confirmação {LOJA[etapa.info.store.kind].da} e, confirmando lá,{" "}
                <strong>os arquivos do jogo saem do PC</strong>.
              </p>
            )}
            <dl className="desinstalar-dados">
              <dt>Pasta</dt>
              <dd title={etapa.info.folder}>{etapa.info.folder}</dd>
              <dt>Desinstalador</dt>
              <dd>{etapa.info.store.label}</dd>
            </dl>
            {etapa.info.running && (
              <p className="desinstalar-alerta" role="alert">
                {game.name} tá aberto. Fecha o jogo antes de desinstalar.
              </p>
            )}
            <div className="rodape">
              <span className="espaco" />
              <button type="button" className="btn" onClick={onFechar} autoFocus>
                Cancelar
              </button>
              <button
                type="button"
                className={etapa.info.store.kind === "epic" ? "btn primario" : "btn perigo-cheio"}
                disabled={etapa.info.running}
                onClick={() => void desinstalar(etapa.info)}
              >
                {botaoDaLoja(etapa.info.store)}
              </button>
            </div>
          </>
        )}

        {etapa.tipo === "confirmar" && etapa.info.deleteFolder?.allowed === true && (
          <>
            <p>
              <strong>{game.name}</strong> não tem desinstalador. O Covil manda a <strong>pasta inteira do jogo</strong>{" "}
              para a Lixeira, com tudo que tiver dentro (saves guardados ali vão junto).
            </p>
            <dl className="desinstalar-dados">
              <dt>Pasta</dt>
              <dd title={etapa.info.folder}>{etapa.info.folder}</dd>
              <dt>Tamanho</dt>
              <dd>
                {tamanho === undefined ? "Medindo…" : tamanho === null ? "Não deu pra medir" : formatarTamanho(tamanho)}
              </dd>
            </dl>
            <p className="dica">
              Tem desinstalador em outro lugar?{" "}
              <button type="button" className="btn link" onClick={onEditar}>
                Escolher em Editar
              </button>
            </p>
            <label className="caixa">
              <input type="checkbox" checked={entendi} onChange={(e) => setEntendi(e.target.checked)} />
              Entendo que a pasta vai para a Lixeira
            </label>
            {etapa.info.running && (
              <p className="desinstalar-alerta" role="alert">
                {game.name} tá aberto. Fecha o jogo antes de desinstalar.
              </p>
            )}
            <div className="rodape">
              <span className="espaco" />
              <button type="button" className="btn" onClick={onFechar} autoFocus>
                Cancelar
              </button>
              <button
                type="button"
                className="btn perigo-cheio"
                disabled={!entendi || etapa.info.running || tamanho === undefined}
                onClick={() => void apagarPasta(etapa.info, false)}
              >
                Mandar para a Lixeira
              </button>
            </div>
          </>
        )}

        {etapa.tipo === "confirmar" && etapa.info.deleteFolder?.allowed === false && (
          <>
            <p>
              <strong>{game.name}</strong> não tem desinstalador, e essa pasta o Covil não apaga.
            </p>
            <p className="desinstalar-alerta">{etapa.info.deleteFolder.reason}</p>
            <dl className="desinstalar-dados">
              <dt>Pasta</dt>
              <dd title={etapa.info.folder}>{etapa.info.folder}</dd>
            </dl>
            <p className="dica">
              Se o desinstalador estiver em outro lugar, escolhe em Editar. Para só tirar o jogo da lista, use Remover
              da biblioteca.
            </p>
            <div className="rodape">
              <span className="espaco" />
              <button type="button" className="btn" onClick={onFechar}>
                Fechar
              </button>
              <button type="button" className="btn primario" onClick={onEditar}>
                Escolher em Editar
              </button>
            </div>
          </>
        )}

        {etapa.tipo === "apagando" && (
          <div className="desinstalar-esperando" role="status">
            <Arco largura={48} respirando />
            <span>Tirando a pasta de {game.name}…</span>
          </div>
        )}

        {etapa.tipo === "recusou" && (
          <>
            <p className="desinstalar-alerta" role="alert">
              {etapa.motivo}
            </p>
            <p>
              Dá para <strong>apagar de vez</strong>, mas aí <strong>não tem como recuperar</strong>.
            </p>
            <dl className="desinstalar-dados">
              <dt>Pasta</dt>
              <dd title={etapa.info.folder}>{etapa.info.folder}</dd>
              {typeof tamanho === "number" && (
                <>
                  <dt>Tamanho</dt>
                  <dd>{formatarTamanho(tamanho)}</dd>
                </>
              )}
            </dl>
            <label className="campo">
              <span>Para confirmar, digita o nome do jogo: {game.name}</span>
              <input value={nomeDigitado} onChange={(e) => setNomeDigitado(e.target.value)} spellCheck={false} />
            </label>
            <div className="rodape">
              <span className="espaco" />
              <button type="button" className="btn" onClick={onFechar} autoFocus>
                Cancelar
              </button>
              <button
                type="button"
                className="btn perigo-cheio"
                disabled={!nomeBate}
                onClick={() => void apagarPasta(etapa.info, true)}
              >
                Apagar de vez
              </button>
            </div>
          </>
        )}

        {etapa.tipo === "confirmar" && !etapa.info.store && etapa.info.uninstaller && (
          <>
            <p>
              O desinstalador do próprio jogo vai abrir e <strong>apagar os arquivos de {game.name}</strong> do PC.
              Saves guardados na pasta do jogo podem ir junto.
            </p>
            <dl className="desinstalar-dados">
              <dt>Pasta</dt>
              <dd title={etapa.info.folder}>{etapa.info.folder}</dd>
              <dt>Desinstalador</dt>
              <dd title={etapa.info.uninstaller}>{etapa.info.uninstaller}</dd>
            </dl>
            {etapa.info.silentAvailable && (
              <label className="caixa">
                <input type="checkbox" checked={silencioso} onChange={(e) => setSilencioso(e.target.checked)} />
                Modo silencioso: desinstala sem mostrar as janelas do desinstalador
              </label>
            )}
            {etapa.info.running && (
              <p className="desinstalar-alerta" role="alert">
                {game.name} tá aberto. Fecha o jogo antes de desinstalar.
              </p>
            )}
            <div className="rodape">
              <span className="espaco" />
              <button type="button" className="btn" onClick={onFechar} autoFocus>
                Cancelar
              </button>
              <button
                type="button"
                className="btn perigo-cheio"
                disabled={etapa.info.running}
                onClick={() => void desinstalar(etapa.info)}
              >
                Desinstalar
              </button>
            </div>
          </>
        )}

        {etapa.tipo === "rodando" && etapa.loja && (
          <>
            <div className="desinstalar-esperando" role="status">
              <Arco largura={48} respirando />
              <span>
                {etapa.loja.kind === "epic"
                  ? `Na Epic: Biblioteca, três pontinhos de ${game.name}, Desinstalar. O Covil percebe quando o jogo sair do PC.`
                  : `Confirma a desinstalação ${LOJA[etapa.loja.kind].na}. O Covil percebe quando o jogo sair do PC.`}
              </span>
            </div>
            <div className="rodape">
              <span className="espaco" />
              <button type="button" className="btn" onClick={() => void api.stopUninstall(game.id)}>
                {etapa.loja.kind === "epic" ? "Desisti" : `Cancelei ${LOJA[etapa.loja.kind].na}`}
              </button>
            </div>
          </>
        )}

        {etapa.tipo === "rodando" && !etapa.loja && (
          <>
            <div className="desinstalar-esperando" role="status">
              <Arco largura={48} respirando />
              <span>
                {etapa.silencioso
                  ? `Desinstalando ${game.name}…`
                  : "O desinstalador do jogo tá aberto. Termina por lá; o Covil confere quando ele fechar."}
              </span>
            </div>
            <p className="dica">Se o Windows pedir permissão de administrador, é o desinstalador do jogo.</p>
            <div className="rodape">
              <span className="espaco" />
              <button type="button" className="btn link" onClick={pararDeEsperar}>
                Parar de esperar
              </button>
            </div>
          </>
        )}

        {etapa.tipo === "sumiu" && (
          <>
            <p>
              <strong>{game.name}</strong>{" "}
              {etapa.destino === "lixeira"
                ? "foi para a Lixeira. Dá para recuperar por lá enquanto não esvaziar."
                : etapa.destino === "apagada"
                  ? "foi apagado de vez."
                  : "saiu do PC."}
              {etapa.sobrouPasta && " Sobraram alguns arquivos na pasta do jogo (saves ou configurações)."}
            </p>
            {etapa.sobrouPasta && <p className="dica">{etapa.pasta}</p>}
            <label className="caixa">
              <input type="checkbox" checked={tirarDoCovil} onChange={(e) => setTirarDoCovil(e.target.checked)} />
              Tirar da biblioteca do Covil
            </label>
            {tirarDoCovil && game.playSeconds > 0 && (
              <p className="dica">
                O tempo de jogo ({formatarTempoDeJogo(game.playSeconds)}) sai junto. Desmarca para manter o jogo na
                lista com o tempo.
              </p>
            )}
            <div className="rodape">
              <span className="espaco" />
              <button type="button" className="btn primario" onClick={() => void concluir()} autoFocus>
                Pronto
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

interface PropsRemover {
  game: Game;
  onFechar: () => void;
  onRemovido: () => void;
  onDesinstalar: () => void;
}

/** Remover da biblioteca: só tira da lista do Covil, sem tocar nos arquivos. */
export function RemoveDialog({ game, onFechar, onRemovido, onDesinstalar }: PropsRemover) {
  async function remover() {
    await api.removeGame(game.id);
    onRemovido();
  }
  return (
    <Modal titulo="Remover da biblioteca" onFechar={onFechar} estreito>
      <div className="desinstalar">
        <p>
          <strong>{game.name}</strong> sai da lista do Covil, mas <strong>continua instalado no PC</strong>. Dá para
          adicionar de novo quando quiser.
        </p>
        {game.playSeconds > 0 && (
          <p className="dica">O tempo de jogo ({formatarTempoDeJogo(game.playSeconds)}) sai junto.</p>
        )}
        <p className="dica">
          Quer apagar o jogo do PC?{" "}
          <button type="button" className="btn link" onClick={onDesinstalar}>
            Desinstalar
          </button>
        </p>
        <div className="rodape">
          <span className="espaco" />
          <button type="button" className="btn" onClick={onFechar} autoFocus>
            Cancelar
          </button>
          <button type="button" className="btn perigo" onClick={() => void remover()}>
            Remover da biblioteca
          </button>
        </div>
      </div>
    </Modal>
  );
}
