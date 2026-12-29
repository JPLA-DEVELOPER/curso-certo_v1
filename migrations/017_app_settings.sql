-- ajustes feitos pelo painel (ex.: modelo do Gemini)
CREATE TABLE app_settings (key text PRIMARY KEY, value text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
