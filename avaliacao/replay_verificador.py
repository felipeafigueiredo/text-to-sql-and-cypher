"""Roda de novo só o verificador sobre respostas já gravadas, para comparar variantes de modelo e de prompt.

Por que (PLANO, seção 9, M3): na parte 1 o qwen3:14b aprovou as 20 respostas, quase sempre só com {"aprovada": true}.
Suspeitas: (1) o campo aprovada vem primeiro e o raciocínio está desligado, então o modelo decide antes de analisar;
(2) o prompt diz "na dúvida, aprove". Reexecutar o verificador sobre as mesmas entradas separa o efeito do modelo do
efeito do prompt, sem rodar os agentes de novo e sem os bancos (os esquemas são lidos do texto do servidor).

Entrada: execucoes.jsonl de uma rodada. Cada execução (dos 3 sistemas) vira um caso: a pergunta, as consultas que
deram certo e a resposta final, no mesmo formato que o verificador recebe. Saída: replay_verificador.csv, um veredito
por caso e variante, gravado a cada linha, com retomada. A comparação com o juiz é feita depois, fora do Colab.

Uso (no Colab, com o Ollama e os modelos):
    await rodar("execucoes.jsonl", "replay_verificador.csv")
"""
import ast
import csv
import json
import os
import time

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_ollama import ChatOllama
from pydantic import BaseModel, Field

from agentes.comum import OLLAMA_URL, limpar
from agentes.verificador import MAX_RESULTADO, PROMPT_VERIFICADOR, REVISAR, Veredito

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def esquemas():
    """ESQUEMA_SQL e ESQUEMA_GRAFO lidos do texto do servidor/server.py (os mesmos que os resources devolvem)."""
    arvore = ast.parse(open(os.path.join(RAIZ, "servidor", "server.py"), encoding="utf-8").read())
    v = {n.targets[0].id: n.value.value for n in arvore.body
         if isinstance(n, ast.Assign) and getattr(n.targets[0], "id", "") in ("ESQUEMA_SQL", "ESQUEMA_GRAFO")}
    return v["ESQUEMA_SQL"] + "\n\n" + v["ESQUEMA_GRAFO"]


# ─── as variantes ────────────────────────────────────────────────────────────

class VereditoAnalise(BaseModel):
    """O veredito, com a análise ANTES da decisão: o modelo escreve o que conferiu e só depois aprova ou não."""
    analise: str = Field(description="o que você conferiu: banco, filtros, agregação, se o resultado traz o que a "
                                     "pergunta pede e se os números da resposta estão nos resultados (2 a 4 frases)")
    evidencia: str = Field(description="o trecho da consulta ou do resultado que mostra um erro, ou vazio se não há erro")
    aprovada: bool = Field(description="true se as consultas respondem à pergunta e a resposta bate com os resultados")
    objecao: str = Field(default="", description="se não aprovada: o que está errado e o que corrigir, em 1 ou 2 frases")


SEM_DUVIDA = PROMPT_VERIFICADOR.replace(
    "- Aprove quando as duas coisas estiverem certas. Na dúvida, aprove.\n",
    "- Aprove só quando as duas coisas estiverem certas. Confira cada filtro e cada número antes de decidir.\n")
assert SEM_DUVIDA != PROMPT_VERIFICADOR

# nome → (modelo, esquema da saída, prompt, raciocínio ligado)
VARIANTES = {
    "A_14b_atual":           ("qwen3:14b", Veredito,        PROMPT_VERIFICADOR, False),
    "B_14b_analise":         ("qwen3:14b", VereditoAnalise, PROMPT_VERIFICADOR, False),
    "C_14b_analise_sem_duvida": ("qwen3:14b", VereditoAnalise, SEM_DUVIDA,      False),
    "D_14b_raciocinio":      ("qwen3:14b", VereditoAnalise, SEM_DUVIDA,         True),
    "E_8b_analise_sem_duvida": ("qwen3:8b", VereditoAnalise, SEM_DUVIDA,        False),
}


def llm(nome_modelo, esquema, raciocinio):
    return ChatOllama(model=nome_modelo, base_url=OLLAMA_URL, temperature=0, seed=42, num_ctx=8192,
                      num_predict=4000 if raciocinio else 600, reasoning=raciocinio,
                      keep_alive="1h").with_structured_output(esquema, include_raw=True)


