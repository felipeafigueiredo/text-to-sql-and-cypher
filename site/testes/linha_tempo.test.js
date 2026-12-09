import test from "node:test";
import assert from "node:assert/strict";
import { duracao, passoAtivo, progresso, visiveis } from "../js/linha_tempo.js";

const ps = [
  { tipo: "modelo", inicio: 0, fim: 4 }, { tipo: "consulta", inicio: 4, fim: 4 },
  { tipo: "resultado", inicio: 4, fim: 6 }, { tipo: "resposta", inicio: 6, fim: 6 },
];
test("duração", () => { assert.equal(duracao(ps), 6); assert.equal(duracao([]), 0); });
test("passo ativo", () => {
  assert.equal(passoAtivo(ps, -1), -1); assert.equal(passoAtivo(ps, 0), 0); assert.equal(passoAtivo(ps, 3.9), 0);
  assert.equal(passoAtivo(ps, 4), 2); assert.equal(passoAtivo(ps, 99), 3);
});
test("progresso", () => {
  assert.equal(progresso(ps[0], 2), 0.5); assert.equal(progresso(ps[1], 4), 1);
  assert.equal(progresso(ps[0], 9), 1); assert.equal(progresso(ps[2], 1), 0);
});
test("visíveis", () => { assert.equal(visiveis(ps, 4).length, 3); assert.equal(visiveis(ps, -1).length, 0); });
