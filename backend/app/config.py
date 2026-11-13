from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field


class Settings(BaseSettings):
    api_url: str = Field(alias="API_URL")
    api_key: str = Field(alias="API_KEY")
    model_id: str = Field(alias="MODEL_ID")
    aux_model_id: str = Field(default="", alias="AUX_MODEL_ID")
    mongo_uri: str = Field(default="mongodb://localhost:27017/alignmate", alias="MONGO_URI")
    api_prefix: str = Field(default="/api", alias="API_PREFIX")

    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[1] / ".env",
        env_file_encoding="utf-8",
        populate_by_name=True,
        extra="ignore",
    )

    @property
    def auxiliary_model(self) -> str:
        return self.aux_model_id or self.model_id


settings = Settings()
