import test from "node:test";
import assert from "node:assert/strict";
import { pedacos } from "../js/realce.js";

const tipos = (t) => pedacos(t).filter((p) => p.tipo !== "texto").map((p) => `${p.tipo}:${p.texto}`);

test("o texto remontado é igual ao original", () => {
  for (const t of ["SELECT avg(price) FROM listing WHERE neighbourhood = 'Bras' -- fim", "MATCH (a:Neighbourhood {name: 'Pinheiros'})-[:BORDERS]-(b) RETURN b.name", "SELECT 'aberta", ""])
    assert.equal(pedacos(t).map((p) => p.texto).join(""), t);
});

test("SQL: palavras, número e literal", () => {
  assert.deepEqual(tipos("SELECT name FROM listing WHERE price > 100 AND name = 'x y'"),
    ["palavra:SELECT", "palavra:FROM", "palavra:WHERE", "operador:>", "numero:100", "palavra:AND", "operador:=", "texto-literal:'x y'"]);
});

test("Cypher: rótulo, relação e palavras", () => {
  const t = tipos("MATCH (a:Neighbourhood)-[:BORDERS]-(b) RETURN count(b)");
  assert.ok(t.includes("rotulo::Neighbourhood") && t.includes("rotulo::BORDERS"));
  assert.ok(t.includes("palavra:MATCH") && t.includes("palavra:RETURN") && t.includes("palavra:count"));
  assert.ok(t.includes("operador:-[") && t.includes("operador:]-"));
});

test("palavra dentro de identificador ou de literal não é realçada", () => {
  assert.deepEqual(tipos("selection 'select'"), ["texto-literal:'select'"]);
});
