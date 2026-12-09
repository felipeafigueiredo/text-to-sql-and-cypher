# Dashboard interativo no GitHub Pages · design

Data: 09/12/2026 · Branch: `feature/dashboard-pages`

## Objetivo

Publicar em `github.io` uma página que leva o projeto um passo além do relatório: o visitante **vê** os três
sistemas respondendo, em vez de ler uma tabela. A página é didática (explica por que cada sistema acerta ou erra),
interativa e construída sobre os princípios de Gestalt. Em paralelo, a branch acrescenta ao servidor MCP as
ferramentas que atacam os erros medidos, prontas para uma terceira rodada de avaliação.

## Decisões tomadas

| Decisão | Escolha |
|---|---|
| Interatividade | Replay das execuções gravadas, sincronizado com o mapa dos distritos. Página 100% estática |
| Ferramentas MCP | Implementar e validar agora; medir o efeito depois, numa rodada no Colab |
| Dados do mapa | Baixar `neighbourhoods.geojson` e `listings.csv.gz` do Inside Airbnb, fora do Git; publicar só o agregado |
| Tecnologia | HTML, CSS e módulos JS sem etapa de build; D3 v7 incluído no repositório |

## Fora do escopo

- Agente respondendo ao vivo (exige servidor, bancos e modelo hospedados).
- Bancos rodando no navegador (WASM).
- Rodar a terceira rodada de avaliação: fica para depois, no Colab.
- Afirmar ganho de acerto das ferramentas novas: sem a rodada, a página as apresenta como hipótese.

## Parte 1 · A página

### Dados de entrada

- `resultados/` (rodada base, 27/11) e `resultados/melhorias_parte1/` (rodada de melhorias, 07/12): 60 execuções
  cada, com `execucoes.jsonl` (trace completo), `juiz.csv` e `revisao_manual.csv`.
- `neighbourhoods.geojson` e `listings.csv.gz` do Inside Airbnb de São Paulo, baixados para `dados/bruto/`
  (ignorado pelo Git).

### Gerador de dados · `dados/site.py`

Um script, duas saídas em `site/data/`. Roda na máquina de quem publica; as saídas são commitadas.

**`execucoes.json`** — uma lista com as 120 execuções, cada uma com:

- identificação: `rodada` (`base` ou `melhorias`), `execucao`, `sistema`, `pergunta_id`, `categoria`, `banco`,
  `pergunta`, `gabarito`, `resposta`;
- vereditos: `juiz` (veredito e justificativa), `humano` (veredito e observação), `checagem_ok`;
- métricas: segundos, tokens de entrada e saída, chamadas ao modelo e às ferramentas, rota e rota esperada,
  devoluções;
- `passos`: a linha do tempo do replay, montada pelo gerador a partir de `chamadas`, `consultas` e `verificacoes`.
  Cada passo tem `tipo` (`rota`, `modelo`, `consulta`, `resultado`, `verificacao`, `resposta`), `agente`, `inicio` e
  `fim` em segundos, e o conteúdo (texto da consulta, resultado resumido, objeção do verificador);
- `bairros`: os distritos citados nas consultas e nos resultados da execução, achados por comparação com os 96 nomes.

Regras do gerador:

- A ordem dos passos segue a ordem gravada; o trace não guarda o instante de cada passo, então `inicio` e `fim` são
  a soma acumulada das durações gravadas (chamadas ao modelo e consultas), ajustada para fechar no total de
  `segundos` da execução. A página diz que a duração é a medida e a ordem é a registrada.
- A rodada de melhorias desconta `segundos_carga` (a troca de modelo na T4), como a análise já faz.
- Resultados de consulta são cortados em 12 linhas para a página, com o total original indicado.
- O acerto exibido é o da revisão humana, como no README.

**`mapa.json`** — os 96 distritos:

- polígono simplificado (tolerância escolhida para o arquivo ficar abaixo de 400 KB), centroide e nome;
- agregados por distrito: número de anúncios, preço mediano, nota média, tipo de acomodação mais comum;
- `borders`: os 235 pares de vizinhos, calculados pela mesma função `vizinhos` de `dados/recorte.py`, que o gerador
  importa (não duplica).

