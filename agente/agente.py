"""Busca pedidos no Curso Certo e responde usando o Gemini aberto no Chrome."""
import base64
import json
import os
import sys
import tempfile
import time
import urllib.request

from playwright.sync_api import sync_playwright

from pathlib import Path

from gemini import GEMINI_URL, attach_files, detect_model, get_input_box

SITE = os.environ["SITE_URL"].rstrip("/")
TOKEN = os.environ["LOCAL_AI_TOKEN"]
PAUSE = int(os.environ.get("PAUSA_SEGUNDOS", "15"))  # intervalo entre pedidos
TIMEOUT = 300


class Blocked(Exception):
    pass


def api(path, body=None):
    req = urllib.request.Request(
        f"{SITE}/api/agent{path}",
        data=json.dumps(body or {}).encode(),
        headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as res:
        return json.load(res)


def check_block(page):
    url = page.url
    captcha = page.locator("iframe[src*='recaptcha']:visible, iframe[title*='captcha' i]:visible").count()
    if "/sorry/" in url or "accounts.google.com" in url or captcha:
        raise Blocked("bloqueio: captcha ou login pedido no navegador")


def last_answer(page):
    answers = page.locator("message-content")
    if answers.count() == 0:
        return ""
    last = answers.last
    # o texto do bloco de código preserva o Markdown; o texto renderizado perde
    code = last.locator("code")
    if code.count():
        return "\n".join(code.all_text_contents())
    return last.inner_text()


def ask(page, prompt, file=None):
    page.goto(GEMINI_URL, wait_until="domcontentloaded")  # chat limpo a cada pedido
    time.sleep(2)
    check_block(page)
    box = get_input_box(page)
    if box is None:
        raise RuntimeError("campo de texto não encontrado")
    end_code = prompt.rsplit("última linha é ", 1)[-1].strip(" .\n")
    if file:
        with tempfile.TemporaryDirectory() as folder:
            pdf = Path(folder) / "documento.pdf"
            pdf.write_bytes(base64.b64decode(file))
            if not attach_files(page, [pdf]):
                raise RuntimeError("botão de anexar não encontrado")
            time.sleep(15)  # espera o envio terminar antes de apagar o arquivo
    box.click()
    box.fill(prompt)
    box.press("Enter")

    deadline = time.time() + TIMEOUT
    text, stable, ping = "", 0, time.time()
    while time.time() < deadline:
        time.sleep(1)
        check_block(page)
        if time.time() - ping > 20:
            api("/ping")
            ping = time.time()
        now = last_answer(page)
        stable = stable + 1 if now and now == text else 0
        text = now
        # com o código final basta uma pausa curta; sem ele, espera mais
        if (end_code in text and stable >= 3) or stable >= 30:
            return text
    raise RuntimeError("sem resposta completa no tempo limite")


def main():
    with sync_playwright() as p:
        browser = p.chromium.connect_over_cdp("http://127.0.0.1:9222")
        context = browser.contexts[0]
        page = next((pg for pg in context.pages if "gemini.google.com" in pg.url), None) or context.new_page()
        print(f"Agente ligado em {SITE}")
        while True:
            try:
                job = api("/next")
            except Exception as err:
                print(f"[servidor] {err}")
                time.sleep(30)
                continue
            if not job.get("id"):
                time.sleep(3)
                continue
            print(f"Pedido {job['id']} ({job['task']})...")
            try:
                text = ask(page, job["prompt"], job.get("file"))
                api(f"/{job['id']}/result", {"text": text})
                print(f"  respondido ({detect_model(page)})")
            except Blocked as err:
                api(f"/{job['id']}/result", {"error": str(err)})
                sys.exit(f"PARADO: {err}. Resolva no navegador, religue no painel e rode o agente de novo.")
            except Exception as err:
                print(f"  falhou: {err}")
                try:
                    api(f"/{job['id']}/result", {"error": str(err)[:300]})
                except Exception:
                    pass
            time.sleep(PAUSE)


if __name__ == "__main__":
    main()
