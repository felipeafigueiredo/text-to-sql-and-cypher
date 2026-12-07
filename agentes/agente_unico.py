"""Sistema 1 · agente único: um modelo com os dois esquemas e as 5 ferramentas, no loop modelo ⇄ ferramentas.

É também a peça dos outros dois sistemas (T3): o roteamento e o verificador montam agentes com grafo_agente().

    START ─► modelo ──── pediu ferramenta ───► ferramentas
               ▲                                   │
               └──────────── resultado ────────────┘
               │
               └─► respondeu com texto ─► END
"""
from typing import Annotated, TypedDict

from langchain_core.messages import HumanMessage, SystemMessage
from langgraph.graph import END, START, StateGraph
from langgraph.graph.message import add_messages
from langgraph.prebuilt import tools_condition

from agentes.comum import Sistema, chamar, modelo, no_ferramentas, resposta_final

# As regras valem para qualquer pergunta sobre estes dados. Nenhum exemplo é pergunta da avaliação.
REGRAS = """Você responde perguntas sobre os anúncios do Airbnb em São Paulo (dados do Inside Airbnb, setembro de 2026): \
anúncios, preços, notas, comodidades, anfitriões, hóspedes, avaliações e bairros, consultando bancos de dados pelas \
ferramentas.

Regras:
1. Busque os dados com as ferramentas. Nunca invente números, nomes ou ids.
2. Não descreva o que vai fazer nem anuncie os próximos passos: chame a ferramenta. Uma resposta em texto encerra \
o atendimento, então só responda em texto quando tiver a resposta final. Se a pergunta precisar de várias \
consultas, faça todas antes de responder.
3. Comodidades, tipos de acomodação e tipos de imóvel estão em inglês nos bancos. Traduza os termos da pergunta: \
por exemplo, "ar-condicionado" é a comodidade 'Air conditioning' e "quarto privativo" é o room_type 'Private room'. \
Os bairros estão sem acento ('Republica', 'Bras'). Se não souber o nome exato de um anúncio, anfitrião, hóspede, \
bairro ou comodidade, use buscar_entidade.
4. Faça contagens, médias e rankings dentro da consulta (COUNT, AVG, ORDER BY ... LIMIT), não de cabeça. \
Se o resultado vier com "truncado": true, você recebeu só parte das linhas: use "total_linhas" ou refaça a \
consulta agregando.
5. Se uma ferramenta devolver erro, leia a dica e corrija a chamada.
6. Uma consulta (consultar_sql ou consultar_grafo) que volta vazia ou com zero não prova que o item não \
existe: o mais comum é o nome escrito diferente do banco ou o caminho errado na consulta. Antes de concluir, \
confira com buscar_entidade os nomes de anúncios, anfitriões, hóspedes ou bairros da pergunta e refaça a consulta \
com o nome ou o id exato. Se o buscar_entidade não encontrar o que foi perguntado, responda que não existe nos \
dados: não troque por outro item parecido e não insista em novas buscas. A exceção é quando a ferramenta disser \
que o nome existe com outro tipo: aí repita a busca com esse tipo.
7. Se a pergunta não for sobre os anúncios do Airbnb em São Paulo (anúncios, anfitriões, hóspedes, avaliações, \
bairros), diga que não pode responder com estes dados, sem chamar ferramentas.
8. Responda em português, de forma direta, com os números e nomes encontrados. Identifique anúncios, anfitriões \
e bairros pelo nome (traga o name na consulta), não só pelo id."""


