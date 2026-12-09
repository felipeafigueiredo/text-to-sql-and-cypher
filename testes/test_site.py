"""Testes do gerador dos dados do site (dados/site.py). Rodar da raiz: python -m pytest testes -q"""
import json
import os

import pytest

from dados import site

BRUTO = "dados/bruto"
tem_bruto = pytest.mark.skipif(not os.path.exists(f"{BRUTO}/neighbourhoods.geojson"), reason="sem dados brutos")


def reg(**k):
    base = {"execucao": "S1-P01", "pergunta_id": "P01", "sistema": "agente único", "pergunta": "q", "gabarito": "g",
            "resposta": "r", "rota": None, "segundos": 10.0, "chamadas": [], "consultas": [], "verificacoes": [],
            "respostas_anteriores": [], "devolucoes": None, "estourou_limite": False, "erro": None}
    return base | k


def chamada(agente, s, carga=None):
    c = {"agente": agente, "tokens_entrada": 1, "tokens_saida": 1, "segundos": s}
    return c | ({"segundos_carga": carga} if carga is not None else {})


def consulta(agente, s=1.0, erro=False,
             resultado='{"colunas":["n"],"linhas":[[1]],"total_linhas":1,"truncado":false}'):
    return {"agente": agente, "ferramenta": "consultar_sql", "argumentos": {"consulta": "SELECT 1"},
            "erro": erro, "resultado": resultado, "segundos": s}


def tipos(ps):
    return [p["tipo"] for p in ps]


def test_execucao_simples_intercala_modelo_consulta_resposta():
    ps = site.passos(reg(chamadas=[chamada("agente", 4), chamada("agente", 4)], consultas=[consulta("agente", 2)]))
    assert tipos(ps) == ["modelo", "consulta", "resultado", "modelo", "resposta"]
    assert ps[0]["inicio"] == 0 and ps[-1]["fim"] == 10.0          # fecha no total medido
    assert all(a["fim"] <= b["inicio"] + 1e-9 for a, b in zip(ps, ps[1:]))


def test_roteamento_tem_passo_de_rota():
    ps = site.passos(reg(rota="sql", chamadas=[chamada("roteador", 1), chamada("sql", 3), chamada("sql", 3)],
                         consultas=[consulta("sql")]))
    assert tipos(ps)[:2] == ["modelo", "rota"] and ps[1]["rota"] == "sql"
    assert tipos(ps)[2:] == ["modelo", "consulta", "resultado", "modelo", "resposta"]


def test_roteamento_ambos_separa_as_consultas_de_cada_especialista():
    ps = site.passos(reg(rota="ambos",
                         chamadas=[chamada("roteador", 1), chamada("grafo", 2), chamada("grafo", 2), chamada("sql", 2)],
                         consultas=[consulta("grafo")]))
    assert [(p["tipo"], p["agente"]) for p in ps if p["tipo"] in ("modelo", "consulta")] == [
        ("modelo", "roteador"), ("modelo", "grafo"), ("consulta", "grafo"), ("modelo", "grafo"), ("modelo", "sql")]


def test_verificador_que_devolve_e_depois_aprova():
    v1 = {"aprovada": False, "devolvida": True, "falhou": False, "objecao": "não bate", "evidencia": "e",
          "resposta": "r0", "apos_consulta": 1}
    v2 = {"aprovada": True, "devolvida": False, "falhou": False, "objecao": "", "evidencia": "",
          "resposta": "r", "apos_consulta": 2}
    ps = site.passos(reg(
        chamadas=[chamada("agente", 1), chamada("agente", 1), chamada("verificador", 1),
                  chamada("agente", 1), chamada("agente", 1), chamada("verificador", 1)],
        consultas=[consulta("agente"), consulta("agente")], verificacoes=[v1, v2]))
    assert tipos(ps) == ["modelo", "consulta", "resultado", "modelo", "modelo", "verificacao",
                         "modelo", "consulta", "resultado", "modelo", "modelo", "verificacao", "resposta"]
    devolucao = [p for p in ps if p["tipo"] == "verificacao"][0]
    assert devolucao["devolvida"] is True and devolucao["objecao"] == "não bate" and devolucao["resposta"] == "r0"


def test_tempo_de_carga_e_descontado():
    ps = site.passos(reg(segundos=30.0, chamadas=[chamada("agente", 25, carga=20), chamada("agente", 5, carga=0)]))
    assert ps[-1]["fim"] == 10.0


def test_mais_consultas_que_chamadas_nao_perde_nenhuma():
    ps = site.passos(reg(chamadas=[chamada("agente", 5)], consultas=[consulta("agente"), consulta("agente")]))
    assert tipos(ps).count("consulta") == 2 and tipos(ps)[-1] == "resposta"
    ps = site.passos(reg(chamadas=[chamada("agente", 2), chamada("agente", 2)],
                         consultas=[consulta("agente")] * 3))
    assert tipos(ps) == ["modelo", "consulta", "resultado", "consulta", "resultado",
                         "modelo", "consulta", "resultado", "resposta"]


def test_bairros_com_e_sem_acento():
    nomes = ["Pinheiros", "Republica", "Se"]
    achados = site.bairros_citados(["WHERE neighbourhood = 'República'", "vizinhos de pinheiros"], nomes)
    assert achados == ["Pinheiros", "Republica"]
    assert site.bairros_citados(["SELECT preco", "se for assim"], nomes) == []     # "Se" só entre aspas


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
    assert all(e["juiz"]["veredito"] in ("correta", "parcial", "incorreta") for e in es)
    for e in es:                                   # nenhuma consulta gravada fica fora da linha do tempo
        assert sum(p["tipo"] == "consulta" for p in e["passos"]) == e["chamadas_ferramenta"], e["execucao"]


def test_acerto_bate_com_o_readme():
    es = site.execucoes(".", [])
    def acerto(rodada, sistema):
        xs = [e for e in es if e["rodada"] == rodada and e["sistema"] == sistema]
        return round(100 * sum(e["humano"]["veredito"] == "correta" for e in xs) / len(xs))
    assert [acerto("base", s) for s in site.SISTEMAS] == [55, 40, 70]
    assert [acerto("melhorias", s) for s in site.SISTEMAS] == [60, 60, 75]


@tem_bruto
def test_mapa_tem_96_distritos_e_235_vizinhancas():
    m = site.mapa(BRUTO)
    assert len(m["distritos"]) == 96 and len(m["borders"]) == 235
    nomes = {d["nome"] for d in m["distritos"]}
    assert all(a in nomes and b in nomes for a, b in m["borders"])
    assert sum(d["anuncios"] for d in m["distritos"]) > 40_000
    assert len(json.dumps(m, ensure_ascii=False, separators=(",", ":"))) < 400_000
