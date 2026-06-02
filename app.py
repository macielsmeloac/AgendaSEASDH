from __future__ import annotations

import os
import sqlite3
from datetime import datetime, date
from functools import wraps
from pathlib import Path

from flask import Flask, jsonify, render_template, request, session
from werkzeug.security import check_password_hash, generate_password_hash

BASE_DIR = Path(__file__).resolve().parent
DATABASE = BASE_DIR / "agenda.db"

app = Flask(__name__)
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", "troque-esta-chave-em-producao")


def db() -> sqlite3.Connection:
    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def row_to_dict(row: sqlite3.Row | None):
    return dict(row) if row else None


def rows_to_list(rows):
    return [dict(row) for row in rows]


def current_user():
    user_id = session.get("user_id")
    if not user_id:
        return None
    with db() as conn:
        return row_to_dict(conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone())


def login_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        user = current_user()
        if not user:
            return jsonify({"error": "Faça login para continuar."}), 401
        if not user["approved"]:
            session.clear()
            return jsonify({"error": "Cadastro aguardando aprovação do administrador."}), 403
        return view(*args, **kwargs)
    return wrapped


def admin_required(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        user = current_user()
        if not user or user["role"] != "admin":
            return jsonify({"error": "Acesso restrito ao administrador."}), 403
        return view(*args, **kwargs)
    return wrapped


def init_db():
    with db() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'user',
                approved INTEGER NOT NULL DEFAULT 0,
                first_name TEXT NOT NULL,
                last_name TEXT NOT NULL,
                department TEXT NOT NULL,
                division TEXT NOT NULL,
                position TEXT NOT NULL,
                email TEXT NOT NULL,
                phone TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS tags (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                color TEXT NOT NULL,
                created_by INTEGER,
                FOREIGN KEY(created_by) REFERENCES users(id)
            );

            CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                description TEXT,
                event_date TEXT NOT NULL,
                event_time TEXT,
                location TEXT,
                tag_id INTEGER,
                owner_id INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY(tag_id) REFERENCES tags(id),
                FOREIGN KEY(owner_id) REFERENCES users(id)
            );

            CREATE TABLE IF NOT EXISTS history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                action TEXT NOT NULL,
                event_id INTEGER,
                event_title TEXT NOT NULL,
                event_date TEXT NOT NULL,
                event_time TEXT,
                location TEXT,
                owner_name TEXT NOT NULL,
                description TEXT,
                created_at TEXT NOT NULL
            );
            """
        )
        columns = [row["name"] for row in conn.execute("PRAGMA table_info(users)").fetchall()]
        if "approved" not in columns:
            conn.execute("ALTER TABLE users ADD COLUMN approved INTEGER NOT NULL DEFAULT 1")
        tag_columns = [row["name"] for row in conn.execute("PRAGMA table_info(tags)").fetchall()]
        if "created_by" not in tag_columns:
            conn.execute("ALTER TABLE tags ADD COLUMN created_by INTEGER")
        admin = conn.execute("SELECT id FROM users WHERE username = 'admin'").fetchone()
        if not admin:
            conn.execute(
                """
                INSERT INTO users
                (username, password_hash, role, approved, first_name, last_name, department, division, position, email, phone, created_at)
                VALUES (?, ?, 'admin', 1, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "admin",
                    generate_password_hash(os.environ.get("ADMIN_PASSWORD", "admin123")),
                    "Administrador",
                    "Geral",
                    "SEASDH",
                    "Administração",
                    "Administrador",
                    "admin@agenda.local",
                    "00000000000",
                    datetime.utcnow().isoformat(),
                ),
            )
        if conn.execute("SELECT COUNT(*) AS total FROM tags").fetchone()["total"] == 0:
            conn.executemany(
                "INSERT INTO tags (name, color, created_by) VALUES (?, ?, NULL)",
                [("Reunião", "#2e7d32"), ("Visita", "#f57c00"), ("Público", "#1976d2")],
            )


