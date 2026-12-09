// Seletor de tema. O <head> já definiu data-theme antes da primeira pintura; aqui só trocamos e guardamos.
const CHAVE = "t2sc-tema";
const ouvintes = new Set();
export const temaAtual = () => document.documentElement.dataset.theme || "light";
export const aoMudarTema = (fn) => ouvintes.add(fn);

function aplicar(tema, guardar) {
  document.documentElement.dataset.theme = tema;
  if (guardar) { try { localStorage.setItem(CHAVE, tema); } catch { /* sem armazenamento: vale só nesta visita */ } }
  const b = document.getElementById("botao-tema");
  if (b) b.setAttribute("aria-label", tema === "dark" ? "Mudar para o tema claro" : "Mudar para o tema escuro");
  for (const fn of ouvintes) fn(tema);
}

export function montar(botao) {
  aplicar(temaAtual(), false);
  botao.addEventListener("click", () => {
    const novo = temaAtual() === "dark" ? "light" : "dark";
    const trocar = () => aplicar(novo, true);
    if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) document.startViewTransition(trocar);
    else trocar();
  });
  // sem escolha guardada, acompanha o sistema
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
    let guardado = null;
    try { guardado = localStorage.getItem(CHAVE); } catch { /* ignora */ }
    if (!guardado) aplicar(e.matches ? "dark" : "light", false);
  });
}
