"""Rastreio do custo de desenvolvimento com o Claude Code.

Lê os registros que o Claude Code grava de cada sessão (~/.claude/projects/<projeto>/**/*.jsonl), soma os tokens
de cada chamada ao modelo (sessão principal e subagentes) e estima quanto o mesmo uso custaria pela API.

    python ferramentas/custo_desenvolvimento.py                      # resumo no terminal
    python ferramentas/custo_desenvolvimento.py --json custo.json    # grava também o resumo em JSON
    python ferramentas/custo_desenvolvimento.py --desde 2026-12-09   # só o que veio a partir da data

Só usa a biblioteca padrão. O uso real foi pela assinatura; o valor em dólar é uma estimativa a preço de tabela.
"""
import argparse
import collections
import glob
import json
import os
import re
from datetime import datetime, timedelta

# Preço por milhão de tokens (US$), API da Anthropic, tabela consultada em 09/12/2026.
# entrada, saída, leitura de cache, escrita de cache de 5 min (1,25x) e de 1 h (2x)
PRECOS = {
    "claude-fable-5-2":  {"entrada": 8.00, "saida": 40.00, "cache_leitura": 0.20, "cache_5m": 10.00, "cache_1h": 16.00},
    "claude-opus-5-5":   {"entrada": 4.00, "saida": 20.00, "cache_leitura": 0.20, "cache_5m": 5.00,  "cache_1h": 8.00},
    "claude-sonnet-5-5": {"entrada": 2.00, "saida": 10.00, "cache_leitura": 0.10, "cache_5m": 2.50,  "cache_1h": 4.00},
    "claude-haiku-5-5":  {"entrada": 0.10, "saida": 0.50,  "cache_leitura": 0.01, "cache_5m": 0.125, "cache_1h": 0.20},
}
MODO_RAPIDO = 2.0        # o modo rápido cobra o dobro
PAUSA_MAX = timedelta(minutes=5)   # intervalos maiores que isso não contam como tempo ativo

CAMPOS = ("entrada", "saida", "raciocinio", "cache_leitura", "cache_5m", "cache_1h")


def pasta_do_projeto(raiz):
    """A pasta de registros do Claude Code para o repositório em `raiz` (e as de worktrees dele)."""
    slug = re.sub(r"[^A-Za-z0-9]", "-", os.path.abspath(raiz))
    base = os.path.expanduser("~/.claude/projects")
    return sorted(p for p in glob.glob(os.path.join(base, slug + "*")) if os.path.isdir(p))


def ler(pastas, desde=None):
    """Percorre os .jsonl e devolve o resumo. Cada resposta do modelo é contada uma vez (pelo id da mensagem)."""
    por_modelo = collections.defaultdict(lambda: collections.Counter())
    ferramentas = collections.Counter()
    mensagens, usos_ferramenta, sessoes, subagentes = set(), set(), set(), set()
    pedidos_usuario = 0
    instantes = []
    for pasta in pastas:
        for caminho in glob.glob(os.path.join(pasta, "**", "*.jsonl"), recursive=True):
            with open(caminho, encoding="utf-8") as f:
                for linha in f:
                    try:
                        d = json.loads(linha)
                    except json.JSONDecodeError:
                        continue
                    quando = d.get("timestamp")
                    if desde and quando and quando[:len(desde)] < desde:
                        continue
                    tipo, msg = d.get("type"), d.get("message") or {}
                    if tipo == "user" and not d.get("isSidechain") and isinstance(msg.get("content"), str):
                        pedidos_usuario += 1
                    if tipo != "assistant" or "usage" not in msg:
                        continue
                    if d.get("sessionId"):
                        sessoes.add(d["sessionId"])
                    if d.get("isSidechain"):
                        subagentes.add(d.get("agentId") or caminho)
                    if quando:
                        instantes.append(quando)
                    for bloco in msg.get("content") or []:
                        if bloco.get("type") == "tool_use" and bloco.get("id") not in usos_ferramenta:
                            usos_ferramenta.add(bloco.get("id"))
                            ferramentas[bloco.get("name", "?")] += 1
                    if msg.get("id") in mensagens:      # a mesma resposta aparece uma vez por bloco de conteúdo
                        continue
                    mensagens.add(msg.get("id"))
                    u = msg["usage"]
                    criacao = u.get("cache_creation") or {}
                    modelo = msg.get("model", "?") + (" (rápido)" if u.get("speed") == "fast" else "")
                    c = por_modelo[modelo]
                    c["chamadas"] += 1
                    c["chamadas_subagente"] += bool(d.get("isSidechain"))
                    c["entrada"] += u.get("input_tokens", 0)
                    c["saida"] += u.get("output_tokens", 0)
                    c["raciocinio"] += (u.get("output_tokens_details") or {}).get("thinking_tokens", 0)
                    c["cache_leitura"] += u.get("cache_read_input_tokens", 0)
                    c["cache_1h"] += criacao.get("ephemeral_1h_input_tokens", 0)
                    c["cache_5m"] += criacao.get("ephemeral_5m_input_tokens",
                                                 0 if criacao else u.get("cache_creation_input_tokens", 0))
    instantes.sort()
    ts = [datetime.fromisoformat(t.replace("Z", "+00:00")) for t in instantes]
    ativo = sum((min(b - a, PAUSA_MAX) for a, b in zip(ts, ts[1:])), timedelta())
    modelos = {}
    for modelo, c in por_modelo.items():
        modelos[modelo] = dict(c) | {"custo_usd": custo(modelo, c)}
    return {
        "periodo": [instantes[0], instantes[-1]] if instantes else None,
        "minutos_ativos": round(ativo.total_seconds() / 60, 1),
        "sessoes": len(sessoes),
        "pedidos_do_usuario": pedidos_usuario,
        "chamadas_ao_modelo": sum(m["chamadas"] for m in modelos.values()),
        "subagentes": len(subagentes),
        "chamadas_de_ferramenta": sum(ferramentas.values()),
        "ferramentas": dict(ferramentas.most_common()),
        "modelos": modelos,
        "custo_usd": round(sum(m["custo_usd"] or 0 for m in modelos.values()), 4),
        "modelos_sem_preco": [m for m, v in modelos.items() if v["custo_usd"] is None],
    }


