// A seleção atual da página. As seções não se conhecem: cada uma assina o estado e reage às chaves que mudaram.

export const estado = {
  rodada: "base",        // "base" ou "melhorias"
  pergunta: "P09",       // pergunta em replay
  sistema: null,         // sistema em destaque (vem do clique na matriz)
  t: 0,                  // instante do replay, em segundos
  tocando: false,
  velocidade: 4,
  metrica: "preco_mediano",
  modoMapa: "mapa",      // "mapa" ou "grafo"
  banco: null,           // filtros do painel
  categoria: null,
  acesos: new Map(),     // distrito -> conjunto de sistemas que o citaram até t
};

const inscritos = new Set();

export function assinar(fn) {
  inscritos.add(fn);
  return () => inscritos.delete(fn);
}

export function mudar(parcial) {
  const mudou = Object.keys(parcial).filter((k) => estado[k] !== parcial[k]);
  if (!mudou.length) return;
  Object.assign(estado, parcial);
  for (const fn of inscritos) fn(estado, mudou);
}
