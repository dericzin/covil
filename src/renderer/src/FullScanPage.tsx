import { useEffect, useMemo, useRef, useState } from "react";
import type { DriveInfo, FullScanCandidate, FullScanEvent } from "../../shared/types.ts";
import { NOTA_PROVAVEL } from "../../shared/full-scan-rules.ts";
import { formatarTamanho, nomeDoDisco, resumoDosAchados } from "../../shared/format.ts";
import { Arco, IconeDisco } from "./Icones.tsx";

const api = window.launcher;

interface Linha {
  c: FullScanCandidate;
  marcado: boolean;
  nome: string;
  exe: string;
}

type Estado = "inicio" | "varrendo" | "cancelando" | "fim";

interface Props {
  visivel: boolean;
  onAviso: (texto: string, erro?: boolean) => void;
  /** Para a barra lateral: varrendo? quantos achados? */
  onStatus: (s: { varrendo: boolean; achados: number }) => void;
}

export function relativo(exe: string, pasta: string): string {
  return exe.toLowerCase().startsWith(pasta.toLowerCase())
    ? exe.slice(pasta.length).replace(/^[\\/]/, "")
    : exe;
}

function duracao(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${s % 60} s`;
}

const icones = new Map<string, Promise<string | null>>();
function iconeDe(exe: string): Promise<string | null> {
  let p = icones.get(exe);
  if (!p) {
    p = api.exeIcon(exe);
    icones.set(exe, p);
  }
  return p;
}

export function Icone({ exe, nome }: { exe: string; nome: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    void iconeDe(exe).then((s) => vivo && setSrc(s));
    return () => {
      vivo = false;
    };
  }, [exe]);
  return (
    <div className="vr-icone">
      {src ? <img src={src} alt="" /> : <span>{nome.trim().charAt(0).toUpperCase() || "?"}</span>}
    </div>
  );
}

export function Nota({ c }: { c: Pick<FullScanCandidate, "score" | "reasons"> }) {
  const provavel = c.score >= NOTA_PROVAVEL;
  return (
    <div className={provavel ? "vr-nota provavel" : "vr-nota talvez"} title={c.reasons.join(" · ") || "Sem sinais fortes"}>
      <strong>{c.score}</strong>
      <span>{provavel ? "Provável" : "Talvez"}</span>
    </div>
  );
}

export function FullScanPage({ visivel, onAviso, onStatus }: Props) {
  const [discos, setDiscos] = useState<DriveInfo[] | null>(null);
  const [escolhidos, setEscolhidos] = useState<Set<string>>(new Set());
  const [estado, setEstado] = useState<Estado>("inicio");
  const [progresso, setProgresso] = useState({ dir: "", dirs: 0, found: 0 });
  const [resumo, setResumo] = useState<string>("");
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [soProvaveis, setSoProvaveis] = useState(false);
  const [lembrarDesmarcados, setLembrarDesmarcados] = useState(true);
  const [recusados, setRecusados] = useState(0);
  const [importando, setImportando] = useState(false);
  // Para o resumo do fim ("Achamos 12 jogos no disco D:"): o que já chegou e onde se procurou.
  // Guardado direto no evento: o fim pode chegar antes do React aplicar as últimas linhas.
  const achadasRef = useRef<Set<string>>(new Set());
  const raizesRef = useRef<string[]>([]);

  useEffect(() => {
    void api.listDrives().then((d) => {
      setDiscos(d);
      setEscolhidos(new Set(d.map((x) => x.root)));
    });
    void api.rejectedCount().then(setRecusados);
  }, []);

  useEffect(
    () =>
      api.onFullScanEvent((ev: FullScanEvent) => {
        if (ev.type === "progress") {
          setProgresso({ dir: ev.dir, dirs: ev.dirs, found: ev.found });
        } else if (ev.type === "candidate") {
          const c = ev.candidate;
          achadasRef.current.add(c.folder);
          setLinhas((ls) =>
            ls.some((l) => l.c.folder === c.folder)
              ? ls
              : [...ls, { c, marcado: c.score >= NOTA_PROVAVEL, nome: c.suggestedName, exe: c.exes[0]! }],
          );
        } else {
          setEstado("fim");
          setProgresso((p) => ({ ...p, dirs: ev.dirs || p.dirs }));
          const achados = resumoDosAchados(
            [...achadasRef.current],
            raizesRef.current,
          );
          const detalhes = `${ev.ms && ev.ms >= 1000 ? `${duracao(ev.ms)} · ` : ""}${(ev.dirs || 0).toLocaleString("pt-BR")} pastas vistas`;
          setResumo(
            ev.error
              ? `Deu ruim na varredura: ${ev.error}`
              : ev.canceled
                ? `Paramos no meio. ${achados} até aqui · ${detalhes}`
                : `${achados} · ${detalhes}`,
          );
        }
      }),
    [],
  );

  const varrendo = estado === "varrendo" || estado === "cancelando";
  useEffect(() => onStatus({ varrendo, achados: linhas.length }), [varrendo, linhas.length, onStatus]);

  function comecar() {
    const raizes = (discos ?? []).map((d) => d.root).filter((r) => escolhidos.has(r));
    if (!raizes.length) return;
    raizesRef.current = raizes;
    achadasRef.current = new Set();
    setLinhas([]);
    setResumo("");
    setProgresso({ dir: raizes[0]!, dirs: 0, found: 0 });
    setEstado("varrendo");
    void api.startFullScan(raizes);
  }

  function cancelar() {
    setEstado("cancelando");
    void api.cancelFullScan();
  }

  function mudar(folder: string, parte: Partial<Linha>) {
    setLinhas((ls) => ls.map((l) => (l.c.folder === folder ? { ...l, ...parte } : l)));
  }

  async function recusar(folders: string[]) {
    if (!folders.length) return;
    const n = await api.rejectFolders(folders);
    setRecusados(n);
    const fora = new Set(folders);
    setLinhas((ls) => ls.filter((l) => !fora.has(l.c.folder)));
  }

  const visiveis = useMemo(
    () =>
      linhas
        .filter((l) => !soProvaveis || l.c.score >= NOTA_PROVAVEL)
        .sort((a, b) => b.c.score - a.c.score || a.nome.localeCompare(b.nome, "pt-BR")),
    [linhas, soProvaveis],
  );
  const marcados = linhas.filter((l) => l.marcado && l.nome.trim());
  const provaveis = linhas.filter((l) => l.c.score >= NOTA_PROVAVEL).length;

  async function importar() {
    setImportando(true);
    try {
      const criados = await api.addGames(marcados.map((l) => ({ name: l.nome.trim(), exePath: l.exe })));
      const desmarcados = lembrarDesmarcados && !varrendo ? linhas.filter((l) => !l.marcado).map((l) => l.c.folder) : [];
      if (desmarcados.length) setRecusados(await api.rejectFolders(desmarcados));
      const sairam = new Set([...marcados.map((l) => l.c.folder), ...desmarcados]);
      setLinhas((ls) => ls.filter((l) => !sairam.has(l.c.folder)));
      const n = criados.length;
      const d = desmarcados.length;
      onAviso(
        (n === 1 ? "1 jogo novo no Covil" : `${n} jogos novos no Covil`) +
          (d === 1 ? ". 1 desmarcado não volta mais." : d ? `. ${d} desmarcados não voltam mais.` : ". Bora jogar!"),
      );
    } finally {
      setImportando(false);
    }
  }

  const totalDiscos = (discos ?? []).filter((d) => escolhidos.has(d.root));

  return (
    <section className="varredura" hidden={!visivel}>
      <div className="titulo">
        <h1>Escanear o PC</h1>
        {linhas.length > 0 && <span className="chip">{linhas.length}</span>}
      </div>
      <p className="vr-sub">
        Procuramos jogos em todos os discos, longe das pastas do Windows. Nada entra no Covil sem o seu ok.
      </p>

      <div className="vr-corpo">
        {/* Discos */}
        <div className="vr-painel">
          <div className="vr-painel-topo">
            <h2>Discos</h2>
            <span className="dica">
              {discos === null ? "Procurando discos…" : `${totalDiscos.length} de ${discos.length} marcados`}
            </span>
          </div>
          <div className="vr-discos">
            {(discos ?? []).map((d) => {
              const ligado = escolhidos.has(d.root);
              const usado = d.sizeBytes ? 1 - d.freeBytes / d.sizeBytes : 0;
              return (
                <label key={d.root} className={ligado ? "vr-disco ligado" : "vr-disco"}>
                  <input
                    type="checkbox"
                    checked={ligado}
                    disabled={varrendo}
                    onChange={(e) =>
                      setEscolhidos((s) => {
                        const n = new Set(s);
                        if (e.target.checked) n.add(d.root);
                        else n.delete(d.root);
                        return n;
                      })
                    }
                  />
                  <IconeDisco tamanho={22} />
                  <div className="vr-disco-info">
                    <strong>
                      {nomeDoDisco(d.root)} <span>{d.label}</span>
                      {d.system && <em>Windows</em>}
                    </strong>
                    {d.sizeBytes > 0 && (
                      <>
                        <div className="vr-uso">
                          <i style={{ width: `${Math.round(usado * 100)}%` }} />
                        </div>
                        <small>
                          {formatarTamanho(d.freeBytes)} livres de {formatarTamanho(d.sizeBytes)}
                        </small>
                      </>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
          <div className="vr-acoes">
            {varrendo ? (
              <button className="btn perigo" onClick={cancelar} disabled={estado === "cancelando"}>
                {estado === "cancelando" ? "Cancelando…" : "Cancelar"}
              </button>
            ) : (
              <button className="btn primario" onClick={comecar} disabled={!totalDiscos.length}>
                {estado === "inicio" ? "Bora escanear" : "Escanear de novo"}
              </button>
            )}
            {recusados > 0 && !varrendo && (
              <span className="dica">
                {recusados === 1 ? "1 pasta escondida" : `${recusados} pastas escondidas`} ·{" "}
                <button
                  className="btn link"
                  onClick={() => void api.forgetRejected().then(() => setRecusados(0))}
                >
                  mostrar de novo
                </button>
              </span>
            )}
          </div>
        </div>

        {/* Progresso */}
        {estado !== "inicio" && (
          <div className="vr-progresso">
            <div className={varrendo ? "vr-barra andando" : "vr-barra"}>
              <i />
            </div>
            <div className="vr-progresso-texto">
              {varrendo ? (
                <>
                  <span className="vr-pasta" title={progresso.dir}>
                    {estado === "cancelando" ? "Cancelando…" : progresso.dir}
                  </span>
                  <span className="dica">
                    {progresso.dirs.toLocaleString("pt-BR")} pastas · {linhas.length}{" "}
                    {linhas.length === 1 ? "jogo achado" : "jogos achados"}
                  </span>
                </>
              ) : (
                <span className="dica">
                  {resumo}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Revisão */}
        {estado !== "inicio" && (
          <div className="vr-revisao">
            <div className="vr-ferramentas">
              <label className="caixa">
                <input
                  type="checkbox"
                  checked={linhas.length > 0 && linhas.every((l) => l.marcado)}
                  onChange={(e) => setLinhas((ls) => ls.map((l) => ({ ...l, marcado: e.target.checked })))}
                />
                Marcar todos
              </label>
              <button
                className="btn"
                onClick={() => setLinhas((ls) => ls.map((l) => ({ ...l, marcado: l.c.score >= NOTA_PROVAVEL })))}
              >
                Só os prováveis
              </button>
              <span className="espaco" />
              <label className="caixa dica">
                <input type="checkbox" checked={soProvaveis} onChange={(e) => setSoProvaveis(e.target.checked)} />
                Mostrar só prováveis ({provaveis})
              </label>
            </div>

            {visiveis.length === 0 ? (
              <div className="vr-vazio vazio-pequeno">
                <Arco largura={56} apagado={!varrendo} respirando={varrendo} />
                <p>
                  {varrendo
                    ? "Procurando… os jogos vão aparecendo aqui."
                    : "Nenhum jogo novo. O que já tá no Covil ou foi escondido não aparece."}
                </p>
              </div>
            ) : (
              <div className="vr-lista">
                {visiveis.map((l) => (
                  <div key={l.c.folder} className={l.marcado ? "vr-linha" : "vr-linha desmarcada"}>
                    <input
                      type="checkbox"
                      aria-label={`Importar ${l.nome}`}
                      checked={l.marcado}
                      onChange={(e) => mudar(l.c.folder, { marcado: e.target.checked })}
                    />
                    <Icone exe={l.exe} nome={l.nome} />
                    <div className="vr-nome">
                      <input
                        value={l.nome}
                        onChange={(e) => mudar(l.c.folder, { nome: e.target.value })}
                        aria-label="Nome do jogo"
                      />
                      <small title={l.c.folder}>
                        {l.c.sizeBytes > 0 && <b>{formatarTamanho(l.c.sizeBytes)}</b>}
                        <span className="vr-caminho">
                          <bdi>{l.c.folder}</bdi>
                        </span>
                      </small>
                    </div>
                    <select
                      value={l.exe}
                      onChange={(e) => mudar(l.c.folder, { exe: e.target.value })}
                      title={l.exe}
                      aria-label="Executável"
                      disabled={l.c.exes.length < 2}
                    >
                      {l.c.exes.map((exe) => (
                        <option key={exe} value={exe}>
                          {relativo(exe, l.c.folder)}
                        </option>
                      ))}
                    </select>
                    <Nota c={l.c} />
                    <button
                      className="vr-recusar"
                      title="Não é jogo: esconder"
                      aria-label={`Esconder ${l.nome}`}
                      onClick={() => void recusar([l.c.folder])}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {estado !== "inicio" && linhas.length > 0 && (
        <footer className="vr-rodape">
          <span>
            <strong>{marcados.length}</strong> de {linhas.length} selecionados
          </span>
          <label className="caixa dica" title={varrendo ? "Dá pra marcar quando a varredura terminar" : undefined}>
            <input
              type="checkbox"
              checked={lembrarDesmarcados}
              disabled={varrendo}
              onChange={(e) => setLembrarDesmarcados(e.target.checked)}
            />
            Esconder os desmarcados nas próximas
          </label>
          <span className="espaco" />
          <button className="btn primario" disabled={!marcados.length || importando} onClick={() => void importar()}>
            Trazer pro Covil
          </button>
        </footer>
      )}
    </section>
  );
}
