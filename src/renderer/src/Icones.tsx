// Ícones em SVG (traço), sem dependência externa.
import type { ReactNode } from "react";

function Svg({ children, tamanho = 18 }: { children: ReactNode; tamanho?: number }) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

type P = { tamanho?: number };

export const IconeControle = (p: P) => (
  <Svg {...p}>
    <path d="M6 11h4M8 9v4M15 12h.01M18 10h.01" />
    <path d="M17.3 5H6.7a4 4 0 0 0-3.98 3.6l-.7 6.3A2.5 2.5 0 0 0 4.5 18c.9 0 1.6-.5 2-1.2L8 14h8l1.5 2.8c.4.7 1.1 1.2 2 1.2a2.5 2.5 0 0 0 2.48-3.1l-.7-6.3A4 4 0 0 0 17.3 5z" />
  </Svg>
);
export const IconeEstrela = ({ cheia, ...p }: P & { cheia?: boolean }) => (
  <svg
    width={p.tamanho ?? 18}
    height={p.tamanho ?? 18}
    viewBox="0 0 24 24"
    fill={cheia ? "currentColor" : "none"}
    stroke="currentColor"
    strokeWidth={2}
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z" />
  </svg>
);
export const IconeRelogio = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Svg>
);
export const IconeRaio = (p: P) => (
  <Svg {...p}>
    <path d="M13 2 4 14h7l-1 8 9-12h-7z" />
  </Svg>
);
export const IconeMais = (p: P) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);
export const IconePasta = (p: P) => (
  <Svg {...p}>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </Svg>
);
export const IconeBusca = (p: P) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </Svg>
);
export const IconeSeta = (p: P) => (
  <Svg {...p}>
    <path d="m6 9 6 6 6-6" />
  </Svg>
);
export const IconeLista = (p: P) => (
  <Svg {...p}>
    <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />
  </Svg>
);
export const IconeGrade = (p: P) => (
  <Svg {...p}>
    <rect x="4" y="4" width="6.5" height="6.5" rx="1" />
    <rect x="13.5" y="4" width="6.5" height="6.5" rx="1" />
    <rect x="4" y="13.5" width="6.5" height="6.5" rx="1" />
    <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1" />
  </Svg>
);
export const IconeOrdenar = (p: P) => (
  <Svg {...p}>
    <path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4" />
  </Svg>
);
export const IconeAtualizar = (p: P) => (
  <Svg {...p}>
    <path d="M20 11a8 8 0 0 0-14.8-4M4 4v4h4M4 13a8 8 0 0 0 14.8 4M20 20v-4h-4" />
  </Svg>
);
export const IconeAjustes = (p: P) => (
  <Svg {...p}>
    <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" />
    <circle cx="15" cy="6" r="2" />
    <circle cx="9" cy="12" r="2" />
    <circle cx="17" cy="18" r="2" />
  </Svg>
);
export const IconePlay = ({ tamanho = 14 }: P) => (
  <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z" />
  </svg>
);
export const IconeParar = ({ tamanho = 12 }: P) => (
  <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="5" y="5" width="14" height="14" rx="2" />
  </svg>
);

/**
 * Logo do Covil: arco de caverna com um "play" na entrada.
 * Mesmo desenho de build/logo.svg; até 24 px usa a versão simplificada (build/logo-pequeno.svg).
 */
export const Logo = ({ tamanho = 44 }: P) =>
  tamanho <= 24 ? (
    <svg width={tamanho} height={tamanho} viewBox="0 0 16 16" aria-hidden="true">
      <rect width="16" height="16" rx="3.5" fill="#12161c" />
      <path d="M1.5 15V8a6.5 6.5 0 0 1 13 0v7z" fill="#2fd2e6" />
      <path d="M4.5 16V9a3.5 3.5 0 0 1 7 0v7z" fill="#12161c" />
      <path d="M6 9v6l4.5-3z" fill="#2fd2e6" />
    </svg>
  ) : (
    <svg width={tamanho} height={tamanho} viewBox="0 0 256 256" aria-hidden="true">
      <rect width="256" height="256" rx="64" fill="#12161c" />
      <path d="M40 212V132a88 88 0 0 1 176 0v80z" fill="#2fd2e6" />
      <path d="M86 220v-82a42 42 0 0 1 84 0v82z" fill="#12161c" />
      <path
        d="M114 150.5v41a4 4 0 0 0 6.1 3.4l31.4-20.5a4 4 0 0 0 0-6.8l-31.4-20.5a4 4 0 0 0-6.1 3.4z"
        fill="#2fd2e6"
      />
    </svg>
  );

/** O arco do logo em CSS, para a tela de carregamento e os estados vazios. */
export const Arco = ({
  largura = 96,
  apagado,
  respirando,
}: {
  largura?: number;
  apagado?: boolean;
  respirando?: boolean;
}) => (
  <div
    className={["arco", apagado && "apagado", respirando && "respirando"].filter(Boolean).join(" ")}
    style={{ "--arco-largura": `${largura}px` } as React.CSSProperties}
    aria-hidden="true"
  >
    <IconePlay tamanho={Math.round(largura * 0.24)} />
  </div>
);
export const IconeDisco = (p: P) => (
  <Svg {...p}>
    <rect x="3" y="13" width="18" height="7" rx="2" />
    <path d="M5 13 7.5 5h9L19 13M17 16.5h.01M14 16.5h.01" />
  </Svg>
);
export const IconeRadar = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
    <path d="M12 12 18.5 5.5" />
  </Svg>
);
export const IconePresente = (p: P) => (
  <Svg {...p}>
    <rect x="4" y="9" width="16" height="11" rx="1.5" />
    <path d="M3 9h18M12 9v11M12 9c-1.5-3-5-4-5.5-2S9 9 12 9c3 0 5.5-.5 5-2s-3.5-1-5 2" />
  </Svg>
);
export const IconeImagem = (p: P) => (
  <Svg {...p}>
    <rect x="5" y="3" width="14" height="18" rx="2" />
    <path d="M5 16l4-4 3 3 2-2 5 5" />
    <circle cx="14.5" cy="8.5" r="1.5" />
  </Svg>
);
export const IconeEngrenagem = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </Svg>
);
