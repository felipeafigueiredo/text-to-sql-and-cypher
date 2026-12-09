"""Gera os dados da página (site/data/) a partir dos resultados gravados e do Inside Airbnb.

    execucoes.json   as 120 execuções (2 rodadas × 3 sistemas × 20 perguntas), com a linha do tempo do replay,
                     os vereditos do juiz e da revisão humana e os distritos citados
    mapa.json        os 96 distritos: polígono simplificado, centroide, agregados dos anúncios e as vizinhanças

Uso (da raiz do repositório):
    python dados/site.py [--bruto dados/bruto] [--saida site/data]

--bruto é a pasta com listings.csv.gz e neighbourhoods.geojson do Inside Airbnb (São Paulo). Sem ela, só o
execucoes.json é gerado. Precisa de pandas e shapely (dados/requirements.txt).

A linha do tempo é uma reconstrução: o registro de cada execução guarda a duração de cada chamada ao modelo e de
cada consulta, e a ordem dentro de cada lista, mas não o instante de cada uma. Os passos seguem o loop do agente
(o modelo pede a consulta, a ferramenta devolve, o modelo continua) e as durações são as medidas.
"""
import argparse
import csv
import json
import os
import re
import sys
import unicodedata

RODADAS = {"base": "resultados", "melhorias": "resultados/melhorias_parte1"}
SISTEMAS = ["agente único", "roteamento", "verificador"]
MAX_LINHAS_SITE = 12       # linhas de resultado de consulta que vão para a página
MAX_TEXTO = 1200           # caracteres de um resultado que não é tabela (erros, respostas de ferramenta)
LIMITE_MAPA = 400_000      # bytes do mapa.json
N_DISTRITOS, N_BORDERS, N_EXECUCOES = 96, 235, 120


def sem_acento(texto):
    return "".join(c for c in unicodedata.normalize("NFD", str(texto).lower()) if unicodedata.category(c) != "Mn")


def bairros_citados(textos, nomes):
    """Os distritos de `nomes` que aparecem em `textos`, na ordem de `nomes`. Compara sem acento e por palavra
    inteira; nomes de até 3 letras (Se, Bras, Lapa não: só os de até 3) só valem entre aspas, para 'Se' não casar
    com a palavra 'se'."""
    alvo = sem_acento(" \n ".join(t for t in textos if t))
    achados = []
    for nome in nomes:
        n = re.escape(sem_acento(nome))
        padrao = rf"['\"]{n}['\"]" if len(nome) <= 3 else rf"(?<![a-z0-9]){n}(?![a-z0-9])"
        if re.search(padrao, alvo):
            achados.append(nome)
    return achados


def cortar_resultado(resultado):
    """O resultado de uma ferramenta, pronto para a página: tabela cortada em MAX_LINHAS_SITE ou texto."""
    try:
        d = json.loads(resultado)
    except (TypeError, ValueError):
        return {"texto": str(resultado)[:MAX_TEXTO]}
    if isinstance(d, dict) and isinstance(d.get("linhas"), list):
        linhas = d["linhas"]
        colunas = d.get("colunas") or (list(linhas[0]) if linhas and isinstance(linhas[0], dict) else [])
        linhas = [[l.get(c) for c in colunas] if isinstance(l, dict) else l for l in linhas]
        total = d.get("total_linhas", len(linhas))
        return {"colunas": colunas, "linhas": linhas[:MAX_LINHAS_SITE], "total": total,
                "cortado": total > MAX_LINHAS_SITE}
    return {"texto": json.dumps(d, ensure_ascii=False)[:MAX_TEXTO]}


def _repartir(n_chamadas, n_consultas):
    """Quantas consultas saem depois de cada chamada de uma sequência do mesmo agente. A última chamada escreve a
    resposta e não consulta, a não ser que haja consultas demais para as outras (chamadas com mais de uma
    ferramenta, ou execução que parou no limite de passos)."""
    if n_chamadas == 0:
        return []
    vagas = n_chamadas if n_consultas >= n_chamadas else max(n_chamadas - 1, 1)
    base, resto = divmod(n_consultas, vagas) if n_consultas >= vagas else (0, n_consultas)
    cotas = [base + (i < resto) for i in range(vagas)]
    return cotas + [0] * (n_chamadas - vagas)


