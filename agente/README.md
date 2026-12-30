# Agente local (Ubuntu)

## Antes
1. No Render, crie `LOCAL_AI_TOKEN` (gere com `openssl rand -hex 32`) e publique esta versão.

## Instalar (uma vez)
    sudo apt install python3-venv
    cd agente
    python3 -m venv .venv && . .venv/bin/activate
    pip install playwright

## Usar
Terminal 1, um Chrome separado só para o agente (faça login no Gemini na primeira vez):

    google-chrome --remote-debugging-port=9222 --user-data-dir="$HOME/.chrome-agente"

Terminal 2:

    cd agente && . .venv/bin/activate
    SITE_URL=https://SEU-APP.onrender.com LOCAL_AI_TOKEN=o-mesmo-do-render python3 agente.py

Depois, no painel: Gerações por IA > escolha "Chat no meu PC" (geral ou por tarefa) > Salvar.

## Atenção
- A porta 9222 dá controle total desse navegador: use só neste computador e não a abra na rede.
- Automatizar o site do Gemini pode contrariar os termos do Google e levar a limitação da conta. Use uma conta que não faça falta e volume moderado.
