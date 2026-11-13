"""Run with: python -m unittest discover -s tests -v.

The smoke tests use fake API credentials and mock external services.
"""

import os
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from fastapi.testclient import TestClient

with patch.dict(os.environ, {
    "API_URL": "https://provider.example/v1/chat/completions",
    "API_KEY": "test-key",
    "MODEL_ID": "test-dialogue-model",
    "AUX_MODEL_ID": "test-helper-model",
    "MONGO_URI": "mongodb://localhost:27017/alignmate_test",
    "API_PREFIX": "/api",
}):
    from app import main
    from app.config import Settings
    from app.dependencies import require_username
    from app.routers import consulter


class BackendSmokeTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main.app)
        main.app.dependency_overrides[require_username] = lambda: "test-user"

    def tearDown(self):
        main.app.dependency_overrides.clear()
        self.client.close()

    def test_health_and_readiness(self):
        self.assertEqual(self.client.get("/").json(), {"status": "ok"})
        with patch.object(main, "db", SimpleNamespace(command=AsyncMock(return_value={"ok": 1}))):
            response = self.client.get("/readiness")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "ready")

    def test_readiness_returns_503_when_mongo_is_unavailable(self):
        with patch.object(main, "db", SimpleNamespace(command=AsyncMock(side_effect=RuntimeError("offline")))):
            response = self.client.get("/readiness")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["mongo"], "error")

    def test_single_model_configuration(self):
        settings = Settings(
            _env_file=None,
            API_URL="https://provider.example/v1/chat/completions",
            API_KEY="test-key",
            MODEL_ID="chosen-model",
            AUX_MODEL_ID="",
        )
        self.assertEqual(settings.auxiliary_model, "chosen-model")

    def test_consultor_uses_configured_endpoint_and_auxiliary_model(self):
        upstream = Mock()
        upstream.json.return_value = {
            "choices": [{"message": {"content": '[{"id":"I1","description":"Plan a trip"}]'}}]
        }
        fake_db = SimpleNamespace(consulter_logs=SimpleNamespace(insert_one=AsyncMock()))
        with patch.object(consulter, "_db", fake_db), patch.object(consulter.requests, "post", return_value=upstream) as post:
            response = self.client.post("/api/consulter/intentions", json={
                "question": "Help me plan a trip",
                "checkpointId": "test-checkpoint",
            })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["allIntentions"][0]["id"], "I1")
        self.assertEqual(post.call_args.args[0], "https://provider.example/v1/chat/completions")
        self.assertEqual(post.call_args.kwargs["json"]["model"], "test-helper-model")
        self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer test-key")


if __name__ == "__main__":
    unittest.main()
