import os
from uuid import UUID

from dotenv import load_dotenv
from flask import Flask, jsonify, request
from postgrest import APIError
from supabase import Client, create_client

load_dotenv()

app = Flask(__name__)
# Public API: browser clients from any origin may call these endpoints.
@app.after_request
def add_cors_headers(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    return response


def create_supabase_client() -> Client:
    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_PUBLISHABLE_KEY")
    missing = [name for name, value in (
        ("SUPABASE_URL", url),
        ("SUPABASE_PUBLISHABLE_KEY", key),
    ) if not value]
    if missing:
        raise RuntimeError(f"Missing required environment variable(s): {', '.join(missing)}")
    return create_client(url, key)


supabase = create_supabase_client()


def valid_uuid(value):
    try:
        return str(UUID(str(value)))
    except (ValueError, TypeError, AttributeError):
        return None


def database_error(error):
    return jsonify({"error": getattr(error, "message", "Database request failed")}), 500


@app.get("/health")
def health():
    return jsonify({"status": "ok"})


@app.get("/")
def index():
    return jsonify({"status": "ok", "endpoints": [
        "/api/events", "/api/events/<id>", "/api/registrations",
        "/api/me/registrations?user_id=<uuid>",
        "/api/events/<id>/registrations",
    ]})


@app.get("/api/events")
def list_events():
    try:
        query = supabase.table("events").select("*")
        if request.args.get("status"):
            query = query.eq("status", request.args["status"])
        if request.args.get("organizer_id"):
            organizer_id = valid_uuid(request.args["organizer_id"])
            if not organizer_id:
                return jsonify({"error": "organizer_id must be a valid UUID"}), 400
            query = query.eq("organizer_id", organizer_id)
        response = query.execute()
        return jsonify(response.data)
    except APIError as error:
        return database_error(error)


@app.get("/api/events/<event_id>")
def get_event(event_id):
    event_id = valid_uuid(event_id)
    if not event_id:
        return jsonify({"error": "Event id must be a valid UUID"}), 400
    try:
        response = supabase.table("events").select("*").eq("id", event_id).maybe_single().execute()
        if not response.data:
            return jsonify({"error": "Event not found"}), 404
        return jsonify(response.data)
    except APIError as error:
        return database_error(error)


@app.post("/api/registrations")
def create_registration():
    payload = request.get_json(silent=True) or {}
    user_id = valid_uuid(payload.get("user_id"))
    event_id = valid_uuid(payload.get("event_id"))
    if not user_id or not event_id:
        return jsonify({"error": "user_id and event_id must be valid UUIDs"}), 400

    try:
        event_response = supabase.table("events").select("id,capacity").eq("id", event_id).maybe_single().execute()
        event = event_response.data
        if not event:
            return jsonify({"error": "Event not found"}), 404

        user_response = supabase.table("users").select("id").eq("id", user_id).maybe_single().execute()
        if not user_response.data:
            return jsonify({"error": "User not found"}), 404

        existing = (supabase.table("registrations").select("id")
                    .eq("user_id", user_id).eq("event_id", event_id).limit(1).execute())
        if existing.data:
            return jsonify({"error": "User is already registered for this event"}), 409

        if event.get("capacity") is not None:
            count = (supabase.table("registrations").select("id", count="exact")
                     .eq("event_id", event_id).execute())
            if count.count is not None and count.count >= event["capacity"]:
                return jsonify({"error": "Event is at capacity"}), 409

        created = supabase.table("registrations").insert({
            "user_id": user_id, "event_id": event_id,
        }).execute()
        return jsonify(created.data[0]), 201
    except APIError as error:
        # A unique constraint on (user_id, event_id) also protects concurrent requests.
        code = getattr(error, "code", None)
        if code == "23505":
            return jsonify({"error": "User is already registered for this event"}), 409
        return database_error(error)


@app.get("/api/me/registrations")
def my_registrations():
    user_id = valid_uuid(request.args.get("user_id"))
    if not user_id:
        return jsonify({"error": "Pass a valid user_id query parameter"}), 400
    try:
        registrations = (supabase.table("registrations").select("*")
                         .eq("user_id", user_id).execute())
        event_ids = list({row["event_id"] for row in registrations.data if row.get("event_id")})
        events = []
        if event_ids:
            events = supabase.table("events").select("*").in_("id", event_ids).execute().data
        by_id = {event["id"]: event for event in events}
        return jsonify([
            {**registration, "event": by_id.get(registration.get("event_id"))}
            for registration in registrations.data
        ])
    except APIError as error:
        return database_error(error)


@app.get("/api/events/<event_id>/registrations")
def event_registrations(event_id):
    event_id = valid_uuid(event_id)
    if not event_id:
        return jsonify({"error": "Event id must be a valid UUID"}), 400
    try:
        event_response = supabase.table("events").select("id").eq("id", event_id).maybe_single().execute()
        if not event_response.data:
            return jsonify({"error": "Event not found"}), 404
        response = (supabase.table("registrations")
                    .select("*, users(id,email,role)")
                    .eq("event_id", event_id).execute())
        return jsonify(response.data)
    except APIError as error:
        return database_error(error)


if __name__ == "__main__":
    app.run(debug=True)