def passos(reg):
    """A linha do tempo de uma execução: lista de passos com tipo, agente, inicio e fim (segundos)."""
    chamadas, consultas = reg["chamadas"], reg["consultas"]
    verificacoes = list(reg.get("verificacoes") or [])
    restantes = {}                                    # consultas ainda não usadas, por agente
    for c in consultas:
        restantes.setdefault(c["agente"], []).append(c)
    usadas = {a: 0 for a in restantes}
    ps, t, i, n_verif = [], 0.0, 0, 0

    def passo(tipo, agente, dur=0.0, **conteudo):
        nonlocal t
        ps.append({"tipo": tipo, "agente": agente, "inicio": t, "fim": t + dur, **conteudo})
        t += dur

    def modelo(c):
        passo("modelo", c["agente"], max(c["segundos"] - (c.get("segundos_carga") or 0), 0.0),
              tokens_entrada=c["tokens_entrada"], tokens_saida=c["tokens_saida"])

    def consulta(c):
        passo("consulta", c["agente"], ferramenta=c["ferramenta"], argumentos=c["argumentos"])
        passo("resultado", c["agente"], c["segundos"], ferramenta=c["ferramenta"], erro=bool(c["erro"]),
              **cortar_resultado(c["resultado"]))

    while i < len(chamadas):
        agente = chamadas[i]["agente"]
        if agente == "roteador":
            modelo(chamadas[i])
            passo("rota", agente, rota=reg.get("rota"))
            i += 1
        elif agente == "verificador":
            modelo(chamadas[i])
            if n_verif < len(verificacoes):
                v = verificacoes[n_verif]
                passo("verificacao", agente, aprovada=bool(v["aprovada"]), devolvida=bool(v["devolvida"]),
                      falhou=bool(v.get("falhou")), objecao=v.get("objecao") or "",
                      evidencia=v.get("evidencia") or "", resposta=v.get("resposta") or "")
                n_verif += 1
            i += 1
        else:
            j = i
            while j < len(chamadas) and chamadas[j]["agente"] == agente:
                j += 1
            fila = restantes.get(agente, [])
            fim = len(fila)                           # até onde vão as consultas desta sequência
            if j < len(chamadas) and chamadas[j]["agente"] == "verificador" and n_verif < len(verificacoes):
                fim = min(verificacoes[n_verif].get("apos_consulta", fim), fim)
            ultima = not any(c["agente"] == agente for c in chamadas[j:])
            if ultima:
                fim = len(fila)
            desta = fila[usadas.get(agente, 0):fim]
            usadas[agente] = max(usadas.get(agente, 0), fim)
            k = 0
            for c, cota in zip(chamadas[i:j], _repartir(j - i, len(desta))):
                modelo(c)
                for q in desta[k:k + cota]:
                    consulta(q)
                k += cota
            i = j
    for agente, fila in restantes.items():            # consultas de agentes sem chamada registrada
        for q in fila[usadas.get(agente, 0):] if not any(c["agente"] == agente for c in chamadas) else []:
            consulta(q)
    passo("resposta", "resposta", texto=reg.get("resposta") or "")

    carga = sum(c.get("segundos_carga") or 0 for c in chamadas)
    total = max((reg.get("segundos") or 0) - carga, 0.0)
    fator = total / t if t > 0 else 0.0
    for p in ps:
        p["inicio"], p["fim"] = round(p["inicio"] * fator, 2), round(p["fim"] * fator, 2)
    if ps and t > 0:
        ps[-1]["inicio"] = ps[-1]["fim"] = round(total, 2)
    return ps


