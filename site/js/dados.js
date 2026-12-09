// Carrega os JSON gerados por dados/site.py.

async function json(caminho, oQue) {
  let r;
  try {
    r = await fetch(caminho);
  } catch {
    throw new Error(`Não foi possível carregar ${oQue}. Se a página foi aberta direto do disco, sirva a pasta site/ por HTTP.`);
  }
  if (!r.ok) throw new Error(`Não foi possível carregar ${oQue} (${caminho}: HTTP ${r.status}).`);
  return r.json();
}

/** {execucoes, mapa, custo}. O mapa e o custo são opcionais: sem eles a página segue sem o mapa e sem o rodapé de custo. */
export async function carregar() {
  const execucoes = await json("data/execucoes.json", "as execuções");
  const mapa = await json("data/mapa.json", "o mapa").catch((e) => ({ erro: e.message }));
  const custo = await json("data/custo.json", "o custo").catch(() => null);
  return { execucoes, mapa, custo };
}

/** As três execuções (uma por sistema) de uma pergunta numa rodada, na ordem dos sistemas. */
export function daPergunta(execucoes, pergunta, rodada) {
  return execucoes.filter((e) => e.pergunta_id === pergunta && e.rodada === rodada);
}

export function perguntas(execucoes) {
  const vistas = new Map();
  for (const e of execucoes) {
    if (!vistas.has(e.pergunta_id)) {
      vistas.set(e.pergunta_id, { id: e.pergunta_id, texto: e.pergunta, banco: e.banco, categoria: e.categoria, gabarito: e.gabarito });
    }
  }
  return [...vistas.values()].sort((a, b) => a.id.localeCompare(b.id));
}
