# Agenda - Assistência Social

Projeto reorganizado com backend Python (Flask), banco SQLite e frontend separado em templates, CSS, JavaScript e imagens.

## Estrutura

- `app.py` - servidor Python, rotas, autenticação, eventos, usuários, histórico e banco SQLite.
- `templates/` - páginas HTML renderizadas pelo Flask.
- `static/css/` - estilos da interface.
- `static/js/` - scripts do calendário e perfil.
- `static/img/` - imagens do cabeçalho e plano de fundo.
- `_backup_original_codex/` - cópia dos arquivos originais antes da reorganização.

## Rodar localmente

1. Instale Python 3.11 ou superior.
2. Na pasta do projeto, crie o ambiente virtual:
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\activate
   pip install -r requirements.txt
   ```
3. Inicie o servidor:
   ```powershell
   flask --app app run
   ```
4. Abra `http://127.0.0.1:5000`.

Usuário inicial: `admin`
Senha inicial: `admin123`

Antes de publicar, configure variáveis de ambiente:

- `SECRET_KEY` - chave secreta da sessão.
- `ADMIN_PASSWORD` - senha inicial do administrador, usada na primeira criação do banco.

## Deploy em domínio

Sim, este projeto pode ir para um domínio usando Python. Opções comuns:

- Render
- Railway
- Fly.io
- VPS com Nginx + Gunicorn
- PythonAnywhere

O arquivo `Procfile` já está preparado para plataformas que usam Gunicorn.