def custo(modelo, c):
    """Custo em US$ a preço de tabela; None se o modelo não está em PRECOS."""
    rapido = modelo.endswith(" (rápido)")
    p = PRECOS.get(modelo.removesuffix(" (rápido)"))
    if p is None:
        return None
    # output_tokens já inclui o raciocínio; "raciocinio" é só informativo
    usd = sum(c[k] * p[k] for k in ("entrada", "saida", "cache_leitura", "cache_5m", "cache_1h")) / 1e6
    return round(usd * (MODO_RAPIDO if rapido else 1), 4)


def mostrar(r):
    n = lambda v: f"{v:,}".replace(",", ".")
    if not r["periodo"]:
        print("Nenhuma chamada ao modelo encontrada.")
        return
    print(f"Período: {r['periodo'][0]} a {r['periodo'][1]} · {r['minutos_ativos']} min ativos · {r['sessoes']} sessão(ões)")
    print(f"Pedidos do usuário: {r['pedidos_do_usuario']} · chamadas ao modelo: {r['chamadas_ao_modelo']} · "
          f"subagentes: {r['subagentes']} · chamadas de ferramenta: {r['chamadas_de_ferramenta']}\n")
    print(f"{'modelo':<28}{'chamadas':>9}{'entrada':>10}{'saída':>10}{'cache lido':>13}{'cache 5m':>11}{'cache 1h':>11}{'US$':>10}")
    for modelo, m in sorted(r["modelos"].items()):
        usd = "sem preço" if m["custo_usd"] is None else f"{m['custo_usd']:.2f}"
        print(f"{modelo:<28}{n(m['chamadas']):>9}{n(m['entrada']):>10}{n(m['saida']):>10}{n(m['cache_leitura']):>13}"
              f"{n(m['cache_5m']):>11}{n(m['cache_1h']):>11}{usd:>10}")
    print(f"\nCusto estimado pela API: US$ {r['custo_usd']:.2f}")
    if r["modelos_sem_preco"]:
        print("Fora da estimativa (sem preço em PRECOS):", ", ".join(r["modelos_sem_preco"]))
    print("\nFerramentas:", ", ".join(f"{k} {v}" for k, v in r["ferramentas"].items()))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--repo", default=os.path.join(os.path.dirname(__file__), ".."), help="raiz do repositório")
    ap.add_argument("--desde", help="data ou instante ISO em UTC (ex.: 2026-12-09); ignora o que veio antes")
    ap.add_argument("--json", help="grava o resumo neste arquivo")
    a = ap.parse_args()
    resumo = ler(pasta_do_projeto(a.repo), a.desde)
    mostrar(resumo)
    if a.json:
        with open(a.json, "w", encoding="utf-8") as f:
            json.dump(resumo, f, ensure_ascii=False, indent=2)
