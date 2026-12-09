// Lógica pura do replay: dada a lista de passos de uma execução e um instante t (segundos), diz o que aparece.

export function duracao(passos) {
  return passos.length ? passos[passos.length - 1].fim : 0;
}

/** Índice do último passo que já começou em t; -1 antes do início. */
export function passoAtivo(passos, t) {
  let ativo = -1;
  for (let i = 0; i < passos.length; i++) if (passos[i].inicio <= t) ativo = i;
  return ativo;
}

/** Quanto do passo já passou em t, de 0 a 1. Passos instantâneos valem 1 assim que são alcançados. */
export function progresso(passo, t) {
  if (t < passo.inicio) return 0;
  const d = passo.fim - passo.inicio;
  return d <= 0 ? 1 : Math.min((t - passo.inicio) / d, 1);
}

export function visiveis(passos, t) {
  return passos.filter((p) => p.inicio <= t);
}
