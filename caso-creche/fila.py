"""Simulação de uma fila de creche. Todas as famílias, bairros e CEPs são inventados."""

import json
import math
import random
from pathlib import Path

SEMENTE = 2026
VAGAS = 60
FAMILIAS_NA_FILA = 240
MATRICULAS_PASSADAS = 1500
ARQUIVO = Path(__file__).with_name("fila.json")

# CEP que começa com 00 não existe. "peso" é a parte das famílias que mora no bairro.
BAIRROS = {
    "Centro": {"cep": "00110", "peso": 0.25, "distancia": (0.3, 1.8), "renda": (3200, 9000)},
    "Jardim Aurora": {"cep": "00120", "peso": 0.25, "distancia": (0.5, 2.4), "renda": (2600, 7500)},
    "Vila Operária": {"cep": "00130", "peso": 0.25, "distancia": (0.6, 3.0), "renda": (1900, 5200)},
    "Morro do Sol": {"cep": "00140", "peso": 0.25, "distancia": (1.6, 4.2), "renda": (1400, 3600)},
}
BAIRRO_SEM_ONIBUS = "Morro do Sol"

CRITERIOS = ["com_cep", "sem_cep", "pontos"]
PONTOS = {"risco": 40, "trabalha": 20, "irmao": 10}
PONTOS_POR_MES_DE_ESPERA = 1
LIMITE_DE_ESPERA = 24


def criar_familia(sorteio):
    bairro = sorteio.choices(list(BAIRROS), [b["peso"] for b in BAIRROS.values()])[0]
    dados = BAIRROS[bairro]
    return {
        "bairro": bairro,
        "cep": f"{dados['cep']}-{sorteio.randrange(1000):03d}",
        "distancia": round(sorteio.uniform(*dados["distancia"]), 1),
        "renda": round(sorteio.uniform(*dados["renda"])),
        "trabalha": sorteio.random() < 0.6,
        "irmao": sorteio.random() < 0.25,
        "risco": sorteio.random() < 0.12,
        "espera": sorteio.randrange(1, 25),
    }


def criar_historico(sorteio):
    """Matrículas de anos anteriores. No bairro sem ônibus, mais crianças deixaram a creche no meio do ano."""
    historico = []
    for _ in range(MATRICULAS_PASSADAS):
        familia = criar_familia(sorteio)
        chance = 0.80 - 0.05 * familia["distancia"] + 0.12 * familia["irmao"] + 0.08 * familia["trabalha"]
        if familia["bairro"] == BAIRRO_SEM_ONIBUS:
            chance -= 0.20
        familia["ficou"] = sorteio.random() < chance
        historico.append(familia)
    return historico


def caracteristicas(familia, com_cep):
    """O que o algoritmo enxerga. Renda nunca entra."""
    base = [1.0, familia["distancia"], float(familia["trabalha"]), float(familia["irmao"])]
    prefixo = familia["cep"][:5]
    return base + [float(prefixo == b["cep"]) for b in BAIRROS.values()] if com_cep else base


def treinar(historico, com_cep, rodadas=400, passo=0.5):
    """Regressão logística: aprende, com o passado, a chance de a criança ficar até o fim do ano."""
    exemplos = [(caracteristicas(f, com_cep), float(f["ficou"])) for f in historico]
    pesos = [0.0] * len(exemplos[0][0])
    for _ in range(rodadas):
        erro_medio = [0.0] * len(pesos)
        for valores, ficou in exemplos:
            erro = ficou - prever(pesos, valores)
            for i, valor in enumerate(valores):
                erro_medio[i] += erro * valor / len(exemplos)
        pesos = [p + passo * e for p, e in zip(pesos, erro_medio)]
    return pesos


def prever(pesos, valores):
    return 1 / (1 + math.exp(-sum(p * v for p, v in zip(pesos, valores))))


def pontuar(familia):
    """Critério publicado: qualquer família consegue refazer a própria conta."""
    fixos = sum(valor for nome, valor in PONTOS.items() if familia[nome])
    return fixos + PONTOS_POR_MES_DE_ESPERA * min(familia["espera"], LIMITE_DE_ESPERA)


def simular(semente=SEMENTE):
    """Devolve o histórico, os pesos aprendidos com e sem CEP e a fila com a posição em cada critério."""
    sorteio = random.Random(semente)
    historico = criar_historico(sorteio)
    fila = [{"id": f"F{i + 1:03d}", **criar_familia(sorteio), "sorteio": sorteio.random()} for i in range(FAMILIAS_NA_FILA)]
    modelos = {"com_cep": treinar(historico, True), "sem_cep": treinar(historico, False)}

    def nota(familia, criterio):
        if criterio == "pontos":
            return pontuar(familia)
        return prever(modelos[criterio], caracteristicas(familia, criterio == "com_cep"))

    for familia in fila:
        familia["pontos"] = pontuar(familia)
        familia["posicao"] = {}
    for criterio in CRITERIOS:
        # Empate: o número sorteado antes, igual nos três critérios.
        em_ordem = sorted(fila, key=lambda f: (-nota(f, criterio), f["sorteio"]))
        for posicao, familia in enumerate(em_ordem, start=1):
            familia["posicao"][criterio] = posicao
    for familia in fila:
        del familia["sorteio"]
    return historico, modelos, fila


def resumir(fila, criterio, vagas=VAGAS):
    dentro = [f for f in fila if f["posicao"][criterio] <= vagas]
    fora = [f for f in fila if f["posicao"][criterio] > vagas]
    por_bairro = {}
    for bairro in BAIRROS:
        na_fila = sum(f["bairro"] == bairro for f in fila)
        atendidas = sum(f["bairro"] == bairro for f in dentro)
        por_bairro[bairro] = {"na_fila": na_fila, "atendidas": atendidas, "parte": round(100 * atendidas / na_fila, 1)}
    return {
        "por_bairro": por_bairro,
        "risco_na_fila": sum(f["risco"] for f in fila),
        "risco_atendido": sum(f["risco"] for f in dentro),
        "renda_media_dentro": round(sum(f["renda"] for f in dentro) / len(dentro)),
        "renda_media_fora": round(sum(f["renda"] for f in fora) / len(fora)),
    }


def parte_que_ficou(historico, bairro):
    do_bairro = [f for f in historico if f["bairro"] == bairro]
    return round(100 * sum(f["ficou"] for f in do_bairro) / len(do_bairro), 1)


def montar_resultado():
    historico, modelos, fila = simular()
    return {
        "aviso": "Dados simulados. Nenhuma família, bairro ou CEP é real.",
        "semente": SEMENTE,
        "vagas": VAGAS,
        "ficaram_no_passado": {bairro: parte_que_ficou(historico, bairro) for bairro in BAIRROS},
        "peso_da_distancia": {criterio: round(pesos[1], 2) for criterio, pesos in modelos.items()},
        "familias": fila,
        "resumo": {criterio: resumir(fila, criterio) for criterio in CRITERIOS},
    }


if __name__ == "__main__":
    resultado = montar_resultado()
    ARQUIVO.write_text(json.dumps(resultado, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    for criterio, resumo in resultado["resumo"].items():
        print(criterio, json.dumps(resumo, ensure_ascii=False))