# ─── os casos ────────────────────────────────────────────────────────────────

def consultas_texto(consultas):
    """Mesmo formato de agentes.verificador.consultas_feitas, a partir das consultas gravadas no jsonl."""
    feitas = []
    for c in consultas:
        if c["erro"]:
            continue
        r = c["resultado"]
        corte = f"\n(... resultado cortado em {MAX_RESULTADO} caracteres)" if len(r) > MAX_RESULTADO else ""
        feitas.append(f"Consulta {len(feitas) + 1} · {c['ferramenta']}\nArgumentos: "
                      f"{json.dumps(c['argumentos'], ensure_ascii=False)}\nResultado: {r[:MAX_RESULTADO]}{corte}")
    return "\n\n".join(feitas) or "(nenhuma consulta)"


def casos(caminho_jsonl):
    """Um caso por execução: a resposta final e todas as consultas que levaram a ela."""
    for linha in open(caminho_jsonl, encoding="utf-8"):
        r = json.loads(linha)
        yield r["execucao"], REVISAR.format(pergunta=r["pergunta"], consultas=consultas_texto(r["consultas"]),
                                            resposta=r["resposta"] or "(vazia)")


# ─── a execução ──────────────────────────────────────────────────────────────

COLUNAS = ["variante", "execucao", "aprovada", "falhou", "analise", "evidencia", "objecao",
           "tokens_saida", "segundos", "segundos_carga"]


async def rodar(caminho_jsonl, caminho_csv, variantes=None, mostrar=print):
    """Roda cada variante em todos os casos (variante por variante, para não trocar de modelo a cada caso)."""
    feitos = set()
    if os.path.exists(caminho_csv):
        feitos = {(l["variante"], l["execucao"]) for l in csv.DictReader(open(caminho_csv, encoding="utf-8"))}
    todos = list(casos(caminho_jsonl))
    sistema = esquemas()
    with open(caminho_csv, "a", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=COLUNAS)
        if not feitos:
            w.writeheader()
        for nome in variantes or VARIANTES:
            modelo, esquema, prompt, raciocinio = VARIANTES[nome]
            m = llm(modelo, esquema, raciocinio)
            for execucao, pedido in todos:
                if (nome, execucao) in feitos:
                    continue
                t = time.time()
                r = await m.ainvoke([SystemMessage(prompt + "\n\n" + sistema), HumanMessage(pedido)])
                v, cru = r.get("parsed"), r["raw"]
                meta = getattr(cru, "response_metadata", None) or {}
                uso = getattr(cru, "usage_metadata", None) or {}
                l = dict(variante=nome, execucao=execucao, aprovada=True if v is None else v.aprovada,
                         falhou=v is None, analise=limpar(getattr(v, "analise", "")),
                         evidencia=getattr(v, "evidencia", ""), objecao=getattr(v, "objecao", ""),
                         tokens_saida=uso.get("output_tokens", 0), segundos=round(time.time() - t, 2),
                         segundos_carga=round((meta.get("load_duration") or 0) / 1e9, 2))
                w.writerow(l)
                f.flush()
                mostrar(f"{nome:26} {execucao:7} {'aprova' if l['aprovada'] else 'OBJETA'}"
                        f"{' (falhou)' if l['falhou'] else ''} · {l['tokens_saida']} tokens · {l['segundos']} s")


def comparar(caminho_replay, caminho_juiz):
    """Para cada variante: quantas respostas erradas (segundo o juiz) ela pegou e quantas certas ela contestou."""
    juiz = {l["execucao"]: l["veredito"] for l in csv.DictReader(open(caminho_juiz, encoding="utf-8"))
            if l["qual"] == "final"}
    por = {}
    for l in csv.DictReader(open(caminho_replay, encoding="utf-8")):
        if l["execucao"] not in juiz:
            continue
        d = por.setdefault(l["variante"], dict(erradas=0, pegou=0, certas=0, alarme=0, falhas=0))
        objetou = l["aprovada"] == "False"
        d["falhas"] += l["falhou"] == "True"
        if juiz[l["execucao"]] == "correta":
            d["certas"] += 1
            d["alarme"] += objetou
        else:
            d["erradas"] += 1
            d["pegou"] += objetou
    return por
