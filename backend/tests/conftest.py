import os

os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://pm:pm@localhost:5432/pm_test"
)

import pytest

from app.db import SessionLocal, engine, ensure_database
from app.models import Base
from app.seed import seed


@pytest.fixture(scope="session", autouse=True)
def database():
    ensure_database()
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield


@pytest.fixture(autouse=True)
def clean_db(database):
    with SessionLocal() as db:
        for table in reversed(Base.metadata.sorted_tables):
            db.execute(table.delete())
        seed(db)
        db.commit()
    yield
