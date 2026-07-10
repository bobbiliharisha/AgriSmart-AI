"""
AI Fertilizer Advisor – Flask backend
Uses IBM watsonx.ai REST API directly (no ibm-watsonx-ai SDK dependency).
"""
import requests
from flask import Flask, render_template, request, jsonify

app = Flask(__name__)

# ── IBM watsonx.ai configuration ──────────────────────────────────────────────
API_KEY         = "0GE3bTciNvCQYm2IQXY5ZYXgonmDqad6vTBRSX02JM5o"
PROJECT_ID      = "53b9bbd6-2964-4c06-b218-868a1a4a7927"
PUBLIC_ENDPOINT = "https://us-south.ml.cloud.ibm.com"
MODEL_ID        = "ibm/granite-3-8b-instruct"
IAM_TOKEN_URL   = "https://iam.cloud.ibm.com/identity/token"

_token_cache: dict = {}


def get_iam_token() -> str:
    """Exchange the API key for a short-lived IAM Bearer token (cached)."""
    import time
    now = time.time()
    if _token_cache.get("token") and now < _token_cache.get("expires_at", 0) - 60:
        return _token_cache["token"]

    resp = requests.post(
        IAM_TOKEN_URL,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        data={
            "grant_type":    "urn:ibm:params:oauth:grant-type:apikey",
            "apikey":        API_KEY,
        },
        timeout=30,
    )
    resp.raise_for_status()
    data = resp.json()
    _token_cache["token"]      = data["access_token"]
    _token_cache["expires_at"] = now + int(data.get("expires_in", 3600))
    return _token_cache["token"]


def call_watsonx(prompt: str) -> str:
    """Call the watsonx.ai text generation endpoint and return the generated text."""
    token = get_iam_token()
    url   = f"{PUBLIC_ENDPOINT}/ml/v1/text/generation?version=2023-05-29"

    payload = {
        "model_id":   MODEL_ID,
        "project_id": PROJECT_ID,
        "input":      prompt,
        "parameters": {
            "decoding_method":    "greedy",
            "max_new_tokens":     800,
            "min_new_tokens":     100,
            "temperature":        0.7,
            "repetition_penalty": 1.1,
        },
    }

    resp = requests.post(
        url,
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type":  "application/json",
            "Accept":        "application/json",
        },
        json=payload,
        timeout=120,
    )
    resp.raise_for_status()
    result = resp.json()
    return result["results"][0]["generated_text"].strip()


def build_prompt(data: dict) -> str:
    return f"""You are an expert agricultural scientist and soil specialist. A farmer needs precise fertilizer recommendations.

Farmer's Input:
- Crop: {data['crop']}
- Soil Type: {data['soil_type']}
- Soil pH: {data['soil_ph']}
- Current Season: {data['season']}
- Field Size: {data['field_size']} acres
- Irrigation Method: {data['irrigation']}
- Previous Crop: {data.get('previous_crop') or 'Not specified'}
- Observed Issues: {data.get('issues') or 'None'}

Provide a structured fertilizer recommendation with the following sections:

1. **Soil Analysis Summary** – Brief assessment of soil conditions based on the given pH and type.
2. **Primary Fertilizer Recommendation** – Name, NPK ratio, dosage per acre, and application method.
3. **Secondary / Micronutrient Fertilizers** – Any additional nutrients needed and why.
4. **Application Schedule** – When and how often to apply each fertilizer.
5. **Organic Alternatives** – Eco-friendly options that can complement or replace chemical fertilizers.
6. **Precautions & Tips** – Important warnings and best practices for this crop-soil combination.

Be specific, practical, and farmer-friendly in your response."""


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/recommend", methods=["POST"])
def recommend():
    try:
        data = request.get_json()

        # Basic validation
        required = ["crop", "soil_type", "soil_ph", "season", "field_size", "irrigation"]
        missing = [f for f in required if not data.get(f)]
        if missing:
            return jsonify({"error": f"Missing fields: {', '.join(missing)}"}), 400

        try:
            ph_val = float(data["soil_ph"])
            if not (3.0 <= ph_val <= 10.0):
                return jsonify({"error": "Soil pH must be between 3.0 and 10.0"}), 400
        except ValueError:
            return jsonify({"error": "Soil pH must be a number."}), 400

        prompt = build_prompt(data)
        text   = call_watsonx(prompt)
        return jsonify({"recommendation": text})

    except requests.HTTPError as exc:
        return jsonify({"error": f"watsonx API error: {exc.response.status_code} – {exc.response.text[:300]}"}), 502
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


@app.route("/health")
def health():
    return jsonify({"status": "ok", "model": MODEL_ID})


if __name__ == "__main__":
    app.run(debug=True, port=5000)