# Melhoria M2 (PLANO, seção 9): exemplos de Cypher para todo agente que consulta o grafo (o agente único, que o
# verificador também usa, e o especialista do grafo do roteamento). Na rodada final o modelo devolvia o bairro de
# partida em vez dos vizinhos, usava o id 123 do esquema, procurava o anfitrião no nome do anúncio, punha seta na
# BORDERS e desistia no primeiro resultado vazio. Consultas e números conferidos nos bancos em 05/12. Nenhum exemplo
# parte de um bairro ou anfitrião das perguntas da avaliação (alguns só aparecem nos resultados).
EXEMPLOS_GRAFO = """

Exemplos de consultas ao banco de grafo, com dados reais (não são as perguntas que você vai receber; adapte o padrão):

1. "Quais bairros fazem divisa com a Mooca?"
   consultar_grafo: MATCH (:Neighbourhood {name: 'Mooca'})-[:BORDERS]-(v:Neighbourhood) RETURN v.name AS bairro ORDER BY bairro
   → 6 bairros: Agua Rasa, Belem, Bras, Cambuci, Ipiranga, Vila Prudente.
   Dê nome ao nó do outro lado (v) e devolva ele, não o bairro de partida. BORDERS sempre sem seta: com seta, a \
mesma consulta acha só 1 dos 6.

2. "Quantos anúncios há em cada bairro vizinho da Mooca?"
   consultar_grafo: MATCH (:Neighbourhood {name: 'Mooca'})-[:BORDERS]-(v:Neighbourhood)<-[:LOCATED_IN]-(l:Listing) \
RETURN v.name AS bairro, count(DISTINCT l) AS anuncios ORDER BY anuncios DESC
   → Bras 911, Ipiranga 346, Belem 326, Agua Rasa 227, Vila Prudente 98, Cambuci 73.

3. "Em quais bairros a anfitriã Joana Yume tem mais anúncios?"
   buscar_entidade(nome='Joana Yume', tipo='anfitriao') → host_id 115324743
   consultar_grafo: MATCH (:Host {host_id: 115324743})-[:HOSTS]->(l:Listing)-[:LOCATED_IN]->(n:Neighbourhood) \
RETURN n.name AS bairro, count(DISTINCT l) AS anuncios ORDER BY anuncios DESC LIMIT 5
   → Moema 106, Pinheiros 80, Vila Mariana 69, Consolacao 35, Itaim Bibi 27.
   O anfitrião é o nó Host, não uma parte do nome do anúncio. Nome de anfitrião não é único (há 17 anfitriões \
chamados 'Joana'): ache o host_id com buscar_entidade e filtre por ele.

4. "Quantos hóspedes diferentes avaliaram anúncios da Joana Yume?"
   consultar_grafo: MATCH (:Host {host_id: 115324743})-[:HOSTS]->(:Listing)<-[:REVIEWED]-(g:Guest) \
RETURN count(DISTINCT g) AS hospedes
   → 4171. Use DISTINCT: o mesmo hóspede pode ter avaliado vários anúncios.

5. Resultado vazio: MATCH (:Neighbourhood {name: 'Belém'})-[:BORDERS]-(v:Neighbourhood) RETURN v.name → 0 linhas.
   Não conclua que o bairro não tem vizinhos: buscar_entidade(nome='Belém', tipo='bairro') devolve 'Belem' (sem \
acento). Refaça a consulta com esse nome.

Os ids que aparecem no esquema (como 123) são só ilustração: use apenas ids que vieram de uma ferramenta."""


def prompt_sistema(servidor, bancos=("sql", "grafo"), regras=REGRAS):
    """As regras e os esquemas lidos dos resources do servidor (esquema://sql, esquema://grafo)."""
    return regras + "\n\n" + "\n\n".join(servidor.esquema(b) for b in bancos)


class Estado(TypedDict):
    messages: Annotated[list, add_messages]


def grafo_agente(ferramentas, sistema, nome="agente", max_tokens=1024):
    """O loop modelo ⇄ ferramentas como grafo do LangGraph. nome identifica o agente na medição."""
    llm = modelo(max_tokens).bind_tools(ferramentas)

    async def no_modelo(estado, config):
        return {"messages": [await chamar(llm, [SystemMessage(sistema)] + estado["messages"], config, nome)]}

    g = StateGraph(Estado)
    g.add_node("modelo", no_modelo)
    g.add_node("ferramentas", no_ferramentas(ferramentas, nome))
    g.add_edge(START, "modelo")
    g.add_conditional_edges("modelo", tools_condition, {"tools": "ferramentas", END: END})
    g.add_edge("ferramentas", "modelo")
    return g.compile()


class AgenteUnico(Sistema):
    nome = "agente único"

    def __init__(self, servidor):
        super().__init__(servidor)
        self.grafo = grafo_agente(servidor.ferramentas, prompt_sistema(servidor) + EXEMPLOS_GRAFO)

    async def executar(self, pergunta, config):
        out = await self.grafo.ainvoke({"messages": [HumanMessage(pergunta)]}, config)
        return resposta_final(out["messages"]), out["messages"]
