"""Contas da fila da creche. Rode com: python -m unittest discover testes"""

import json
import sys
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "caso-creche"))

from fila import ARQUIVO, CRITERIOS, VAGAS, caracteristicas, montar_resultado, pontuar, prever, treinar  # noqa: E402

FAMILIA = {"bairro": "Centro", "cep": "00110-001", "distancia": 1.0, "renda": 3000, "trabalha": False, "irmao": False, "risco": False, "espera": 5}


class Contas(unittest.TestCase):
    def test_pontos(self):
        self.assertEqual(pontuar(FAMILIA), 5)
        self.assertEqual(pontuar(FAMILIA | {"risco": True, "trabalha": True, "irmao": True}), 75)
        self.assertEqual(pontuar(FAMILIA | {"espera": 60}), 24)

    def test_algoritmo_nunca_ve_a_renda(self):
        for com_cep in (True, False):
            self.assertEqual(caracteristicas(FAMILIA, com_cep), caracteristicas(FAMILIA | {"renda": 9000}, com_cep))

    def test_treino_aprende_a_direcao_certa(self):
        perto = [FAMILIA | {"distancia": 0.5, "ficou": True}] * 20
        longe = [FAMILIA | {"distancia": 4.0, "ficou": False}] * 20
        pesos = treinar(perto + longe, com_cep=False)
        chance = lambda distancia: prever(pesos, caracteristicas(FAMILIA | {"distancia": distancia}, False))
        self.assertGreater(chance(0.5), 0.5)
        self.assertLess(chance(4.0), 0.5)


class Resultado(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.resultado = montar_resultado()

    def test_arquivo_da_tela_sai_da_mesma_conta(self):
        self.assertEqual(self.resultado, json.loads(ARQUIVO.read_text(encoding="utf-8")))

    def test_cada_criterio_ordena_todas_as_familias_e_preenche_as_vagas(self):
        familias = self.resultado["familias"]
        for criterio in CRITERIOS:
            self.assertEqual(sorted(f["posicao"][criterio] for f in familias), list(range(1, len(familias) + 1)))
            atendidas = sum(b["atendidas"] for b in self.resultado["resumo"][criterio]["por_bairro"].values())
            self.assertEqual(atendidas, VAGAS)

    def test_readme_mostra_os_mesmos_numeros(self):
        readme = (RAIZ / "README.md").read_text(encoding="utf-8")
        for criterio, nome in [("com_cep", "Algoritmo com CEP"), ("sem_cep", "Algoritmo sem CEP"), ("pontos", "Pontos publicados")]:
            resumo = self.resultado["resumo"][criterio]
            morro = resumo["por_bairro"]["Morro do Sol"]
            linha = f"| {nome} | {morro['atendidas']} de {morro['na_fila']} | {resumo['risco_atendido']} de {resumo['risco_na_fila']} |"
            self.assertIn(linha, readme)


if __name__ == "__main__":
    unittest.main()
