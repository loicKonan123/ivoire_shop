from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    SecretStr,
    StringConstraints,
    field_validator,
)

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
Category = Literal[
    "restaurant",
    "coiffure",
    "mode",
    "electronique",
    "bijoux",
    "chaussures",
    "sante",
    "produits",
    "autres",
]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_validator("*", mode="before")
    @classmethod
    def reject_null_bytes(cls, value: object) -> object:
        if isinstance(value, str) and "\x00" in value:
            raise ValueError("Caractère interdit.")
        return value


class Credentials(Input):
    email: EmailStr
    password: SecretStr = Field(min_length=12, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, email: str) -> str:
        normalized = email.lower()
        if len(normalized) > 254:
            raise ValueError("Adresse trop longue.")
        return normalized


class Registration(Credentials):
    name: Name


class Profile(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    email: str
    is_admin: bool


class ShopInput(Input):
    name: Name
    city: str = Field(min_length=2, max_length=80)
    category: Category
    description: str = Field(min_length=10, max_length=1000)

    @field_validator("city", "description", mode="before")
    @classmethod
    def trim(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


class ShopView(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    city: str
    category: Category
    description: str
    local_preview: bool
    status: Literal["draft", "pending", "correction", "published", "suspended"]


class PrivateShopView(ShopView):
    correction_reason: str | None = None
    suspension_reason: str | None = None


class Directory(BaseModel):
    items: list[ShopView]
    total: int
