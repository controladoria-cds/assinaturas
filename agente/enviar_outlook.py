"""Agente de e-mail: roda no PC do usuario, com o Outlook aberto, e envia a fila dele pelo Outlook dele.

Le a fila pela Edge Function `fila` do Supabase (chave do agente, gerada no painel).
Uso:  python enviar_outlook.py --url https://SEU-PROJETO.supabase.co/functions/v1/fila --chave tt_xxx
Requer: pip install requests pywin32
"""
import argparse
import base64
import os
import tempfile
import time

import pythoncom
import requests
import win32com.client

RASCUNHO = False


def enviar(item):
    pythoncom.CoInitialize()
    try:
        outlook = win32com.client.Dispatch("Outlook.Application")
        m = outlook.CreateItem(0)
        m.To, m.Subject, m.Body = item["para"], item["assunto"], item["corpo"]
        with tempfile.TemporaryDirectory() as d:
            if item.get("anexo"):
                caminho = os.path.join(d, os.path.basename(item["anexo"]["nome"]))
                with open(caminho, "wb") as f:
                    f.write(base64.b64decode(item["anexo"]["b64"]))
                m.Attachments.Add(caminho)
            m.Save() if RASCUNHO else m.Send()
    finally:
        pythoncom.CoUninitialize()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", required=True, help="URL da function fila")
    ap.add_argument("--chave", required=True, help="chave do agente (painel)")
    ap.add_argument("--intervalo", type=int, default=5)
    ap.add_argument("--rascunho", action="store_true", help="teste: salva em Rascunhos, nao envia")
    a = ap.parse_args()
    global RASCUNHO
    RASCUNHO = a.rascunho

    def chamar(**corpo):
        r = requests.post(a.url, json={"chave": a.chave, **corpo}, timeout=30)
        if r.status_code == 401:
            raise SystemExit("Chave invalida: gere outra no painel (Agente de e-mail).")
        return r

    print("Agente ativo. Deixe esta janela e o Outlook abertos. Ctrl+C para sair.")
    while True:
        try:
            for item in chamar(acao="listar").json().get("itens", []):
                try:
                    enviar(item)
                    chamar(acao="ok", id=item["id"])
                    print(f"enviado -> {item['para']}")
                except Exception as e:  # nao reenvia sozinho: evita e-mail duplicado
                    chamar(acao="erro", id=item["id"], erro=str(e)[:250])
                    print(f"ERRO -> {item['para']}: {e}")
        except requests.RequestException as e:
            print(f"servidor indisponivel: {e}")
        time.sleep(a.intervalo)


if __name__ == "__main__":
    main()
