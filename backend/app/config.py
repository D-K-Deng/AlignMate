from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field
class Settings(BaseSettings):
    api_url: str = Field(alias="API_URL")
    api_key: str = Field(alias="API_KEY")
    mongo_uri: str = Field(alias="MONGO_URI")
    api_prefix: str = Field(default="/api", alias="API_PREFIX")

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        populate_by_name=True,
        extra="ignore",  # 如果忽略 .env 里多余的KEY
    )

settings = Settings()