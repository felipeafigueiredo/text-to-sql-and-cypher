# Dashboard no GitHub Pages · plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publicar uma página estática que mostra o replay das 120 execuções gravadas, sincronizado com o mapa dos 96 distritos de São Paulo, e acrescentar ao servidor MCP as ferramentas que atacam os erros medidos.

**Architecture:** Um gerador em Python (`dados/site.py`) transforma `resultados/` e dois arquivos do Inside Airbnb em dois JSON. O site (`site/`) é HTML, CSS e módulos ES sem build: cada seção é um módulo que desenha num contêiner e conversa com as outras só por `estado.js`. A lógica pura (linha do tempo, filtros, concordância) fica em módulos sem DOM, testados com `node --test`.

**Tech Stack:** Python 3.12 (pandas, shapely, pytest), JavaScript ES2022 em módulos, D3 v7 (arquivo em `site/vendor/`), Node 22 só para os testes, GitHub Actions para publicar.

**Spec:** `docs/superpowers/specs/2026-12-09-dashboard-pages-design.md`

## Global Constraints

- Texto da página, comentários e mensagens de commit em português, no estilo do repositório.
- Nenhuma etapa de build no site; nenhum recurso de CDN em tempo de execução além das fontes do Google (as mesmas dos slides: Geist e Geist Mono), com fallback de sistema.
- Cores e tokens: os de `slides/apresentacao.html` (`--s1` agente único, `--s2` roteamento, `--s3` verificador, `--ok`, `--warn`, `--bad`), nos temas claro e escuro.
- O acerto exibido é o da **revisão humana**. Nenhuma frase da página afirma ganho de acerto das ferramentas novas.
- `mapa.json` abaixo de 400 KB; resultados de consulta cortados em 12 linhas.
- Dados brutos em `dados/bruto/`, fora do Git. Só os agregados são publicados, com crédito ao Inside Airbnb (CC BY 4.0).
- Não mudar `avaliacao/perguntas.py` nem os arquivos de `resultados/`.
- Commits pequenos, um por tarefa, terminando com `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.

## Desvio declarado do modelo de plano

O modelo pede o código completo de cada passo. Este plano faz isso para os contratos e os testes da lógica, e descreve por comportamento e critério de aceite os módulos de desenho (SVG, CSS, animação), que só se avaliam no navegador. Escrever esse código duas vezes, no plano e no arquivo, dobraria o custo sem melhorar a revisão.

## Estrutura de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `dados/site.py` | Gera `site/data/execucoes.json` e `site/data/mapa.json` |
| `testes/test_site.py` | Testes do gerador |
| `site/index.html` | Estrutura das seções e contêineres |
| `site/css/estilo.css` | Tokens, layout, temas, movimento reduzido |
| `site/js/dados.js` | Carrega os JSON; consultas por pergunta, sistema e rodada |
| `site/js/estado.js` | Seleção atual e avisos de mudança |
| `site/js/linha_tempo.js` | Lógica pura do replay |
| `site/js/logica.js` | Lógica pura da matriz e do jogo |
| `site/js/painel.js`, `replay.js`, `mapa.js`, `juiz.js`, `ferramentas.js`, `gestalt.js`, `principal.js` | Uma seção cada; `principal.js` liga tudo |
| `site/testes/*.test.js` | Testes da lógica pura |
| `.github/workflows/pages.yml` | Publicação |
| `servidor/server.py`, `servidor/validar.py` | Ferramentas novas e seus casos |

---

### Task 1: Gerador · execuções

**Files:** Create `dados/site.py`, `testes/test_site.py`, `testes/__init__.py`

**Interfaces — produz:**

```python
RODADAS = {"base": "resultados", "melhorias": "resultados/melhorias_parte1"}
MAX_LINHAS_SITE = 12

def sem_acento(texto: str) -> str            # minúsculas, sem acentos
def bairros_citados(textos: list[str], nomes: list[str]) -> list[str]
def cortar_resultado(resultado: str) -> dict # {"colunas","linhas","total","cortado"} ou {"texto"}
def passos(reg: dict) -> list[dict]          # linha do tempo de uma execução
def execucoes(raiz: str, nomes_bairros: list[str]) -> list[dict]
```

Formato de um passo: `{"tipo", "agente", "inicio", "fim", ...conteúdo}`, com `tipo` em
`rota | modelo | consulta | resultado | verificacao | resposta`.

Regras de `passos`:

1. Percorre `reg["chamadas"]` na ordem. Cada chamada vira um passo `modelo` com a duração gravada menos `segundos_carga` (0 quando ausente).
2. Chamada do agente `roteador`: é seguida de um passo `rota` (duração 0) com `rota` e `rota_esperada`.
3. Depois de cada chamada de agente que não seja `roteador` nem `verificador`, entram as consultas ainda não usadas daquele agente, uma por chamada, enquanto houver: um passo `consulta` (duração 0, com `ferramenta` e `argumentos`) e um passo `resultado` (duração gravada da consulta, com `erro` e o resultado cortado). A última chamada de um agente não consome consulta: é a que escreve a resposta.
4. Chamada do agente `verificador`: vira `modelo` seguido de `verificacao` com a próxima entrada de `reg["verificacoes"]` (`aprovada`, `devolvida`, `objecao`, `evidencia`).
5. Fecha com um passo `resposta` (duração 0) com `reg["resposta"]`.
6. `inicio` e `fim` são a soma acumulada; ao final, todos são multiplicados por `total / soma`, com `total = segundos − carga`, para a linha fechar no tempo medido. Se `soma` for 0, os passos ficam em 0.

A regra 3 é uma reconstrução: o trace guarda a ordem dentro de cada lista, não entre elas. Antes de implementar, conferir nos 120 registros que o número de consultas por agente nunca passa do número de chamadas daquele agente menos 1; se passar em algum, as consultas excedentes entram depois da última chamada do agente, e o teste abaixo cobre esse caso.

- [ ] **Step 1: Escrever os testes**

```python
# testes/test_site.py
import json
from dados import site

def reg(**k):
    base = {"execucao": "S1-P01", "pergunta_id": "P01", "sistema": "agente único", "pergunta": "q", "gabarito": "g",
            "resposta": "r", "rota": None, "segundos": 10.0, "chamadas": [], "consultas": [], "verificacoes": [],
            "respostas_anteriores": [], "devolucoes": None, "estourou_limite": False, "erro": None}
    return base | k

def chamada(agente, s, carga=None):
    c = {"agente": agente, "tokens_entrada": 1, "tokens_saida": 1, "segundos": s}
    return c | ({"segundos_carga": carga} if carga is not None else {})

def consulta(agente, s=1.0, erro=False, resultado='{"colunas":["n"],"linhas":[[1]],"total_linhas":1,"truncado":false}'):
    return {"agente": agente, "ferramenta": "consultar_sql", "argumentos": {"consulta": "SELECT 1"},
            "erro": erro, "resultado": resultado, "segundos": s}

def tipos(ps): return [p["tipo"] for p in ps]

def test_execucao_simples_intercala_modelo_consulta_resposta():
    ps = site.passos(reg(chamadas=[chamada("agente", 4), chamada("agente", 4)], consultas=[consulta("agente", 2)]))
    assert tipos(ps) == ["modelo", "consulta", "resultado", "modelo", "resposta"]
    assert ps[0]["inicio"] == 0 and ps[-1]["fim"] == 10.0          # fecha no total medido
    assert all(a["fim"] <= b["inicio"] + 1e-9 for a, b in zip(ps, ps[1:]))

def test_roteamento_tem_passo_de_rota():
    ps = site.passos(reg(rota="sql", chamadas=[chamada("roteador", 1), chamada("sql", 3), chamada("sql", 3)],
                         consultas=[consulta("sql")]))
    assert tipos(ps)[:2] == ["modelo", "rota"] and ps[1]["rota"] == "sql"

def test_verificador_que_devolve():
    v = {"aprovada": False, "devolvida": True, "falhou": False, "objecao": "não bate", "evidencia": "e",
         "resposta": "r0", "apos_consulta": 1}
    ps = site.passos(reg(chamadas=[chamada("agente", 2), chamada("agente", 2), chamada("verificador", 2)],
                         consultas=[consulta("agente")], verificacoes=[v]))
    assert tipos(ps)[-3:] == ["modelo", "verificacao", "resposta"]
    assert ps[-2]["devolvida"] is True and ps[-2]["objecao"] == "não bate"

def test_tempo_de_carga_e_descontado():
    ps = site.passos(reg(segundos=30.0, chamadas=[chamada("agente", 25, carga=20), chamada("agente", 5, carga=0)]))
    assert ps[-1]["fim"] == 10.0

def test_consultas_excedentes_entram_depois_da_ultima_chamada():
    ps = site.passos(reg(chamadas=[chamada("agente", 5)], consultas=[consulta("agente"), consulta("agente")]))
    assert tipos(ps).count("consulta") == 2 and tipos(ps)[-1] == "resposta"

def test_bairros_com_e_sem_acento():
    nomes = ["Pinheiros", "Republica", "Se"]
    assert site.bairros_citados(["WHERE neighbourhood = 'República'", "vizinhos de pinheiros"], nomes) == ["Pinheiros", "Republica"]
    assert site.bairros_citados(["SELECT preco"], nomes) == []        # "Se" não casa dentro de SELECT

def test_corte_de_resultado():
    linhas = [[i] for i in range(40)]
    r = site.cortar_resultado(json.dumps({"colunas": ["n"], "linhas": linhas, "total_linhas": 40, "truncado": False}))
    assert len(r["linhas"]) == 12 and r["total"] == 40 and r["cortado"] is True
    assert site.cortar_resultado("erro de sintaxe") == {"texto": "erro de sintaxe"}

def test_sao_120_execucoes_com_vereditos():
    es = site.execucoes(".", ["Pinheiros"])
    assert len(es) == 120
    assert {e["rodada"] for e in es} == {"base", "melhorias"}
    assert all(e["humano"]["veredito"] in ("correta", "parcial", "incorreta") for e in es)
```

- [ ] **Step 2:** `python -m pytest testes/test_site.py -q` → falha (módulo não existe).
- [ ] **Step 3:** Implementar `dados/site.py` conforme as regras. `bairros_citados` casa nomes inteiros (limite de palavra) depois de `sem_acento`, e devolve na ordem de `nomes`. `execucoes` junta `execucoes.jsonl` com `execucoes.csv` (categoria, banco, checagem, rota esperada, tokens), `juiz.csv` (linha `qual == "final"`) e `revisao_manual.csv`, e confere que o total é 120.
- [ ] **Step 4:** Antes de rodar o último teste, conferir os valores reais de `veredito_humano` nos dois CSV e ajustar a normalização se os rótulos forem outros; rodar `python -m pytest testes/test_site.py -q` → passa.
- [ ] **Step 5:** Commit `Gerador dos dados do site: execuções e linha do tempo do replay`.

### Task 2: Dados brutos e gerador · mapa

**Files:** Modify `dados/site.py`, `testes/test_site.py`, `.gitignore`, `dados/requirements.txt` (só se faltar `shapely`)

**Interfaces — produz:**

```python
def mapa(pasta_bruto: str) -> dict
# {"distritos": [{"nome","grupo","centroide":[lon,lat],"poligonos":[[[lon,lat],...],...],
#                 "anuncios","preco_mediano","nota_media","tipo_comum"}],
#  "borders": [[a,b],...], "coleta": "AAAA-MM-DD a AAAA-MM-DD", "fonte": "Inside Airbnb, CC BY 4.0"}
def main()  # python dados/site.py [--bruto dados/bruto] [--saida site/data]
```

- [ ] **Step 1:** Criar `.venv` e instalar `dados/requirements.txt` e `pytest`. Acrescentar `dados/bruto/` ao `.gitignore`.
- [ ] **Step 2:** Abrir `https://insideairbnb.com/get-the-data/`, achar a seção de São Paulo e baixar `listings.csv.gz` (detalhado) e `neighbourhoods.geojson` para `dados/bruto/`. Registrar a data da coleta. O README cita a coleta de setembro de 2026; se a página só oferecer outra, usar a mais próxima e anotar a diferença no relatório final, porque os agregados não baterão exatamente com os bancos.
- [ ] **Step 3: Testes**

```python
import os, pytest
BRUTO = "dados/bruto"
tem_bruto = pytest.mark.skipif(not os.path.exists(f"{BRUTO}/neighbourhoods.geojson"), reason="sem dados brutos")

@tem_bruto
def test_mapa_tem_96_distritos_e_235_vizinhancas():
    m = site.mapa(BRUTO)
    assert len(m["distritos"]) == 96 and len(m["borders"]) == 235
    nomes = {d["nome"] for d in m["distritos"]}
    assert all(a in nomes and b in nomes for a, b in m["borders"])
    assert sum(d["anuncios"] for d in m["distritos"]) > 40_000

@tem_bruto
def test_mapa_cabe_em_400_kb():
    assert len(json.dumps(site.mapa(BRUTO), ensure_ascii=False, separators=(",", ":"))) < 400_000
```

- [ ] **Step 4:** Implementar. `borders` vem de `dados.recorte.vizinhos` (importar, não copiar). Polígonos: `shape(...).buffer(0).simplify(tol, preserve_topology=True)`, coordenadas com 5 casas, começando em `tol = 0.0005` e subindo até caber. Preço: mesma limpeza e o mesmo `PRECO_MAXIMO` de `recorte.py`. Se o total de arestas não for 235 com a coleta baixada, o gerador falha dizendo o número achado; nesse caso parar e relatar, sem afrouxar a conferência.
- [ ] **Step 5:** `python dados/site.py` grava os dois JSON; conferir os tamanhos; `pytest` passa.
- [ ] **Step 6:** Commit `Gerador do mapa dos distritos e dados do site`.

### Task 3: Lógica pura do site

**Files:** Create `site/js/linha_tempo.js`, `site/js/logica.js`, `site/testes/linha_tempo.test.js`, `site/testes/logica.test.js`, `site/package.json` (`{"type":"module","private":true}`)

**Interfaces — produz:**

```js
// linha_tempo.js
export function duracao(passos)                 // fim do último passo, 0 se vazio
export function passoAtivo(passos, t)           // índice do último passo com inicio <= t; -1 antes do início
export function progresso(passo, t)             // 0..1 dentro do passo; 1 para passos de duração 0 já alcançados
export function visiveis(passos, t)             // passos com inicio <= t
// logica.js
export const SISTEMAS = ["agente único", "roteamento", "verificador"];
export function acerto(e)                       // "certa" | "parcial" | "errada", pelo veredito humano
export function filtrar(execucoes, {banco, categoria})   // null = todos
export function matriz(execucoes)               // Map pergunta_id -> Map sistema -> {base, melhorias}
export function resumo(execucoes, rodada)       // por sistema: {acerto (0..1), tokens (média), n}
export function concordancia(palpites)          // [{palpite, juiz, humano}] -> {juiz:{iguais,n}, humano:{iguais,n}}
```

- [ ] **Step 1: Testes** (`node --test site/testes/`)

```js
// linha_tempo.test.js
import test from "node:test"; import assert from "node:assert/strict";
import { duracao, passoAtivo, progresso, visiveis } from "../js/linha_tempo.js";
const ps = [{tipo:"modelo",inicio:0,fim:4},{tipo:"consulta",inicio:4,fim:4},{tipo:"resultado",inicio:4,fim:6},{tipo:"resposta",inicio:6,fim:6}];
test("duração", () => { assert.equal(duracao(ps), 6); assert.equal(duracao([]), 0); });
test("passo ativo", () => {
  assert.equal(passoAtivo(ps, -1), -1); assert.equal(passoAtivo(ps, 0), 0); assert.equal(passoAtivo(ps, 3.9), 0);
  assert.equal(passoAtivo(ps, 4), 2); assert.equal(passoAtivo(ps, 99), 3);
});
test("progresso", () => { assert.equal(progresso(ps[0], 2), 0.5); assert.equal(progresso(ps[1], 4), 1); assert.equal(progresso(ps[0], 9), 1); });
test("visíveis", () => { assert.equal(visiveis(ps, 4).length, 3); assert.equal(visiveis(ps, -1).length, 0); });
```

```js
// logica.test.js
import test from "node:test"; import assert from "node:assert/strict";
import { acerto, filtrar, matriz, resumo, concordancia } from "../js/logica.js";
const e = (o) => ({rodada:"base", pergunta_id:"P01", sistema:"agente único", banco:"sql", categoria:"filtro",
                   humano:{veredito:"correta"}, tokens_total:100, ...o});
test("acerto pelo humano", () => { assert.equal(acerto(e({})), "certa"); assert.equal(acerto(e({humano:{veredito:"parcial"}})), "parcial"); assert.equal(acerto(e({humano:{veredito:"incorreta"}})), "errada"); });
test("filtros", () => { const es=[e({}), e({banco:"cypher"})]; assert.equal(filtrar(es,{banco:"cypher",categoria:null}).length,1); assert.equal(filtrar(es,{banco:null,categoria:null}).length,2); });
test("matriz", () => { const m = matriz([e({}), e({rodada:"melhorias", humano:{veredito:"incorreta"}})]); const c = m.get("P01").get("agente único"); assert.equal(acerto(c.base),"certa"); assert.equal(acerto(c.melhorias),"errada"); });
test("resumo", () => { const r = resumo([e({}), e({pergunta_id:"P02", humano:{veredito:"parcial"}, tokens_total:300})], "base"); assert.equal(r["agente único"].acerto, 0.5); assert.equal(r["agente único"].tokens, 200); });
test("concordância", () => { const c = concordancia([{palpite:"certa",juiz:"certa",humano:"errada"},{palpite:"errada",juiz:"errada",humano:"errada"}]); assert.deepEqual(c.juiz,{iguais:2,n:2}); assert.deepEqual(c.humano,{iguais:1,n:2}); });
```

Só "certa" conta como acerto no resumo (parcial não), como no README.

- [ ] **Step 2:** rodar → falha. **Step 3:** implementar. **Step 4:** rodar → passa. **Step 5:** Commit `Lógica pura do site: linha do tempo, matriz e concordância`.

### Task 4: Esqueleto, estado e abertura

**Files:** Create `site/index.html`, `site/css/estilo.css`, `site/js/dados.js`, `site/js/estado.js`, `site/js/principal.js`, `site/vendor/d3.v7.min.js`, `.claude/launch.json`

**Interfaces — produz:**

```js
// dados.js
export async function carregar()   // {execucoes, mapa}; lança Error com a mensagem a exibir
// estado.js
export const estado = { rodada:"base", pergunta:"P01", sistema:null, t:0, tocando:false, velocidade:4, metrica:"preco_mediano", modoMapa:"mapa", banco:null, categoria:null };
export function mudar(parcial)     // aplica e avisa os inscritos com as chaves que mudaram
export function assinar(fn)        // fn(estado, chavesMudadas)
// cada seção: export function montar(conteiner, dados)
```

- [ ] **Step 1:** D3 v7: copiar o `d3.min.js` do pacote npm `d3@7.9.0` (instalado numa pasta temporária fora do repositório) para `site/vendor/`.
- [ ] **Step 2:** `index.html` com as seções `#abertura`, `#painel`, `#replay`, `#mapa`, `#juiz`, `#ferramentas` e o rodapé; `estilo.css` com os tokens dos slides, grade responsiva, temas e `prefers-reduced-motion`.
- [ ] **Step 3:** Abertura: a frase do projeto e um anel por sistema com o acerto da rodada base, a seta e o acerto da rodada de melhorias, calculados por `resumo`.
- [ ] **Step 4:** `.claude/launch.json` com um servidor `python3 -m http.server 4173 --directory site`; abrir no navegador e conferir os três anéis contra o README (55/40/70 e 60/60/75), nos dois temas, sem erros no console. Com `site/data` renomeada, a página mostra a mensagem de erro em vez de quebrar.
- [ ] **Step 5:** Commit `Esqueleto do site e abertura`.

### Task 5: Painel comparativo

**Files:** Create `site/js/painel.js`; modify `principal.js`, `estilo.css`

- [ ] **Step 1:** Matriz 20 × 3: cada célula tem duas metades (base à esquerda, melhorias à direita) com cor **e** símbolo (✓, ◐, ✕); a forma do marcador da linha indica o banco. Filtros de banco e categoria esmaecem as linhas fora do filtro. Célula é `button`: clique ou Enter faz `mudar({pergunta, sistema, rodada})` e rola até o replay.
- [ ] **Step 2:** Gráfico de acerto × tokens médios, um ponto por sistema e rodada, com uma linha ligando a base à rodada de melhorias de cada sistema.
- [ ] **Step 3:** No navegador: contar os acertos de uma coluna e comparar com a abertura; filtrar por Cypher e ver seis linhas ativas; navegar só pelo teclado.
- [ ] **Step 4:** Commit `Painel comparativo: matriz de acerto e acerto × custo`.

### Task 6: Replay

**Files:** Create `site/js/replay.js`; modify `principal.js`, `estilo.css`

- [ ] **Step 1:** Três raias para `estado.pergunta` e `estado.rodada`. Cabeçalho com a pergunta e o gabarito. Cada raia lista os passos `visiveis` como cartões: rota (com certo ou errado contra a esperada), modelo (agente e duração), consulta (texto escrito letra a letra conforme `progresso` do passo seguinte), resultado (tabela, com "12 de N linhas" quando cortado, ou o erro marcado), verificação (aprovada ou devolvida com a objeção), resposta, e ao fim os vereditos do juiz e do humano. Abaixo de cada raia, uma barra com os passos em escala de tempo.
- [ ] **Step 2:** Relógio com `requestAnimationFrame`: `t` avança `dt × velocidade`; para no maior `duracao` das três raias. Controles: tocar/pausar (espaço), velocidade 1×/4×/16×, barra de arrastar, reiniciar, e seletor de rodada. Com movimento reduzido, tocar leva direto ao fim.
- [ ] **Step 3:** No navegador: P01 (três sistemas iguais), uma pergunta com devolução do verificador na base, P20 (só rota e resposta), uma execução com erro de ferramenta. Arrastar a barra para o meio e conferir que os cartões batem com o tempo.
- [ ] **Step 4:** Commit `Replay das execuções em três raias`.

### Task 7: Mapa ⇄ grafo

**Files:** Create `site/js/mapa.js`; modify `principal.js`, `estilo.css`

- [ ] **Step 1:** Projeção `d3.geoMercator().fitSize` sobre os polígonos; coroplético pela métrica escolhida (preço mediano, anúncios, nota) com legenda; dica com os números do distrito.
- [ ] **Step 2:** Botão mapa ⇄ grafo: os polígonos encolhem até um círculo no centroide (raio pela oferta) e as 235 arestas aparecem; a volta desfaz. A transição interpola o caminho do polígono para o do círculo com o mesmo número de pontos.
- [ ] **Step 3:** Sincronização: os distritos em `bairros` dos passos visíveis das execuções em replay acendem; os demais esmaecem; as arestas entre distritos acesos ganham destaque. Sem distritos citados, o mapa fica neutro e a legenda diz isso.
- [ ] **Step 4:** No navegador: alternar os dois modos; tocar uma pergunta de vizinhança (P09 a P17) e ver os distritos acenderem conforme o tempo.
- [ ] **Step 5:** Commit `Mapa dos distritos que vira grafo e acompanha o replay`.

### Task 8: Seja o juiz, ferramentas e lente Gestalt

**Files:** Create `site/js/juiz.js`, `site/js/ferramentas.js`, `site/js/gestalt.js`; modify `principal.js`, `estilo.css`, `index.html`

- [ ] **Step 1:** Jogo: sorteia uma execução, mostra pergunta, gabarito e resposta; três botões; depois da escolha revela juiz e humano com as justificativas, atualiza a concordância e oferece "próxima" e "ver o replay". Os palpites ficam em memória (e em `localStorage` com `try/catch`).
- [ ] **Step 2:** Ferramentas: a tabela erro → execuções → ferramenta proposta. As execuções de cada linha são calculadas dos dados (erradas pelo humano, por banco e pergunta), com link que abre o replay. Rótulo visível: "hipótese ainda não medida".
- [ ] **Step 3:** Lente Gestalt: um botão no topo liga marcadores numerados nos oito pontos da tabela de princípios da spec, cada um com o nome e uma frase; Esc desliga.
- [ ] **Step 4:** Conferir no navegador e commit `Seja o juiz, seção de ferramentas e lente Gestalt`.

### Task 9: Acabamento e publicação

**Files:** Create `.github/workflows/pages.yml`; modify `estilo.css`, `index.html`, `README.md`

- [ ] **Step 1:** Passar a página em 375 px e em tela larga, nos dois temas, só com teclado, e com movimento reduzido; corrigir o que aparecer. Conferir contraste dos textos sobre as cores dos sistemas.
- [ ] **Step 2:** Workflow:

```yaml
name: Publicar o site
on:
  push: { branches: [main], paths: ["site/**", ".github/workflows/pages.yml"] }
  workflow_dispatch:
permissions: { contents: read, pages: write, id-token: write }
concurrency: { group: pages, cancel-in-progress: true }
jobs:
  publicar:
    runs-on: ubuntu-latest
    environment: { name: github-pages, url: "${{ steps.deploy.outputs.page_url }}" }
    steps:
      - uses: actions/checkout@v4
      - uses: actions/configure-pages@v5
      - uses: actions/upload-pages-artifact@v3
        with: { path: site }
      - id: deploy
        uses: actions/deploy-pages@v4
```

- [ ] **Step 3:** README: link da página, como regenerar os dados (`python dados/site.py`), como ver localmente, e a linha `site/` na tabela de estrutura.
- [ ] **Step 4:** Rodar `pytest` e `node --test site/testes/`; commit `Acabamento, workflow do GitHub Pages e README`.

### Task 10: Ferramentas MCP

**Files:** Modify `servidor/server.py`, `servidor/validar.py`, e os prompts em `agentes/` que listam as ferramentas

- [ ] **Step 1:** Ler `servidor/validar.py` e os trechos de `agentes/*.py` que descrevem as ferramentas, para seguir o formato dos casos e dos prompts.
- [ ] **Step 2:** Escrever primeiro os casos em `validar.py`: `vizinhos_bairro("Pinheiros")` devolve os vizinhos; `"República"` com acento acha `Republica`; nome inexistente devolve erro com nomes parecidos; `estatisticas_bairros` com lista vazia e com 21 nomes devolve erro com dica; com dois distritos devolve os dois e o agregado; `buscar_entidade("Seazone", "anfitriao")` traz o campo `atencao`.
- [ ] **Step 3:** Implementar as duas ferramentas e o ajuste, com os auxiliares já existentes (`sql_linhas`, `resultado`, `ToolError`, `erro_sql`). `vizinhos_bairro` consulta o Neo4j com `MATCH (a:Neighbourhood {name:$n})-[:BORDERS]-(b) RETURN b.name ORDER BY b.name`, depois de resolver o nome sem acento pelo PostgreSQL.
- [ ] **Step 4:** Citar as ferramentas novas nos prompts dos agentes. Conferir que `python -c "import ast,sys; ast.parse(open('servidor/server.py').read())"` passa. A validação completa precisa dos dois bancos: fica registrada no relatório final como pendente de rodar no notebook 01.
- [ ] **Step 5:** Commit `Ferramentas vizinhos_bairro e estatisticas_bairros e aviso dos dois contadores`.

### Task 11: Custo de desenvolvimento

- [ ] **Step 1:** Rodar `python ferramentas/custo_desenvolvimento.py --json site/data/custo.json`; o rodapé da página e o README mostram tokens, chamadas, subagentes e o custo estimado, com a data da tabela de preços.
- [ ] **Step 2:** Commit `Resumo do custo de desenvolvimento`.

## Autorrevisão

- Cobertura da spec: seções 1 a 7 → tarefas 4 a 8; gerador → 1 e 2; testes → 1, 2, 3; publicação e acessibilidade → 9; parte 2 → 10; parte 3 → 11.
- Nomes conferidos entre tarefas: `passos`, `bairros`, `humano.veredito`, `tokens_total`, `rodada`, `montar(conteiner, dados)`, `mudar`, `assinar`.
- Riscos anotados onde aparecem: coleta diferente da usada nos bancos (tarefa 2) e validação sem bancos locais (tarefa 10).
