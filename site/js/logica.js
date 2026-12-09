// Lógica pura do painel e do jogo: sem DOM, testada com node --test.

export const SISTEMAS = ["agente único", "roteamento", "verificador"];
export const RODADAS = ["base", "melhorias"];

const ACERTO = { correta: "certa", parcial: "parcial", incorreta: "errada" };

/** O acerto de uma execução pela revisão humana: "certa", "parcial" ou "errada". */
export function acerto(e) {
  return ACERTO[e.humano.veredito] ?? "errada";
}

export function vereditoComoAcerto(veredito) {
  return ACERTO[veredito] ?? "errada";
}

/** Filtra por banco e categoria; null quer dizer todos. */
export function filtrar(execucoes, { banco = null, categoria = null } = {}) {
  return execucoes.filter((e) => (!banco || e.banco === banco) && (!categoria || e.categoria === categoria));
}

/** Map pergunta_id -> Map sistema -> {base, melhorias}. */
export function matriz(execucoes) {
  const m = new Map();
  for (const e of execucoes) {
    if (!m.has(e.pergunta_id)) m.set(e.pergunta_id, new Map());
    const linha = m.get(e.pergunta_id);
    if (!linha.has(e.sistema)) linha.set(e.sistema, {});
    linha.get(e.sistema)[e.rodada] = e;
  }
  return m;
}

/** Por sistema, numa rodada: fração de respostas certas (parcial não conta), tokens e segundos médios. */
export function resumo(execucoes, rodada) {
  const r = {};
  for (const s of SISTEMAS) {
    const xs = execucoes.filter((e) => e.rodada === rodada && e.sistema === s);
    const media = (f) => (xs.length ? xs.reduce((a, e) => a + f(e), 0) / xs.length : 0);
    r[s] = {
      n: xs.length,
      certas: xs.filter((e) => acerto(e) === "certa").length,
      acerto: media((e) => (acerto(e) === "certa" ? 1 : 0)),
      tokens: media((e) => e.tokens_total),
      segundos: media((e) => e.segundos ?? 0),
    };
  }
  return r;
}

/** Quantas vezes o palpite do visitante bateu com o juiz e com a revisão humana. */
export function concordancia(palpites) {
  const conta = (chave) => ({ iguais: palpites.filter((p) => p.palpite === p[chave]).length, n: palpites.length });
  return { juiz: conta("juiz"), humano: conta("humano") };
}
