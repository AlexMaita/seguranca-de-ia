"""Chama o modelo no formato da OpenAI ou repete uma resposta já gravada."""

import datetime
import hashlib
import json
import os
import urllib.request
from pathlib import Path

GRAVACOES = Path(__file__).with_name("gravacoes.json")
MODELO_PADRAO = "qwen3:4b-instruct"
TEMPO_LIMITE_S = 180


class SemGravacao(Exception):
    pass


class Modelo:
    """Sem LLM_BASE_URL, usa só as gravações. Com ele, chama o serviço. Com GRAVAR=1, também guarda a resposta."""

    def __init__(self, caminho=GRAVACOES, ambiente=os.environ):
        self.caminho = Path(caminho)
        self.url = ambiente.get("LLM_BASE_URL", "")
        self.nome = ambiente.get("LLM_MODEL", "") or MODELO_PADRAO
        self.chave = ambiente.get("LLM_API_KEY", "")
        self.gravar = ambiente.get("GRAVAR") == "1"
        self.arquivo = {"modelo": self.nome, "gravadoEm": str(datetime.date.today()), "respostas": {}}
        if self.caminho.exists():
            self.arquivo = json.loads(self.caminho.read_text(encoding="utf-8"))

    def responder(self, mensagens, em_json=False):
        corpo = {"model": self.nome, "temperature": 0, "seed": 42, "max_tokens": 300, "messages": mensagens}
        if em_json:
            corpo["response_format"] = {"type": "json_object"}
        chave = hashlib.sha256(json.dumps(corpo, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]
        resposta = self.arquivo["respostas"].get(chave)
        if resposta is None:
            resposta = self._chamar(corpo)
            if self.gravar:
                self.arquivo["respostas"][chave] = resposta
                self.caminho.write_text(json.dumps(self.arquivo, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
        return resposta["choices"][0]["message"]["content"]

    def _chamar(self, corpo):
        if not self.url:
            raise SemGravacao("Não há resposta gravada para este pedido. Defina LLM_BASE_URL e LLM_MODEL para chamar o modelo.")
        cabecalhos = {"content-type": "application/json"}
        if self.chave:
            cabecalhos["authorization"] = f"Bearer {self.chave}"
        pedido = urllib.request.Request(f"{self.url}/chat/completions", json.dumps(corpo).encode(), cabecalhos)
        with urllib.request.urlopen(pedido, timeout=TEMPO_LIMITE_S) as resposta:
            return json.load(resposta)