def public_user(user):
    if not user:
        return None
    return {
        "id": user["id"],
        "username": user["username"],
        "role": user["role"],
        "approved": bool(user["approved"]),
        "displayName": f"{user['first_name']} {user['last_name']}",
        "firstName": user["first_name"],
        "lastName": user["last_name"],
        "department": user["department"],
        "division": user["division"],
        "position": user["position"],
        "email": user["email"],
        "phone": user["phone"],
    }


def validate_required(data, fields):
    missing = [field for field in fields if not str(data.get(field, "")).strip()]
    if missing:
        return f"Preencha todos os campos obrigatórios: {', '.join(missing)}."
    return None


def validate_future_event(event_date, event_time):
    try:
        if event_time:
            scheduled = datetime.fromisoformat(f"{event_date}T{event_time}")
            return scheduled >= datetime.now()
        return date.fromisoformat(event_date) >= date.today()
    except ValueError:
        return False


def record_history(conn, action, event_row):
    owner = conn.execute("SELECT first_name, last_name, username FROM users WHERE id = ?", (event_row["owner_id"],)).fetchone()
    owner_name = f"{owner['first_name']} {owner['last_name']}" if owner else "---"
    conn.execute(
        """
        INSERT INTO history
        (action, event_id, event_title, event_date, event_time, location, owner_name, description, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            action,
            event_row["id"],
            event_row["title"],
            event_row["event_date"],
            event_row["event_time"],
            event_row["location"],
            owner_name,
            event_row["description"],
            datetime.utcnow().isoformat(),
        ),
    )


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/profile")
def profile():
    return render_template("profile.html")


@app.post("/api/register")
def register():
    data = request.get_json(force=True)
    required = ["username", "password", "firstName", "lastName", "department", "division", "position", "email", "phone"]
    error = validate_required(data, required)
    if error:
        return jsonify({"error": error}), 400
    with db() as conn:
        exists = conn.execute("SELECT id FROM users WHERE username = ?", (data["username"].strip(),)).fetchone()
        if exists:
            return jsonify({"error": "Usuário já existe."}), 409
        conn.execute(
            """
            INSERT INTO users
            (username, password_hash, role, approved, first_name, last_name, department, division, position, email, phone, created_at)
            VALUES (?, ?, 'user', 0, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                data["username"].strip(),
                generate_password_hash(data["password"]),
                data["firstName"].strip(),
                data["lastName"].strip(),
                data["department"].strip(),
                data["division"].strip(),
                data["position"].strip(),
                data["email"].strip(),
                data["phone"].strip(),
                datetime.utcnow().isoformat(),
            ),
        )
    return jsonify({"message": "Cadastro realizado com sucesso. Aguarde aprovação do administrador."}), 201


@app.post("/api/login")
def login():
    data = request.get_json(force=True)
    username = str(data.get("username", "")).strip()
    password = str(data.get("password", ""))
    with db() as conn:
        user = conn.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
    if not user or not check_password_hash(user["password_hash"], password):
        return jsonify({"error": "Credenciais inválidas."}), 401
    if not user["approved"]:
        return jsonify({"error": "Cadastro aguardando aprovação do administrador."}), 403
    session["user_id"] = user["id"]
    return jsonify({"user": public_user(user)})


@app.post("/api/logout")
def logout():
    session.clear()
    return jsonify({"message": "Sessão encerrada."})


@app.get("/api/me")
def me():
    return jsonify({"user": public_user(current_user())})


@app.put("/api/profile")
@login_required
def update_profile():
    user = current_user()
    data = request.get_json(force=True)
    required = ["firstName", "lastName", "department", "division", "position", "email", "phone"]
    error = validate_required(data, required)
    if error:
        return jsonify({"error": error}), 400
    with db() as conn:
        conn.execute(
            """
            UPDATE users
            SET first_name = ?, last_name = ?, department = ?, division = ?, position = ?, email = ?, phone = ?
            WHERE id = ?
            """,
            (
                data["firstName"].strip(),
                data["lastName"].strip(),
                data["department"].strip(),
                data["division"].strip(),
                data["position"].strip(),
                data["email"].strip(),
                data["phone"].strip(),
                user["id"],
            ),
        )
        updated = conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()
    return jsonify({"user": public_user(updated)})


