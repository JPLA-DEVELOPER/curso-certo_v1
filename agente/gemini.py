import json
import re
import shlex
import time
from datetime import datetime
from pathlib import Path
from playwright.sync_api import sync_playwright

GEMINI_URL = "https://gemini.google.com/app"
HISTORY_DIR = Path("./historico_gemini")

PROMPT_SELECTORS = [
    "div[contenteditable='true'][role='textbox']",
    "rich-textarea div[contenteditable='true']",
    "textarea",
]

UPLOAD_BUTTON_SELECTORS = [
    "button[aria-label*='Upload' i]",
    "button[aria-label*='Adicionar' i]",
    "button[aria-label*='Anexar' i]",
    "button[aria-label*='Add file' i]",
    "button[aria-label*='files' i]",
    "uploader button",
]

RESPONSE_SELECTORS = [
    "message-content",
    ".markdown",
    "[data-message-author-role='model']",
]

MODEL_BUTTON_SELECTORS = [
    "button[aria-label*='model' i]",
    "button[aria-label*='modelo' i]",
    "button[aria-label*='modo' i]",
    "button[aria-label*='mode' i]",
    "[data-test-id*='model']",
    "[data-test-id*='mode']",
    "bard-mode-switcher button",
    "model-switcher button",
    "button[aria-haspopup='menu']",
]

MODEL_LABEL_PATTERN = re.compile(
    r"\b("
    r"gemini\s*\d+(?:\.\d+)?(?:\s*(?:pro|flash(?:-lite)?|ultra|thinking|reasoning|nano))?"
    r"|pro|flash|ultra|thinking|reasoning|fast"
    r"|rápido|rapido|raciocínio|raciocinio|pensamento"
    r")\b",
    re.IGNORECASE,
)

USAGE_KEYWORDS = (
    "usage limits",
    "limites de uso",
    "weekly limit",
    "limite semanal",
    "5-hour",
    "5 horas",
)


def get_input_box(page):
    for sel in PROMPT_SELECTORS:
        loc = page.locator(sel).first
        try:
            loc.wait_for(state="visible", timeout=5000)
            return loc
        except Exception:
            continue
    return None


def count_responses(page) -> int:
    for sel in RESPONSE_SELECTORS:
        c = page.locator(sel).count()
        if c > 0:
            return c
    return 0


def _collect_shadow_texts(page) -> list[str]:
    """Coleta textos curtos de botões/elementos relevantes, atravessando Shadow DOM."""
    script = """
    () => {
      const out = [];
      const seen = new Set();
      const walk = (root) => {
        if (!root) return;
        const nodes = root.querySelectorAll
          ? root.querySelectorAll("button, [role='button'], [aria-label], [data-test-id], span")
          : [];
        for (const el of nodes) {
          const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
          const visible = rect && rect.width > 0 && rect.height > 0;
          if (!visible) continue;
          const txt = (el.innerText || el.textContent || "").replace(/\\s+/g, " ").trim();
          const aria = (el.getAttribute && (el.getAttribute("aria-label") || el.getAttribute("data-test-id") || "")).replace(/\\s+/g, " ").trim();
          const combined = [txt, aria].filter(Boolean).join(" | ");
          if (combined && combined.length <= 120 && !seen.has(combined)) {
            seen.add(combined);
            out.push(combined);
          }
          if (el.shadowRoot) walk(el.shadowRoot);
        }
        const all = root.querySelectorAll ? root.querySelectorAll("*") : [];
        for (const el of all) {
          if (el.shadowRoot) walk(el.shadowRoot);
        }
      };
      walk(document);
      return out;
    }
    """
    try:
        data = page.evaluate(script)
        return data if isinstance(data, list) else []
    except Exception:
        return []


def detect_model(page) -> str:
    """Tenta identificar o modelo/modo ativo na UI do Gemini (DOM + Shadow DOM)."""
    # 1. Seletores diretos
    for sel in MODEL_BUTTON_SELECTORS:
        loc = page.locator(sel)
        try:
            total = min(loc.count(), 8)
            for i in range(total):
                el = loc.nth(i)
                if not el.is_visible():
                    continue
                text = " ".join((el.inner_text() or "").split())
                aria = " ".join((el.get_attribute("aria-label") or "").split())
                candidate = text or aria
                if candidate and len(candidate) <= 80 and MODEL_LABEL_PATTERN.search(candidate):
                    return candidate
        except Exception:
            continue

    # 2. Varredura em Shadow DOM / botões visíveis
    candidates = _collect_shadow_texts(page)
    for item in candidates:
        low = item.lower()
        # Ignora itens óbvios de navegação/upload
        if any(skip in low for skip in ("upload", "anexar", "enviar", "configurações", "settings", "novo chat")):
            continue
        if re.search(r"\bgemini\s*\d", low) or re.search(r"\b(pro|flash|ultra|thinking|raciocínio|rápido)\b", low):
            return item

    # 3. Fallback no body
    try:
        body_text = page.locator("body").inner_text(timeout=2000)
        match = re.search(
            r"\b(?:Gemini\s*\d+(?:\.\d+)?(?:\s*(?:Pro|Flash(?:-Lite)?|Ultra|Thinking|Reasoning))?)\b",
            body_text,
            flags=re.IGNORECASE,
        )
        if match:
            return match.group(0).strip()
    except Exception:
        pass

    return "Não detectado pela UI"


