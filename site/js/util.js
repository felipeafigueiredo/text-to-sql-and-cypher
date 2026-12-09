// Pequenos auxiliares de DOM e de formatação, usados por todas as seções.

export const COR_SISTEMA = { "agente único": "var(--s1)", roteamento: "var(--s2)", verificador: "var(--s3)" };
export const CLASSE_SISTEMA = { "agente único": "s1", roteamento: "s2", verificador: "s3" };
export const SIMBOLO = { certa: "✓", parcial: "◐", errada: "✕" };
export const NOME_ACERTO = { certa: "certa", parcial: "parcial", errada: "errada" };
export const NOME_BANCO = { sql: "SQL", cypher: "Cypher", ambos: "Híbrida", nenhum: "Fora do escopo" };
export const NOME_RODADA = { base: "Rodada base", melhorias: "Rodada de melhorias" };

/** Cria um elemento: el("div.classe#id", {atributos}, ...filhos). Filhos podem ser nós, textos ou listas. */
export function el(seletor, atributos = {}, ...filhos) {
  const [tag, ...resto] = seletor.split(/(?=[.#])/);
  const no = document.createElement(tag || "div");
  for (const r of resto) r[0] === "#" ? (no.id = r.slice(1)) : no.classList.add(r.slice(1));
  for (const [k, v] of Object.entries(atributos)) {
    if (v === false || v == null) continue;
    if (k.startsWith("on")) no.addEventListener(k.slice(2), v);
    else if (k === "html") no.innerHTML = v;
    else no.setAttribute(k, v === true ? "" : v);
  }
  no.append(...filhos.flat().filter((f) => f != null && f !== false));
  return no;
}

const nf0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
export const inteiro = (v) => nf0.format(v);
export const decimal = (v) => nf1.format(v);
export const segundos = (v) => `${nf1.format(v)} s`;
export const pct = (v) => `${Math.round(v * 100)}%`;

/** Um valor de célula de resultado, legível. */
export function celula(v) {
  if (v == null) return "∅";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : nf2.format(v);
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

export const movimentoReduzido = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Uma chamada de ferramenta escrita como o modelo a fez. */
export function textoDaChamada(passo) {
  const a = passo.argumentos || {};
  if (typeof a.consulta === "string") return a.consulta;
  return Object.entries(a).map(([k, v]) => `${k} = ${JSON.stringify(v)}`).join("\n");
}

let dica;
/** Dica flutuante que segue o ponteiro. */
export function mostrarDica(evento, html) {
  dica ??= document.getElementById("dica");
  dica.innerHTML = html;
  dica.hidden = false;
  const { innerWidth: w, innerHeight: h } = window;
  const r = dica.getBoundingClientRect();
  dica.style.left = `${Math.min(evento.clientX + 14, w - r.width - 8)}px`;
  dica.style.top = `${Math.min(evento.clientY + 14, h - r.height - 8)}px`;
}
export function esconderDica() {
  dica ??= document.getElementById("dica");
  dica.hidden = true;
}
