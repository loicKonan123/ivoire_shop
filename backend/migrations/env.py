from alembic import context

from app.config import database_url
from app.database import connect
from app.models import Base


def migrate() -> None:
    options = {"target_metadata": Base.metadata, "compare_type": True}
    if context.is_offline_mode():
        context.configure(url=database_url(), literal_binds=True, **options)
        with context.begin_transaction():
            context.run_migrations()
        return

    engine = connect(database_url())
    try:
        with engine.connect() as connection:
            context.configure(connection=connection, **options)
            with context.begin_transaction():
                context.run_migrations()
    finally:
        engine.dispose()


migrate()