def read_usage_limits(page, open_panel: bool = False) -> dict:
    """Melhor esforço para ler limites exibidos na interface web."""
    result = {"status": "indisponivel_na_ui", "summary": "Não visível sem abrir o painel"}

    def extract_from_text(raw_text: str) -> list[str]:
        lines = [re.sub(r"\s+", " ", ln).strip() for ln in raw_text.splitlines()]
        hits = []
        for ln in lines:
            low = ln.lower()
            if any(k in low for k in USAGE_KEYWORDS) or re.search(r"\b\d{1,3}\s*%\b", ln):
                if len(ln) <= 140:
                    hits.append(ln)
        return list(dict.fromkeys(hits))[:8]

    try:
        current_hits = extract_from_text(page.locator("body").inner_text(timeout=2000))
        if current_hits:
            return {"status": "visivel", "summary": " | ".join(current_hits)}
    except Exception:
        pass

    if not open_panel:
        return result

    try:
        settings_btn = page.locator(
            "button[aria-label*='Settings' i], button[aria-label*='Configurações' i]"
        ).first
        if settings_btn.count() > 0 and settings_btn.is_visible():
            settings_btn.click(timeout=3000)
            time.sleep(0.8)

            limits_item = page.locator("text=/Limites de uso|Usage limits/i").first
            if limits_item.count() > 0 and limits_item.is_visible():
                limits_item.click(timeout=3000)
                time.sleep(1.0)
                panel_hits = extract_from_text(page.locator("body").inner_text(timeout=2000))
                page.keyboard.press("Escape")
                time.sleep(0.3)
                if panel_hits:
                    return {"status": "painel", "summary": " | ".join(panel_hits)}

            page.keyboard.press("Escape")
    except Exception:
        try:
            page.keyboard.press("Escape")
        except Exception:
            pass

    return {
        "status": "nao_capturado",
        "summary": "Abra Configurações > Limites de uso no navegador para conferir",
    }


def attach_files(page, file_paths: list[Path]) -> bool:
    resolved = [str(p.resolve()) for p in file_paths]

    for sel in UPLOAD_BUTTON_SELECTORS:
        btn = page.locator(sel).first
        try:
            if btn.count() == 0 or not btn.is_visible():
                continue
            with page.expect_file_chooser(timeout=4000) as fc_info:
                btn.click()
            fc_info.value.set_files(resolved)
            time.sleep(1.5)
            return True
        except Exception:
            continue

    file_input = page.locator("input[type='file']").first
    if file_input.count() > 0:
        file_input.set_input_files(resolved)
        time.sleep(1.5)
        return True

    return False


def wait_for_response(page, previous_count: int, timeout: float = 120.0) -> str:
    deadline = time.time() + timeout
    last_text = ""
    stable_ticks = 0

    while time.time() < deadline:
        locator = None
        for sel in RESPONSE_SELECTORS:
            loc = page.locator(sel)
            if loc.count() > 0:
                locator = loc
                break

        if locator and locator.count() > previous_count:
            current_text = locator.nth(locator.count() - 1).inner_text().strip()
            if current_text and current_text == last_text:
                stable_ticks += 1
                if stable_ticks >= 3:
                    return current_text
            else:
                last_text = current_text
                stable_ticks = 0

        time.sleep(0.5)

    return last_text or "(Sem resposta dentro do tempo limite)"


def parse_attach_command(raw: str):
    parts = raw.strip().split(maxsplit=1)
    if len(parts) < 2:
        return [], ""

    rest = parts[1].strip()
    if "|" in rest:
        segments = [s.strip() for s in rest.split("|")]
        paths: list[Path] = []
        prompt_parts: list[str] = []
        for idx, seg in enumerate(segments):
            tokens = shlex.split(seg) if seg else []
            if tokens and Path(tokens[0]).exists():
                paths.append(Path(tokens[0]))
                if len(tokens) > 1:
                    prompt_parts.append(" ".join(tokens[1:]))
            elif idx == len(segments) - 1:
                prompt_parts.append(seg)
            else:
                paths.append(Path(seg))
        return paths, " ".join(prompt_parts).strip()

    tokens = shlex.split(rest)
    if not tokens:
        return [], ""
    return [Path(tokens[0])], " ".join(tokens[1:]).strip()


