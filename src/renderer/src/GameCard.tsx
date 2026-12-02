import type { Game } from "../../shared/types.ts";
import { formatarTempoDeJogo, formatarUltimaVez } from "../../shared/format.ts";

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
      style={{ background: `linear-gradient(160deg, hsl(${h} 45% 32%), hsl(${(h + 40) % 360} 50% 14%))` }}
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

interface Props {
  game: Game;
  rodando: boolean;
  onJogar: () => void;
  onEditar: () => void;
  onFavoritar: () => void;
  onAbrirPasta: () => void;
}

export function GameCard({ game, rodando, onJogar, onEditar, onFavoritar, onAbrirPasta }: Props) {
  return (
    <article className={rodando ? "card rodando" : "card"} onDoubleClick={rodando ? undefined : onJogar}>
      <div className="card-capa">
        <Capa game={game} />
        {rodando && <span className="selo-rodando">● Rodando</span>}
        <button
          className={game.favorite ? "favorito ligado" : "favorito"}
          title={game.favorite ? "Tirar dos favoritos" : "Favoritar"}
          aria-label={game.favorite ? "Tirar dos favoritos" : "Favoritar"}
          onClick={onFavoritar}
        >
          {game.favorite ? "★" : "☆"}
        </button>
        <div className="card-sobreposicao">
          <button className="btn primario jogar" onClick={onJogar} disabled={rodando}>
            {rodando ? "Rodando" : "▶ Jogar"}
          </button>
          <div className="card-secundarias">
            <button className="btn pequeno" onClick={onEditar}>
              Editar
            </button>
            <button className="btn pequeno" onClick={onAbrirPasta}>
              Abrir pasta
            </button>
          </div>
        </div>
      </div>
      <div className="card-info">
        <h3 title={game.name}>{game.name}</h3>
        <p>
          {rodando ? "Rodando agora" : formatarUltimaVez(game.lastPlayedAt)}
          {game.playSeconds > 0 && <> · {formatarTempoDeJogo(game.playSeconds)}</>}
        </p>
      </div>
    </article>
  );
}
