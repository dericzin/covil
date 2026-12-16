import type { FaseDoJogo, Game } from "../../shared/types.ts";
import { formatarHorasCurto, formatarTempoDeJogo, formatarUltimaVez } from "../../shared/format.ts";
import { IconeAjustes, IconeEstrela, IconePlay, IconeRelogio } from "./Icones.tsx";

export function urlDaMidia(arquivo: string): string {
  return `media://cover/${encodeURIComponent(arquivo)}`;
}

function corDoNome(nome: string): number {
  let h = 0;
  for (const c of nome) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

function iniciais(nome: string): string {
  return nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function Capa({ game }: { game: Game }) {
  if (game.cover) {
    return <img className="capa-img" src={urlDaMidia(game.cover)} alt="" draggable={false} />;
  }
  const h = corDoNome(game.name);
  return (
    <div
      className="capa-padrao"
      style={{ background: `linear-gradient(160deg, hsl(${h} 40% 30%), hsl(${(h + 40) % 360} 45% 12%))` }}
    >
      {game.icon ? (
        <img className="capa-icone" src={urlDaMidia(game.icon)} alt="" draggable={false} />
      ) : (
        <span className="capa-iniciais">{iniciais(game.name)}</span>
      )}
      <span className="capa-nome">{game.name}</span>
    </div>
  );
}

/** Novidade: entrou no Covil há menos de 3 dias e ainda não foi jogado. */
export function ehNovo(game: Game, agora: number = Date.now()): boolean {
  return !game.lastPlayedAt && agora - new Date(game.addedAt).getTime() < 3 * 86400000;
}

/** LoL: "No cliente" (lobby, fila, seleção de campeão: não conta) ou "Em partida". */
const TEXTO_DA_FASE: Record<FaseDoJogo, string> = { cliente: "No cliente", partida: "Em partida" };

export function textoDeUso(game: Game, rodando: boolean, fase?: FaseDoJogo): string {
  return rodando ? (fase ? TEXTO_DA_FASE[fase] : "Rodando agora") : formatarUltimaVez(game.lastPlayedAt);
}

/** Horas jogadas sempre à vista: relógio + "12 h". */
function TempoDeJogo({ game }: { game: Game }) {
  if (game.playSeconds <= 0) return <span className="tempo-jogo zerado">Não jogado</span>;
  return (
    <span className="tempo-jogo" title={`Tempo de jogo: ${formatarTempoDeJogo(game.playSeconds)}`}>
      <IconeRelogio tamanho={13} />
      <span>{formatarHorasCurto(game.playSeconds)}</span>
    </span>
  );
}

export interface AcoesDoJogo {
  onJogar: () => void;
  onEditar: () => void;
  onFavoritar: () => void;
  onMenu: (x: number, y: number) => void;
}

interface Props extends AcoesDoJogo {
  game: Game;
  rodando: boolean;
  /** Só nos jogos em que conta só a partida (LoL). */
  fase?: FaseDoJogo;
}

export function GameCard({ game, rodando, fase, onJogar, onEditar, onFavoritar, onMenu }: Props) {
  return (
    <article
      className={rodando ? "card rodando" : "card"}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu(e.clientX, e.clientY);
      }}
    >
      <div className="card-capa" onDoubleClick={rodando ? undefined : onJogar} title={game.name}>
        <Capa game={game} />
        {ehNovo(game) && !rodando && (
          <span className="selo selo-novo" title="Chegou agora no Covil">
            Novo
          </span>
        )}
        <div className="card-selos">
          {rodando && (
            <span
              className={fase === "cliente" ? "selo selo-rodando no-cliente" : "selo selo-rodando"}
              title={fase ? TEXTO_DA_FASE[fase] : "Rodando"}
            />
          )}
          <button
            className={game.favorite ? "selo selo-favorito ligado" : "selo selo-favorito"}
            title={game.favorite ? "Tirar dos favoritos" : "Favoritar"}
            aria-label={game.favorite ? "Tirar dos favoritos" : "Favoritar"}
            onClick={onFavoritar}
          >
            <IconeEstrela tamanho={14} cheia={game.favorite} />
          </button>
        </div>
        <div className="card-detalhe">
          <strong>{game.name}</strong>
          <span>{textoDeUso(game, rodando, fase)}</span>
        </div>
      </div>
      <div className="card-barra">
        <TempoDeJogo game={game} />
        <button className="icone-botao" title="Editar" aria-label={`Editar ${game.name}`} onClick={onEditar}>
          <IconeAjustes tamanho={20} />
        </button>
        <button
          className={rodando ? "jogar-redondo rodando" : "jogar-redondo"}
          title={rodando ? "Já está aberto" : "Jogar"}
          aria-label={rodando ? `${game.name} está rodando` : `Jogar ${game.name}`}
          onClick={rodando ? undefined : onJogar}
          aria-disabled={rodando}
        >
          {rodando ? <span className="pulso" /> : <IconePlay tamanho={13} />}
        </button>
      </div>
    </article>
  );
}

/** Linha da visão em lista. */
export function GameRow({ game, rodando, fase, onJogar, onEditar, onFavoritar, onMenu }: Props) {
  return (
    <div
      className={rodando ? "linha rodando" : "linha"}
      onDoubleClick={rodando ? undefined : onJogar}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu(e.clientX, e.clientY);
      }}
    >
      <div className="linha-capa">
        <Capa game={game} />
      </div>
      <div className="linha-nome">
        <strong>{game.name}</strong>
        <span>{textoDeUso(game, rodando, fase)}</span>
      </div>
      <TempoDeJogo game={game} />
      <button
        className={game.favorite ? "icone-botao favorito-ligado" : "icone-botao"}
        title={game.favorite ? "Tirar dos favoritos" : "Favoritar"}
        aria-label={game.favorite ? "Tirar dos favoritos" : "Favoritar"}
        onClick={onFavoritar}
      >
        <IconeEstrela tamanho={18} cheia={game.favorite} />
      </button>
      <button className="icone-botao" title="Editar" aria-label={`Editar ${game.name}`} onClick={onEditar}>
        <IconeAjustes tamanho={20} />
      </button>
      <button
        className={rodando ? "jogar-redondo rodando" : "jogar-redondo"}
        title={rodando ? "Já está aberto" : "Jogar"}
        aria-label={rodando ? `${game.name} está rodando` : `Jogar ${game.name}`}
        onClick={rodando ? undefined : onJogar}
        aria-disabled={rodando}
      >
        {rodando ? <span className="pulso" /> : <IconePlay tamanho={13} />}
      </button>
    </div>
  );
}
