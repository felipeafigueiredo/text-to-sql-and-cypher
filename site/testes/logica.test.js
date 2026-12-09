import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { acerto, filtrar, matriz, resumo, concordancia, SISTEMAS } from "../js/logica.js";

const e = (o) => ({ rodada: "base", pergunta_id: "P01", sistema: "agente único", banco: "sql", categoria: "filtro",
  humano: { veredito: "correta" }, tokens_total: 100, ...o });

test("acerto pelo humano", () => {
  assert.equal(acerto(e({})), "certa");
  assert.equal(acerto(e({ humano: { veredito: "parcial" } })), "parcial");
  assert.equal(acerto(e({ humano: { veredito: "incorreta" } })), "errada");
});
test("filtros", () => {
  const es = [e({}), e({ banco: "cypher" })];
  assert.equal(filtrar(es, { banco: "cypher", categoria: null }).length, 1);
  assert.equal(filtrar(es, { banco: null, categoria: null }).length, 2);
});
test("matriz", () => {
  const m = matriz([e({}), e({ rodada: "melhorias", humano: { veredito: "incorreta" } })]);
  const c = m.get("P01").get("agente único");
  assert.equal(acerto(c.base), "certa"); assert.equal(acerto(c.melhorias), "errada");
});
test("resumo: parcial não conta como acerto", () => {
  const r = resumo([e({}), e({ pergunta_id: "P02", humano: { veredito: "parcial" }, tokens_total: 300 })], "base");
  assert.equal(r["agente único"].acerto, 0.5); assert.equal(r["agente único"].tokens, 200);
});
test("concordância", () => {
  const c = concordancia([{ palpite: "certa", juiz: "certa", humano: "errada" }, { palpite: "errada", juiz: "errada", humano: "errada" }]);
  assert.deepEqual(c.juiz, { iguais: 2, n: 2 }); assert.deepEqual(c.humano, { iguais: 1, n: 2 });
});
test("os dados gerados dão o acerto do README", () => {
  const es = JSON.parse(readFileSync(new URL("../data/execucoes.json", import.meta.url)));
  const pct = (rodada) => SISTEMAS.map((s) => Math.round(resumo(es, rodada)[s].acerto * 100));
  assert.deepEqual(pct("base"), [55, 40, 70]); assert.deepEqual(pct("melhorias"), [60, 60, 75]);
});
