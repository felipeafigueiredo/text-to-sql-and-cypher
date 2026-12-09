// Realce de sintaxe mínimo para SQL e Cypher: parte o texto em pedaços {tipo, texto}. Função pura, testada.
const PALAVRAS = new Set(("select from where and or not in as join left right inner outer on using group by order having limit " +
  "distinct count avg sum min max round case when then else end is null like ilike between desc asc with union all " +
  "match optional return unwind collect exists size unaccent lower upper percentile_cont within any true false").split(" "));
const PARTES = /('(?:[^'\\]|\\.|'')*'?|"(?:[^"\\]|\\.)*"?)|(--[^\n]*|\/\/[^\n]*)|(\b\d+(?:\.\d+)?\b)|(:[A-Z][A-Za-z_]*)|([A-Za-z_][A-Za-z_0-9]*)|(<?-\[|\]->?|<-|->|[-=<>!*+/%|]+)|([\s\S])/g;

export function pedacos(texto) {
  const saida = [];
  const por = (tipo, t) => {
    const ultimo = saida[saida.length - 1];
    if (ultimo && ultimo.tipo === tipo && tipo === "texto") ultimo.texto += t;
    else saida.push({ tipo, texto: t });
  };
  for (const m of String(texto).matchAll(PARTES)) {
    if (m[1]) por("texto-literal", m[1]);
    else if (m[2]) por("comentario", m[2]);
    else if (m[3]) por("numero", m[3]);
    else if (m[4]) por("rotulo", m[4]);
    else if (m[5]) por(PALAVRAS.has(m[5].toLowerCase()) ? "palavra" : "texto", m[5]);
    else if (m[6]) por("operador", m[6]);
    else por("texto", m[7]);
  }
  return saida;
}

/** Escreve o texto colorido no elemento; não refaz o DOM se o texto não mudou. */
export function pintar(alvo, texto) {
  if (alvo._texto === texto) return;
  alvo._texto = texto;
  alvo.replaceChildren(...pedacos(texto).map((p) => {
    if (p.tipo === "texto") return document.createTextNode(p.texto);
    const s = document.createElement("span");
    s.className = `r-${p.tipo}`;
    s.textContent = p.texto;
    return s;
  }));
}
