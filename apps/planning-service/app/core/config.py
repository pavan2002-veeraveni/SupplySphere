from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    planning_port: int = 8000
    planning_database_url: str = "postgresql://supplysphere:supplysphere_dev_pass@localhost:5432/supplysphere"
    internal_service_secret: str = "dev_internal_service_key_change_me"
    log_level: str = "INFO"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
