import pytest
from pydantic import ValidationError

from app.services.ask_retrieval import AskFilters


def test_filter_schema_rejects_unknown_or_multiple_scopes() -> None:
    with pytest.raises(ValidationError):
        AskFilters(folder="unknown")
    with pytest.raises(ValidationError):
        AskFilters(folder="scrims", file_name="review.md")
    with pytest.raises(ValidationError):
        AskFilters(keywords=["ward"], unsafe_sql="select * from users")