@app.get("/api/events")
@login_required
def list_events():
    with db() as conn:
        events = conn.execute(
            """
            SELECT e.*, t.name AS tag_name, t.color AS tag_color,
                   u.first_name || ' ' || u.last_name AS owner_name,
                   u.department AS owner_department, u.email AS owner_email
            FROM events e
            LEFT JOIN tags t ON t.id = e.tag_id
            JOIN users u ON u.id = e.owner_id
            ORDER BY e.event_date ASC, e.event_time ASC
            """
        ).fetchall()
    return jsonify({"events": rows_to_list(events)})


@app.post("/api/events")
@login_required
def create_event():
    user = current_user()
    data = request.get_json(force=True)
    error = validate_required(data, ["title", "eventDate"])
    if error:
        return jsonify({"error": error}), 400
    if not validate_future_event(data["eventDate"], data.get("eventTime") or ""):
        return jsonify({"error": "Só é permitido agendar para hoje ou uma data futura."}), 400
    now = datetime.utcnow().isoformat()
    with db() as conn:
        cur = conn.execute(
            """
            INSERT INTO events
            (title, description, event_date, event_time, location, tag_id, owner_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                data["title"].strip(),
                str(data.get("description", "")).strip(),
                data["eventDate"],
                data.get("eventTime") or "",
                str(data.get("location", "")).strip(),
                data.get("tagId") or None,
                user["id"],
                now,
                now,
            ),
        )
        event = conn.execute("SELECT * FROM events WHERE id = ?", (cur.lastrowid,)).fetchone()
        record_history(conn, "created", event)
    return jsonify({"eventId": cur.lastrowid}), 201


@app.put("/api/events/<int:event_id>")
@login_required
def update_event(event_id):
    user = current_user()
    data = request.get_json(force=True)
    with db() as conn:
        event = conn.execute("SELECT * FROM events WHERE id = ?", (event_id,)).fetchone()
        if not event:
            return jsonify({"error": "Evento não encontrado."}), 404
        if user["role"] != "admin" and event["owner_id"] != user["id"]:
            return jsonify({"error": "Você não tem permissão para editar este evento."}), 403
        error = validate_required(data, ["title", "eventDate"])
        if error:
            return jsonify({"error": error}), 400
        if not validate_future_event(data["eventDate"], data.get("eventTime") or ""):
            return jsonify({"error": "Só é permitido agendar para hoje ou uma data futura."}), 400
        conn.execute(
            """
            UPDATE events
            SET title = ?, description = ?, event_date = ?, event_time = ?, location = ?, tag_id = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                data["title"].strip(),
                str(data.get("description", "")).strip(),
                data["eventDate"],
                data.get("eventTime") or "",
                str(data.get("location", "")).strip(),
                data.get("tagId") or None,
                datetime.utcnow().isoformat(),
                event_id,
            ),
        )
        updated = conn.execute("SELECT * FROM events WHERE id = ?", (event_id,)).fetchone()
        record_history(conn, "updated", updated)
    return jsonify({"message": "Evento atualizado."})


@app.delete("/api/events/<int:event_id>")
@login_required
def delete_event(event_id):
    user = current_user()
    with db() as conn:
        event = conn.execute("SELECT * FROM events WHERE id = ?", (event_id,)).fetchone()
        if not event:
            return jsonify({"error": "Evento não encontrado."}), 404
        if user["role"] != "admin" and event["owner_id"] != user["id"]:
            return jsonify({"error": "Você não tem permissão para remover este evento."}), 403
        record_history(conn, "deleted", event)
        conn.execute("DELETE FROM events WHERE id = ?", (event_id,))
    return jsonify({"message": "Evento removido."})


@app.get("/api/tags")
@login_required
def list_tags():
    user = current_user()
    with db() as conn:
        tags = conn.execute("SELECT * FROM tags ORDER BY name").fetchall()
    result = []
    for tag in tags:
        data = dict(tag)
        data["can_delete"] = user and (user["role"] == "admin" or tag["created_by"] == user["id"])
        result.append(data)
    return jsonify({"tags": result})


