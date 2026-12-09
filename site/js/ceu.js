// Fundo da abertura: os 96 distritos como nós e as 235 vizinhanças como arestas, com pulsos nas cores dos três
// sistemas correndo de um distrito ao vizinho. É o grafo real do Neo4j, não uma textura.
import { aoMudarTema } from "./tema.js";
import { movimentoReduzido } from "./util.js";

export function montar(canvas, mapa) {
  const ctx = canvas.getContext("2d");
  const lat0 = mapa.distritos.reduce((a, d) => a + d.centroide[1], 0) / mapa.distritos.length;
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const pts = mapa.distritos.map((d) => ({ nome: d.nome, x: d.centroide[0] * kx, y: -d.centroide[1], peso: Math.sqrt(d.anuncios || 1), viz: [] }));
  const porNome = new Map(pts.map((p) => [p.nome, p]));
  const arestas = mapa.borders.map(([a, b]) => [porNome.get(a), porNome.get(b)]).filter(([a, b]) => a && b);
  for (const [a, b] of arestas) { a.viz.push(b); b.viz.push(a); }
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const caixa = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  const pesoMax = Math.max(...pts.map((p) => p.peso));
  let L = 0, A = 0, cores = {}, pulsos = [], quadro = 0, visivel = true;

  function medir() {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    L = r.width; A = r.height;
    canvas.width = L * dpr; canvas.height = A * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // telas largas: a cidade tem a altura do texto e entra por trás dele, como marca d'água; estreitas: fundo todo
    const largo = L > 900, area = largo ? { x: L * 0.24, y: A * 0.02, w: L * 0.76 - Math.max(16, Math.min(40, L * 0.04)), h: A * 0.97 } : { x: L * 0.05, y: A * 0.04, w: L * 0.9, h: A * 0.92 };
    const e = Math.min(area.w / (caixa.x1 - caixa.x0), area.h / (caixa.y1 - caixa.y0));
    const ox = area.x + (area.w - (caixa.x1 - caixa.x0) * e) * (largo ? 1 : 0.5), oy = area.y + (area.h - (caixa.y1 - caixa.y0) * e) / 2;
    for (const p of pts) { p.px = ox + (p.x - caixa.x0) * e; p.py = oy + (p.y - caixa.y0) * e; p.r = 1.6 + 4.4 * (p.peso / pesoMax); }
  }
  function lerCores() {
    const cs = getComputedStyle(document.documentElement), v = (n) => cs.getPropertyValue(n).trim();
    cores = { linha: v("--muted"), no: v("--fg"), sistemas: [v("--s1"), v("--s2"), v("--s3")], escuro: document.documentElement.dataset.theme === "dark" };
  }
  function novoPulso() {
    const de = pts[Math.floor(Math.random() * pts.length)];
    if (!de.viz.length) return;
    pulsos.push({ de, para: de.viz[Math.floor(Math.random() * de.viz.length)], t: 0, cor: cores.sistemas[Math.floor(Math.random() * 3)], saltos: 2 + Math.floor(Math.random() * 4) });
  }
  function desenhar() {
    ctx.clearRect(0, 0, L, A);
    ctx.lineWidth = 1; ctx.strokeStyle = cores.linha; ctx.globalAlpha = cores.escuro ? 0.3 : 0.32;
    ctx.beginPath();
    for (const [a, b] of arestas) { ctx.moveTo(a.px, a.py); ctx.lineTo(b.px, b.py); }
    ctx.stroke();
    ctx.fillStyle = cores.no;
    for (const p of pts) {
      ctx.globalAlpha = (cores.escuro ? 0.6 : 0.5) + 0.5 * (p.brilho || 0);
      ctx.beginPath(); ctx.arc(p.px, p.py, p.r * (1 + 0.6 * (p.brilho || 0)), 0, 6.283); ctx.fill();
      if (p.brilho) p.brilho = Math.max(0, p.brilho - 0.02);
    }
    for (const u of pulsos) {
      const x = u.de.px + (u.para.px - u.de.px) * u.t, y = u.de.py + (u.para.py - u.de.py) * u.t;
      ctx.globalAlpha = 0.9; ctx.strokeStyle = u.cor; ctx.lineWidth = 2;
      const c = Math.max(0, u.t - 0.45);
      ctx.beginPath(); ctx.moveTo(u.de.px + (u.para.px - u.de.px) * c, u.de.py + (u.para.py - u.de.py) * c); ctx.lineTo(x, y); ctx.stroke();
      ctx.fillStyle = u.cor; ctx.shadowColor = u.cor; ctx.shadowBlur = cores.escuro ? 14 : 6;
      ctx.beginPath(); ctx.arc(x, y, 3, 0, 6.283); ctx.fill(); ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
  }
  function passo() {
    quadro = 0;
    if (!visivel) return;
    if (pulsos.length < 22 && Math.random() < 0.14) novoPulso();
    for (const u of pulsos) {
      u.t += 0.022;
      if (u.t >= 1) {
        u.para.brilho = 1;
        const proximos = u.para.viz.filter((v) => v !== u.de);
        if (--u.saltos > 0 && proximos.length) { u.de = u.para; u.para = proximos[Math.floor(Math.random() * proximos.length)]; u.t = 0; }
        else u.fim = true;
      }
    }
    pulsos = pulsos.filter((u) => !u.fim);
    desenhar();
    quadro = requestAnimationFrame(passo);
  }
  const ligar = () => { if (!quadro && visivel && !movimentoReduzido()) quadro = requestAnimationFrame(passo); };

  // o canvas acompanha a altura do bloco de texto, para os dois terminarem juntos
  const texto = canvas.parentElement.querySelector(".abertura-conteudo");
  const ajustar = () => { if (texto) canvas.style.height = `${texto.offsetHeight}px`; };
  ajustar();
  if (texto) new ResizeObserver(ajustar).observe(texto);
  lerCores(); medir(); desenhar();
  new ResizeObserver(() => { medir(); desenhar(); }).observe(canvas);
  new IntersectionObserver(([e]) => { visivel = e.isIntersecting; ligar(); }).observe(canvas);
  document.addEventListener("visibilitychange", () => { visivel = !document.hidden; ligar(); });
  aoMudarTema(() => { lerCores(); pulsos = []; desenhar(); });
  ligar();
}