O gerador confere e falha com mensagem clara se: não houver 96 distritos, o número de arestas diferir de 235, ou o
número de execuções diferir de 120.

### Estrutura do site

```
site/
  index.html
  css/estilo.css
  js/
    dados.js        carrega os JSON e oferece consultas (por pergunta, por sistema, por rodada)
    estado.js       seleção atual (rodada, pergunta, execução, passo) e avisos de mudança
    painel.js       matriz de acerto e gráfico de acerto × custo
    replay.js       as três raias, os controles e o relógio
    linha_tempo.js  lógica pura: qual passo está ativo em cada instante
    mapa.js         mapa ⇄ grafo e os destaques
    juiz.js         o jogo "seja o juiz"
    gestalt.js      a lente que anota os princípios
  vendor/d3.v7.min.js
  data/execucoes.json, mapa.json
```

Cada módulo de seção recebe o estado e os dados, desenha num contêiner e não conhece os outros; a coordenação
passa por `estado.js`. É isso que faz uma seleção na matriz mover o replay e o mapa.

### Seções

1. **Abertura.** A pergunta do projeto em uma frase, e três números grandes: o acerto de cada sistema, com a
   passagem da rodada base para a de melhorias.
2. **Painel comparativo.** Uma matriz de 20 perguntas × 3 sistemas, com as duas rodadas lado a lado em cada célula
   (certa, parcial, errada). Filtros por banco, categoria e rodada. Ao lado, o gráfico de acerto × tokens. Clicar
   numa célula seleciona a execução.
3. **Replay.** Três raias, uma por sistema, para a pergunta selecionada. Controles: tocar, pausar, velocidade (1×,
   4×, 16×) e uma barra para arrastar. Em cada raia aparecem, na ordem: a decisão do roteador, a consulta sendo
   escrita letra a letra, o resultado em tabela, a objeção do verificador quando há, a resposta final e, ao fim, os
   vereditos do juiz e da revisão humana comparados com o gabarito. Erros de ferramenta aparecem marcados.
4. **Mapa ⇄ grafo.** Os distritos coloridos por preço mediano, oferta ou nota (o visitante escolhe). Um botão
   transforma cada polígono num nó no seu centroide e desenha as arestas `BORDERS`; outro desfaz. Durante o replay,
   os distritos citados no passo atual acendem, e as arestas entre eles são destacadas.
5. **Seja o juiz.** A página mostra pergunta, gabarito e resposta de uma execução sorteada; o visitante escolhe
   certa, parcial ou errada, e só então vê o veredito do juiz e o da revisão humana. Um contador mostra a
   concordância do visitante com cada um.
6. **Ferramentas.** Uma tabela que liga cada tipo de erro medido às execuções em que ele aparece (com link para o
   replay) e à ferramenta proposta. Marcada como hipótese ainda não medida.
7. **Rodapé.** Créditos ao Inside Airbnb (CC BY 4.0), link para o repositório, o vídeo e os slides.

### Princípios de Gestalt

| Princípio | Onde |
|---|---|
| Similaridade | Uma cor por sistema em toda a página; uma forma por banco (SQL, Cypher, híbrida) |
| Proximidade | As métricas de um sistema ficam juntas; o espaço entre grupos é maior que dentro deles |
| Região comum | Cada raia e cada cartão tem um fundo que delimita o que pertence a ele |
| Continuidade | A linha do tempo do replay e o traçado das arestas do grafo |
| Conexão | As arestas `BORDERS`; a linha que liga a célula da matriz à raia correspondente |
| Figura-fundo | O passo ativo ganha contraste; os demais perdem opacidade |
| Destino comum | Elementos da mesma execução se destacam e se movem juntos na matriz, na raia e no mapa |
| Fechamento | Os anéis de acerto da abertura, lidos como círculos mesmo incompletos |

A **lente Gestalt** é um botão que sobrepõe anotações numeradas a esses pontos, cada uma com o nome do princípio e
uma frase sobre a decisão.

### Visual e acessibilidade

