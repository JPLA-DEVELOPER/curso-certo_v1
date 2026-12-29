-- quais respostas entram na revisão: todas, erradas, duvida, chute
ALTER TABLE users ADD COLUMN review_include text[] NOT NULL DEFAULT '{todas}';
