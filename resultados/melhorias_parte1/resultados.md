# Melhorias · parte 1 (M1, M2 e M3): o que os resultados comprovam

Rodada de 07/12 no Colab (T4, commit `b45f5a5`), 20 perguntas × 3 sistemas, comparada com a rodada base de 27/11
(`resultados/`). Nas duas rodadas o acerto é o da **revisão humana** das 60 execuções. Os números saem de
`avaliacao/analise.py` sobre os arquivos desta pasta, com a latência sem o tempo de carga do modelo.

- **M1 · regra do vazio:** consulta vazia leva a conferir o nome com `buscar_entidade` antes de responder que não existe.
- **M2 · few-shot de Cypher:** cinco exemplos de consultas certas no prompt.
- **M3 · verificador com o qwen3:14b.**

## Acerto: base × parte 1

As 20 perguntas por banco:

| Banco | Perguntas | Quais |
|---|---|---|
| SQL | 10 | P01–P08, P18, P19 |
| Cypher | 6 | P09–P14 |
| Ambos | 3 | P15, P16, P17 |
| Nenhum | 1 | P20 |

Nos grupos pequenos, cada pergunta pesa muito: vale 33 pontos em "Ambos" e 100 em "Nenhum".

Acerto geral (revisão humana):

| Sistema | Base | Parte 1 | Diferença |
|---|---|---|---|
| Agente único | 55% | 60% | +5 pp (+1 pergunta) |
| Roteamento | 40% | **60%** | **+20 pp** (+4 perguntas) |
| Verificador | 70% | **75%** | +5 pp (+1 pergunta) |

Acerto por banco (base → parte 1):

| Banco | Agente único | Roteamento | Verificador |
|---|---|---|---|
| **Cypher** (P09–P14) | 33% → **67%** | 17% → **67%** | 50% → **67%** |
| SQL | 70% → 70% | 60% → 60% | 80% → 80% |
| Ambos os bancos | 33% → 0% | 0% → 33% | 67% → 67% |
| Nenhum | 100% → 100% | 100% → 100% | 100% → 100% |

## Como foi decidido o que está comprovado

As duas rodadas usam as mesmas 20 perguntas, então a comparação é pareada: para cada pergunta e sistema, vale olhar
se a resposta virou de errada para certa ou de certa para errada. O teste é o de **McNemar exato**, que só olha as
viradas. Com 20 perguntas por sistema, uma diferença de 5 pontos é uma pergunta só.

- **Comprovado:** diferença com p < 0,05, ou fato medido diretamente nos arquivos (contagem, custo ou concordância).
- **Indício:** direção consistente, mas sem amostra para p < 0,05.
- **Não comprovado:** viradas nos dois sentidos, que não se distinguem do ruído.

## Comprovado

1. **M1 + M2 melhoraram o acerto nas perguntas de Cypher.** Nas 6 perguntas do banco de grafo (P09 a P14), somando os
   3 sistemas, o acerto passou de **6/18 para 12/18**: 6 viradas de errada para certa e nenhuma de certa para errada
   (McNemar p = 0,031). Por sistema: agente único 2 → 4, roteamento 1 → 4, verificador 3 → 4. A M3 não explica essa
   melhora, porque o verificador não devolveu nenhuma resposta (item 3) e a melhora aparece também nos sistemas 1 e 2.
2. **Nas perguntas de SQL nada mudou:** 70%, 60% e 80% nas duas rodadas. M1 e M2 não pioraram o lado relacional.
3. **M3 não funcionou: o verificador com o 14b não interveio.** Foram **0 devoluções em 20 execuções**, contra 9
   devoluções em 6 execuções com o 8b na base. Ele aprovou inclusive a S3-P17, que a revisão humana julgou errada.
4. **Por isso, a diferença entre o verificador e o agente único nesta rodada não mede a verificação.** Sem devoluções,
   a resposta do sistema 3 é a primeira resposta do agente que ele usa. Os 75% contra 60% vêm da variação entre
   execuções do mesmo agente (P07, P15 e P16 o sistema 3 acertou e o agente único errou, e nas três o verificador só
   aprovou a resposta).
5. **Custo da M3: a troca de modelo na T4.** O 8b e o 14b não cabem juntos, então o Ollama recarrega um modelo a cada
   troca. Carga média por execução: agente único 21,6 s, verificador 37,7 s, roteamento 0 s. VRAM máxima: 9,9 GB
   no verificador, contra 7,2 GB na base.
6. **Sem a carga, a latência ficou perto da base.** As medianas foram de 7,0 para 8,3 s no agente único, de 7,6 para
   8,3 s no roteamento e de 9,8 para 11,5 s no verificador.
7. **A M1 + M2 custou tokens no roteamento.** A média de tokens de entrada por pergunta foi de 4.871 para 11.761 (×2,4),
   e a de chamadas ao modelo foi de 3,2 para 4,3. A fatia de consultas válidas do roteamento caiu de 93% para 64%,
   pelas buscas a mais da regra do vazio, e uma execução estourou o limite de passos (nenhuma na base).
8. **O roteador acertou o banco nas 20 perguntas.** É o mesmo resultado da base (100%): a M2 não mexeu na escolha da
   rota, só no que o especialista do grafo faz depois dela.
9. **O juiz é confiável nesta rodada.** Juiz (Opus) × humano: concordância de 100% no acerto nas 60 execuções
   (kappa 1,00). Na base, juiz (Sonnet) × humano tinha ficado em 98% (kappa 0,97). No veredito de três níveis eles
   divergem só entre "parcial" e "incorreta" (S1-P16 e a P18 nos três sistemas), o que não muda o acerto.

## Indício (direção certa, amostra pequena)

- **Roteamento: de 40% para 60%.** Ganhou 4 perguntas (P09, P11, P13 e P15) e não perdeu nenhuma, mas 4 viradas num
  sentido só dão p = 0,125. As quatro envolvem o grafo, o que é coerente com o item 1. Para comprovar, falta repetir a
  rodada ou aumentar o número de perguntas.
- **Os três sistemas juntos:** 9 viradas para certa e 3 para errada (p = 0,15).

## Não comprovado

- **Agente único de 55% para 60%:** ganhou P06, P12 e P13, mas perdeu P07 e P16. Saldo de uma pergunta (p = 1,0).
- **Verificador de 70% para 75%:** ganhou P13 e P15 e perdeu P17 (p = 1,0).
- **Qualquer efeito da M3 sobre o acerto:** o verificador não agiu (item 3).