class SessionLogger:
    def __init__(self, base_dir: Path):
        base_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        self.json_path = base_dir / f"sessao_{stamp}.json"
        self.md_path = base_dir / f"sessao_{stamp}.md"
        self.records: list[dict] = []
        self.md_path.write_text(f"# Sessão Gemini — {datetime.now().isoformat()}\n\n", encoding="utf-8")

    def append(self, entry: dict):
        self.records.append(entry)
        self.json_path.write_text(
            json.dumps(self.records, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

        files_txt = ", ".join(entry.get("attachments", [])) or "nenhum"
        block = (
            f"## {entry['timestamp']}\n"
            f"- **Modelo:** {entry['model']}\n"
            f"- **Limite (UI):** {entry['usage']['summary']}\n"
            f"- **Anexos:** {files_txt}\n\n"
            f"**Você:**\n{entry['prompt']}\n\n"
            f"**Gemini:**\n{entry['response']}\n\n---\n\n"
        )
        with self.md_path.open("a", encoding="utf-8") as f:
            f.write(block)


def main():
    logger = SessionLogger(HISTORY_DIR)

    with sync_playwright() as p:
        browser = p.chromium.connect_over_cdp("http://127.0.0.1:9222")
        context = browser.contexts[0]
        page = context.pages[0] if context.pages else context.new_page()

        if "gemini.google.com" not in page.url:
            page.goto(GEMINI_URL, wait_until="domcontentloaded")

        model_name = detect_model(page)
        usage_info = read_usage_limits(page, open_panel=False)

        print(
            "\nConectado ao Gemini!\n"
            f"Modelo detectado: {model_name}\n"
            f"Limite (UI): {usage_info['summary']}\n"
            f"Histórico em: {logger.md_path} | {logger.json_path}\n"
            "Comandos:\n"
            "  /anexar <arquivo> [pergunta]   Envia arquivo/imagem (use '|' para vários)\n"
            "  /img <imagem> [pergunta]      Atalho para imagem\n"
            "  /status                       Atualiza modelo e tenta ler limites no painel\n"
            "  novo                          Inicia um novo chat\n"
            "  sair                          Encerra\n"
        )

        while True:
            try:
                line = input("Você: ").strip()
            except (KeyboardInterrupt, EOFError):
                print("\nEncerrando...")
                break

            if not line:
                continue
            low = line.lower()

            if low in ("sair", "exit", "quit"):
                break
            if low == "novo":
                page.goto(GEMINI_URL, wait_until="domcontentloaded")
                time.sleep(1.0)
                model_name = detect_model(page)
                print(f"\n[Novo chat iniciado | Modelo: {model_name}]\n")
                continue
            if low == "/status":
                model_name = detect_model(page)
                usage_info = read_usage_limits(page, open_panel=True)
                print(f"[Status] Modelo: {model_name} | Limite: {usage_info['summary']}\n")
                continue

            # Avisa quando o usuário esquece a barra em comandos de anexo
            if low.startswith(("anexar ", "img ")):
                print(
                    "[Aviso] Faltou a barra no início. Use '/anexar <arquivo> [pergunta]' "
                    "ou '/img <imagem> [pergunta]' para anexar o arquivo."
                )
                continue

            files_to_send: list[Path] = []
            if low.startswith(("/anexar ", "/img ")):
                files_to_send, prompt = parse_attach_command(line)
                missing = [str(f) for f in files_to_send if not f.exists()]
                if not files_to_send or missing:
                    print(f"[Erro] Arquivo não encontrado: {', '.join(missing) or 'nenhum informado'}")
                    continue
                if not prompt:
                    prompt = "Analise o(s) arquivo(s) anexado(s)."
            else:
                prompt = line

            input_box = get_input_box(page)
            if input_box is None:
                print("[Erro] Campo de texto não encontrado. Verifique se o Gemini está aberto e logado.")
                continue

            prev_count = count_responses(page)
            model_name = detect_model(page)

            if files_to_send:
                print(f"Anexando {', '.join(f.name for f in files_to_send)}...")
                if not attach_files(page, files_to_send):
                    print("[Aviso] Não achei o botão de upload automaticamente.")
                    continue
                time.sleep(2.0)

            input_box.click()
            input_box.fill(prompt)
            input_box.press("Enter")

            print(f"[{model_name}] Pensando...")
            resposta = wait_for_response(page, prev_count)
            usage_info = read_usage_limits(page, open_panel=False)

            print(f"\nGemini ({model_name}):\n{resposta}")
            print(f"[Limite UI: {usage_info['summary']}]\n")

            logger.append(
                {
                    "timestamp": datetime.now().isoformat(),
                    "model": model_name,
                    "usage": usage_info,
                    "attachments": [str(f.resolve()) for f in files_to_send],
                    "prompt": prompt,
                    "response": resposta,
                }
            )


if __name__ == "__main__":
    main()
    