- Tema escuro e claro, seguindo a preferência do sistema.
- As cores dos sistemas são distinguíveis para daltônicos; certo, parcial e errado usam cor **e** símbolo.
- Tudo o que o mouse faz, o teclado faz (células da matriz e controles do replay são focáveis).
- `prefers-reduced-motion` troca as animações por mudanças instantâneas.
- Funciona a partir de 360 px de largura: as raias empilham e o mapa vai para baixo.

### Erros e casos de borda

- Falha ao carregar um JSON: a seção mostra a mensagem e as outras continuam funcionando.
- Execução sem consultas (P20, fora do escopo): a raia mostra só a rota e a resposta.
- Execução que estourou o limite de passos: marcada na raia e na matriz.
- Pergunta sem distritos citados: o mapa fica neutro e diz isso.

### Publicação

O Pages publica a branch `main` inteira ("Deploy from a branch", pasta raiz), sem workflow: o `index.html` da raiz
encaminha para `site/` e o `.nojekyll` desliga o Jekyll. O plano original era um workflow com a fonte "GitHub Actions";
foi trocado porque o Pages do repositório foi ativado no modo de branch. Endereço:
`https://felipeafigueiredo.github.io/text-to-sql-and-cypher/`. O README ganha o link.

### Testes

- **Gerador** (`pytest`, em `testes/test_site.py`): linha do tempo de uma execução simples, de uma com verificador
  e devolução, e de uma do roteamento; desconto do tempo de carga; detecção de distritos (com e sem acento); corte
  de resultados; as três conferências de contagem.
- **Lógica pura do site** (`node --test`, em `site/testes/`): passo ativo em cada instante, incluindo antes do
  início e depois do fim; filtros da matriz; contagem de concordância do jogo.
- **No navegador**: cada seção conferida com a página servida localmente, em tela larga e em 375 px, nos dois temas.

## Parte 2 · Ferramentas MCP

Cada ferramenta ataca um erro que os resultados mostram.

| Mudança | Erro que ataca | O que faz |
|---|---|---|
| `vizinhos_bairro(nome)` (nova) | Direção e uso de `BORDERS`, o principal erro de Cypher | Devolve os distritos vizinhos, sem o modelo escrever Cypher. Aceita o nome com ou sem acento e sugere nomes parecidos quando não acha |
| `estatisticas_bairros(nomes)` (nova) | Perguntas híbridas: o roteamento acertou 0 de 3 na base | Para até 20 distritos, devolve anúncios, preço mediano, nota média e tipo mais comum de cada um, mais o agregado do conjunto. É uma ferramenta de cálculo, como `comparar_anuncios` |
| `buscar_entidade` (ajuste) | P18, errada nos três sistemas | Para anfitrião, a resposta passa a trazer um campo `atencao` que nomeia os dois contadores e diz qual responde a "quantos anúncios tem em São Paulo" |

- As duas novas seguem os padrões do servidor: somente leitura, erro com dica, total de linhas e truncamento.
- Os esquemas dos prompts dos agentes passam a citar as ferramentas novas; a ferramenta esperada das perguntas em
  `avaliacao/perguntas.py` não muda nesta branch, para a rodada base continuar comparável.
- `servidor/validar.py` ganha casos para as três mudanças (caminho feliz, nome sem acento, nome inexistente, lista
  vazia, lista acima do limite).
- A validação precisa dos dois bancos carregados. Nesta máquina não há Neo4j, então ela roda no notebook 01 do
  Colab. A branch entrega o código e os casos; o resultado da validação entra quando for rodado.

## Parte 3 · Custo de desenvolvimento

`ferramentas/custo_desenvolvimento.py` lê os registros das sessões do Claude Code e estima o custo equivalente pela
API. Ao final, o resumo (tokens, chamadas, subagentes, custo) entra no rodapé da página e no README.

## Ordem de execução

1. Gerador de dados e seus testes (exige o download dos dois arquivos).
2. Esqueleto do site, `dados.js`, `estado.js` e a abertura.
3. Painel comparativo.
4. Replay.
5. Mapa ⇄ grafo e a sincronização com o replay.
6. Seja o juiz, seção de ferramentas, lente Gestalt.
7. Acessibilidade, telas pequenas e workflow do Pages.
8. Ferramentas MCP e casos de validação.
9. README e resumo do custo.