@app.post("/api/tags")
@login_required
def create_tag():
    user = current_user()
    data = request.get_json(force=True)
    error = validate_required(data, ["name", "color"])
    if error:
        return jsonify({"error": error}), 400
    try:
        with db() as conn:
            cur = conn.execute(
                "INSERT INTO tags (name, color, created_by) VALUES (?, ?, ?)",
                (data["name"].strip(), data["color"].strip(), user["id"]),
            )
        return jsonify({"tagId": cur.lastrowid}), 201
    except sqlite3.IntegrityError:
        return jsonify({"error": "Já existe uma etiqueta com esse nome."}), 409


@app.delete("/api/tags/<int:tag_id>")
@login_required
def delete_tag(tag_id):
    user = current_user()
    with db() as conn:
        tag = conn.execute("SELECT * FROM tags WHERE id = ?", (tag_id,)).fetchone()
        if not tag:
            return jsonify({"error": "Etiqueta não encontrada."}), 404
        if user["role"] != "admin" and tag["created_by"] != user["id"]:
            return jsonify({"error": "Você só pode remover etiquetas criadas por você."}), 403
        conn.execute("UPDATE events SET tag_id = NULL WHERE tag_id = ?", (tag_id,))
        conn.execute("DELETE FROM tags WHERE id = ?", (tag_id,))
    return jsonify({"message": "Etiqueta removida."})


@app.get("/api/history")
@login_required
def list_history():
    with db() as conn:
        history = conn.execute("SELECT * FROM history ORDER BY created_at DESC LIMIT 500").fetchall()
    return jsonify({"history": rows_to_list(history)})


@app.get("/api/admin/users")
@admin_required
def admin_users():
    with db() as conn:
        users = conn.execute("SELECT * FROM users ORDER BY first_name, last_name").fetchall()
    return jsonify({"users": [public_user(u) for u in users]})


@app.put("/api/admin/users/<int:user_id>/role")
@admin_required
def admin_update_role(user_id):
    admin = current_user()
    data = request.get_json(force=True)
    role = data.get("role")
    if role not in {"admin", "user"}:
        return jsonify({"error": "Perfil inválido."}), 400
    if user_id == admin["id"]:
        return jsonify({"error": "Você não pode alterar seu próprio perfil de acesso."}), 400
    with db() as conn:
        conn.execute("UPDATE users SET role = ? WHERE id = ?", (role, user_id))
    return jsonify({"message": "Perfil de acesso atualizado."})


@app.put("/api/admin/users/<int:user_id>/approval")
@admin_required
def admin_update_approval(user_id):
    admin = current_user()
    data = request.get_json(force=True)
    approved = 1 if data.get("approved") else 0
    if user_id == admin["id"] and not approved:
        return jsonify({"error": "Você não pode desativar seu próprio acesso."}), 400
    with db() as conn:
        conn.execute("UPDATE users SET approved = ? WHERE id = ?", (approved, user_id))
    return jsonify({"message": "Status de aprovação atualizado."})


@app.delete("/api/admin/users/<int:user_id>")
@admin_required
def admin_delete_user(user_id):
    admin = current_user()
    if user_id == admin["id"]:
        return jsonify({"error": "Você não pode remover seu próprio usuário."}), 400
    with db() as conn:
        linked_events = conn.execute("SELECT COUNT(*) AS total FROM events WHERE owner_id = ?", (user_id,)).fetchone()["total"]
        if linked_events:
            return jsonify({"error": "Este usuário possui eventos cadastrados e não pode ser removido."}), 400
        conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
    return jsonify({"message": "Usuário removido."})


@app.delete("/api/admin/events")
@admin_required
def admin_clear_events():
    with db() as conn:
        events = conn.execute("SELECT * FROM events").fetchall()
        for event in events:
            record_history(conn, "deleted", event)
        conn.execute("DELETE FROM events")
    return jsonify({"message": "Eventos removidos."})


init_db()

if __name__ == "__main__":
    app.run(debug=True)