def _csv(caminho):
    with open(caminho, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def _num(v, tipo=float):
    return tipo(float(v)) if v not in ("", None) else None


def execucoes(raiz, nomes_bairros):
    """As execuções das duas rodadas, na ordem pergunta × sistema, prontas para a página."""
    saida = []
    for rodada, pasta in RODADAS.items():
        pasta = os.path.join(raiz, pasta)
        linhas = {l["execucao"]: l for l in _csv(os.path.join(pasta, "execucoes.csv"))}
        juiz = {l["execucao"]: l for l in _csv(os.path.join(pasta, "juiz.csv")) if l["qual"] == "final"}
        humano = {l["execucao"]: l for l in _csv(os.path.join(pasta, "revisao_manual.csv"))}
        with open(os.path.join(pasta, "execucoes.jsonl"), encoding="utf-8") as f:
            registros = [json.loads(l) for l in f if l.strip()]
        for r in registros:
            x, l, j, h = r["execucao"], linhas[r["execucao"]], juiz[r["execucao"]], humano[r["execucao"]]
            carga = sum(c.get("segundos_carga") or 0 for c in r["chamadas"])
            ps = passos(r)
            textos = [r["pergunta"], r["resposta"]]
            for p in ps:                               # os distritos de cada passo acendem no mapa durante o replay
                if p["tipo"] == "consulta":
                    p["bairros"] = bairros_citados([json.dumps(p["argumentos"], ensure_ascii=False)], nomes_bairros)
                elif p["tipo"] == "resultado":
                    p["bairros"] = bairros_citados(
                        [p.get("texto"), json.dumps(p.get("linhas"), ensure_ascii=False)], nomes_bairros)
                elif p["tipo"] == "resposta":
                    p["bairros"] = bairros_citados([p["texto"]], nomes_bairros)
                textos += [json.dumps(p.get("argumentos"), ensure_ascii=False)] if p["tipo"] == "consulta" else []
            saida.append({
                "rodada": rodada, "execucao": x, "sistema": r["sistema"], "pergunta_id": r["pergunta_id"],
                "categoria": l["categoria"], "banco": l["banco"], "pergunta": r["pergunta"],
                "gabarito": r["gabarito"], "resposta": r["resposta"],
                "juiz": {"veredito": j["veredito"], "justificativa": j["justificativa"], "modelo": j["modelo_juiz"]},
                "humano": {"veredito": h["veredito_humano"], "observacao": h.get("observacao", "")},
                "checagem_ok": l["checagem_ok"] == "True",
                "segundos": round(max(r["segundos"] - carga, 0), 2),
                "tokens_entrada": r["tokens_entrada"], "tokens_saida": r["tokens_saida"],
                "tokens_total": r["tokens_entrada"] + r["tokens_saida"],
                "chamadas_modelo": r["chamadas_modelo"], "chamadas_ferramenta": r["chamadas_ferramenta"],
                "erros_ferramenta": r["erros_ferramenta"],
                "rota": r.get("rota"), "rota_esperada": l.get("rota_esperada") or None,
                "devolucoes": r.get("devolucoes"), "estourou_limite": bool(r.get("estourou_limite")),
                "bairros": bairros_citados(textos + [json.dumps([p.get("linhas"), p.get("texto")], ensure_ascii=False)
                                                     for p in ps if p["tipo"] == "resultado"], nomes_bairros),
                "passos": ps,
            })
    if len(saida) != N_EXECUCOES:
        raise SystemExit(f"Esperava {N_EXECUCOES} execuções e achei {len(saida)}.")
    ordem = {s: i for i, s in enumerate(SISTEMAS)}
    return sorted(saida, key=lambda e: (e["rodada"], e["pergunta_id"], ordem[e["sistema"]]))


def mapa(pasta_bruto):
    """Os 96 distritos com polígono simplificado, agregados dos anúncios e as vizinhanças (BORDERS)."""
    import pandas as pd
    from shapely.geometry import shape

    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from recorte import PRECO_MAXIMO, vizinhos          # a mesma regra de vizinhança que carregou o Neo4j

    geo = os.path.join(pasta_bruto, "neighbourhoods.geojson")
    with open(geo, encoding="utf-8") as f:
        feicoes = json.load(f)["features"]
    L = pd.read_csv(os.path.join(pasta_bruto, "listings.csv.gz"), low_memory=False,
                    usecols=["neighbourhood_cleansed", "price", "review_scores_rating", "room_type", "last_scraped"])
    preco = pd.to_numeric(L.price.astype(str).str.replace(r"[$,]", "", regex=True), errors="coerce")
    L["preco"] = preco.where(preco <= PRECO_MAXIMO)
    grupos = L.groupby("neighbourhood_cleansed")
    agregados = {
        nome: {"anuncios": int(len(g)),
               "preco_mediano": None if g.preco.notna().sum() == 0 else round(float(g.preco.median()), 2),
               "nota_media": None if g.review_scores_rating.notna().sum() == 0
               else round(float(g.review_scores_rating.mean()), 2),
               "tipo_comum": g.room_type.mode().iat[0]}
        for nome, g in grupos}
    borders = [list(par) for par in vizinhos(geo)]

    def montar(tol):
        distritos = []
        for x in feicoes:
            nome = x["properties"]["neighbourhood"]
            g = shape(x["geometry"]).buffer(0)
            s = g.simplify(tol, preserve_topology=True)
            partes = list(s.geoms) if s.geom_type == "MultiPolygon" else [s]
            partes = sorted(partes, key=lambda p: -p.area)
            partes = [p for p in partes if p.area >= partes[0].area * 0.02]       # tira lascas
            c = g.representative_point() if not g.contains(g.centroid) else g.centroid
            distritos.append({
                "nome": nome, "grupo": x["properties"].get("neighbourhood_group"),
                "centroide": [round(c.x, 5), round(c.y, 5)],
                "poligonos": [[[round(a, 5), round(b, 5)] for a, b in p.exterior.coords] for p in partes],
                **agregados.get(nome, {"anuncios": 0, "preco_mediano": None, "nota_media": None, "tipo_comum": None}),
            })
        return {"distritos": sorted(distritos, key=lambda d: d["nome"]), "borders": borders,
                "coleta": f"{L.last_scraped.min()} a {L.last_scraped.max()}",
                "fonte": "Inside Airbnb (insideairbnb.com), São Paulo, licença CC BY 4.0"}

    tol = 0.0004
    m = montar(tol)
    while len(json.dumps(m, ensure_ascii=False, separators=(",", ":")).encode()) >= LIMITE_MAPA:
        tol *= 1.3
        m = montar(tol)
    if len(m["distritos"]) != N_DISTRITOS:
        raise SystemExit(f"Esperava {N_DISTRITOS} distritos e achei {len(m['distritos'])}.")
    if len(m["borders"]) != N_BORDERS:
        raise SystemExit(f"Esperava {N_BORDERS} vizinhanças (BORDERS) e achei {len(m['borders'])}: "
                         "a coleta baixada difere da usada para carregar os bancos.")
    return m


def gravar(caminho, dados):
    with open(caminho, "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, separators=(",", ":"))
    print(f"  {os.path.relpath(caminho):<28} {os.path.getsize(caminho) / 1e3:7.0f} KB")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--bruto", default="dados/bruto")
    ap.add_argument("--saida", default="site/data")
    a = ap.parse_args()
    os.makedirs(a.saida, exist_ok=True)
    caminho_mapa = os.path.join(a.saida, "mapa.json")
    if os.path.exists(os.path.join(a.bruto, "neighbourhoods.geojson")):
        m = mapa(a.bruto)
        gravar(caminho_mapa, m)
    elif os.path.exists(caminho_mapa):
        print(f"  sem {a.bruto}: mantendo o mapa.json já gerado")
        with open(caminho_mapa, encoding="utf-8") as f:
            m = json.load(f)
    else:
        raise SystemExit(f"Sem {a.bruto}/neighbourhoods.geojson e sem mapa.json: baixe os arquivos do Inside Airbnb.")
    gravar(os.path.join(a.saida, "execucoes.json"), execucoes(".", [d["nome"] for d in m["distritos"]]))


if __name__ == "__main__":
    main()
